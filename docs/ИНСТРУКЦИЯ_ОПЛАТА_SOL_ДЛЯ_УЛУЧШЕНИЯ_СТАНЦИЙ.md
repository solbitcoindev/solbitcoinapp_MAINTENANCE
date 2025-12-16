# Инструкция по добавлению оплаты через SOL для улучшения станций

## Краткое описание

Расширение функционала системы кодов для улучшения станций: добавление альтернативного способа оплаты через SOL для пользователей, у которых нет кода. Если пользователь оплачивает в SOL, код не требуется, и станция улучшается при достаточных ресурсах (energy и tBTC).

## Текущая система

### Система кодов
- **Модель**: `StationUpgradeCode` - коды формата `1s124214` (префикс типа станции + 6 цифр)
- **Проверка**: Код требуется только если `StoragePowerStationConfig.requires_code = True` для целевой станции (level=1)
- **Логика**: Метод `UserProfile.upgrade_station(code=None)` проверяет код перед улучшением
- **Эндпоинт**: `POST /upgrade-station/` принимает опциональный параметр `code`

### Система оплаты через SOL (существующая)
- **Модель**: `SolanaPayment` - хранит транзакции SOL
- **Кошелек для оплаты**: `8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v`
  - Единый кошелек для всех SOL платежей в системе
  - Используется для: ASICs, Boosters, Premium Stations, Station Upgrades
  - Настраивается через `settings.SOL_RECEIVER`
  - **ВАЖНО**: Все транзакции SOL должны отправляться на этот адрес
- **Верификация**: 
  - `is_signature_confirmed()` - проверка подтверждения транзакции
  - `verify_transaction_amount()` - проверка суммы и получателя
  - `detect_transaction_network()` - определение сети (devnet/mainnet)
- **Идемпотентность**: Проверка дубликатов через `SolanaPayment.objects.filter(signature=signature)`
- **Безопасность**: 
  - Проверка суммы транзакции в блокчейне
  - Проверка получателя (`settings.SOL_RECEIVER` = `8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v`)
  - Проверка соответствия цены из конфига
- **Примеры использования**: ASICs, Boosters, Premium Stations

## Требуемые изменения

### 1. Модель StoragePowerStationConfig

**Добавить поле для цены в SOL (обход кода):**

```python
class StoragePowerStationConfig(models.Model):
    # ... существующие поля ...
    code_bypass_price_sol = models.DecimalField(
        max_digits=20, 
        decimal_places=9, 
        null=True, 
        blank=True,
        default=None,
        verbose_name="Code bypass price in SOL",
        help_text="Цена в SOL для обхода требования кода при переходе на этот тип станции. Применяется только для level=1."
    )
```

**Миграция:**
- Создать миграцию для добавления поля `code_bypass_price_sol`
- Поле должно быть `null=True, blank=True` для обратной совместимости
- По умолчанию `None` - если не задано, оплата через SOL для обхода кода недоступна

### 2. Логика улучшения станции (UserProfile.upgrade_station)

**Модификация метода `upgrade_station()`:**

Текущая логика:
```python
def upgrade_station(self, code=None):
    # Проверка кода если requires_code = True
    if requires_code:
        if not code:
            return False, "Code required for station type change"
        # ... валидация кода ...
```

