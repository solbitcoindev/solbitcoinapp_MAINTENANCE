# Архитектура улучшения электростанций для Solana

## Обзор

Документ описывает новую архитектуру системы улучшения электростанций после миграции с TON на Solana, где все активы хранятся внутри приложения, а не на блокчейне.

## Текущая логика (TON - устаревшая)

### Процесс улучшения станций 1-4 уровня:
1. Пользователь прокачивает **Geothermal Power Plant** (уровень 4) до `storage_level = 3` и `generation_level = 3`
2. При достижении максимальных уровней появляется возможность создать **NFT электростанции 5 уровня** (Nuclear Power Plant)
3. После создания NFT:
   - Запускается стройка
   - В админку уходит запрос на mint (`MintRequest`)
   - После обработки происходит:
     - Отправка NFT пользователю на кошелек TON
     - Сохранение адреса NFT в `StationNFTOwner`
     - Сохранение в `profile.current_mint`

### Процесс крафта станций 6+ уровня:
1. При наличии **5-й электростанции** и прокачке её до `storage = 3` и `generation = 3`
2. Пользователь может скрафтить **6-ю электростанцию** (Thermonuclear Power Plant)
3. Во время крафта:
   - Система проверяет наличие **2 NFT электростанций 5 уровня** (Nuclear Power Plant)
   - Пользователь подписывает транзакцию отправки NFT
   - При успехе разрешается улучшение

## Новая модель (Solana)

### Ключевые изменения:
- ❌ NFT и ончейн-механика **больше не используются**
- ✅ **UserAsset** используется только для **приобретенных активов** (ASICs, Boosters, Premium Power Plants)
- ✅ **UserStation** - отдельная модель для **станций**, полученных через улучшение или P2P-покупку
- ✅ Логика списания активов уже реализована и **её менять не нужно**

## Новая архитектура

### 1. Структура данных

#### 1.1. Разделение моделей

**UserAsset** (существующая модель):
- Используется **только** для приобретенных активов через Solana платежи
- ASICs, Boosters, Premium Power Plants
- Связана с `SolanaPayment` через поле `payment`

**UserStation** (новая модель):
- Используется **только** для станций, полученных через улучшение или P2P-покупку
- Станции 5+ уровня (Nuclear, Thermonuclear, Dyson Sphere и т.д.)
- Не связана с платежами напрямую

#### 1.2. Модель UserStation (новая)

```python
class UserStation(models.Model):
    """Станция пользователя, полученная через улучшение или P2P-покупку"""
    
    SOURCE_CHOICES = [
        ('upgrade', 'Upgrade'),           # Получена через улучшение
        ('craft', 'Craft'),                # Получена через крафт (6+ уровень)
        ('p2p_purchase', 'P2P Purchase'),  # Куплена на P2P-маркете
        ('admin', 'Admin'),                # Добавлена администратором
    ]
    
    STATUS_CHOICES = [
        ('building', 'Building'),          # В процессе стройки
        ('ready', 'Ready'),                # Готова к активации
        ('active', 'Active'),              # Активна (используется)
        ('inactive', 'Inactive'),          # Неактивна (в инвентаре)
    ]
    
    user = models.ForeignKey(
        UserProfile, 
        on_delete=models.CASCADE, 
        related_name='user_stations'
    )
    
    # Основная информация о станции
    station_type = models.CharField(max_length=255)  # Тип станции (Nuclear power plant и т.д.)
    station_hash = models.CharField(max_length=128, unique=True)  # Уникальный хеш станции
    
    # Уровни станции (на момент создания)
    storage_level = models.IntegerField(default=3)  # Максимальный уровень storage при создании
    generation_level = models.IntegerField(default=3)  # Максимальный уровень generation при создании
    engineer_level = models.IntegerField(default=0)  # Уровень инженера при создании
    
    # Источник получения станции
    source = models.CharField(max_length=32, choices=SOURCE_CHOICES, default='upgrade')
    
    # Статус станции
    status = models.CharField(max_length=32, choices=STATUS_CHOICES, default='building')
    
    # Информация о создании/получении
    created_at = models.DateTimeField(auto_now_add=True)
    building_until = models.DateTimeField(null=True, blank=True)  # Когда закончится стройка
    
    # Информация о крафте (для станций 6+ уровня)
    crafted_from_stations = models.ManyToManyField(
        'self',
        symmetrical=False,
        related_name='crafted_into_stations',
        blank=True,
        help_text="Станции, использованные для крафта этой станции"
    )
    upgraded_from_station_type = models.CharField(
        max_length=255, 
        blank=True,
        help_text="Тип станции, из которой была улучшена (для уровня 5)"
    )
    
    # Информация о P2P-покупке
    purchased_from_user = models.ForeignKey(
        UserProfile,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='sold_stations',
        help_text="Пользователь, у которого была куплена станция"
    )
    purchase_price_sol = models.DecimalField(
        max_digits=20, 
        decimal_places=9, 
        null=True, 
        blank=True,
        help_text="Цена покупки в SOL (для P2P)"
    )
    
    # Дополнительные метаданные
    metadata = models.JSONField(
        null=True, 
        blank=True,
        help_text="Дополнительные метаданные станции"
    )
    
    class Meta:
        verbose_name = "User Station"
        verbose_name_plural = "User Stations"
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', 'station_type']),
            models.Index(fields=['user', 'status']),
            models.Index(fields=['status', 'building_until']),
        ]
    
    def __str__(self):
        return f"{self.station_type} ({self.user.user_id}) - {self.get_status_display()}"
    
    def is_building(self):
        """Проверяет, находится ли станция в процессе стройки"""
        if self.status != 'building':
            return False
        if self.building_until and self.building_until > timezone.now():
            return True
        return False
    
    def can_be_activated(self):
        """Проверяет, можно ли активировать станцию"""
        return self.status == 'ready' or (self.status == 'building' and not self.is_building())
    
    def can_be_sold(self):
        """Проверяет, можно ли продать станцию"""
        return self.status != 'active'  # Нельзя продать активную станцию
```

