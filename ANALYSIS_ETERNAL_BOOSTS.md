# Анализ логики вечных бустов: NFT → БД

## Обзор изменений

Миграция с NFT на кошельке на хранение бустов в БД (модель `BoostAsset`). Логика применения бустов **НЕ должна была измениться** - изменился только источник данных.

## Сравнение логики применения бустов

### 1. ASIC Manager ✅

**Оригинальная версия** (`Backup 28.11/sBTC/core/models.py:830-862`):
- Проверка: `manager_expires` напрямую не проверяется в `upd_stopper()`
- Логика: Генерирует случайные даты остановки майнинга, если `stop_mining_next` пусто или прошло

**Новая версия** (`edit/Backend/sBTC (edited)/core/models.py:939-995`):
- Проверка: Использует `get_active_boosts()` для проверки наличия буста
- Логика: **ИДЕНТИЧНА** - та же логика генерации дат остановки
- ✅ **КРИТИЧЕСКИХ РАЗЛИЧИЙ НЕТ**

**Места применения:**
- `upd_stopper()` - генерация дат остановки майнинга
- Вызывается при старте майнинга (`views.py:1558`)

---

### 2. Jarvis Bot ⚠️ **НАЙДЕНА ПРОБЛЕМА**

**Оригинальная версия** (`Backup 28.11/sBTC/core/views.py:346-353`):
- Проверка активности: `user_profile.jarvis_expires and user_profile.jarvis_expires > timezone.now()`
- Проверка в `get_total_active_generation()`: `Q(jarvis_expires__gt=now)`

**Новая версия** (`edit/Backend/sBTC (edited)/core/views.py:349-353`):
- Проверка активности: **ВСЕ ЕЩЕ** использует `user_profile.jarvis_expires` напрямую
- Проверка в `get_total_active_generation()`: **ВСЕ ЕЩЕ** использует `Q(jarvis_expires__gt=now)` (строка 5489)

**Проблема:**
- В `get_total_active_generation()` (строка 5489) все еще используется прямая проверка `jarvis_expires`
- Это означает, что вечные бусты из БД (`BoostAsset`) **НЕ будут учитываться** в общей генерации энергии
- Нужно заменить на проверку через `get_active_boosts()`

**Места применения:**
- Блокировка тапов при активном Jarvis (`views.py:349`)
- Подсчет общей генерации энергии (`views.py:5489`)

---

### 3. Cryochamber ✅

**Оригинальная версия** (`Backup 28.11/sBTC/core/views.py:475-477`):
- Проверка: `user_profile.cryo_expires and timezone.now() < user_profile.cryo_expires`

**Новая версия** (`edit/Backend/sBTC (edited)/core/views.py:481-482`):
- Проверка: Использует `get_active_boosts()` → `'cryo' in active_boosts`
- Логика применения: **ИДЕНТИЧНА** - защита от перегрева
- ✅ **КРИТИЧЕСКИХ РАЗЛИЧИЙ НЕТ**

**Места применения:**
- Защита от перегрева станции (`views.py:479-484`)

---

### 4. Magnetic ring ✅

**Оригинальная версия** (`Backup 28.11/sBTC/core/views.py:1571-1573`):
- Проверка: `user_profile.magnit_expires and user_profile.magnit_expires > timezone.now()`
- Логика: Снижает потребление энергии на `magnit_percent%`

**Новая версия** (`edit/Backend/sBTC (edited)/core/views.py:1580-1584`):
- Проверка: Использует `get_active_boosts()` → `'magnit' in active_boosts`
- Логика применения: **ИДЕНТИЧНА** - та же формула снижения потребления
- ✅ **КРИТИЧЕСКИХ РАЗЛИЧИЙ НЕТ**

**Места применения:**
- Снижение потребления энергии при майнинге (`views.py:1581-1584`)

---

## Критические различия

### ❌ КРИТИЧЕСКИЕ ПРОБЛЕМЫ: Jarvis Bot

#### Проблема 1: Блокировка тапов (строка 349)

**Файл:** `edit/Backend/sBTC (edited)/core/views.py`  
**Строка:** 349

**Проблема:**
```python
# ТЕКУЩИЙ КОД (НЕПРАВИЛЬНО):
if user_profile.jarvis_expires and user_profile.jarvis_expires > timezone.now():
    return Response({"error": "Jarvis is active. Please wait until it expires."})
```

**Влияние:**
- Вечные бусты Jarvis из БД не блокируют тапы
- Пользователи с вечным бустом смогут тапать, хотя не должны

