# Инструкция по миграции премиальных станций с TON NFT на Solana

## Обзор задачи

Необходимо полностью заменить логику премиальных станций с проверки NFT в сети TON на покупку через Solana с внутренними ассетами, аналогично механизму ASICs и Boosters.

## Текущее состояние

### Старые станции (TON NFT):
- **Hydroelectric Power Plant** - при обнаружении NFT устанавливает `station_type = "Nuclear power plant"` и флаг `has_hydro_station = True` (см. `t.py:460`)
- **Orbital Power Plant** - при обнаружении NFT устанавливает `station_type = "Dyson Sphere"` (через `orbital_force_basic = False`) и флаг `has_orbital_station = True` (см. `t.py:522` и `SwitchOrbitalStationView`)

### Новые премиальные станции (Solana):
1. **Hydroelectric Power Plant** (1 SOL / Storage 1000 / Generation 250 / Engineers 25)
2. **Orbital Power Plant** (2 SOL / Storage 2320 / Generation 580 / Engineers 35)
3. **Singularity Reactor** (4 SOL / Storage 2690 / Generation 800 / Engineers 45) → соответствует Dyson sphere
4. **Proton Star** (8 SOL / Storage 5350 / Generation 1400 / Engineers 55) → соответствует Neutron star
5. **Dark Matter** (16 SOL / Storage 9450 / Generation 2430 / Engineers 64) → соответствует Antimatter

### Соответствие названий (station_type в БД):
- **Премиальная станция → station_type в БД:**
  - Hydroelectric Power Plant → `station_type = "Nuclear power plant"`
  - Orbital Power Plant → `station_type = "Thermonuclear power plant"`
  - Singularity Reactor → `station_type = "Dyson Sphere"`
  - Proton Star → `station_type = "Neutron star"`
  - Dark Matter → `station_type = "Antimatter"`

## Анализ текущей реализации

### 1. Бекенд (Django)

#### Модель UserProfile (`core/models.py`):
```python
# Текущие поля для TON NFT станций:
has_hydro_station = models.BooleanField(default=False)
has_orbital_station = models.BooleanField(default=False)
orbital_first_owner = models.BooleanField(default=False)
orbital_is_blue = models.BooleanField(default=False)
orbital_force_basic = models.BooleanField(default=False)
current_station_nft = models.CharField(max_length=255, default="", blank=True)

# Поля для сохранения предыдущего состояния:
hydro_prev_energy = models.FloatField(default=0)
hydro_prev_power = models.FloatField(default=100)
hydro_prev_station_type = models.CharField(max_length=255, default="", blank=True)
hydro_prev_storage_level = models.IntegerField(default=None, blank=True, null=True)
hydro_prev_generation_level = models.IntegerField(default=None, blank=True, null=True)
hydro_prev_engineer_level = models.IntegerField(default=None, blank=True, null=True)
```

#### Текущие endpoints:
- `switch-orbital/` - переключение между blue/yellow энергией для Orbital
- `switch-orbital-station/` - переключение между базовой станцией и Orbital NFT
- `user-timed-nfts/` - получение списка timed NFT (используется для проверки блокировки станций)

#### Логика переключения станций (`SwitchOrbitalStationView`):
- При включении премиальной станции сохраняются текущие значения в `hydro_prev_*`
- При отключении восстанавливаются значения из `hydro_prev_*`
- Обновляются: `station_type`, `storage_level`, `generation_level`, `engineer_level`, `storage_limit`, `generation_rate`, `kw_per_tap`

### 2. Фронтенд (Vue.js)

#### Текущие проверки:
- `app.user.has_hydro_station` - проверка наличия Hydro станции
- `app.user.has_orbital_station` - проверка наличия Orbital станции
- `app.timed_nfts` - массив с данными о timed NFT (используется для блокировки)

#### Компоненты:
- `StationSlider.vue` - отображение текущей станции
- `EnergizerView.vue` - основной экран с логикой станций
- `MarketView.vue` - магазин с покупкой станций
- `UpgradeModal.vue` - модалка апгрейда (проверяет наличие премиальных станций)

## План миграции

### Этап 1: Бекенд - Модели и миграции

#### 1.1. Обновление модели UserProfile

**Файл:** `edit/Backend/sBTC (edited)/core/models.py`