#### 1.3. Расширение UserProfile (новые поля)

```python
class UserProfile(models.Model):
    # Существующие поля для активной станции
    station_type = models.CharField(max_length=255)  # Текущая активная станция
    storage_level = models.IntegerField(default=1)
    generation_level = models.IntegerField(default=1)
    engineer_level = models.IntegerField(default=0)
    
    # Новое поле: активная станция из улучшения (5+ уровень)
    active_upgraded_station = models.ForeignKey(
        'UserStation', 
        null=True, 
        blank=True, 
        on_delete=models.SET_NULL,
        related_name='active_station_user',
        help_text="Активная станция, полученная через улучшение (5+ уровень)"
    )
    
    # Сохраненное состояние до активации улучшенной станции
    prev_station_energy = models.FloatField(default=0)
    prev_station_power = models.FloatField(default=100)
    prev_station_type = models.CharField(max_length=255, default="", blank=True)
    prev_station_storage_level = models.IntegerField(default=None, blank=True, null=True)
    prev_station_generation_level = models.IntegerField(default=None, blank=True, null=True)
    prev_station_engineer_level = models.IntegerField(default=None, blank=True, null=True)
    prev_station_building_until = models.DateTimeField(null=True, blank=True)
```

**Логика работы:**
- Для станций 1-4 уровня: используется `station_type`, `storage_level`, `generation_level` напрямую
- Для станций 5+ уровня: используется `active_upgraded_station`, который ссылается на `UserStation`
- При деактивации станции 5+ уровня: восстанавливаются `prev_station_*` поля

### 2. Иерархия станций

```python
STATION_LEVELS = [
    "Boiler house",                    # Уровень 1
    "Coal power plant",                 # Уровень 2
    "Thermal power plant",              # Уровень 3
    "Geothermal power plant",           # Уровень 4
    "Nuclear power plant",             # Уровень 5 - создается через улучшение
    "Thermonuclear power plant",        # Уровень 6 - требует 2 × Nuclear
    "Dyson Sphere",                     # Уровень 7 - требует 2 × Thermonuclear
    "Neutron star",                     # Уровень 8 - требует 2 × Dyson Sphere
    "Antimatter",                       # Уровень 9 - требует 2 × Neutron Star
    "Galactic core",                    # Уровень 10 - требует 2 × Antimatter
]
```

### 3. Правила улучшения

#### 3.1. Улучшение до 5-й станции (Nuclear Power Plant)

**Условия:**
- Текущая станция: **Geothermal Power Plant** (уровень 4)
- `storage_level = 3` и `generation_level = 3`
- Достаточно ресурсов (energy и tBTC) для улучшения

**Процесс:**
1. Проверка условий улучшения
2. Списание ресурсов (energy, tBTC)
3. Создание `UserStation` с типом "Nuclear power plant"
4. Запуск стройки (`building_until`)
5. После окончания стройки:
   - Станция переходит в статус `ready` (не активируется автоматически)
   - Пользователь может активировать её вручную или она активируется автоматически

**Код создания станции:**
```python
def create_user_station(user_profile, station_type, source="upgrade", upgraded_from=None):
    """Создает UserStation для станции"""
    import hashlib
    import base58
    import time
    
    # Генерируем уникальный хеш станции
    station_hash = base58.b58encode(
        hashlib.sha256(
            f"{user_profile.user_id}_{station_type}_{time.time()}_{source}".encode()
        ).digest()
    ).decode()
    
    # Получаем конфигурацию станции
    config_storage = StoragePowerStationConfig.objects.get(
        station_type=station_type, level=1
    )
    
    # Вычисляем время стройки
    building_duration = config_storage.get_duration() * user_profile.sbt_get_building_reduction()
    building_until = timezone.now() + building_duration
    
    user_station = UserStation.objects.create(
        user=user_profile,
        station_type=station_type,
        station_hash=station_hash,
        storage_level=3,  # Максимальный уровень для новой станции
        generation_level=3,
        engineer_level=0,  # Начальный уровень инженера
        source=source,
        status='building',
        building_until=building_until,
        upgraded_from_station_type=upgraded_from or user_profile.station_type,
        metadata={
            "created_at_upgrade": timezone.now().isoformat(),
            "original_station_type": user_profile.station_type,
        }
    )
    
    return user_station
```

#### 3.2. Улучшение станций 6+ уровня

**Условия для улучшения:**
- Текущая станция: уровень 5-9 (в зависимости от целевой станции)
- `storage_level = 3` и `generation_level = 3` (например, станция 5.3.3)
- Наличие **2 станций предыдущего уровня** в активах пользователя
- Достаточно ресурсов (energy и tBTC)
- **Ввод кода** для подтверждения улучшения (обязательно перед списанием)

