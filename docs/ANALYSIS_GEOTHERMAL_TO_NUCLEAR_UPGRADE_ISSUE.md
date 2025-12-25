# Анализ проблемы улучшения Geothermal → Nuclear Power Plant

## Проблема

При улучшении с Geothermal power plant (уровень 4) на Nuclear power plant (уровень 5):
- Фронт показывает успешное улучшение
- Новая станция не начинает стройку
- Не списываются активы за улучшение
- Код не помечается как использованный
- В UserStation не появляется запись о созданной станции

При этом крафт Thermonuclear power plant работает корректно.

## Анализ кода

### Метод `upgrade_station()` в `core/models.py`

#### Логика определения уровня станции (строки 1042-1063)

```python
station_levels = [
    "Boiler house",           # 0 -> уровень 1
    "Coal power plant",       # 1 -> уровень 2
    "Thermal power plant",    # 2 -> уровень 3
    "Geothermal power plant", # 3 -> уровень 4
    "Nuclear power plant",    # 4 -> уровень 5
    "Thermonuclear power plant", # 5 -> уровень 6
    ...
]

next_station_level = station_levels.index(next_station_type) + 1
is_level_5_or_higher = next_station_level >= 5
```

Для Nuclear power plant:
- `index("Nuclear power plant")` = 4
- `next_station_level` = 4 + 1 = 5
- `is_level_5_or_higher` = 5 >= 5 = **True** ✓

#### Проблема: Обработка исключения ValueError (строки 1059-1063)

```python
try:
    next_station_level = station_levels.index(next_station_type) + 1
    is_level_5_or_higher = next_station_level >= 5
except ValueError:
    # Если next_station_type не найден в списке
    is_level_5_or_higher = False  # ❌ ПРОБЛЕМА!
```

**Если `next_station_type` не найден в списке `station_levels`, то:**
- `is_level_5_or_higher` устанавливается в `False`
- Код попадает в блок `else` (строка 1274)
- Блок `else` НЕ создает UserStation
- Ресурсы списываются, но UserStation не создается

#### Логика обработки кода (строки 1082-1197)

```python
if requires_code:
    if sol_payment_signature and station_upgrade_payment:
        # Помечаем SOL платеж как использованный
    elif upgrade_code:
        # Помечаем код как использованный (строки 1189-1195)
    else:
        # ⚠️ ПРЕДУПРЕЖДЕНИЕ, но код продолжает выполняться!
        action_logger.warning("requires_code=True but neither code nor SOL payment was provided/verified")
```

**Проблема:** Если `requires_code=True`, но ни код, ни SOL платеж не были предоставлены/проверены, то:
- Выводится предупреждение
- Код продолжает выполняться
- Код не помечается как использованный
- Но метод должен был вернуть False в строке 1115!

#### Логика создания UserStation (строки 1203-1273)

```python
if is_level_5_or_higher:
    # Создаем UserStation
    user_station = create_user_station(...)
    # Обновляем UserProfile
    UserProfile.objects.filter(...).update(...)
else:
    # Для уровня 1-4 - обновляем напрямую (НЕ создаем UserStation)
    UserProfile.objects.filter(...).update(...)
```

## Возможные причины проблемы

### 1. `next_station_type` не найден в списке `station_levels`

**Причины:**
- Несоответствие регистра (например, "Nuclear Power Plant" vs "Nuclear power plant")
- Лишние пробелы или символы
- `get_next_station_type()` возвращает другое значение

**Решение:** Проверить логи и убедиться, что `next_station_type` точно соответствует значению в списке.

### 2. Код не был передан, но требуется

**Причины:**
- `requires_code=True` для Nuclear power plant
- Код не был передан в запросе
- Метод должен вернуть False в строке 1115, но фронт показывает успех

**Решение:** Проверить, что фронт правильно обрабатывает ошибку и не показывает успех, если метод вернул False.

### 3. Исключение при создании UserStation или обновлении UserProfile

