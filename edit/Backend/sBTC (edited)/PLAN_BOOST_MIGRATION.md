# План миграции NFT-бустов (TON) → Внутренние Boost-assets (Solana)

## 📋 Обзор

**Цель**: Перенести функционал вечных NFT-бустов из сети TON на внутренние активы, покупаемые через Solana, аналогично ASIC-assets.

**ВАЖНО**: Логика работы бустов **НЕ ИЗМЕНЯЕТСЯ**. Меняется только источник данных:
- **Было**: Проверка NFT на кошельке TON через API
- **Станет**: Проверка записей в БД (какие бусты купил пользователь)

**Текущее состояние**:
- NFT-бусты проверяются через TON API в `t.py::main_boosters()`
- Бусты вечные (дата истечения = 2100 год)
- Проверка классов и уровней работает корректно
- Логика применения бустов работает (Jarvis, Magnit, Manager, Cryo, Electrics)
- ASIC-assets уже реализованы через Solana

**Целевое состояние**:
- Бусты покупаются внутри приложения за SOL (как ASICs)
- Бусты хранятся как внутренние assets в БД (как ASICs)
- **Логика применения бустов остается прежней** (только источник данных меняется)
- Проверка классов и уровней сохраняется
- Единый интерфейс применения бустов (вечные из БД + временные из полей UserProfile)

---

## 🔍 Анализ текущей реализации

### 1. NFT-бусты (TON) - текущая логика

#### Файлы с логикой NFT-бустов:
- **`t.py::main_boosters()`** (строки 606-819) - основная функция проверки NFT
- **`core/models.py`** - модели LinkedUserNFT, StationNFTOwner
- **`boosters.py`** - применение Jarvis буста
- **`core/views.py`** - применение Magnit буста в майнинге

#### Типы NFT-бустов и их классы:

1. **Jarvis Bot** (`jarvis_expires`)
   - Класс 4: уровни станции 1-3
   - Класс 3: уровни станции 4-5
   - Класс 2: уровни станции 6-7
   - Класс 1: уровни станции 8-9
   - **Эффект**: Собирает n1% энергии каждые 2 секунды (в `boosters.py`)

2. **ASIC Manager** (`manager_expires`)
   - Класс 3: hashrate 1-299 Mh/s
   - Класс 2: hashrate 300-1199 Mh/s
   - Класс 1: hashrate >= 1200 Mh/s
   - **Эффект**: Позволяет остановить майнинг от 1 до n1 раз (макс. 3)

3. **Magnetic ring** (`magnit_expires`)
   - Класс 2: hashrate 1-249 Mh/s
   - Класс 1: hashrate 250-599 Mh/s
   - **Эффект**: Снижает потребление энергии на n1% (обычно 20%, premium 24%)

4. **Cryochamber** (`cryo_expires`)
   - Без классов (всегда активен)
   - **Эффект**: Полностью отключает механизм перегрева станции
   - **Логика**: В `core/views.py:475-478` - если `is_cryo_active = True`, то проверка перегрева пропускается (`if needed_hours and not is_cryo_active:`)
   - **Детали**: Без Cryochamber станция может перегреться при накоплении `overheat_energy_collected >= overheat_goal`, что блокирует станцию на время (`overheated_until`). С активным Cryochamber механизм перегрева полностью отключен.

#### Проверка NFT на кошельке:
```python
# t.py:606-819
# 1. Получение всех NFT из коллекций TON
# 2. Проверка LinkedUserNFT для связи NFT с пользователем
# 3. Проверка TimedUserNFT (блокировка)
# 4. Проверка класса и уровня станции/hashrate
# 5. Установка jarvis_expires/manager_expires/magnit_expires/cryo_expires = 2100-01-01
```

#### Применение бустов:
- **Jarvis**: `boosters.py` - добавляет энергию каждые 2 секунды
- **Magnit**: `core/views.py:1571` - снижает farm_consumption
- **Manager**: `core/models.py:830` - генерирует даты остановки майнинга
- **Cryochamber**: `core/views.py:475-478` - отключает механизм перегрева станции (пропускает проверку `if needed_hours and not is_cryo_active:`)
- **Electrics**: `core/models.py:349` - добавляет инженеров в `get_real_engs()`

### 2. ASIC-assets (Solana) - существующая реализация

