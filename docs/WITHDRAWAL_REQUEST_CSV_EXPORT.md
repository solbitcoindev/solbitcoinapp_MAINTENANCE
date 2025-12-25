# Инструкция: CSV экспорт запросов на вывод токенов с аналитикой

## Цель
Создать функционал для выгрузки в CSV формате таблицы с запросами вывода токенов, начиная с последнего обработанного запроса (Processed = true) и включая все необработанные (Processed = false). Выгрузка должна содержать аналитическую информацию для выявления подозрительных запросов.

## Анализ кода

### Модель WithdrawalRequest
```python
class WithdrawalRequest(models.Model):
    user = models.ForeignKey(UserProfile, on_delete=models.CASCADE)
    wallet_address = models.CharField(max_length=255)
    token_amount = models.DecimalField(max_digits=20, decimal_places=8)  # Запрошенная сумма (до комиссии)
    token_contract_address = models.CharField(max_length=255)
    claimed_at = models.DateTimeField(default=timezone.now)
    processed = models.BooleanField(default=False)
    
    # Сохраненные параметры на момент запроса
    energy = models.FloatField(default=0)  # Энергия в киловаттах
    tbtc_left = models.FloatField(default=0)  # Остаток sBTC на момент запроса
    tbtc_claimed_period = models.FloatField(default=0)
    station_type = models.CharField(max_length=255, default="Boiler house")
    generation_level = models.PositiveIntegerField(default=1)
    storage_level = models.PositiveIntegerField(default=1)
    generation_rate = models.DecimalField(max_digits=36, decimal_places=16, default=5)  # Для kW
    note = models.CharField(max_length=255, default="withdraw")
    commision_percent = models.FloatField(default=0)
    is_auto = models.BooleanField(default=False)
```

### Адреса токенов
- **sBTC**: `Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4`
- **kW**: `4fFS8haXMKTWfcSWjve5dxN1TX5bM1qTaxbKREhhxLa3`

### Логика расчета комиссии

#### Для sBTC (claim):
- Комиссия рассчитывается через `user_profile.sbt_get_claim_commision()`
- Для сумм < 100: применяется правило "минус 1" токен
- Для сумм >= 100: применяется процент комиссии
- Фактическая сумма после комиссии: `real_amount = token_amount * (1 - commision_percent)` (для сумм >= 100)

#### Для kW (mint):
- Blockchain: комиссия = `base_comm * 4`, где `base_comm = user_profile.sbt_get_kw_commision()` (0.05 / 0.045 / 0.04)
- In-App: комиссия = 10% (0.10)
- Фактическая сумма: `real_amount = token_amount * (1 - commision_percent)`

### Расчет Total Mining Speed (для sBTC)
```python
total_mining_speed = (
    user_profile.total_mining_speed - user_profile.rent_total_mining_speed_minus
)
```
- `total_mining_speed` - суммарная скорость майнинга всех ASIC пользователя
- Учитываются арендованные ASIC (вычитается `rent_total_mining_speed_minus`)

### Расчет Generation Rate (для kW)
```python
generation_rate = user_profile.calc_generation_rate()
```
- Зависит от типа станции и уровня генерации
- Для премиальных станций: используется сохраненное значение
- Для обычных: берется из `GenPowerStationConfig`

### Проверка энергии для майнинга
- Для майнинга sBTC требуется энергия: `total_farm_consumption` (с учетом бустов)
- Энергия проверяется через `user_profile.kw_wallet`
- Майнинг возможен если: `kw_wallet >= total_farm_consumption * 24` (минимум на 24 часа)

## Реализация

### 1. Добавить action в WithdrawalRequestAdmin

В файле `edit/Backend/sBTC (edited)/core/admin.py` добавить метод для экспорта CSV:

```python
@admin.register(WithdrawalRequest)
class WithdrawalRequestAdmin(admin.ModelAdmin):
    # ... существующие поля ...
    actions = ["mark_as_processed", "mark_as_unprocessed", "export_to_csv"]
    
    @admin.action(description="Export withdrawal requests to CSV")
    def export_to_csv(self, request, queryset):
        import csv
        from django.http import HttpResponse
        from django.utils import timezone
        from datetime import timedelta
        
        # Определяем последний обработанный запрос
        last_processed = WithdrawalRequest.objects.filter(
            processed=True
        ).order_by('-claimed_at').first()
        
        # Если есть обработанный запрос, берем все необработанные после него
        if last_processed:
            queryset = WithdrawalRequest.objects.filter(
                processed=False,
                claimed_at__gte=last_processed.claimed_at
            ).order_by('claimed_at')
        else:
            # Если нет обработанных, берем все необработанные
            queryset = WithdrawalRequest.objects.filter(
                processed=False
            ).order_by('claimed_at')
        
        # Создаем HTTP ответ с CSV
        response = HttpResponse(content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="withdrawal_requests.csv"'
        
        writer = csv.writer(response)
        
        # Заголовки CSV
        headers = [
            'User ID',
            'Username',
            'Wallet Address',
            'Token Amount Full',
            'Token Amount After Commission',
            'Token Contract Address',
            'Claimed At',
            'Mining Speed / Generation Rate',
            'Hours Since Last Claim',
            'Could Mine/Generate Amount',
            'Had Energy For Mining',
            'Suspicion Status'
        ]
        writer.writerow(headers)
        
        # Константы адресов токенов
        SBTC_ADDRESS = "Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4"
        KW_ADDRESS = "4fFS8haXMKTWfcSWjve5dxN1TX5bM1qTaxbKREhhxLa3"
        
        for withdrawal in queryset:
            user = withdrawal.user
            
            # Получаем последний клейм для этого пользователя и токена
            last_claim = WithdrawalRequest.objects.filter(
                user=user,
                token_contract_address=withdrawal.token_contract_address,
                processed=True
            ).order_by('-claimed_at').first()
            
            # Вычисляем время с последнего клейма
            if last_claim:
                hours_since_last_claim = (withdrawal.claimed_at - last_claim.claimed_at).total_seconds() / 3600
                last_claim_date = last_claim.claimed_at
            else:
                # Если нет предыдущего клейма, используем дату регистрации пользователя
                hours_since_last_claim = (withdrawal.claimed_at - user.register_date).total_seconds() / 3600
                last_claim_date = user.register_date
            
            # Вычисляем сумму после комиссии
            if withdrawal.commision_percent > 0:
                if withdrawal.token_contract_address == SBTC_ADDRESS and withdrawal.token_amount < 100:
                    # Правило "минус 1" для малых сумм sBTC
                    token_amount_after_commission = float(withdrawal.token_amount) - 1
                else:
                    token_amount_after_commission = float(withdrawal.token_amount) * (1 - withdrawal.commision_percent)
            else:
                token_amount_after_commission = float(withdrawal.token_amount)
            
            # Аналитика в зависимости от типа токена
            if withdrawal.token_contract_address == SBTC_ADDRESS:
                # Для sBTC: используем Total Mining Speed
                # Получаем актуальное значение на момент запроса (из сохраненных данных)
                # Но для точности лучше пересчитать на момент запроса
                # Используем сохраненное значение или пересчитываем
                
                # Получаем total_mining_speed на момент запроса
                # Для этого нужно получить UserProfile на момент claimed_at
                # Упрощенно: используем текущее значение total_mining_speed
                # В реальности нужно хранить это значение в WithdrawalRequest или пересчитывать
                
                # ВАЖНО: В модели WithdrawalRequest нет поля для total_mining_speed
                # Нужно либо добавить это поле, либо пересчитывать на основе сохраненных данных
                # Для MVP используем текущее значение user.total_mining_speed
                
                total_mining_speed = (
                    user.total_mining_speed - user.rent_total_mining_speed_minus
                )
                
                # Вычисляем сколько мог добыть за период
                could_mine_amount = total_mining_speed * hours_since_last_claim
                
                # Проверяем была ли энергия для майнинга
                # На момент запроса проверяем kw_wallet и total_farm_consumption
                # Используем сохраненное значение energy из withdrawal
                # Но для точности нужно проверить было ли достаточно энергии
                
                # Получаем потребление фермы на момент запроса
                # Упрощенно: используем текущее значение
                farm_consumption = (
                    user.total_farm_consumption 
                    - user.rent_farm_consumption_minus 
                    + user.rent_farm_consumption_plus
                )
                
                # Проверяем наличие энергии (используем сохраненное значение energy)
                had_energy = withdrawal.energy >= farm_consumption * 24 if farm_consumption > 0 else False
                
                # Определяем подозрительность
                suspicion_status = "Нет подозрений"
                if could_mine_amount < float(withdrawal.token_amount):
                    suspicion_status = "Есть подозрения: недостаточно времени для добычи"
                elif not had_energy:
                    suspicion_status = "Есть подозрения: недостаточно энергии для майнинга"
                
                mining_speed_or_rate = f"{total_mining_speed:.2f} sBTC/h"
                
            elif withdrawal.token_contract_address == KW_ADDRESS:
                # Для kW: используем Generation Rate
                generation_rate = float(withdrawal.generation_rate)
                
                # Вычисляем сколько мог сгенерировать за период
                could_generate_amount = generation_rate * hours_since_last_claim
                
                # Для kW не требуется проверка энергии для генерации (энергия генерируется)
                had_energy = "N/A"
                
                # Определяем подозрительность
                suspicion_status = "Нет подозрений"
                if could_generate_amount < float(withdrawal.token_amount):
                    suspicion_status = "Есть подозрения: недостаточно времени для генерации"
                
                mining_speed_or_rate = f"{generation_rate:.2f} kW/h"
                
            else:
                mining_speed_or_rate = "N/A"
                could_mine_amount = 0
                had_energy = "N/A"
                suspicion_status = "Неизвестный токен"
            
            # Записываем строку в CSV
            writer.writerow([
                user.user_id,
                user.username,
                withdrawal.wallet_address,
                float(withdrawal.token_amount),
                token_amount_after_commission,
                withdrawal.token_contract_address,
                withdrawal.claimed_at.strftime('%Y-%m-%d %H:%M:%S'),
                mining_speed_or_rate,
                f"{hours_since_last_claim:.2f}",
                f"{could_mine_amount:.2f}" if withdrawal.token_contract_address == SBTC_ADDRESS else f"{could_generate_amount:.2f}",
                "Да" if had_energy is True else "Нет" if had_energy is False else had_energy,
                suspicion_status
            ])
        
        return response
    
    export_to_csv.short_description = "Export withdrawal requests to CSV"
```