**Новая логика:**
```python
def upgrade_station(self, code=None, sol_payment_signature=None):
    """
    Улучшение станции с проверкой кода ИЛИ оплаты через SOL
    
    Args:
        code: Код для перехода между типами станций
        sol_payment_signature: Подпись транзакции SOL (альтернатива коду)
    
    Returns:
        tuple: (success: bool, error_message: str)
    """
    # ... существующая логика до проверки кода ...
    
    if requires_code:
        # Если есть подпись SOL платежа - проверяем её вместо кода
        if sol_payment_signature:
            # ВАЖНО: Проверка SOL платежа должна быть выполнена ДО вызова этого метода
            # Этот метод только проверяет, что платеж был успешно верифицирован
            # и связан с улучшением станции
            payment = SolanaPayment.objects.filter(
                signature=sol_payment_signature,
                user=self
            ).first()
            
            if not payment:
                return False, "SOL payment not found or not verified"
            
            # Проверяем, что платеж связан с улучшением станции
            if not hasattr(payment, 'station_upgrade') or not payment.station_upgrade:
                return False, "SOL payment not associated with station upgrade"
            
            # Проверяем, что платеж не был использован
            if payment.station_upgrade.used:
                return False, "SOL payment already used for station upgrade"
            
            # Проверяем соответствие целевой станции
            if payment.station_upgrade.target_station_type != next_station_type:
                return False, "SOL payment target station mismatch"
        
        # Если нет ни кода, ни SOL платежа - требуем код
        elif not code:
            return False, "Code or SOL payment required for station type change"
        
        # Если есть код - проверяем его (существующая логика)
        else:
            # ... существующая валидация кода ...
    
    # ... остальная логика улучшения ...
    
    # При успешном улучшении:
    if requires_code:
        if sol_payment_signature:
            # Помечаем SOL платеж как использованный
            payment.station_upgrade.used = True
            payment.station_upgrade.used_at = timezone.now()
            payment.station_upgrade.save()
        else:
            # Помечаем код как использованный (существующая логика)
            upgrade_code.status = 'used'
            # ...
```

### 3. Новая модель StationUpgradeSolPayment

**Создать модель для связи SOL платежей с улучшением станций:**

```python
class StationUpgradeSolPayment(models.Model):
    """Связь SOL платежа с улучшением станции"""
    payment = models.OneToOneField(
        SolanaPayment,
        on_delete=models.CASCADE,
        related_name='station_upgrade',
        verbose_name="SOL Payment"
    )
    target_station_type = models.CharField(
        max_length=50,
        verbose_name="Target Station Type",
        help_text="Тип станции, для которой был оплачен переход"
    )
    expected_price_sol = models.DecimalField(
        max_digits=20,
        decimal_places=9,
        verbose_name="Expected Price in SOL"
    )
    used = models.BooleanField(
        default=False,
        verbose_name="Used",
        help_text="Был ли платеж использован для улучшения станции"
    )
    used_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Used At"
    )
    created_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name="Created At"
    )
    
    class Meta:
        verbose_name = "Station Upgrade SOL Payment"
        verbose_name_plural = "Station Upgrade SOL Payments"
        ordering = ['-created_at']
    
    def __str__(self):
        return f"SOL payment for {self.target_station_type} - {'Used' if self.used else 'Pending'}"
```

**Миграция:**
- Создать миграцию для новой модели
- Добавить индексы: `payment`, `target_station_type`, `used`

### 4. Новый эндпоинт для верификации SOL платежа

**Создать `StationUpgradeSolPaymentSuccessView`:**