#### Модели:
- **`SolanaPayment`** - запись о платеже через Solana
- **`UserAsset`** - внутренний актив пользователя
- **`NFTDatabase`** - метаданные для совместимости с фронтендом

#### Процесс покупки:
1. Фронтенд отправляет транзакцию Solana
2. Бекенд получает `transaction_signature`
3. Проверка транзакции через RPC (`core/utils.py`)
4. Создание `SolanaPayment` и `UserAsset`
5. Обновление характеристик пользователя

#### Endpoint:
- **`AsicPurchaseSuccessView`** (`core/views.py:2035`)

### 3. Временные бусты (покупка за звезды)

#### Активация:
- **`tasks/services.py::activate_booster()`** - расчет цены
- **`tasks/views.py::ActivateBoosterView`** - активация через платеж
- Устанавливают `jarvis_expires`, `magnit_expires` и т.д. на определенное количество дней

---

## 📐 Архитектура миграции

### Новая модель: `BoostAsset`

```python
class BoostAsset(models.Model):
    """Внутренний буст-ассет пользователя (замена NFT-бустов)"""
    user = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name='boost_assets')
    asset_hash = models.CharField(max_length=128, unique=True)
    boost_type = models.CharField(max_length=32, choices=[
        ('jarvis', 'Jarvis Bot'),
        ('asic_manager', 'ASIC Manager'),
        ('magnit', 'Magnetic ring'),
        ('cryo', 'Cryochamber'),
        ('electrics', 'Electrics'),
    ])
    boost_class = models.IntegerField()  # 1, 2, 3, 4
    purchase_time = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=16, default='success', choices=[
        ('pending', 'Pending'),
        ('success', 'Success'),
        ('failed', 'Failed'),
    ])
    payment = models.ForeignKey(SolanaPayment, on_delete=models.SET_NULL, null=True, blank=True)
    metadata = models.JSONField(null=True, blank=True)  # Дополнительные данные
    
    class Meta:
        verbose_name = "Boost Asset"
        verbose_name_plural = "Boost Assets"
        ordering = ['-purchase_time']
        unique_together = [('user', 'boost_type', 'boost_class')]  # Один буст каждого класса у пользователя
```

### Новая модель: `BoostAssetConfig`

```python
class BoostAssetConfig(models.Model):
    """Конфигурация бустов для покупки"""
    boost_type = models.CharField(max_length=32, unique=True)
    boost_class = models.IntegerField()
    price_sol = models.DecimalField(max_digits=20, decimal_places=9)
    
    # Условия применения
    station_level_min = models.IntegerField(null=True, blank=True)  # Для jarvis
    station_level_max = models.IntegerField(null=True, blank=True)
    hashrate_min = models.IntegerField(null=True, blank=True)  # Для manager/magnit
    hashrate_max = models.IntegerField(null=True, blank=True)
    
    is_active = models.BooleanField(default=True)
    
    class Meta:
        unique_together = [('boost_type', 'boost_class')]
```

---

## 🗂️ Детальный план миграции

### Этап 1: Подготовка базы данных

#### 1.1 Создание миграций

**Файл**: `core/migrations/XXXX_create_boost_assets.py`

```python
# Создать модели:
# - BoostAsset
# - BoostAssetConfig
# - Добавить индекс на (user, boost_type, boost_class)
```

**Действия**:
- [ ] Создать миграцию для `BoostAsset`
- [ ] Создать миграцию для `BoostAssetConfig`
- [ ] Добавить индексы для производительности
- [ ] Заполнить `BoostAssetConfig` начальными данными (ценами и условиями)

#### 1.2 Миграция данных (НЕ ТРЕБУЕТСЯ)

**Примечание**: Скрипт миграции данных не требуется, так как в системе сейчас нет активных NFT-бустов. Если в будущем появятся пользователи с вечными бустами (`jarvis_expires = 2100-01-01`, `manager_expires = 2100-01-01` и т.д.), можно будет создать скрипт для их миграции в BoostAsset.

**Логика (для справки, если понадобится в будущем)**:
```python
# Для пользователей с jarvis_expires == 2100-01-01:
# 1. Определить класс буста по уровню станции/hashrate
# 2. Создать BoostAsset с соответствующим классом
# 3. Установить jarvis_expires = None (или оставить для backward compatibility)
```