**Правила крафта:**
- **Thermonuclear Power Plant** (6) → требуется 2 × Nuclear Power Plant (5)
- **Dyson Sphere** (7) → требуется 2 × Thermonuclear Power Plant (6)
- **Neutron Star** (8) → требуется 2 × Dyson Sphere (7)
- **Antimatter** (9) → требуется 2 × Neutron Star (8)
- **Galactic Core** (10) → требуется 2 × Antimatter (9)

**Процесс крафта (последовательность действий):**

1. **Пользователь доходит до станции 5.3.3** (Nuclear Power Plant с storage_level=3 и generation_level=3)
2. **Получает возможность сделать крафт** станции 6.1.1 (Thermonuclear Power Plant)
3. **При нажатии на кнопку "Крафт":**
   - Открывается меню крафта
   - Показывается информация о выполнении условий
   - Подтягиваются **2 станции из БД** (если есть) в поля справа
   - Отображается информация о требуемых ресурсах (kW, sBTC)
4. **Пользователь вводит код** для подтверждения улучшения
5. **После успешной валидации кода:**
   - Проверка наличия 2 станций нужного типа в `UserStation`
   - Проверка условий улучшения (storage_level, generation_level, ресурсы)
   - **Списание ресурсов** (energy и tBTC)
   - **Удаление 2 использованных станций** из `UserStation` (станции **сжигаются**, полностью удаляются из БД)
   - Создание новой `UserStation` с типом целевой станции
   - Связывание новой станции с удаленными через `crafted_from_stations` (для истории)
   - Запуск стройки
6. После окончания стройки станция доступна для активации

**Важно:** 
- Код требуется **ДО** списания ресурсов и станций
- При крафте станции 6+ уровня (например, Dyson Sphere из 2×Thermonuclear Power Plant) использованные станции **полностью удаляются** из базы данных. Это аналогично "сжиганию" NFT в блокчейне - станции больше не существуют в системе.

**Код проверки и крафта:**
```python
def can_craft_station(user_profile, target_station_type):
    """Проверяет возможность крафта станции"""
    # Получаем требуемый тип станции для крафта
    required_station_type = get_previous_station_type(target_station_type)
    if not required_station_type:
        return False, "Invalid target station type"
    
    # Проверяем наличие 2 станций нужного типа
    available_stations = UserStation.objects.filter(
        user=user_profile,
        station_type=required_station_type,
        status__in=['ready', 'inactive']  # Только готовые или неактивные станции
    ).exclude(
        id=user_profile.active_upgraded_station_id  # Исключаем активную станцию
    )
    
    if available_stations.count() < 2:
        return False, f"Need 2 {required_station_type} stations"
    
    # Проверяем условия улучшения текущей станции
    if user_profile.storage_level != 3 or user_profile.generation_level != 3:
        return False, "Station must be at max storage and generation levels"
    
    # Проверяем ресурсы
    config_storage = StoragePowerStationConfig.objects.get(
        station_type=target_station_type, level=1
    )
    if user_profile.energy < config_storage.price_kw or \
       user_profile.tbtc_wallet < config_storage.price_tbtc:
        return False, "Not enough resources"
    
    return True, None

def get_craft_info(user_profile, target_station_type):
    """Возвращает информацию о крафте для отображения в UI"""
    required_station_type = get_previous_station_type(target_station_type)
    if not required_station_type:
        return None
    
    # Получаем доступные станции для крафта
    available_stations = UserStation.objects.filter(
        user=user_profile,
        station_type=required_station_type,
        status__in=['ready', 'inactive']
    ).exclude(
        id=user_profile.active_upgraded_station_id
    )[:2]
    
    # Получаем конфигурацию целевой станции
    config_storage = StoragePowerStationConfig.objects.get(
        station_type=target_station_type, level=1
    )
    
    return {
        "target_station_type": target_station_type,
        "required_station_type": required_station_type,
        "available_stations": [
            {
                "id": s.id,
                "station_type": s.station_type,
                "status": s.status,
                "created_at": s.created_at.isoformat(),
            }
            for s in available_stations
        ],
        "required_count": 2,
        "has_enough_stations": available_stations.count() >= 2,
        "price_kw": float(config_storage.price_kw),
        "price_tbtc": float(config_storage.price_tbtc),
        "building_duration": config_storage.get_duration().total_seconds(),
        "can_craft": can_craft_station(user_profile, target_station_type)[0],
    }

def validate_craft_code(user_profile, target_station_type, code):
    """Валидирует код перед крафтом (ДО списания ресурсов)"""
    from core.models import StationUpgradeCode, STATION_CODE_REGEX
    
    # Нормализуем код
    code_normalized = StationUpgradeCode.normalize_code(code)
    if not STATION_CODE_REGEX.match(code_normalized):
        return False, "Invalid code format"
    
    # Проверяем соответствие кода целевой станции
    expected_station_type = StationUpgradeCode.station_type_from_code(code_normalized)
    if not expected_station_type or expected_station_type != target_station_type:
        return False, "Code does not match target station type"
    
    # Проверяем код в БД
    try:
        upgrade_code = StationUpgradeCode.objects.select_for_update().get(
            code=code_normalized,
            status='active',
        )
    except StationUpgradeCode.DoesNotExist:
        return False, "Invalid or expired code"
    
    if upgrade_code.station_type and upgrade_code.station_type != target_station_type:
        return False, "Code does not match target station type"
    
    if not upgrade_code.is_valid():
        upgrade_code.status = 'expired'
        upgrade_code.save(update_fields=['status'])
        return False, "Code has expired"
    
    if upgrade_code.used_by:
        return False, "Code already used"
    
    return True, upgrade_code

def craft_station(user_profile, target_station_type, code=None, sol_payment_signature=None):
    """Крафтит новую станцию из 2 станций предыдущего уровня"""
    # ВАЖНО: Код проверяется ПЕРВЫМ, ДО всех операций со списанием
    
    # Проверка кода (обязательно перед списанием)
    upgrade_code = None
    if code:
        is_valid, result = validate_craft_code(user_profile, target_station_type, code)
        if not is_valid:
            return False, result
        upgrade_code = result
    elif sol_payment_signature:
        # Альтернатива коду - SOL платеж (логика аналогична upgrade_station)
        # ... проверка SOL платежа ...
        pass
    else:
        return False, "Code or SOL payment required for crafting"
    
    # Проверяем возможность крафта
    can_craft, error = can_craft_station(user_profile, target_station_type)
    if not can_craft:
        return False, error
    
    required_station_type = get_previous_station_type(target_station_type)
    
    # Получаем 2 станции для крафта
    stations_to_use = UserStation.objects.filter(
        user=user_profile,
        station_type=required_station_type,
        status__in=['ready', 'inactive']
    ).exclude(
        id=user_profile.active_upgraded_station_id
    )[:2]
    
    if stations_to_use.count() < 2:
        return False, "Not enough stations for crafting"
    
    # Получаем конфигурацию
    config_storage = StoragePowerStationConfig.objects.get(
        station_type=target_station_type, level=1
    )
    
    # Вычисляем время стройки
    building_duration = config_storage.get_duration() * user_profile.sbt_get_building_reduction()
    building_until = timezone.now() + building_duration
    
    with transaction.atomic():
        # Помечаем код как использованный (если использовался код)
        if upgrade_code:
            upgrade_code.status = 'used'
            upgrade_code.used_by = user_profile
            upgrade_code.used_at = timezone.now()
            upgrade_code.save(update_fields=['status', 'used_by', 'used_at'])
        
        # Списание ресурсов (только после успешной валидации кода)
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            energy=F("energy") - config_storage.price_kw,
            tbtc_wallet=F("tbtc_wallet") - config_storage.price_tbtc,
            building_until=building_until,
        )
        
        # Создаем новую станцию
        new_station = create_user_station(
            user_profile, 
            target_station_type, 
            source="craft"
        )
        
        # Связываем использованные станции с новой через ManyToMany (для истории)
        # ВАЖНО: Делаем это ДО удаления, иначе связь не сохранится
        new_station.crafted_from_stations.set(stations_to_use)
        
        # Удаляем использованные станции (СЖИГАЕМ их - полностью удаляем из БД)
        # Это аналогично burn NFT в блокчейне - станции больше не существуют
        stations_to_use.delete()
        
        # Обновляем статистику
        GlobalSpendStats.objects.update(
            energy_spent_build=F("energy_spent_build") + config_storage.price_kw,
            energy_spent_upgrade=F("energy_spent_upgrade") + config_storage.price_kw,
            tbtc_spent_build=F("tbtc_spent_build") + config_storage.price_tbtc,
            tbtc_spent_upgrade=F("tbtc_spent_upgrade") + config_storage.price_tbtc
        )
    
    return True, new_station
```