**Добавить новые поля:**
```python
# Флаги для каждой премиальной станции (аналогично has_hydro_station, has_orbital_station)
has_hydroelectric_power_plant_station = models.BooleanField(default=False)
has_orbital_power_plant_station = models.BooleanField(default=False)
has_singularity_reactor_station = models.BooleanField(default=False)
has_proton_star_station = models.BooleanField(default=False)
has_dark_matter_station = models.BooleanField(default=False)

# Тип активной премиальной станции и ссылка на ассет
premium_station_type = models.CharField(max_length=255, default="", blank=True)  # Тип активной премиальной станции
premium_station_asset = models.ForeignKey('UserAsset', null=True, blank=True, on_delete=models.SET_NULL, related_name='premium_station_user')

# Поля для сохранения предыдущего состояния (универсальные, заменяют hydro_prev_*)
prev_station_energy = models.FloatField(default=0)
prev_station_power = models.FloatField(default=100)
prev_station_type = models.CharField(max_length=255, default="", blank=True)
prev_station_storage_level = models.IntegerField(default=None, blank=True, null=True)
prev_station_generation_level = models.IntegerField(default=None, blank=True, null=True)
# ВАЖНО: prev_station_engineer_level НЕ используется при восстановлении - уровень инженеров остается текущим
# Поле оставлено для обратной совместимости, но не сохраняется и не восстанавливается
prev_station_engineer_level = models.IntegerField(default=None, blank=True, null=True)

# Обратная совместимость (оставить старые поля для миграции существующих пользователей)
# has_hydro_station, has_orbital_station остаются для совместимости
```

**Создать миграцию:**
```bash
python manage.py makemigrations core --name add_premium_stations_fields
python manage.py migrate
```

#### 1.3. Обновление админки Django

**Примечание:** Новые поля модели (`has_hydroelectric_power_plant_station`, `has_orbital_power_plant_station`, `has_singularity_reactor_station`, `has_proton_star_station`, `has_dark_matter_station`, `premium_station_type`, `premium_station_asset`, `prev_station_*`) автоматически появятся в админке Django при редактировании UserProfile, так же как сейчас отображаются `has_hydro_station` и `has_orbital_station`.

**Никаких дополнительных настроек в `admin.py` не требуется** - Django автоматически отобразит все поля модели в форме редактирования.

Если нужно добавить эти поля в список (`list_display`) для отображения в таблице списка пользователей, можно добавить их в `UserProfileAdmin.list_display`, но это не обязательно - поля будут доступны в форме редактирования автоматически.

#### 1.2. Создание конфигурации станций

**Файл:** `edit/Backend/sBTC (edited)/core/models.py`

**Добавить словарь с конфигурацией станций:**
```python
# Конфигурация премиальных станций (аналогично asics_data)
premium_stations_data = {
    'Hydroelectric Power Plant': {
        'price_sol': 1.0,
        'storage': 1000,
        'generation': 250,
        'engineers': 25,
        'station_type_mapping': 'Nuclear power plant',  # Соответствие обычной станции
    },
    'Orbital Power Plant': {
        'price_sol': 2.0,
        'storage': 2320,
        'generation': 580,
        'engineers': 35,
        'station_type_mapping': 'Thermonuclear power plant',
    },
    'Singularity Reactor': {
        'price_sol': 4.0,
        'storage': 2690,
        'generation': 800,
        'engineers': 45,
        'station_type_mapping': 'Dyson Sphere',
    },
    'Proton Star': {
        'price_sol': 8.0,
        'storage': 5350,
        'generation': 1400,
        'engineers': 55,
        'station_type_mapping': 'Neutron star',
    },
    'Dark Matter': {
        'price_sol': 16.0,
        'storage': 9450,
        'generation': 2430,
        'engineers': 64,
        'station_type_mapping': 'Antimatter',
    },
}
```

### Этап 2: Бекенд - API Endpoints

#### 2.1. Создание сериализатора

**Файл:** `edit/Backend/sBTC (edited)/core/serializers.py`

**Добавить:**
```python
class PremiumStationPurchaseSerializer(serializers.Serializer):
    """Сериализатор для покупки премиальной станции через Solana"""
    station_type = serializers.ChoiceField(choices=[
        ('Hydroelectric Power Plant', 'Hydroelectric Power Plant'),
        ('Orbital Power Plant', 'Orbital Power Plant'),
        ('Singularity Reactor', 'Singularity Reactor'),
        ('Proton Star', 'Proton Star'),
        ('Dark Matter', 'Dark Matter'),
    ])
    station_price = serializers.DecimalField(max_digits=20, decimal_places=9)
    transaction_signature = serializers.CharField()
```

#### 2.2. Создание View для покупки станции

**Файл:** `edit/Backend/sBTC (edited)/core/views.py`