```python
class StationUpgradeSolPaymentSuccessView(APIView):
    """
    Верификация и обработка SOL платежа для улучшения станции
    
    ВАЖНО: Этот эндпоинт только верифицирует платеж и создает запись.
    Само улучшение станции происходит через upgrade-station/ с передачей signature.
    """
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Верификация SOL платежа для улучшения станции",
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=['transaction_signature', 'target_station_type', 'price_sol'],
            properties={
                'transaction_signature': openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description='Подпись транзакции SOL'
                ),
                'target_station_type': openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description='Тип станции, для которой оплачивается переход'
                ),
                'price_sol': openapi.Schema(
                    type=openapi.TYPE_NUMBER,
                    description='Цена в SOL (для проверки)'
                ),
                'network': openapi.Schema(
                    type=openapi.TYPE_STRING,
                    enum=['devnet', 'mainnet-beta'],
                    description='Сеть Solana (опционально, определяется автоматически)'
                ),
            },
        ),
        responses={
            200: openapi.Response(description="Платеж верифицирован"),
            400: "Ошибка валидации или верификации",
        },
    )
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        signature = request.data.get('transaction_signature')
        target_station_type = request.data.get('target_station_type')
        price_sol = float(request.data.get('price_sol', 0))
        network = request.data.get('network')
        
        # Валидация входных данных
        if not signature or not target_station_type or price_sol <= 0:
            return Response(
                {"error": "Missing required fields"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверяем, что целевая станция существует и требует код
        try:
            config_storage = StoragePowerStationConfig.objects.get(
                station_type=target_station_type,
                level=1
            )
        except StoragePowerStationConfig.DoesNotExist:
            return Response(
                {"error": "Invalid target station type"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверяем, что станция требует код
        if not config_storage.requires_code:
            return Response(
                {"error": "Target station does not require code or SOL payment"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверяем, что цена в SOL настроена
        if not config_storage.code_bypass_price_sol:
            return Response(
                {"error": "SOL payment not available for this station type"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверяем, что цена соответствует конфигу
        if abs(float(config_storage.code_bypass_price_sol) - price_sol) > 0.001:
            action_logger.error(
                f"Security: Price mismatch for station {target_station_type}. "
                f"Expected {config_storage.code_bypass_price_sol}, got {price_sol}"
            )
            return Response(
                {"error": "Price mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Определяем сеть транзакции
        transaction_network = network
        if not transaction_network:
            transaction_network = detect_transaction_network(signature)
        
        if not transaction_network:
            # Проверяем все разрешенные сети
            allowed_networks = get_allowed_networks()
            for candidate_network in allowed_networks:
                if is_signature_confirmed(signature, candidate_network):
                    transaction_network = candidate_network
                    break
            
            if not transaction_network:
                return Response(
                    {"error": "Transaction not found in any Solana network"},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Проверка идемпотентности
        existing_payment = SolanaPayment.objects.filter(signature=signature).first()
        if existing_payment:
            # Проверяем, есть ли уже StationUpgradeSolPayment
            if hasattr(existing_payment, 'station_upgrade'):
                return Response({
                    "status": "ok",
                    "signature": signature,
                    "idempotent": True,
                    "message": "Transaction already processed"
                }, status=200)
        
        # Проверка подтверждения транзакции
        if not is_signature_confirmed(signature, transaction_network):
            return Response(
                {"error": "Transaction not confirmed or failed"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверка суммы и получателя
        # Примечание: Для поддержки разных кошельков для разных типов платежей
        # можно использовать: getattr(settings, 'SOL_RECEIVER_STATION_UPGRADES', settings.SOL_RECEIVER)
        expected_recipient = settings.SOL_RECEIVER
        if not verify_transaction_amount(signature, price_sol, expected_recipient, transaction_network):
            action_logger.error(
                f"Security: Transaction amount mismatch for user {user_profile.user_id}. "
                f"Expected: {price_sol} SOL to {expected_recipient}"
            )
            return Response(
                {"error": "Transaction amount mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Создаем SolanaPayment
        payment = SolanaPayment.objects.create(
            user=user_profile,
            signature=signature,
            asic_name=f"Station Upgrade: {target_station_type}",
            asic_index=None,
            asic_price=price_sol,
            asic_data={
                "type": "station_upgrade",
                "target_station_type": target_station_type,
                "price_sol": str(price_sol)
            },
            station_type=target_station_type,
            station_price=price_sol,
            network=transaction_network,
        )
        
        # Создаем StationUpgradeSolPayment
        station_upgrade_payment = StationUpgradeSolPayment.objects.create(
            payment=payment,
            target_station_type=target_station_type,
            expected_price_sol=price_sol,
            used=False
        )
        
        action_logger.info(
            f"user {user_profile.user_id} | SOL payment verified for station upgrade to {target_station_type}"
        )
        
        return Response({
            "status": "ok",
            "signature": signature,
            "message": "SOL payment verified successfully. You can now upgrade your station.",
            "target_station_type": target_station_type
        }, status=200)
```

### 5. Модификация UpgradeStationView

**Обновить эндпоинт `upgrade-station/`:**

```python
class UpgradeStationView(APIView):
    @require_auth
    def post(self, request):
        # ... существующая логика ...
        
        code = request.data.get('code', None)
        sol_payment_signature = request.data.get('sol_payment_signature', None)  # НОВОЕ
        
        # ... существующая логика определения requires_code ...
        
        # Если требуется код ИЛИ SOL платеж
        if requires_code:
            if not code and not sol_payment_signature:
                return Response(
                    {
                        "error": "Code or SOL payment required for station type change",
                        "requires_code": True
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
        
        with transaction.atomic():
            user_profile = UserProfile.objects.select_for_update().get(
                user_id=user_profile.user_id
            )
            # Передаем sol_payment_signature в метод upgrade_station
            success, error_message = user_profile.upgrade_station(
                code=code,
                sol_payment_signature=sol_payment_signature
            )
            
            # ... остальная логика ...
```