### 4. Активация станций 5+ уровня

#### 4.1. Автоматическая активация (рекомендуется)

После окончания стройки станция автоматически активируется:

```python
def activate_station_after_building(user_profile, user_station):
    """Активирует станцию после окончания стройки"""
    with transaction.atomic():
        # Проверяем, что станция готова к активации
        if not user_station.can_be_activated():
            return False, "Station is not ready for activation"
        
        # Сохраняем текущее состояние
        if user_profile.active_upgraded_station:
            # Уже есть активная станция 5+ уровня - сохраняем её параметры
            prev_energy = user_profile.energy
            prev_power = user_profile.power
            prev_station_type = user_profile.station_type
            prev_storage_level = user_profile.storage_level
            prev_generation_level = user_profile.generation_level
            prev_engineer_level = user_profile.engineer_level
        else:
            # Первая станция 5+ уровня - сохраняем параметры обычной станции
            prev_energy = user_profile.energy
            prev_power = user_profile.power
            prev_station_type = user_profile.station_type
            prev_storage_level = user_profile.storage_level
            prev_generation_level = user_profile.generation_level
            prev_engineer_level = user_profile.engineer_level
        
        # Получаем конфигурацию новой станции
        station_type = user_station.station_type
        config_storage = StoragePowerStationConfig.objects.get(
            station_type=station_type, level=1
        )
        config_gen = GenPowerStationConfig.objects.get(
            station_type=station_type, level=1
        )
        
        # Активируем станцию
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            active_upgraded_station=user_station,
            station_type=station_type,
            storage_level=1,  # Начальный уровень после улучшения
            generation_level=1,
            engineer_level=0,
            energy=0,
            storage=0,
            storage_limit=config_storage.storage_limit,
            generation_rate=config_gen.generation_rate,
            building_until=None,
            # Сохраняем предыдущее состояние только если это первая станция 5+
            **({
                "prev_station_energy": prev_energy,
                "prev_station_power": prev_power,
                "prev_station_type": prev_station_type,
                "prev_station_storage_level": prev_storage_level,
                "prev_station_generation_level": prev_generation_level,
                "prev_station_engineer_level": prev_engineer_level,
            } if not user_profile.active_upgraded_station else {})
        )
        
        # Обновляем статус станции
        user_station.status = 'active'
        user_station.building_until = None
        user_station.save(update_fields=['status', 'building_until'])
    
    return True, None
```