**Добавить новый класс после `BoostPurchaseSuccessView`:**
```python
class PremiumStationPurchaseSuccessView(APIView):
    """Верификация и обработка покупки премиальной станции через Solana"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Регистрация успешной покупки премиальной станции через Solana",
        request_body=PremiumStationPurchaseSerializer,
        responses={
            200: openapi.Response(description="Покупка зарегистрирована"),
            400: "Ошибка валидации или верификации",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        action_logger.info(f"Premium station purchase request: {request.data}")
        serializer = PremiumStationPurchaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        
        try:
            signature = sanitize_signature(data["transaction_signature"])
        except (KeyError, ValueError) as e:
            action_logger.error(f"Invalid transaction signature for station purchase: {e}")
            return Response(
                {"error": "Invalid transaction signature format"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        station_type = data["station_type"]
        station_price = float(data["station_price"])
        
        # Проверка настройки сети Solana
        network_settings = SolanaNetworkSettings.objects.first()
        if not network_settings:
            network_settings = SolanaNetworkSettings.objects.create(devnet_enabled=False, mainnet_enabled=True)
        
        allowed_networks = []
        if network_settings.mainnet_enabled:
            allowed_networks.append('mainnet-beta')
        if network_settings.devnet_enabled:
            allowed_networks.append('devnet')
        
        if not allowed_networks:
            allowed_networks = ['mainnet-beta']
        
        transaction_network = None
        for candidate_network in allowed_networks:
            if is_signature_confirmed(signature, candidate_network):
                transaction_network = candidate_network
                break
        
        if not transaction_network:
            detected_network = detect_transaction_network(signature)
            if detected_network and detected_network not in allowed_networks:
                action_logger.warning(
                    f"Transaction processing for {detected_network} is disabled in admin panel. "
                    f"Transaction {signature[:16]}... rejected"
                )
                return Response(
                    {"error": f"Transaction processing for {detected_network} is currently disabled"},
                    status=status.HTTP_503_SERVICE_UNAVAILABLE
                )
            action_logger.error(f"Transaction {signature[:16]}... not found in any network")
            return Response(
                {"error": "Transaction not found in any Solana network"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Идемпотентность - проверяем, не обработана ли уже эта транзакция
        payment = SolanaPayment.objects.filter(signature=signature).first()
        if payment:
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
        
        # БЕЗОПАСНОСТЬ: Проверяем, что станция существует в конфигурации
        station_config = premium_stations_data.get(station_type)
        if not station_config:
            action_logger.error(f"Security: Invalid station type '{station_type}' from user {user_profile.user_id}")
            return Response(
                {"error": "Invalid station type"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # БЕЗОПАСНОСТЬ: Проверяем сумму транзакции в блокчейне
        expected_recipient = settings.SOL_RECEIVER
        if not verify_transaction_amount(signature, station_price, expected_recipient, transaction_network):
            action_logger.error(
                f"Security: Transaction amount mismatch for user {user_profile.user_id}. "
                f"Expected: {station_price} SOL to {expected_recipient}"
            )
            return Response(
                {"error": "Transaction amount mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверяем, что цена соответствует конфигурации
        if abs(station_price - station_config['price_sol']) > 0.001:  # Допустимая погрешность
            action_logger.error(
                f"Security: Price mismatch for station {station_type}. "
                f"Expected: {station_config['price_sol']}, got: {station_price}"
            )
            return Response(
                {"error": "Station price mismatch"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Создаем запись о платеже
        payment = SolanaPayment.objects.create(
            user=user_profile,
            signature=signature,
            station_type=station_type,
            station_price=station_price,
            network=transaction_network,
        )
        
        # Генерируем уникальный хэш для ассета (аналогично ASICs)
        asset_hash = base58.b58encode(
            hashlib.sha256(f"{user_profile.user_id}_{signature}_{time.time()}".encode()).digest()
        ).decode()
        
        # Создаем внутренний ассет пользователя (присваивается как при покупке ASICs)
        user_asset = UserAsset.objects.create(
            user=user_profile,
            asset_hash=asset_hash,
            asset_name=station_type,
            status='success',
            payment=payment,
            metadata={
                'station_type': station_type,
                'storage': station_config['storage'],
                'generation': station_config['generation'],
                'engineers': station_config['engineers'],
                'station_type_mapping': station_config['station_type_mapping'],
            },
        )
        
        # Сохраняем предыдущее состояние станции перед активацией премиальной
        with transaction.atomic():
            # Сохраняем текущее состояние в prev_* (для последующего восстановления при disable)
            prev_energy = user_profile.energy  # Сохраняем баланс энергии
            prev_power = float(user_profile.power)
            prev_station_type = user_profile.station_type
            prev_storage_level = user_profile.storage_level
            prev_generation_level = user_profile.generation_level
            # ВАЖНО: prev_engineer_level НЕ сохраняем - уровень инженеров остается при отключении станции
            
            # Логика инженеров: устанавливаем максимум (максимальный уровень = 64)
            # Если у пользователя больше инженеров чем у станции, остается текущий уровень
            # Если у станции больше инженеров, устанавливается уровень станции
            # Максимальный уровень инженеров в системе = 64
            new_engineer_level = min(
                max(user_profile.engineer_level, station_config['engineers']),
                64  # Максимальный уровень инженеров
            )
            
            # Определяем флаг для конкретной станции
            station_flags = {
                'Hydroelectric Power Plant': {'has_hydroelectric_power_plant_station': True},
                'Orbital Power Plant': {'has_orbital_power_plant_station': True},
                'Singularity Reactor': {'has_singularity_reactor_station': True},
                'Proton Star': {'has_proton_star_station': True},
                'Dark Matter': {'has_dark_matter_station': True},
            }
            
            # Обновляем профиль пользователя - устанавливаем параметры премиальной станции после покупки
            update_data = {
                premium_station_type=station_type,
                premium_station_asset=user_asset,
                
                # Сохраняем предыдущее состояние (для восстановления при disable)
                # ВАЖНО: engineer_level НЕ сохраняем, так как при отключении он остается текущим
                prev_station_energy=prev_energy,
                prev_station_power=prev_power,
                prev_station_type=prev_station_type,
                prev_station_storage_level=prev_storage_level,
                prev_station_generation_level=prev_generation_level,
                # prev_station_engineer_level НЕ сохраняем - инженеры остаются при отключении
                # Пример: было 15, купил станцию (45), улучшил до 47, отключил → остается 47
                
                # Устанавливаем параметры премиальной станции после покупки:
                station_type=station_config['station_type_mapping'],
                storage_level=3,  # Максимальный уровень для премиальных станций
                generation_level=3,
                engineer_level=new_engineer_level,  # Engineers устанавливаются/обновляются (максимум текущего и станции)
                storage=0,  # Storage сбрасывается при активации (важно!)
                storage_limit=station_config['storage'],  # Storage limit устанавливается
                generation_rate=station_config['generation'],  # Generation устанавливается
                kw_per_tap=EngineerConfig.objects.get(level=new_engineer_level).tap_power,
                
                # Обратная совместимость
                has_hydro_station=(station_type == 'Hydroelectric Power Plant'),
                has_orbital_station=(station_type in ['Orbital Power Plant', 'Singularity Reactor', 'Proton Star', 'Dark Matter']),
            }
            
            # Добавляем флаг для конкретной станции
            update_data.update(station_flags.get(station_type, {}))
            
            UserProfile.objects.filter(id=user_profile.id).update(**update_data)
            
            user_profile.refresh_from_db()
            user_profile.check_storage_generation()
        
        action_logger.info(
            f"user {user_profile.user_id} | purchased premium station {station_type} via Solana | "
            f"storage: {station_config['storage']}, generation: {station_config['generation']}, engineers: {new_engineer_level}"
        )
        
        return Response({
            "status": "ok",
            "signature": signature,
            "asset_id": user_asset.id,
            "asset_hash": asset_hash,
            "message": f"Premium station {station_type} purchased successfully",
            "storage": station_config['storage'],
            "generation": station_config['generation'],
            "engineers": new_engineer_level
        }, status=200)
```