**Действия**:
- [x] Пропустить создание скрипта миграции (нет данных для миграции)

---

### Этап 2: Backend - Покупка бустов

#### 2.1 Endpoint для покупки буста

**Файл**: `core/views.py`

**Новый класс**: `BoostPurchaseSuccessView`

**ВАЖНО**: Этот endpoint только создает запись в БД. Логика применения буста остается прежней.

```python
class BoostPurchaseSuccessView(APIView):
    """
    Верификация и обработка покупки буста через Solana
    
    ВАЖНО: Логика работы буста НЕ меняется!
    Этот endpoint только заменяет проверку NFT на кошельке на запись в БД.
    После создания BoostAsset буст будет работать так же, как работал NFT-буст.
    """
    
    @require_auth
    def post(self, request):
        # 1. Валидация данных (boost_type, boost_class, transaction_signature)
        # 2. Проверка транзакции Solana (аналогично AsicPurchaseSuccessView)
        # 3. Проверка условий класса (station_level/hashrate) - та же логика, что для NFT
        # 4. Проверка, что у пользователя нет такого буста
        # 5. Создание SolanaPayment (как для ASICs)
        # 6. Создание BoostAsset (замена NFT на кошельке)
        # 7. НЕ обновляем jarvis_expires/etc. - буст будет работать через get_active_boosts()
        #    (или можно установить = 2100-01-01 для совместимости, но это не обязательно)
```

**Действия**:
- [ ] Создать `BoostPurchaseSerializer`
- [ ] Реализовать `BoostPurchaseSuccessView`
- [ ] Добавить проверку условий класса
- [ ] Добавить проверку дубликатов
- [ ] Добавить endpoint в `core/urls.py`

#### 2.2 Утилиты для проверки условий

**Файл**: `core/utils.py` (или новый `core/boost_utils.py`)

```python
def check_boost_class_conditions(user: UserProfile, boost_type: str, boost_class: int) -> bool:
    """Проверяет, соответствует ли пользователь условиям класса буста"""
    
    if boost_type == 'jarvis':
        station_level = user.get_station_level() + 1
        conditions = {
            4: (1, 3),
            3: (4, 5),
            2: (6, 7),
            1: (8, 9),
        }
        min_level, max_level = conditions.get(boost_class, (0, 0))
        return min_level <= station_level <= max_level
    
    elif boost_type == 'asic_manager':
        hashrate = int(user.mining_farm_speed * 1000)  # Mh/s
        conditions = {
            3: (1, 299),
            2: (300, 1199),
            1: (1200, float('inf')),
        }
        min_hashrate, max_hashrate = conditions.get(boost_class, (0, 0))
        return min_hashrate <= hashrate <= max_hashrate
    
    elif boost_type == 'magnit':
        hashrate = int(user.mining_farm_speed * 1000)  # Mh/s
        conditions = {
            2: (1, 249),
            1: (250, 599),
        }
        min_hashrate, max_hashrate = conditions.get(boost_class, (0, 0))
        return min_hashrate <= hashrate <= max_hashrate
    
    elif boost_type == 'cryo':
        return True  # Без условий (защищает от перегрева для всех станций)
    
    elif boost_type == 'electrics':
        return True  # Без условий (или добавить условия если нужно)
    
    return False
```

**Действия**:
- [ ] Реализовать функцию проверки условий
- [ ] Добавить тесты для всех типов бустов
- [ ] Обработать edge cases (orbital/hydro станции)

---

### Этап 3: Backend - Применение бустов

#### 3.1 Единый интерфейс применения бустов

**ВАЖНО**: Этот метод НЕ меняет логику работы бустов. Он только объединяет два источника данных:
1. Вечные бусты из БД (BoostAsset) - замена NFT на кошельке
2. Временные бусты из полей UserProfile (покупка за звезды) - остается как есть

**Файл**: `core/models.py` (методы UserProfile)

**Новый метод**: `get_active_boosts()`