#### 4.2. Ручная активация

Пользователь может активировать станцию вручную из списка доступных станций (аналогично Premium Power Plants):

```python
class ActivateUpgradedStationView(APIView):
    """Активация станции из улучшения"""
    
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        station_id = request.data.get("station_id")
        
        try:
            user_station = UserStation.objects.get(
                id=station_id,
                user=user_profile
            )
        except UserStation.DoesNotExist:
            return Response({"error": "Station not found"}, status=400)
        
        # Активируем станцию
        success, error = activate_station_after_building(user_profile, user_station)
        if not success:
            return Response({"error": error}, status=400)
        
        return Response({"status": "Station activated"}, status=200)
```

### 5. Деактивация станций 5+ уровня

При деактивации станции восстанавливается предыдущее состояние:

```python
class DeactivateUpgradedStationView(APIView):
    """Деактивация станции 5+ уровня и восстановление предыдущей станции"""
    
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        
        if not user_profile.active_upgraded_station:
            return Response({"error": "No active upgraded station"}, status=400)
        
        if not user_profile.prev_station_type:
            return Response({"error": "No previous station to restore"}, status=400)
        
        with transaction.atomic():
            # Восстанавливаем предыдущее состояние
            prev_storage_config = StoragePowerStationConfig.objects.filter(
                station_type=user_profile.prev_station_type,
                level=user_profile.prev_station_storage_level,
            ).first()
            prev_generation_config = GenPowerStationConfig.objects.filter(
                station_type=user_profile.prev_station_type,
                level=user_profile.prev_station_generation_level,
            ).first()
            
            # Меняем статус активной станции на inactive
            active_station = user_profile.active_upgraded_station
            active_station.status = 'inactive'
            active_station.save(update_fields=['status'])
            
            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                active_upgraded_station=None,
                energy=user_profile.prev_station_energy,
                power=user_profile.prev_station_power,
                station_type=user_profile.prev_station_type,
                storage_level=user_profile.prev_station_storage_level,
                generation_level=user_profile.prev_station_generation_level,
                engineer_level=user_profile.prev_station_engineer_level,
                building_until=user_profile.prev_station_building_until,
                storage=0,
                storage_limit=prev_storage_config.storage_limit,
                generation_rate=prev_generation_config.generation_rate,
                # Очищаем сохраненное состояние
                prev_station_energy=0,
                prev_station_power=100,
                prev_station_type="",
                prev_station_storage_level=None,
                prev_station_generation_level=None,
                prev_station_engineer_level=None,
                prev_station_building_until=None,
            )
        
        return Response({"status": "Station deactivated"}, status=200)
```

### 6. Интеграция с P2P-маркетом

Станции, полученные через улучшение, должны быть совместимы с P2P-маркетом:

**Важно:** При покупке станции на P2P-маркете **владелец станции меняется в БД**. Поле `user` в модели `UserStation` обновляется на нового владельца. Станция физически передается от продавца к покупателю.

#### 6.1. Продажа станции на маркете

```python
def list_station_for_sale(user_profile, station_id, price_sol):
    """Выставляет станцию на продажу"""
    try:
        user_station = UserStation.objects.get(
            id=station_id,
            user=user_profile
        )
    except UserStation.DoesNotExist:
        return False, "Station not found"
    
    # Проверяем, что станция не активна
    if user_profile.active_upgraded_station_id == station_id:
        return False, "Cannot sell active station"
    
    if not user_station.can_be_sold():
        return False, "Station cannot be sold"
    
    # Создаем запись на маркете
    # (логика маркета должна быть реализована отдельно)
    market_listing = MarketListing.objects.create(
        seller=user_profile,
        station=user_station,  # Используем station вместо asset
        price_sol=price_sol,
        listing_type='station',
        status='active'
    )
    
    return True, market_listing
```

#### 6.2. Покупка станции с маркета

```python
def purchase_station_from_market(user_profile, listing_id):
    """Покупает станцию с маркета"""
    try:
        listing = MarketListing.objects.get(
            id=listing_id,
            status='active',
            listing_type='station'
        )
    except MarketListing.DoesNotExist:
        return False, "Listing not found"
    
    if listing.seller == user_profile:
        return False, "Cannot buy your own listing"
    
    # Проверяем оплату (логика верификации SOL транзакции)
    # ...
    
    with transaction.atomic():
        # Передаем станцию новому владельцу
        user_station = listing.station
        old_owner = user_station.user
        
        # ВАЖНО: Меняем владельца станции в БД
        # Поле `user` в UserStation обновляется на нового владельца
        user_station.user = user_profile
        user_station.source = 'p2p_purchase'
        user_station.purchased_from_user = old_owner
        user_station.purchase_price_sol = listing.price_sol
        user_station.status = 'inactive'  # Станция становится неактивной после покупки
        user_station.save(update_fields=[
            'user', 'source', 'purchased_from_user', 
            'purchase_price_sol', 'status'
        ])
        
        # Логируем передачу владения
        action_logger.info(
            f"Station {user_station.id} ({user_station.station_type}) "
            f"transferred from user {old_owner.user_id} to user {user_profile.user_id} "
            f"for {listing.price_sol} SOL"
        )
        
        # Закрываем листинг
        listing.status = 'sold'
        listing.buyer = user_profile
        listing.sold_at = timezone.now()
        listing.save()
    
    return True, user_station
```