#### 2.3. Создание View для отключения станции (аналогично disable бустеров)

**Файл:** `edit/Backend/sBTC (edited)/core/views.py`

**Добавить:**
```python
class DisablePremiumStationView(APIView):
    """Отключение премиальной станции и восстановление предыдущей (аналогично disable бустеров)"""
    
    @swagger_auto_schema(
        tags=["station"],
        operation_description="Отключение активной премиальной станции и восстановление предыдущей станции с сохраненным балансом энергии",
        responses={
            200: "Станция отключена",
            400: "Ошибка",
        },
    )
    @require_auth
    def post(self, request):
        user_profile: UserProfile = request.user_profile
        
        # Проверяем наличие любой премиальной станции
        has_premium = (
            user_profile.has_hydroelectric_power_plant_station or
            user_profile.has_orbital_power_plant_station or
            user_profile.has_singularity_reactor_station or
            user_profile.has_proton_star_station or
            user_profile.has_dark_matter_station
        )
        
        if not has_premium:
            return Response(
                {"error": "User does not have an active premium station"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Проверяем, есть ли сохраненное предыдущее состояние
        if not user_profile.prev_station_type:
            return Response(
                {"error": "No previous station state to restore"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        with transaction.atomic():
            # Восстанавливаем предыдущее состояние станции
            prev_storage_config = StoragePowerStationConfig.objects.filter(
                station_type=user_profile.prev_station_type,
                level=user_profile.prev_station_storage_level,
            ).first()
            
            prev_generation_config = GenPowerStationConfig.objects.filter(
                station_type=user_profile.prev_station_type,
                level=user_profile.prev_station_generation_level,
            ).first()
            
            if not prev_storage_config or not prev_generation_config:
                return Response(
                    {"error": "Previous station configuration not found"},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Очищаем все флаги премиальных станций
            UserProfile.objects.filter(id=user_profile.id).update(
                has_hydroelectric_power_plant_station=False,
                has_orbital_power_plant_station=False,
                has_singularity_reactor_station=False,
                has_proton_star_station=False,
                has_dark_matter_station=False,
                premium_station_type="",
                premium_station_asset=None,
                
                # Восстанавливаем предыдущее состояние станции
                # ВАЖНО: Восстанавливаем баланс энергии, который был сохранен при покупке
                energy=user_profile.prev_station_energy,
                power=user_profile.prev_station_power,
                station_type=user_profile.prev_station_type,
                storage_level=user_profile.prev_station_storage_level,
                generation_level=user_profile.prev_station_generation_level,
                # ВАЖНО: engineer_level НЕ восстанавливаем - уровень инженеров остается текущим!
                # Например: было 15, купил станцию (45), улучшил до 47, отключил → остается 47
                storage=0,  # ВАЖНО: Storage всегда равен 0 при переключении станции
                storage_limit=prev_storage_config.storage_limit,
                generation_rate=prev_generation_config.generation_rate,
                kw_per_tap=EngineerConfig.objects.get(
                    level=user_profile.engineer_level  # Используем текущий уровень инженеров
                ).tap_power,
                
                # Очищаем предыдущее состояние (так как станция отключена)
                prev_station_energy=0,
                prev_station_power=100,
                prev_station_type="",
                prev_station_storage_level=None,
                prev_station_generation_level=None,
                # prev_station_engineer_level не очищаем, так как не сохраняли
                
                # Обратная совместимость
                has_hydro_station=False,
                has_orbital_station=False,
            )
            
            user_profile.refresh_from_db()
            user_profile.check_storage_generation()
        
        action_logger.info(
            f"user {user_profile.user_id} | disabled premium station, restored {user_profile.station_type} with energy {user_profile.energy}"
        )
        
        return Response({
            "success": True,
            "message": "Premium station disabled, previous station restored",
            "station_type": user_profile.station_type,
            "energy": float(user_profile.energy)  # Возвращаем восстановленный баланс энергии
        }, status=200)
```