**Причины:**
- Исключение происходит в блоке try-except (строки 1206-1225 или 1234-1262)
- Исключение пробрасывается (строка 1225 или 1262)
- Транзакция откатывается
- Но фронт показывает успех (возможно, из-за ошибки в обработке исключений)

**Решение:** Проверить логи на наличие исключений при создании UserStation или обновлении UserProfile.

### 4. `is_level_5_or_higher` вычисляется неправильно

**Причины:**
- `next_station_type` имеет другое значение, чем ожидается
- Исключение ValueError происходит, и `is_level_5_or_higher` устанавливается в False

**Решение:** Добавить дополнительное логирование для проверки значения `next_station_type` и результата вычисления `is_level_5_or_higher`.

## Рекомендации по исправлению

### 1. Добавить проверку перед блоком else

```python
if is_level_5_or_higher:
    # Создаем UserStation
    ...
else:
    # Проверяем, что это действительно уровень 1-4
    if next_station_level > 0 and next_station_level < 5:
        # Для уровня 1-4 - обновляем напрямую
        ...
    else:
        # ОШИБКА: Не удалось определить уровень станции
        action_logger.error(f"UPGRADE_STATION: Cannot determine station level for {next_station_type}")
        return False, f"Cannot determine station level for {next_station_type}"
```

### 2. Улучшить обработку исключения ValueError

```python
try:
    next_station_level = station_levels.index(next_station_type) + 1
    is_level_5_or_higher = next_station_level >= 5
except ValueError:
    action_logger.error(f"UPGRADE_STATION: ERROR - next_station_type '{next_station_type}' not found in station_levels list!")
    action_logger.error(f"UPGRADE_STATION: station_levels={station_levels}")
    # НЕ продолжаем выполнение, возвращаем ошибку
    return False, f"Station type '{next_station_type}' not found in configuration"
```

### 3. Исправить логику обработки кода

```python
if requires_code:
    if sol_payment_signature and station_upgrade_payment:
        # Помечаем SOL платеж как использованный
    elif upgrade_code:
        # Помечаем код как использованный
    else:
        # ОШИБКА: Код требуется, но не был предоставлен/проверен
        action_logger.error("UPGRADE_STATION: requires_code=True but neither code nor SOL payment was provided/verified")
        return False, "Code or SOL payment required but not provided/verified"
```

### 4. Добавить дополнительное логирование

```python
action_logger.info(f"UPGRADE_STATION: next_station_type='{next_station_type}'")
action_logger.info(f"UPGRADE_STATION: next_station_type in station_levels: {next_station_type in station_levels}")
action_logger.info(f"UPGRADE_STATION: is_level_5_or_higher={is_level_5_or_higher}")
```

## Сравнение с рабочим крафтом Thermonuclear

В методе `craft_station()` (строки 2914-3063):
- Код помечается как использованный ПЕРЕД списанием ресурсов (строки 2977-2981)
- UserStation создается ПЕРЕД обновлением UserProfile (строки 3009-3014)
- Ресурсы списываются ПОСЛЕ создания UserStation (строки 3036-3039)
- UserProfile обновляется ПОСЛЕ создания UserStation (строки 3036-3059)

В методе `upgrade_station()`:
- Код помечается как использованный ПОСЛЕ проверки ресурсов (строки 1182-1197)
- UserStation создается ПОСЛЕ проверки ресурсов (строки 1213-1219)
- Ресурсы списываются ВМЕСТЕ с обновлением UserProfile (строки 1238-1252)

**Разница:** В `craft_station()` все операции выполняются в правильном порядке, а в `upgrade_station()` порядок может быть неправильным.

## Выводы

Основная проблема, скорее всего, в том, что:
1. `next_station_type` не найден в списке `station_levels`, и `is_level_5_or_higher` устанавливается в `False`
2. Код попадает в блок `else` (строка 1274), который не создает UserStation
3. Или происходит исключение при создании UserStation или обновлении UserProfile, но оно не обрабатывается правильно

Рекомендуется:
1. Проверить логи на наличие ошибок
2. Добавить дополнительное логирование для отладки
3. Исправить обработку исключения ValueError
4. Улучшить логику обработки кода