### 6. Обновление админки

**StoragePowerStationConfigAdmin:**

```python
@admin.register(StoragePowerStationConfig)
class StoragePowerStationConfigAdmin(admin.ModelAdmin):
    # ... существующие поля ...
    
    fieldsets = (
        # ... существующие fieldsets ...
        ('Настройки оплаты', {
            'fields': ('requires_code', 'code_bypass_price_sol'),
            'description': 'Настройки для перехода на этот тип станции. '
                         'Если requires_code=True, пользователь может использовать код ИЛИ оплатить в SOL (если code_bypass_price_sol задан).',
        }),
    )
    
    list_display = (
        # ... существующие поля ...
        'requires_code',
        'code_bypass_price_sol',  # НОВОЕ
    )
```

**StationUpgradeSolPaymentAdmin:**

```python
@admin.register(StationUpgradeSolPayment)
class StationUpgradeSolPaymentAdmin(admin.ModelAdmin):
    list_display = ('payment', 'target_station_type', 'expected_price_sol', 'used', 'used_at', 'created_at')
    list_filter = ('used', 'target_station_type', 'created_at')
    search_fields = ('payment__signature', 'target_station_type', 'payment__user__user_id')
    readonly_fields = ('created_at', 'used_at')
    date_hierarchy = 'created_at'
    
    fieldsets = (
        ('Основная информация', {
            'fields': ('payment', 'target_station_type', 'expected_price_sol')
        }),
        ('Использование', {
            'fields': ('used', 'used_at', 'created_at')
        }),
    )
```

### 7. Обновление сериализаторов

**StoragePowerStationConfigSerializer:**

```python
class StoragePowerStationConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = StoragePowerStationConfig
        fields = "__all__"  # Автоматически включает code_bypass_price_sol
```

**Новый сериализатор для SOL платежа:**

```python
class StationUpgradeSolPaymentSerializer(serializers.Serializer):
    transaction_signature = serializers.CharField(required=True)
    target_station_type = serializers.CharField(required=True)
    price_sol = serializers.DecimalField(max_digits=20, decimal_places=9, required=True)
    network = serializers.ChoiceField(choices=['devnet', 'mainnet-beta'], required=False)
```

### 8. Обновление фронтенда

**UpgradeModal.vue - функция buyWithSOL:**

```javascript
const buyWithSOL = async () => {
  if (props.kind !== 'station') return
  
  // Проверяем подключение Solana кошелька
  if (!app.solanaWallet.isConnected) {
    modalStatus.value = 'warning'
    modalTitle.value = t('notification.st_attention')
    modalBody.value = t('notification.unconnected')
    openModal.value = true
    return
  }
  
  try {
    const nextStationType = getNextStationType()
    if (!nextStationType) {
      modalStatus.value = 'error'
      modalTitle.value = t('notification.st_error')
      modalBody.value = t('modals.upgrade_modal.no_next_station')
      openModal.value = true
      return
    }
    
    // Получаем цену в SOL из конфига станции
    const targetConfig = app.stations?.storage_configs?.find(
      config => config.station_type === nextStationType && config.level === 1
    )
    
    if (!targetConfig?.code_bypass_price_sol) {
      modalStatus.value = 'error'
      modalTitle.value = t('notification.st_error')
      modalBody.value = t('modals.upgrade_modal.sol_payment_not_available')
      openModal.value = true
      return
    }
    
    const solPrice = parseFloat(targetConfig.code_bypass_price_sol)
    // Единый кошелек для всех SOL платежей (ASICs, Boosters, Premium Stations, Station Upgrades)
    const recipientAddress = '8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v'
    
    // Отправляем SOL транзакцию
    const transactionResult = await solanaWalletService.sendSolanaTransaction(
      recipientAddress,
      solPrice,
      { 
        type: 'station_upgrade', 
        station_type: nextStationType,
        price_sol: solPrice
      }
    )
    
    if (transactionResult.success) {
      // Верифицируем платеж на бекенде
      const verifyResponse = await host.post('station-upgrade-sol-payment-success/', {
        transaction_signature: transactionResult.signature,
        target_station_type: nextStationType,
        price_sol: solPrice
      })
      
      if (verifyResponse.status === 200) {
        // Теперь улучшаем станцию с передачей signature
        const upgradeResponse = await host.post('upgrade-station/', {
          sol_payment_signature: transactionResult.signature
        })
        
        if (upgradeResponse.status === 200) {
          await app.initUser()
          emit('close', { 
            status: 'success', 
            title: t('notification.st_success'), 
            body: t('modals.upgrade_modal.station_upgraded') 
          })
        } else {
          // Платеж верифицирован, но улучшение не удалось
          modalStatus.value = 'error'
          modalTitle.value = t('notification.st_error')
          modalBody.value = upgradeResponse.data?.error || t('notification.insufficient_funds')
          openModal.value = true
        }
      } else {
        modalStatus.value = 'error'
        modalTitle.value = t('notification.st_error')
        modalBody.value = verifyResponse.data?.error || t('notification.transaction_failed')
        openModal.value = true
      }
    } else {
      modalStatus.value = 'error'
      modalTitle.value = t('notification.st_error')
      modalBody.value = transactionResult.error || t('notification.transaction_failed')
      openModal.value = true
    }
  } catch (err) {
    console.error('Error buying station with SOL:', err)
    modalStatus.value = 'error'
    modalTitle.value = t('notification.st_error')
    modalBody.value = err.response?.data?.error || err.message || t('notification.transaction_failed')
    openModal.value = true
  }
}
```