#### 2.4. Добавление URL маршрутов

**Файл:** `edit/Backend/sBTC (edited)/core/urls.py`

**Добавить:**
```python
from .views import PremiumStationPurchaseSuccessView, DisablePremiumStationView

urlpatterns = [
    # ... существующие маршруты ...
    path('premium-station-purchase-success/', PremiumStationPurchaseSuccessView.as_view(), name='premium_station_purchase_success'),
    path('disable-premium-station/', DisablePremiumStationView.as_view(), name='disable_premium_station'),
]
```

### Этап 3: Фронтенд - Покупка станций

#### 3.1. Обновление функции покупки в MarketView

**Файл:** `src/views/MarketView.vue`

**Найти функцию `buyGem` и добавить обработку премиальных станций:**
```javascript
const buyGem = async (gem) => {
  // Проверяем, является ли это премиальной станцией
  const premiumStations = [
    'Hydroelectric Power Plant',
    'Orbital Power Plant',
    'Singularity Reactor',
    'Proton Star',
    'Dark Matter'
  ]
  
  if (premiumStations.includes(gem.type)) {
    await buyPremiumStation(gem)
    return
  }
  
  // Существующая логика для других гемов...
}

const buyPremiumStation = async (stationData) => {
  if (isProcessing.value) return
  
  if (!app.solanaWallet.isConnected) {
    showModal('warning', t('notification.st_attention'), t('notification.unconnected'))
    return
  }
  
  const executePurchase = async () => {
    isProcessing.value = true
    try {
      const recipientAddress = '8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v'
      const price = stationData.price
      
      console.log('Покупка премиальной станции:', stationData.type, 'за', price, 'SOL')
      
      const transactionResult = await solanaWalletService.sendSolanaTransaction(
        recipientAddress,
        price,
        stationData
      )
      
      if (transactionResult.success) {
        let signature = transactionResult.signature
        if (typeof signature !== 'string') {
          signature = signature.signature || signature.toString()
        }
        
        const purchaseData = {
          station_type: stationData.type,
          station_price: price,
          transaction_signature: signature,
        }
        
        console.log('Sending purchase data to backend:', purchaseData)
        const backendResponse = await host.post('premium-station-purchase-success/', purchaseData)
        
        if (backendResponse.status === 200) {
          showModal('success', t('notification.st_success'),
            t('station.purchase_success', {
              name: stationData.type,
              signature: signature.substring(0, 8)
            }))
          
          await app.initUser()
          
          // Обновляем баланс SOL
          setTimeout(() => {
            updateSolBalanceAfterTransaction()
          }, 3000)
        } else {
          showModal('warning', t('notification.st_attention'),
            t('wallet.topup_error_server'))
        }
      } else {
        showModal('error', t('notification.st_error'),
          t('station.purchase_error', { error: transactionResult.error }))
      }
    } catch (err) {
      console.error('Ошибка при покупке станции:', err)
      showModal('error', t('notification.st_error'),
        err.message || t('notification.failed_transaction'))
    } finally {
      isProcessing.value = false
    }
  }
  
  await executePurchase()
}
```