### 7. API Endpoints

#### 7.1. Улучшение станции до 5 уровня

```
POST /api/upgrade-station-to-5/
```

**Request:**
```json
{
  "code": "5s123456",  // ОБЯЗАТЕЛЬНО, если требуется код (проверяется ДО списания)
  "sol_payment_signature": "..."  // Альтернатива коду
}
```

**Примечание:** Для улучшения до 5 уровня код может не требоваться (зависит от конфигурации `requires_code` в `StoragePowerStationConfig`). Для станций 6+ уровня код **всегда обязателен**.

**Response:**
```json
{
  "status": "success",
  "message": "Station upgrade started",
  "building_until": "2024-01-01T12:00:00Z",
  "station_id": 123
}
```

#### 7.2. Получение информации о крафте (перед крафтом)

```
GET /api/craft-station-info/?target_station_type=Thermonuclear power plant
```

**Response:**
```json
{
  "target_station_type": "Thermonuclear power plant",
  "required_station_type": "Nuclear power plant",
  "available_stations": [
    {
      "id": 123,
      "station_type": "Nuclear power plant",
      "status": "ready",
      "created_at": "2024-01-01T10:00:00Z"
    },
    {
      "id": 125,
      "station_type": "Nuclear power plant",
      "status": "inactive",
      "created_at": "2024-01-01T11:00:00Z"
    }
  ],
  "required_count": 2,
  "has_enough_stations": true,
  "price_kw": 1000.0,
  "price_tbtc": 50.0,
  "building_duration": 3600,
  "can_craft": true,
  "requirements_met": {
    "storage_level": true,
    "generation_level": true,
    "has_stations": true,
    "has_resources": true
  }
}
```

#### 7.3. Валидация кода перед крафтом

```
POST /api/validate-craft-code/
```

**Request:**
```json
{
  "target_station_type": "Thermonuclear power plant",
  "code": "6s123456"
}
```

**Response:**
```json
{
  "valid": true,
  "message": "Code is valid"
}
```

или

```json
{
  "valid": false,
  "error": "Invalid or expired code"
}
```

#### 7.4. Крафт станции 6+ уровня

```
POST /api/craft-station/
```

**Request:**
```json
{
  "target_station_type": "Thermonuclear power plant",
  "code": "6s123456",  // ОБЯЗАТЕЛЬНО перед списанием
  "sol_payment_signature": "..."  // Альтернатива коду
}
```

**Response:**
```json
{
  "status": "success",
  "message": "Station crafting started",
  "building_until": "2024-01-01T12:00:00Z",
  "station_id": 124,
  "used_stations": [123, 125]
}
```

#### 7.5. Получение списка доступных станций

```
GET /api/user-stations/
```

**Response:**
```json
{
  "stations": [
    {
      "id": 123,
      "station_type": "Nuclear power plant",
      "storage_level": 3,
      "generation_level": 3,
      "engineer_level": 0,
      "source": "upgrade",
      "status": "ready",
      "is_active": false,
      "can_activate": true,
      "created_at": "2024-01-01T10:00:00Z",
      "building_until": null
    }
  ],
  "active_station": {
    "id": 122,
    "station_type": "Geothermal power plant",
    "storage_level": 3,
    "generation_level": 3,
    "is_upgraded": false
  }
}
```

#### 7.6. Активация станции

```
POST /api/activate-station/
```

**Request:**
```json
{
  "station_id": 123
}
```

#### 7.7. Деактивация станции

```
POST /api/deactivate-station/
```

### 8. Примеры View классов для API

#### 8.1. Получение информации о крафте

```python
class CraftStationInfoView(APIView):
    """Получение информации о крафте станции перед началом процесса"""
    
    @require_auth
    def get(self, request):
        user_profile = request.user_profile
        target_station_type = request.query_params.get('target_station_type')
        
        if not target_station_type:
            return Response(
                {"error": "target_station_type is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        craft_info = get_craft_info(user_profile, target_station_type)
        if not craft_info:
            return Response(
                {"error": "Invalid target station type"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        return Response(craft_info, status=status.HTTP_200_OK)
```

#### 8.2. Валидация кода перед крафтом

```python
class ValidateCraftCodeView(APIView):
    """Валидация кода перед крафтом (без списания ресурсов)"""
    
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        target_station_type = request.data.get('target_station_type')
        code = request.data.get('code')
        
        if not target_station_type or not code:
            return Response(
                {"error": "target_station_type and code are required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        is_valid, result = validate_craft_code(user_profile, target_station_type, code)
        
        if is_valid:
            return Response({
                "valid": True,
                "message": "Code is valid"
            }, status=status.HTTP_200_OK)
        else:
            return Response({
                "valid": False,
                "error": result
            }, status=status.HTTP_400_BAD_REQUEST)
```

#### 8.3. Крафт станции