**Обновление API для получения конфига станции:**

Убедиться, что `code_bypass_price_sol` включен в ответ API для `StoragePowerStationConfig`.

### 9. Безопасность

**Критические проверки:**

1. **Верификация транзакции в блокчейне:**
   - Проверка подтверждения: `is_signature_confirmed()`
   - Проверка суммы: `verify_transaction_amount()`
   - Проверка получателя: `settings.SOL_RECEIVER` = `8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v`
     - Единый кошелек для всех SOL платежей (ASICs, Boosters, Premium Stations, Station Upgrades)
     - Все транзакции должны быть отправлены на этот адрес
     - Проверка получателя выполняется в блокчейне - невозможно подделать

2. **Проверка цены:**
   - Цена берется из конфига `StoragePowerStationConfig.code_bypass_price_sol`
   - Клиент не может подделать цену - она проверяется на бекенде

3. **Проверка целевой станции:**
   - Тип станции проверяется на соответствие `next_station_type`
   - Клиент не может подделать тип станции

4. **Идемпотентность:**
   - Проверка дубликатов через `SolanaPayment.signature`
   - Один платеж может быть использован только один раз

5. **Атомарность:**
   - Использование `transaction.atomic()` при улучшении станции
   - `select_for_update()` для блокировки записей

6. **Логирование:**
   - Все попытки использования платежей логируются
   - Ошибки безопасности логируются с деталями

### 10. Порядок внедрения

1. **Этап 1: Модели и миграции**
   - Добавить поле `code_bypass_price_sol` в `StoragePowerStationConfig`
   - Создать модель `StationUpgradeSolPayment`
   - Применить миграции

2. **Этап 2: Бекенд логика**
   - Создать эндпоинт `station-upgrade-sol-payment-success/`
   - Модифицировать `UserProfile.upgrade_station()`
   - Модифицировать `UpgradeStationView`
   - Обновить сериализаторы

3. **Этап 3: Админка**
   - Обновить `StoragePowerStationConfigAdmin`
   - Создать `StationUpgradeSolPaymentAdmin`

4. **Этап 4: Фронтенд**
   - Обновить функцию `buyWithSOL()` в `UpgradeModal.vue`
   - Добавить локализацию
   - Обновить отображение цены в SOL

5. **Этап 5: Тестирование**
   - Тест: Оплата через SOL без кода
   - Тест: Оплата через SOL с неверной суммой (должна быть ошибка)
   - Тест: Повторное использование платежа (должна быть ошибка)
   - Тест: Оплата через SOL для станции без `code_bypass_price_sol` (должна быть ошибка)
   - Тест: Улучшение с кодом (должно работать как раньше)
   - Тест: Улучшение без кода и без SOL (должна быть ошибка)

### 11. Название параметра

**Рекомендуемое название:** `code_bypass_price_sol`