#### 3.2. Обновление отображения станций

**Файл:** `src/components/StationSlider.vue`

**Обновить логику определения текущей станции:**
```javascript
const currBase = computed(() => {
  // Проверяем наличие премиальных станций по флагам
  if (app?.user?.has_dark_matter_station) {
    return new URL(`../assets/Dark Matter.webp`, import.meta.url).href
  }
  if (app?.user?.has_proton_star_station) {
    return new URL(`../assets/Proton Star.webp`, import.meta.url).href
  }
  if (app?.user?.has_singularity_reactor_station) {
    return new URL(`../assets/Singularity Reactor.webp`, import.meta.url).href
  }
  if (app?.user?.has_orbital_power_plant_station) {
    return new URL(`../assets/Orbital power plant.webp`, import.meta.url).href
  }
  if (app?.user?.has_hydroelectric_power_plant_station) {
    return new URL(`../assets/Hydroelectric power plant.webp`, import.meta.url).href
  }
  
  // Обратная совместимость со старыми флагами
  if (app?.user?.has_orbital_station) {
    return new URL(`../assets/Orbital power plant.webp`, import.meta.url).href
  }
  if (app?.user?.has_hydro_station) {
    return new URL(`../assets/Hydroelectric power plant.webp`, import.meta.url).href
  }
  
  return new URL(`../assets/${app?.user?.station_type}-${app?.user?.storage_level}.webp`, import.meta.url).href
})
```

#### 3.3. Обновление EnergizerView

**Файл:** `src/views/EnergizerView.vue`

**Заменить проверки `has_hydro_station` и `has_orbital_station` на проверки по флагам:**
```javascript
// Вместо:
if (app.user?.has_hydro_station) { ... }
if (app.user?.has_orbital_station) { ... }

// Использовать:
if (app.user?.has_hydroelectric_power_plant_station) { ... }
if (app.user?.has_orbital_power_plant_station) { ... }
if (app.user?.has_singularity_reactor_station) { ... }
if (app.user?.has_proton_star_station) { ... }
if (app.user?.has_dark_matter_station) { ... }

// Или универсальная проверка:
const hasPremiumStation = computed(() => {
  return app.user?.has_hydroelectric_power_plant_station ||
         app.user?.has_orbital_power_plant_station ||
         app.user?.has_singularity_reactor_station ||
         app.user?.has_proton_star_station ||
         app.user?.has_dark_matter_station
})
```

**Обновить computed для определения активной станции:**
```javascript
const activePremiumStation = computed(() => {
  if (app.user?.premium_station_type) {
    return {
      type: app.user.premium_station_type,
      storage: app.user.storage_limit,
      generation: app.user.generation_rate,
      engineers: app.user.engineer_level,
    }
  }
  return null
})
```

#### 3.4. Добавление функции отключения станции (аналогично disable бустеров)

**Файл:** `src/views/EnergizerView.vue` или `src/components/Boost.vue` (если disable будет в компоненте бустеров)