```python
class CraftStationView(APIView):
    """Крафт станции 6+ уровня"""
    
    @require_auth
    def post(self, request):
        user_profile = request.user_profile
        target_station_type = request.data.get('target_station_type')
        code = request.data.get('code')
        sol_payment_signature = request.data.get('sol_payment_signature')
        
        if not target_station_type:
            return Response(
                {"error": "target_station_type is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if not code and not sol_payment_signature:
            return Response(
                {"error": "Code or SOL payment signature is required"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        success, result = craft_station(
            user_profile, 
            target_station_type, 
            code=code,
            sol_payment_signature=sol_payment_signature
        )
        
        if not success:
            return Response(
                {"error": result},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        new_station = result
        return Response({
            "status": "success",
            "message": "Station crafting started",
            "building_until": new_station.building_until.isoformat() if new_station.building_until else None,
            "station_id": new_station.id,
            "used_stations": list(new_station.crafted_from_stations.values_list('id', flat=True))
        }, status=status.HTTP_200_OK)
```

### 9. Вспомогательные функции

```python
def get_previous_station_type(station_type):
    """Возвращает тип станции, требуемый для крафта"""
    station_levels = [
        "Boiler house",
        "Coal power plant",
        "Thermal power plant",
        "Geothermal power plant",
        "Nuclear power plant",
        "Thermonuclear power plant",
        "Dyson Sphere",
        "Neutron star",
        "Antimatter",
        "Galactic core",
    ]
    
    try:
        index = station_levels.index(station_type)
        if index > 0:
            return station_levels[index - 1]
    except ValueError:
        pass
    
    return None

def get_user_stations(user_profile, include_active=False):
    """Возвращает список всех станций пользователя"""
    stations = UserStation.objects.filter(
        user=user_profile
    )
    
    if not include_active and user_profile.active_upgraded_station:
        stations = stations.exclude(id=user_profile.active_upgraded_station_id)
    
    return stations

def check_station_upgrade_requirements(user_profile, target_station_type):
    """Проверяет все требования для улучшения станции"""
    # Проверка уровня текущей станции
    if user_profile.storage_level != 3 or user_profile.generation_level != 3:
        return False, "Station must be at max storage and generation levels"
    
    # Проверка ресурсов
    config_storage = StoragePowerStationConfig.objects.get(
        station_type=target_station_type, level=1
    )
    if user_profile.energy < config_storage.price_kw:
        return False, "Not enough energy"
    if user_profile.tbtc_wallet < config_storage.price_tbtc:
        return False, "Not enough tBTC"
    
    # Для станций 6+ уровня проверяем наличие 2 станций предыдущего уровня
    station_levels = STATION_LEVELS
    try:
        target_index = station_levels.index(target_station_type)
        if target_index >= 5:  # Станции 6+ уровня
            required_station_type = station_levels[target_index - 1]
            available_count = UserStation.objects.filter(
                user=user_profile,
                station_type=required_station_type,
                status__in=['ready', 'inactive']
            ).exclude(
                id=user_profile.active_upgraded_station_id
            ).count()
            
            if available_count < 2:
                return False, f"Need 2 {required_station_type} stations"
    except ValueError:
        return False, "Invalid station type"
    
    return True, None
```

### 10. Миграция данных

Для существующих пользователей с NFT станциями необходимо создать соответствующие `UserStation`:

```python
def migrate_nft_stations_to_user_stations():
    """Мигрирует NFT станции в UserStation"""
    import hashlib
    import base58
    
    # Находим всех пользователей с NFT станциями
    users_with_nft = UserProfile.objects.filter(
        current_mint__isnull=False
    ).exclude(current_mint="")
    
    for user in users_with_nft:
        # Определяем тип станции по current_mint или station_type
        station_type = user.station_type
        
        # Проверяем, что это станция 5+ уровня
        if station_type not in STATION_LEVELS[4:]:  # Начиная с Nuclear power plant
            continue
        
        # Генерируем уникальный хеш станции
        station_hash = base58.b58encode(
            hashlib.sha256(
                f"{user.user_id}_{station_type}_migration_{user.current_mint}".encode()
            ).digest()
        ).decode()
        
        # Создаем UserStation для существующей станции
        UserStation.objects.create(
            user=user,
            station_type=station_type,
            station_hash=station_hash,
            storage_level=user.storage_level,
            generation_level=user.generation_level,
            engineer_level=user.engineer_level,
            source='migration',
            status='active' if user.station_type == station_type else 'inactive',
            metadata={
                "original_mint": user.current_mint,
                "migrated_at": timezone.now().isoformat(),
            }
        )
        
        # Если станция активна, связываем её с профилем
        if user.station_type == station_type:
            UserProfile.objects.filter(user_id=user.user_id).update(
                active_upgraded_station=UserStation.objects.get(
                    user=user,
                    station_hash=station_hash
                )
            )
```

### 11. Проверка совместимости

#### 10.1. Проверка для улучшения 5-й станции

- ✅ Станция должна быть Geothermal Power Plant (уровень 4)
- ✅ `storage_level = 3` и `generation_level = 3`
- ✅ Достаточно ресурсов
- ✅ Станция не находится в процессе стройки

#### 10.2. Проверка для крафта станций 6+ уровня

- ✅ Текущая станция соответствует требованиям (storage_level = 3, generation_level = 3)
- ✅ Наличие 2 станций предыдущего уровня в `UserStation` со статусом `ready` или `inactive`
- ✅ Станции не активны (не используются как `active_upgraded_station`)
- ✅ Достаточно ресурсов
- ✅ Станция не находится в процессе стройки

### 12. Обработка ошибок

```python
class StationUpgradeError(Exception):
    """Базовый класс для ошибок улучшения станций"""
    pass

class InsufficientResourcesError(StationUpgradeError):
    """Недостаточно ресурсов"""
    pass

class StationNotReadyError(StationUpgradeError):
    """Станция не готова к улучшению"""
    pass

class InsufficientStationsError(StationUpgradeError):
    """Недостаточно станций для крафта"""
    pass
```