**Альтернативы:**
- `skip_code_price_sol` - короче, но менее описательное
- `code_alternative_price_sol` - слишком длинное
- `bypass_code_sol_price` - другой порядок слов

**Выбор:** `code_bypass_price_sol` - четко показывает, что это цена для обхода требования кода, не путается с обычной ценой станции

### 12. Важные замечания

1. **Обратная совместимость:**
   - Поле `code_bypass_price_sol` должно быть опциональным (`null=True, blank=True`)
   - Если `code_bypass_price_sol` не задан, оплата через SOL для обхода кода недоступна
   - Существующая логика с кодами не должна нарушаться

2. **Приоритет:**
   - Если передан и код, и `sol_payment_signature`, приоритет у кода (для обратной совместимости)
   - Или можно сделать проверку: если есть `sol_payment_signature`, игнорировать код

3. **Логика улучшения:**
   - Оплата через SOL НЕ отменяет необходимость иметь достаточные ресурсы (energy и tBTC)
   - SOL платеж только заменяет требование кода
   - После успешной оплаты SOL пользователь все равно должен иметь достаточно energy и tBTC для улучшения

4. **UI/UX:**
   - Кнопка "Buy with SOL" должна показывать цену в SOL
   - Если `code_bypass_price_sol` не задан, кнопка должна быть скрыта или неактивна
   - После успешной оплаты SOL, код не требуется - можно сразу улучшать станцию

### 13. Примеры использования

**Сценарий 1: Улучшение с кодом (как раньше)**
1. Пользователь вводит код `3s123456`
2. Вызывает `POST /upgrade-station/` с `{"code": "3s123456"}`
3. Станция улучшается

**Сценарий 2: Улучшение с оплатой SOL**
1. Пользователь нажимает "Buy with SOL"
2. Отправляется SOL транзакция на сумму из `code_bypass_price_sol`
3. Вызывается `POST /station-upgrade-sol-payment-success/` для верификации
4. Вызывается `POST /upgrade-station/` с `{"sol_payment_signature": "..."}`
5. Станция улучшается

**Сценарий 3: Попытка подделки**
1. Пользователь пытается отправить `sol_payment_signature` без реальной транзакции
2. Бекенд проверяет транзакцию в блокчейне - не находит
3. Возвращает ошибку "Transaction not found"

**Сценарий 4: Попытка использовать чужой платеж**
1. Пользователь пытается использовать `sol_payment_signature` от другого пользователя
2. Бекенд проверяет `payment.user` - не совпадает
3. Возвращает ошибку "SOL payment not found or not verified"

## Масштабируемость: Поддержка разных кошельков для разных типов платежей

### Текущее состояние

Сейчас используется единый кошелек `8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v` для всех SOL платежей:
- ASICs
- Boosters
- Premium Stations
- Station Upgrades

Это настраивается через `settings.SOL_RECEIVER`.

### Будущее расширение: Разные кошельки для разных типов платежей

**Проблем не будет!** Система легко расширяется. Есть несколько вариантов реализации:

#### Вариант 1: Отдельные настройки для каждого типа (рекомендуется)

**В `settings.py`:**
```python
# Существующий кошелек (для обратной совместимости)
SOL_RECEIVER = os.getenv("SOL_RECEIVER", "8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v")

# Новые кошельки для разных типов платежей
SOL_RECEIVER_ASICS = os.getenv("SOL_RECEIVER_ASICS", SOL_RECEIVER)
SOL_RECEIVER_BOOSTERS = os.getenv("SOL_RECEIVER_BOOSTERS", SOL_RECEIVER)
SOL_RECEIVER_PREMIUM_STATIONS = os.getenv("SOL_RECEIVER_PREMIUM_STATIONS", SOL_RECEIVER)
SOL_RECEIVER_STATION_UPGRADES = os.getenv("SOL_RECEIVER_STATION_UPGRADES", SOL_RECEIVER)
```

**В коде верификации:**
```python
# В StationUpgradeSolPaymentSuccessView
def get_recipient_for_payment_type(payment_type: str) -> str:
    """Получить адрес получателя для типа платежа"""
    recipient_map = {
        'asic': settings.SOL_RECEIVER_ASICS,
        'booster': settings.SOL_RECEIVER_BOOSTERS,
        'premium_station': settings.SOL_RECEIVER_PREMIUM_STATIONS,
        'station_upgrade': settings.SOL_RECEIVER_STATION_UPGRADES,
    }
    return recipient_map.get(payment_type, settings.SOL_RECEIVER)

# Использование
expected_recipient = get_recipient_for_payment_type('station_upgrade')
```