```python
def get_active_boosts(self):
    """
    Возвращает активные бусты пользователя (из BoostAsset и временные)
    
    ВАЖНО: Логика применения бустов НЕ меняется!
    Этот метод только заменяет проверку NFT на кошельке на проверку БД.
    """
    now = timezone.now()
    infinite_date = datetime(2100, 1, 1, 0, 0, 0)
    
    active_boosts = {}
    
    # Проверяем вечные бусты из BoostAsset (ЗАМЕНА проверки NFT на кошельке)
    boost_assets = BoostAsset.objects.filter(
        user=self,
        status='success'
    )
    
    for asset in boost_assets:
        # Проверяем условия класса (та же логика, что была для NFT)
        if check_boost_class_conditions(self, asset.boost_type, asset.boost_class):
            active_boosts[asset.boost_type] = {
                'source': 'asset',
                'class': asset.boost_class,
                'expires': infinite_date,  # Вечный буст (как было с NFT)
            }
    
    # Проверяем временные бусты (покупка за звезды)
    if self.jarvis_expires and self.jarvis_expires > now and self.jarvis_expires.year != 2100:
        if 'jarvis' not in active_boosts:  # Временный имеет приоритет только если нет вечного
            active_boosts['jarvis'] = {
                'source': 'temporary',
                'expires': self.jarvis_expires,
            }
    
    if self.magnit_expires and self.magnit_expires > now and self.magnit_expires.year != 2100:
        if 'magnit' not in active_boosts:
            active_boosts['magnit'] = {
                'source': 'temporary',
                'expires': self.magnit_expires,
            }
    
    if self.manager_expires and self.manager_expires > now and self.manager_expires.year != 2100:
        if 'asic_manager' not in active_boosts:
            active_boosts['asic_manager'] = {
                'source': 'temporary',
                'expires': self.manager_expires,
            }
    
    if self.cryo_expires and self.cryo_expires > now and self.cryo_expires.year != 2100:
        if 'cryo' not in active_boosts:
            active_boosts['cryo'] = {
                'source': 'temporary',
                'expires': self.cryo_expires,
            }
    
    if self.electrics_expires and self.electrics_expires > now and self.electrics_expires.year != 2100:
        if 'electrics' not in active_boosts:
            active_boosts['electrics'] = {
                'source': 'temporary',
                'expires': self.electrics_expires,
            }
    
    return active_boosts
```

**Действия**:
- [ ] Реализовать `get_active_boosts()`
- [ ] Обновить `boosters.py` для использования нового метода
- [ ] Обновить `core/views.py` (майнинг) для использования нового метода
- [ ] Обновить `core/models.py::upd_stopper()` для Manager

#### 3.2 Обновление логики применения бустов

**ВАЖНО**: Логика применения бустов НЕ меняется! Меняется только способ проверки наличия буста:
- **Было**: Проверка `jarvis_expires == 2100-01-01` (установлено через проверку NFT)
- **Станет**: Проверка `'jarvis' in active_boosts` (проверка БД вместо NFT)

**Файл**: `boosters.py`

**Изменения**:
```python
# Было:
for u in UserProfile.objects.filter(
    Q(jarvis_expires__gt=now) & Q(jarvis_expires__isnull=False)
).all():
    # ЛОГИКА ПРИМЕНЕНИЯ JARVIS (НЕ МЕНЯЕТСЯ)
    added_kw = float(u.generation_rate) * float(u.power) / 100 / 1800 * jarvis_percent / 100 * u.sbt_get_jarvis()
    # ... остальная логика

# Станет:
for u in UserProfile.objects.all():
    active_boosts = u.get_active_boosts()
    if 'jarvis' in active_boosts:  # Проверка БД вместо проверки NFT
        # ЛОГИКА ПРИМЕНЕНИЯ JARVIS (ОСТАЕТСЯ ПРЕЖНЕЙ)
        added_kw = float(u.generation_rate) * float(u.power) / 100 / 1800 * jarvis_percent / 100 * u.sbt_get_jarvis()
        # ... остальная логика (БЕЗ ИЗМЕНЕНИЙ)
```

**Файл**: `core/views.py` (майнинг)