### 13. Автоматическое обновление статуса станций

Необходимо создать задачу (celery task или cron job) для автоматического обновления статуса станций после окончания стройки:

```python
from django.utils import timezone
from django.db.models import Q

def update_stations_building_status():
    """Обновляет статус станций, у которых закончилась стройка"""
    now = timezone.now()
    
    # Находим все станции, которые находятся в стройке и время стройки истекло
    stations_to_update = UserStation.objects.filter(
        status='building',
        building_until__lte=now
    )
    
    updated_count = 0
    for station in stations_to_update:
        station.status = 'ready'
        station.building_until = None
        station.save(update_fields=['status', 'building_until'])
        updated_count += 1
        
        # Логируем обновление
        action_logger.info(
            f"Station {station.id} ({station.station_type}) building completed for user {station.user.user_id}"
        )
    
    return updated_count
```

**Интеграция с Celery:**
```python
from celery import shared_task

@shared_task
def check_stations_building_status():
    """Периодическая задача для проверки статуса стройки станций"""
    from core.models import UserStation
    return update_stations_building_status()
```

**Настройка периодической задачи (celery beat):**
```python
# settings.py или celery.py
CELERY_BEAT_SCHEDULE = {
    'check-stations-building-status': {
        'task': 'core.tasks.check_stations_building_status',
        'schedule': 60.0,  # Каждую минуту
    },
}
```

### 14. Логирование

Все операции улучшения станций должны логироваться:

```python
import logging

action_logger = logging.getLogger('station_upgrade')

def log_station_upgrade(user_profile, action, details):
    """Логирует операцию улучшения станции"""
    action_logger.info(
        f"user {user_profile.user_id} | {action} | {details}",
        extra={
            "user_id": user_profile.user_id,
            "action": action,
            "details": details
        }
    )
```

### 15. Админ-панель для UserStation

Отдельная админка для управления станциями пользователей:

```python
@admin.register(UserStation)
class UserStationAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'station_type',
        'source',
        'status',
        'created_at',
        'building_until',
        'is_active_display',
    )
    list_filter = (
        'station_type',
        'source',
        'status',
        'created_at',
    )
    search_fields = (
        'user__user_id',
        'user__username',
        'station_type',
        'station_hash',
    )
    readonly_fields = (
        'station_hash',
        'created_at',
        'crafted_from_stations',
    )
    autocomplete_fields = ['user', 'purchased_from_user']
    
    fieldsets = (
        ('Основная информация', {
            'fields': ('user', 'station_type', 'station_hash', 'status')
        }),
        ('Уровни станции', {
            'fields': ('storage_level', 'generation_level', 'engineer_level')
        }),
        ('Источник и история', {
            'fields': (
                'source',
                'upgraded_from_station_type',
                'crafted_from_stations',
                'purchased_from_user',
                'purchase_price_sol',
            )
        }),
        ('Стройка', {
            'fields': ('building_until',)
        }),
        ('Метаданные', {
            'fields': ('metadata',),
            'classes': ('collapse',)
        }),
        ('Системная информация', {
            'fields': ('created_at',),
            'classes': ('collapse',)
        }),
    )
    
    def is_active_display(self, obj):
        """Показывает, активна ли станция"""
        return obj.status == 'active'
    is_active_display.boolean = True
    is_active_display.short_description = 'Активна'
    
    actions = ['mark_as_ready', 'mark_as_inactive']
    
    def mark_as_ready(self, request, queryset):
        """Помечает станции как готовые к активации"""
        updated = queryset.update(status='ready', building_until=None)
        self.message_user(request, f'{updated} станций помечено как готовые.')
    mark_as_ready.short_description = 'Пометить как готовые'
    
    def mark_as_inactive(self, request, queryset):
        """Помечает станции как неактивные"""
        updated = queryset.update(status='inactive')
        self.message_user(request, f'{updated} станций помечено как неактивные.')
    mark_as_inactive.short_description = 'Пометить как неактивные'
```

## Резюме

### Ключевые принципы новой архитектуры:

1. **Разделение моделей**: 
   - `UserAsset` - только для приобретенных активов (ASICs, Boosters, Premium Power Plants)
   - `UserStation` - только для станций, полученных через улучшение или P2P-покупку

2. **Разделение активной и неактивной станций**: 
   - Станции 1-4 уровня работают напрямую через `UserProfile`
   - Станции 5+ уровня хранятся в `UserStation` и активируются через `active_upgraded_station`

3. **Крафт через списание станций**: Для станций 6+ уровня требуется наличие 2 станций предыдущего уровня, которые удаляются при крафте

4. **Совместимость с P2P**: Станции могут быть проданы и куплены на маркете без изменения логики

5. **Масштабируемость**: Архитектура легко расширяется для новых типов станций и механик

6. **Удобная админка**: Отдельная админ-панель для управления станциями с фильтрами и действиями

### Преимущества новой архитектуры:

- ✅ Четкое разделение ответственности: `UserAsset` для покупок, `UserStation` для станций
- ✅ Нет зависимости от блокчейна для хранения активов
- ✅ Быстрые операции (нет ожидания подтверждения транзакций)
- ✅ Удобное управление станциями в админке
- ✅ Гибкость для будущих расширений
- ✅ Совместимость с существующей системой Premium Power Plants (через `UserAsset`)