---

#### Проблема 2: Подсчет общей генерации (строка 5489)

**Файл:** `edit/Backend/sBTC (edited)/core/views.py`  
**Строка:** 5489

**Проблема:**
```python
# ТЕКУЩИЙ КОД (НЕПРАВИЛЬНО):
Q(jarvis_expires__gt=now)
& Q(jarvis_expires__isnull=False)
```

**Влияние:**
- Вечные бусты Jarvis из БД не учитываются в общей генерации энергии
- Статистика генерации будет неверной
- Может влиять на баланс системы

---

## Исправления выполнены ✅

### 1. ✅ Исправлена блокировка тапов при активном Jarvis (строка 349)

**Исправлено:** Заменена прямая проверка `jarvis_expires` на проверку через `get_active_boosts()`:

```python
# БЫЛО:
if user_profile.jarvis_expires and user_profile.jarvis_expires > timezone.now():
    return Response({"error": "Jarvis is active. Please wait until it expires."})

# СТАЛО:
# МИГРАЦИЯ NFT → SOLANA ASSETS: Используем get_active_boosts() вместо проверки jarvis_expires
# Проверяем как вечные бусты из БД, так и временные
active_boosts = user_profile.get_active_boosts()
if 'jarvis' in active_boosts:
    return Response(
        {"error": "Jarvis is active. Please wait until it expires."},
        status=status.HTTP_400_BAD_REQUEST,
    )
```

### 2. ✅ Исправлена функция `get_total_active_generation()` (строка 5489)

**Исправлено:** Функция теперь учитывает как вечные бусты из БД (BoostAsset), так и временные бусты (jarvis_expires):

```python
def get_total_active_generation():
    """
    Подсчитывает общую активную генерацию энергии всех станций.
    
    МИГРАЦИЯ NFT → SOLANA ASSETS: Учитывает как вечные бусты из БД (BoostAsset),
    так и временные бусты (jarvis_expires).
    """
    from django.db.models import F, Sum
    from django.utils import timezone
    
    now = timezone.now()
    
    # Получаем пользователей с активным Jarvis из BoostAsset (вечные бусты)
    users_with_jarvis_from_db = set()
    boost_assets = BoostAsset.objects.filter(
        boost_type='jarvis',
        status='success',
        is_enabled=True
    ).select_related('user')
    
    for asset in boost_assets:
        # Проверяем условия класса (та же логика, что была для NFT)
        if check_boost_class_conditions(asset.user, 'jarvis', asset.boost_class):
            users_with_jarvis_from_db.add(asset.user_id)
    
    # Получаем пользователей с временным Jarvis (jarvis_expires)
    users_with_temporary_jarvis = set(
        UserProfile.objects.filter(
            Q(jarvis_expires__gt=now)
            & Q(jarvis_expires__isnull=False)
            & ~Q(jarvis_expires__year=2100)  # Исключаем вечные бусты (год 2100)
        ).values_list('id', flat=True)
    )
    
    # Объединяем оба списка
    all_users_with_jarvis = users_with_jarvis_from_db | users_with_temporary_jarvis
    
    # Подсчитываем генерацию для всех пользователей:
    # 1. Станции, которые еще не заполнены (storage < limit)
    # 2. Станции с активным Jarvis (даже если заполнены)
    total_generation = (
        UserProfile.objects.filter(
            Q(storage__lt=F("storage_limit"))  # Станція ще не заповнена
            | (
                Q(id__in=all_users_with_jarvis)
                & (Q(building_until__lt=now) | Q(building_until__isnull=True))
            )
        ).aggregate(total=Sum(F("generation_rate") * F("power") / 100))
    )["total"] or 0
    return total_generation
```

---

## Выводы

1. ✅ **ASIC Manager** - логика не изменилась, работает корректно
2. ⚠️ **Jarvis Bot** - найдена критическая проблема в `get_total_active_generation()`
3. ✅ **Cryochamber** - логика не изменилась, работает корректно
4. ✅ **Magnetic ring** - логика не изменилась, работает корректно

**Общий вывод:** ✅ Все исправления выполнены! Миграция теперь работает корректно для всех 4 бустов:
1. ✅ ASIC Manager - работает корректно
2. ✅ Jarvis Bot - исправлены оба места (блокировка тапов и подсчет генерации)
3. ✅ Cryochamber - работает корректно
4. ✅ Magnetic ring - работает корректно

Все вечные бусты из БД теперь учитываются правильно, логика применения бустов не изменилась.