**Изменения**:
```python
# Было:
if user_profile.magnit_expires and user_profile.magnit_expires > timezone.now():
    # ЛОГИКА ПРИМЕНЕНИЯ MAGNIT (НЕ МЕНЯЕТСЯ)
    energy_saved_magnet = farm_consumption * (magnit_percent / 100)
    farm_consumption = farm_consumption * (1 - magnit_percent / 100)

# Станет:
active_boosts = user_profile.get_active_boosts()
if 'magnit' in active_boosts:  # Проверка БД вместо проверки NFT
    # ЛОГИКА ПРИМЕНЕНИЯ MAGNIT (ОСТАЕТСЯ ПРЕЖНЕЙ)
    energy_saved_magnet = farm_consumption * (magnit_percent / 100)
    farm_consumption = farm_consumption * (1 - magnit_percent / 100)
```

**Файл**: `core/views.py` (tap energy - перегрев)

**Изменения**:
```python
# Было:
is_cryo_active = (
    user_profile.cryo_expires and timezone.now() < user_profile.cryo_expires
)
if needed_hours and not is_cryo_active:
    # ЛОГИКА ПЕРЕГРЕВА (НЕ МЕНЯЕТСЯ)
    # ... проверка перегрева

# Станет:
active_boosts = user_profile.get_active_boosts()
is_cryo_active = 'cryo' in active_boosts  # Проверка БД вместо проверки NFT
if needed_hours and not is_cryo_active:
    # ЛОГИКА ПЕРЕГРЕВА (ОСТАЕТСЯ ПРЕЖНЕЙ)
    # ... проверка перегрева (БЕЗ ИЗМЕНЕНИЙ)
```

**Действия**:
- [ ] Обновить `boosters.py` для Jarvis
- [ ] Обновить `core/views.py` для Magnit (майнинг)
- [ ] Обновить `core/views.py` для Cryochamber (tap energy - перегрев)
- [ ] Обновить `core/models.py::upd_stopper()` для Manager
- [ ] Обновить `core/models.py::get_real_engs()` для Electrics
- [ ] Протестировать все сценарии применения

---

### Этап 4: Отключение проверки TON NFT

#### 4.1 Отключение `t.py::main_boosters()`

**Стратегия**: Постепенное отключение

**Вариант A**: Полное отключение
```python
# Закомментировать или удалить логику проверки NFT-бустов
# Оставить только проверку ASIC NFT
```

**Вариант B**: Backward compatibility (рекомендуется)
```python
# Добавить флаг USE_NFT_BOOSTS = False
# Если False - пропускать проверку NFT-бустов
# Если True - работать как раньше (для тестирования)
```

**Действия**:
- [ ] Добавить флаг в настройки
- [ ] Обновить `t.py::main_boosters()` для пропуска NFT-бустов
- [ ] Оставить проверку ASIC NFT (если нужна)
- [ ] Протестировать отключение

#### 4.2 Очистка старых данных (НЕ ТРЕБУЕТСЯ)

**Примечание**: Скрипт очистки не требуется, так как в системе сейчас нет активных NFT-бустов. Если в будущем появятся пользователи с `jarvis_expires = 2100-01-01` или другими вечными бустами, можно будет создать скрипт миграции данных (см. раздел 1.2).

**Действия**:
- [x] Пропустить создание скрипта очистки (нет данных для очистки)

---

### Этап 5: API для фронтенда

#### 5.1 Endpoint для получения доступных бустов

**Файл**: `core/views.py`

**Новый класс**: `AvailableBoostsView`

```python
class AvailableBoostsView(APIView):
    """Возвращает список доступных бустов для покупки"""
    
    @require_auth
    def get(self, request):
        user_profile = request.user_profile
        
        # Получаем конфигурацию всех бустов
        configs = BoostAssetConfig.objects.filter(is_active=True)
        
        available_boosts = []
        for config in configs:
            # Проверяем условия класса
            if check_boost_class_conditions(user_profile, config.boost_type, config.boost_class):
                # Проверяем, нет ли уже такого буста
                has_asset = BoostAsset.objects.filter(
                    user=user_profile,
                    boost_type=config.boost_type,
                    boost_class=config.boost_class,
                    status='success'
                ).exists()
                
                if not has_asset:
                    available_boosts.append({
                        'boost_type': config.boost_type,
                        'boost_class': config.boost_class,
                        'price_sol': float(config.price_sol),
                        'conditions': {
                            'station_level_min': config.station_level_min,
                            'station_level_max': config.station_level_max,
                            'hashrate_min': config.hashrate_min,
                            'hashrate_max': config.hashrate_max,
                        }
                    })
        
        return Response({'boosts': available_boosts})
```