**Преимущества:**
- ✅ Простота реализации
- ✅ Обратная совместимость (по умолчанию используется `SOL_RECEIVER`)
- ✅ Гибкость настройки через переменные окружения
- ✅ Легко добавить новые типы платежей

#### Вариант 2: Словарь/маппинг в настройках

**В `settings.py`:**
```python
SOL_RECEIVERS = {
    'default': os.getenv("SOL_RECEIVER", "8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v"),
    'asics': os.getenv("SOL_RECEIVER_ASICS", None),
    'boosters': os.getenv("SOL_RECEIVER_BOOSTERS", None),
    'premium_stations': os.getenv("SOL_RECEIVER_PREMIUM_STATIONS", None),
    'station_upgrades': os.getenv("SOL_RECEIVER_STATION_UPGRADES", None),
}

# Функция-хелпер
def get_sol_receiver(payment_type: str = 'default') -> str:
    """Получить адрес получателя для типа платежа"""
    receiver = SOL_RECEIVERS.get(payment_type)
    return receiver if receiver else SOL_RECEIVERS['default']
```

**Преимущества:**
- ✅ Централизованное управление
- ✅ Легко добавить новые типы
- ✅ Единая точка конфигурации

#### Вариант 3: Конфигурация в БД (для максимальной гибкости)

**Создать модель:**
```python
class SolanaPaymentConfig(models.Model):
    """Конфигурация кошельков для разных типов SOL платежей"""
    payment_type = models.CharField(
        max_length=50,
        unique=True,
        choices=[
            ('asic', 'ASIC Purchase'),
            ('booster', 'Booster Purchase'),
            ('premium_station', 'Premium Station Purchase'),
            ('station_upgrade', 'Station Upgrade'),
        ],
        verbose_name="Payment Type"
    )
    recipient_address = models.CharField(
        max_length=44,
        verbose_name="Recipient Address"
    )
    is_active = models.BooleanField(
        default=True,
        verbose_name="Is Active"
    )
    
    class Meta:
        verbose_name = "Solana Payment Config"
        verbose_name_plural = "Solana Payment Configs"
    
    def __str__(self):
        return f"{self.get_payment_type_display()}: {self.recipient_address}"
```

**Преимущества:**
- ✅ Максимальная гибкость
- ✅ Можно менять кошельки без перезапуска сервера
- ✅ Можно управлять через админку
- ⚠️ Более сложная реализация

### Рекомендации

**Для текущей реализации (Station Upgrades):**
- Использовать `settings.SOL_RECEIVER` (как сейчас)
- В коде добавить комментарий, что это можно легко изменить

**Для будущего расширения:**
- Рекомендуется **Вариант 1** (отдельные настройки)
- Легко реализуется
- Не требует изменений в БД
- Обратная совместимость гарантирована

**Пример изменения кода для поддержки разных кошельков:**

```python
# В StationUpgradeSolPaymentSuccessView
# Старый код:
expected_recipient = settings.SOL_RECEIVER

# Новый код (с поддержкой разных кошельков):
expected_recipient = getattr(
    settings, 
    'SOL_RECEIVER_STATION_UPGRADES', 
    settings.SOL_RECEIVER  # Fallback на основной кошелек
)
```

**Важно:**
- Все изменения будут только в бекенде
- Фронтенд продолжит использовать тот же адрес (или можно добавить API для получения адреса)
- Проверка получателя выполняется на бекенде - безопасность не нарушается
- Можно мигрировать постепенно, начиная с новых типов платежей

## Заключение

Система должна быть полностью безопасной и не позволять пользователям обходить проверки. Все критические проверки выполняются на бекенде, фронтенд только отправляет данные. Используется существующая инфраструктура верификации SOL платежей, что обеспечивает консистентность и безопасность.

**Архитектура легко масштабируется** - добавление разных кошельков для разных типов платежей не вызовет проблем и может быть реализовано без изменения существующей логики.