**Добавить функцию (аналогично логике disable бустеров):**
```javascript
const disablePremiumStation = async () => {
  const hasPremium = app.user?.has_hydroelectric_power_plant_station ||
                     app.user?.has_orbital_power_plant_station ||
                     app.user?.has_singularity_reactor_station ||
                     app.user?.has_proton_star_station ||
                     app.user?.has_dark_matter_station
  
  if (!hasPremium) {
    return
  }
  
  try {
    const response = await host.post('disable-premium-station/')
    if (response.status === 200) {
      showMeModal('success', t('notification.st_success'),
        t('station.disabled_success'))
      // Обновляем данные пользователя после отключения
      await app.initUser()
    } else {
      showMeModal('error', t('notification.st_error'),
        response.data?.error || t('station.disable_error'))
    }
  } catch (err) {
    console.error('Ошибка при отключении станции:', err)
    showMeModal('error', t('notification.st_error'),
      err.response?.data?.error || t('notification.failed_transaction'))
  }
}
```

**Примечание:** Функция `disablePremiumStation` должна быть доступна в UI аналогично кнопке "Disable" для бустеров. Можно добавить кнопку в компоненте станций или в модалке управления премиальными станциями.

### Этап 4: Обновление локализации

**Файл:** `src/locales/en.json` и `src/locales/ru.json`

**Добавить переводы:**
```json
{
  "station": {
    "purchase_success": "Premium station {name} successfully purchased! Transaction: {signature}...",
    "purchase_error": "Failed to purchase station: {error}",
    "disabled_success": "Premium station disabled, previous station restored",
    "disable_error": "Failed to disable premium station"
  },
  "stations": {
    "Hydroelectric Power Plant": "Hydroelectric Power Plant",
    "Orbital Power Plant": "Orbital Power Plant",
    "Singularity Reactor": "Singularity Reactor",
    "Proton Star": "Proton Star",
    "Dark Matter": "Dark Matter"
  }
}
```

### Этап 5: Удаление старой TON логики

#### 5.1. Удаление проверок NFT

**Файлы для обновления:**
- `src/views/EnergizerView.vue` - удалить проверки `timed_nfts` для станций
- `src/stores/app.js` - удалить загрузку `timed_nfts` для станций (оставить для других NFT если нужно)

#### 5.2. Удаление ссылок на TON NFT

**Файл:** `src/services/data.js`

**Обновить `powerPlantsSheet` - удалить поля `link` для премиальных станций:**
```javascript
{
  shop: true,
  name: 'Buy',
  type: 'Hydroelectric Power Plant',
  price: 1,
  // ... остальные поля
  link: '', // Удалить или оставить пустым
}
```

### Этап 6: Тестирование

#### 6.1. Тестовые сценарии

1. **Покупка станции:**
   - Проверить создание транзакции Solana
   - Проверить верификацию на бекенде
   - Проверить создание UserAsset
   - Проверить обновление параметров пользователя
   - Проверить логику инженеров (суммирование/максимум)

2. **Отключение станции:**
   - Проверить восстановление предыдущего состояния
   - Проверить обновление параметров

3. **Обратная совместимость:**
   - Проверить работу со старыми флагами `has_hydro_station` и `has_orbital_station`
   - Проверить миграцию существующих пользователей

#### 6.2. Миграция существующих пользователей

**Создать скрипт миграции:**
```python
# edit/Backend/sBTC (edited)/core/management/commands/migrate_premium_stations.py
from django.core.management.base import BaseCommand
from core.models import UserProfile, UserAsset

class Command(BaseCommand):
    help = 'Migrate existing premium station users from TON NFT to Solana assets'
    
    def handle(self, *args, **options):
        # Найти пользователей с has_hydro_station или has_orbital_station
        users = UserProfile.objects.filter(
            models.Q(has_hydro_station=True) | models.Q(has_orbital_station=True)
        )
        
        for user in users:
            # Определить тип станции и соответствующий флаг
            station_type = None
            station_flag = {}
            
            if user.has_hydro_station:
                station_type = 'Hydroelectric Power Plant'
                station_flag = {'has_hydroelectric_power_plant_station': True}
            elif user.has_orbital_station:
                station_type = 'Orbital Power Plant'
                station_flag = {'has_orbital_power_plant_station': True}
            else:
                continue
            
            # Создать виртуальный ассет для миграции
            asset_hash = f"migrated_{user.user_id}_{station_type}"
            user_asset, created = UserAsset.objects.get_or_create(
                asset_hash=asset_hash,
                defaults={
                    'user': user,
                    'asset_name': station_type,
                    'status': 'success',
                    'metadata': {
                        'station_type': station_type,
                        'migrated': True,
                    }
                }
            )
            
            # Обновить профиль
            UserProfile.objects.filter(id=user.id).update(
                premium_station_type=station_type,
                premium_station_asset=user_asset,
                **station_flag
            )
            
            self.stdout.write(
                self.style.SUCCESS(f'Migrated user {user.user_id}: {station_type}')
            )
```