**Действия**:
- [ ] Реализовать `AvailableBoostsView`
- [ ] Добавить endpoint в `core/urls.py`
- [ ] Добавить сериализатор

#### 5.2 Endpoint для получения активных бустов пользователя

**Файл**: `core/views.py`

**Новый класс**: `UserBoostsView`

```python
class UserBoostsView(APIView):
    """Возвращает активные бусты пользователя"""
    
    @require_axt
    def get(self, request):
        user_profile = request.user_profile
        active_boosts = user_profile.get_active_boosts()
        
        # Форматируем для фронтенда
        boosts_list = []
        for boost_type, boost_data in active_boosts.items():
            boosts_list.append({
                'type': boost_type,
                'class': boost_data.get('class'),
                'source': boost_data.get('source'),  # 'asset' или 'temporary'
                'expires': boost_data.get('expires'),
            })
        
        return Response({'boosts': boosts_list})
```

**Действия**:
- [ ] Реализовать `UserBoostsView`
- [ ] Добавить endpoint в `core/urls.py`
- [ ] Добавить сериализатор

---

### Этап 6: Безопасность и валидация

#### 6.1 Проверка транзакций Solana

**Использовать существующую логику**:
- `core/utils.py::is_signature_confirmed()`
- `core/utils.py::verify_transaction_amount()`
- Проверка получателя (`settings.SOL_RECEIVER`)

**Действия**:
- [ ] Убедиться, что проверка транзакций работает для бустов
- [ ] Добавить проверку суммы из `BoostAssetConfig`
- [ ] Добавить проверку на дубликаты транзакций

#### 6.2 Проверка условий класса

**Важно**: Проверять условия на бекенде, не доверять фронтенду!

**Действия**:
- [ ] Всегда проверять условия в `BoostPurchaseSuccessView`
- [ ] Проверять условия при применении буста
- [ ] Логировать случаи, когда условия не выполнены

#### 6.3 Защита от дубликатов

**Логика**:
```python
# В BoostPurchaseSuccessView:
# 1. Проверить, нет ли уже BoostAsset с таким (user, boost_type, boost_class)
# 2. Проверить, нет ли SolanaPayment с таким signature
```

**Действия**:
- [ ] Добавить проверку дубликатов в `BoostPurchaseSuccessView`
- [ ] Использовать `unique_together` в модели
- [ ] Обработать race conditions (если два запроса одновременно)

---

### Этап 7: Тестирование

#### 7.1 Unit тесты

**Файлы**:
- `core/tests/test_boost_assets.py`
- `core/tests/test_boost_conditions.py`

**Тесты**:
- [ ] Проверка условий класса для всех типов бустов
- [ ] Создание BoostAsset
- [ ] Применение бустов
- [ ] Проверка дубликатов
- [ ] Проверка транзакций Solana

#### 7.2 Integration тесты

**Сценарии**:
- [ ] Покупка буста через Solana
- [ ] Применение буста в майнинге
- [ ] Применение буста в boosters.py
- [ ] Проверка условий при изменении уровня станции
- [ ] Проверка условий при изменении hashrate

#### 7.3 Тестирование на staging

**Действия**:
- [ ] Развернуть на staging сервере
- [ ] Протестировать покупку бустов
- [ ] Протестировать применение бустов
- [ ] Проверить производительность
- [ ] Проверить логи

---

### Этап 8: Документация

#### 8.1 API документация

**Файл**: Swagger/OpenAPI

**Документировать**:
- [ ] `BoostPurchaseSuccessView`
- [ ] `AvailableBoostsView`
- [ ] `UserBoostsView`
- [ ] Модели `BoostAsset`, `BoostAssetConfig`

#### 8.2 Техническая документация

**Файл**: `docs/BOOST_ASSETS.md`

**Содержание**:
- [ ] Описание архитектуры
- [ ] Процесс покупки буста
- [ ] Процесс применения буста
- [ ] Условия классов
- [ ] Миграция данных

---

## 🔄 Backward Compatibility

### Стратегия перехода

**Фаза 1**: Параллельная работа (1-2 недели)
- NFT-бусты продолжают работать
- Новые бусты можно покупать через Solana
- Если у пользователя есть NFT-буст, он работает
- Если у пользователя есть BoostAsset, он работает