### 2. Улучшенная версия с сохранением total_mining_speed

Для более точной аналитики рекомендуется добавить поле `total_mining_speed` в модель `WithdrawalRequest`:

```python
# В models.py в класс WithdrawalRequest добавить:
total_mining_speed = models.FloatField(default=0, null=True, blank=True)
```

И обновить создание запроса в `views.py`:

```python
# В функции common_withdrawal, при создании WithdrawalRequest:
withdrawal_request = WithdrawalRequest.objects.create(
    # ... существующие поля ...
    total_mining_speed=(
        user_profile.total_mining_speed - user_profile.rent_total_mining_speed_minus
    ) if token_contract_address == SBTC_ADDRESS else None,
)
```

### 3. Формула для анализа подозрительности

#### Для sBTC:
```
could_mine = total_mining_speed * hours_since_last_claim
suspicious = (could_mine < requested_amount) OR (not had_energy_for_mining)
```

#### Для kW:
```
could_generate = generation_rate * hours_since_last_claim
suspicious = (could_generate < requested_amount)
```

### 4. Проверка энергии для майнинга sBTC

```python
# На момент запроса
farm_consumption = (
    user.total_farm_consumption 
    - user.rent_farm_consumption_minus 
    + user.rent_farm_consumption_plus
)

# Учитываем бусты (Magnit, Powerbank)
if user.is_powerbank_active:
    farm_consumption -= user.powerbank_max_consume

# Проверка наличия энергии
had_energy = user.kw_wallet >= farm_consumption * 24  # Минимум на 24 часа
```

## Миграция базы данных

Если добавляется поле `total_mining_speed`:

```bash
python manage.py makemigrations
python manage.py migrate
```

## Тестирование

1. Создать несколько тестовых запросов на вывод
2. Отметить один как обработанный (Processed = True)
3. Создать новые необработанные запросы
4. Выполнить экспорт через админку
5. Проверить корректность данных в CSV

## Примечания

1. **Точность данных**: Для максимальной точности рекомендуется сохранять `total_mining_speed` и `total_farm_consumption` на момент создания запроса.

2. **Производительность**: При большом количестве запросов может потребоваться оптимизация запросов (select_related, prefetch_related).

3. **Часовой пояс**: Убедиться, что все даты корректно обрабатываются с учетом часового пояса.

4. **Кодировка**: CSV файл использует UTF-8 для корректного отображения русских символов.

## Пример использования

1. В админке Django перейти в раздел "Withdrawal Requests"
2. Выбрать нужные запросы (или не выбирать ничего для экспорта всех необработанных)
3. В выпадающем списке "Action" выбрать "Export withdrawal requests to CSV"
4. Нажать "Go"
5. Файл CSV будет скачан автоматически