## Важные замечания

1. **Логика покупки и присвоения:**
   - Станция присваивается пользователю как внутренний ассет (`UserAsset`), аналогично покупке ASICs
   - После покупки автоматически устанавливаются параметры станции:
     - **Storage**: `storage_limit` устанавливается из конфигурации станции
     - **Generation**: `generation_rate` устанавливается из конфигурации станции
     - **Engineers**: `engineer_level` обновляется по логике максимума
   - При активации `storage` всегда сбрасывается в 0

2. **Логика инженеров:**
   - При покупке станции: `engineer_level = min(max(current_engineer_level, station_engineers), 64)`
   - Максимальный уровень инженеров в системе = 64
   - Если у пользователя 12 инженеров и покупает Orbital (35), итог = 35
   - Если у пользователя 50 инженеров и покупает Hydro (25), итог = 50
   - Если у пользователя 60 инженеров и покупает Dark Matter (64), итог = 64
   - Если у пользователя 70 инженеров (невозможно, но для примера) и покупает любую станцию, итог = 64 (максимум)
   - **ВАЖНО**: При отключении станции уровень инженеров НЕ возвращается к предыдущему, а остается текущим
   - **Пример**: Было 15 → купил Singularity Reactor (45) → стало 45 → улучшил до 47 → отключил станцию → остается 47

3. **Сохранение и восстановление предыдущего состояния:**
   - При покупке премиальной станции сохраняется текущее состояние:
     - `prev_station_energy` - баланс энергии (важно для восстановления!)
     - `prev_station_power`, `prev_station_type`, `prev_station_storage_level`, `prev_station_generation_level`
     - **ВАЖНО**: `prev_station_engineer_level` НЕ сохраняется, так как уровень инженеров остается при отключении
   - При отключении (disable) восстанавливается сохраненное состояние:
     - Восстанавливается `energy` (баланс энергии, который был сохранен)
     - Восстанавливается `station_type`, `storage_level`, `generation_level`
     - **ВАЖНО**: `engineer_level` НЕ восстанавливается - остается текущий уровень инженеров
     - **ВАЖНО**: `storage` всегда устанавливается в 0 при переключении станции (эта логика уже существует)
   - **Пример логики инженеров:**
     - Было 15 инженеров → купил Singularity Reactor (45) → стало max(15, 45) = 45
     - Улучшил инженеров на 2 уровня → стало 47
     - Отключил станцию → остается 47 (НЕ возвращается к 15)

4. **Функция disable (аналогично бустерам):**
   - Пользователь может отключить премиальную станцию через кнопку "Disable" (как в бустерах)
   - При отключении станция деактивируется, восстанавливается предыдущая станция с сохраненным балансом энергии
   - Storage сбрасывается в 0 при переключении

5. **Безопасность:**
   - Все проверки суммы транзакции на бекенде
   - Проверка существования станции в конфигурации
   - Идемпотентность транзакций

6. **Обратная совместимость:**
   - Старые флаги `has_hydro_station` и `has_orbital_station` остаются для совместимости
   - Новые флаги: `has_hydroelectric_power_plant_station`, `has_orbital_power_plant_station`, `has_singularity_reactor_station`, `has_proton_star_station`, `has_dark_matter_station`
   - Поля `hydro_prev_*` переименованы в универсальные `prev_station_*`
   - Постепенная миграция существующих пользователей

## Порядок выполнения

1. Создать миграцию базы данных (Этап 1)
2. Реализовать бекенд API (Этап 2)
3. Обновить фронтенд (Этап 3)
4. Обновить локализацию (Этап 4)
5. Удалить старую логику (Этап 5)
6. Протестировать (Этап 6)
7. Выполнить миграцию существующих пользователей

## Дополнительные файлы для проверки

- `src/services/solana-simple.js` - сервис для работы с Solana транзакциями
- `src/composables/usePhantomWallet.ts` - композабл для работы с Phantom кошельком
- `edit/Backend/sBTC (edited)/core/utils.py` - утилиты для верификации транзакций