**Фаза 2**: Отключение NFT-бустов (после тестирования)
- Отключить проверку NFT-бустов в `t.py`
- Оставить старые данные для истории
- Новые бусты только через Solana

**Фаза 3**: Очистка (опционально)
- Удалить старые NFT-бусты из БД
- Очистить `jarvis_expires = 2100` для неактивных

---

## ⚠️ Риски и меры предосторожности

### Риск 1: Потеря данных при миграции
**Мера**: Создать бэкап БД перед миграцией

### Риск 2: Пользователи потеряют активные NFT-бусты
**Мера**: Мигрировать данные автоматически или предложить миграцию вручную

### Риск 3: Ошибки в проверке условий класса
**Мера**: Тщательное тестирование всех сценариев

### Риск 4: Производительность при проверке бустов
**Мера**: Добавить индексы, кэширование если нужно

### Риск 5: Race conditions при покупке
**Мера**: Использовать транзакции БД, unique constraints

---

## 📊 Чеклист выполнения

### Подготовка
- [ ] Создать миграции БД
- [ ] Создать модели BoostAsset, BoostAssetConfig
- [ ] Заполнить BoostAssetConfig начальными данными

### Backend - Покупка
- [ ] Реализовать BoostPurchaseSuccessView
- [ ] Реализовать проверку условий класса
- [ ] Добавить endpoint в urls.py
- [ ] Добавить сериализаторы

### Backend - Применение
- [ ] Реализовать get_active_boosts()
- [ ] Обновить boosters.py для Jarvis
- [ ] Обновить core/views.py для Magnit
- [ ] Обновить core/models.py для Manager
- [ ] Обновить core/models.py для Electrics

### API для фронтенда
- [ ] Реализовать AvailableBoostsView
- [ ] Реализовать UserBoostsView
- [ ] Добавить endpoints в urls.py

### Отключение TON NFT
- [ ] Добавить флаг USE_NFT_BOOSTS
- [ ] Обновить t.py::main_boosters()
- [ ] Протестировать отключение

### Безопасность
- [ ] Проверка транзакций Solana
- [ ] Проверка условий класса
- [ ] Защита от дубликатов
- [ ] Логирование

### Тестирование
- [ ] Unit тесты
- [ ] Integration тесты
- [ ] Тестирование на staging
- [ ] Проверка производительности

### Документация
- [ ] API документация
- [ ] Техническая документация

### Развертывание
- [ ] Миграция БД на production
- [ ] Развертывание кода
- [ ] Мониторинг логов
- [x] Отключение NFT-бустов (не требуется, так как их нет)

---

## 🎯 Критерии успеха

1. ✅ Пользователи могут покупать бусты через Solana
2. ✅ Бусты применяются корректно с проверкой условий класса
3. ✅ Старые NFT-бусты продолжают работать (в фазе 1)
4. ✅ Нет потери функциональности
5. ✅ Производительность не ухудшилась
6. ✅ Нет критических ошибок в логах

---

## 📝 Примечания

- **Electrics** буст в текущей реализации не имеет NFT-версии, только временная покупка. Нужно решить, добавлять ли его в BoostAsset или оставить только временным.

- **Cryochamber** - защищает от перегрева станции. Логика в `core/views.py:475-478`: если активен, то механизм перегрева отключается полностью.

- **Premium Sub** - это временный буст, не NFT. Оставляем как есть.

- **SBT (Gold/Silver)** - это не бусты, а бонусы. Оставляем как есть.

---

## 🔗 Связанные файлы

### Модели
- `core/models.py` - UserProfile, BoostAsset, BoostAssetConfig
- `tasks/models.py` - Booster

### Views
- `core/views.py` - BoostPurchaseSuccessView, AvailableBoostsView, UserBoostsView
- `tasks/views.py` - ActivateBoosterView (временные бусты)

### Утилиты
- `core/utils.py` - проверка транзакций Solana
- `core/boost_utils.py` (новый) - проверка условий класса

### Скрипты
- `t.py` - проверка NFT (отключить для бустов)
- `boosters.py` - применение Jarvis
- `migrate_nft_boosts_to_assets.py` (новый) - миграция данных

---

**Дата создания**: 2024-11-28  
**Автор**: AI Assistant  
**Статус**: Draft

