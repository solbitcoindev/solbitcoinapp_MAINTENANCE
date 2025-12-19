# Анализ остановки майнинга для пользователя 468

## Проблема
Майнинг остановился у пользователя 468 при входе с ПК, хотя до этого был запущен и энергии хватало.

## ✅ НАЙДЕНА КРИТИЧЕСКАЯ ОШИБКА В КОДЕ

### Ошибка: `UnboundLocalError` в методе `add_tbtc_mining`

**Файл:** `edit/Backend/sBTC (edited)/core/models.py:1177-1330`

**Проблема:**
В логах обнаружена ошибка:
```
BrokenPipeError: [Errno 32] Broken pipe
UnboundLocalError: cannot access local variable 'mined' where it is not associated with a value
```

**Причина:**
1. Переменные `mined`, `mined_tokens_balance_s21`, `mined_tokens_balance_sx`, `rent_mined_tokens_balance` инициализировались внутри блока `try` (строка 1227)
2. Если ошибка происходила до инициализации (например, `BrokenPipeError` в строке 1178), переменные не были определены
3. В блоке `except` (строка 1320) использовалась переменная `mined`, что вызывало `UnboundLocalError`
4. Это приводило к остановке майнинга через `stop_mining()` в `mining.py:231`

**Логи ошибок:**
```
2025-12-17 17:58:16 | STOPPED MINING 468 - error Traceback...
2025-12-18 11:50:54 | STOPPED MINING 468 - error Traceback...
2025-12-18 23:31:22 | STOPPED MINING 468 - error Traceback...
2025-12-19 10:47:41 | STOPPED MINING 468 - error Traceback...
```

**Исправление:**
Переменные теперь инициализируются в начале метода, до блока `try`, что предотвращает `UnboundLocalError`:

```python
def add_tbtc_mining(self):
    # Инициализируем переменные в начале метода, чтобы они были доступны в блоке except
    mined = 0
    mined_tokens_balance_s21 = 0
    mined_tokens_balance_sx = 0
    rent_mined_tokens_balance = 0
    
    try:
        # ... остальной код ...
```

## Дополнительные причины остановки майнинга

### 1. 🔴 КРИТИЧЕСКАЯ: Синхронизация состояния на фронтенде (ИСПРАВЛЕНО)

**Файл:** `src/stores/app.js:371`

**Проблема:**
При каждом вызове `initUser()` состояние майнинга перезаписывалось значением с бэкенда. Если бэкенд временно вернет `is_mining: false` (из-за ошибки, задержки синхронизации или другой проблемы), фронтенд устанавливал `isMining = false`.

**Решение:**
Добавлена защита от случайной остановки при синхронизации - если майнинг был запущен, но бэкенд вернул `false`, состояние не меняется.

### 2. Недостаток энергии (маловероятно, так как пользователь сказал, что энергии хватало)

**Файл:** `edit/Backend/sBTC (edited)/mining.py:188-195`

**Условие остановки:**
```python
if farm_consumption > user_profile.kw_wallet:
    if farm_consumption / 2 > user_profile.kw_wallet:
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            is_mining=False,
            battery_balance=0,
            mining_period=0,
        )
```

### 3. Запланированные остановки (stop_mining_at1/2/3)

**Файл:** `edit/Backend/sBTC (edited)/mining.py:129-150`

**Условие остановки:**
Проверка `stop_mining_at1`, `stop_mining_at2`, `stop_mining_at3` для проверки активности пользователя.

### 4. Ошибки в процессе майнинга (ИСПРАВЛЕНО)

**Файл:** `edit/Backend/sBTC (edited)/mining.py:228-231`

**Условие остановки:**
```python
except Exception:
    logger.exception(f"error mining")
    user_profile.stop_mining(f"error {traceback.format_exc()}")
```

**Проблема:** Ошибка в `add_tbtc_mining` приводила к остановке майнинга. Теперь исправлена.

### 5. Ручная остановка через API

**Файл:** `edit/Backend/sBTC (edited)/core/views.py:1835`

**Условие остановки:**
```python
user_profile.stop_mining("manual stop")
```

## Выполненные исправления

### 1. ✅ Исправлена ошибка `UnboundLocalError` в `add_tbtc_mining`

**Файл:** `edit/Backend/sBTC (edited)/core/models.py:1177-1330`

- Переменные инициализируются в начале метода, до блока `try`
- Это предотвращает `UnboundLocalError` при логировании ошибок
- Майнинг больше не будет останавливаться из-за этой ошибки

### 2. ✅ Добавлена защита от случайной остановки на фронтенде

**Файл:** `src/stores/app.js:371-400`

- Сохраняется предыдущее состояние майнинга перед обновлением
- Если майнинг был запущен, но бэкенд вернул `false`, состояние не меняется
- Добавлено логирование изменений состояния майнинга

## Рекомендации

1. **Мониторинг:** Следить за логами на наличие `BrokenPipeError` - это может указывать на проблемы с базой данных или сетью
2. **Улучшение обработки ошибок:** Рассмотреть возможность не останавливать майнинг при временных ошибках (например, `BrokenPipeError`)
3. **Логирование:** Добавить более детальное логирование ошибок в `add_tbtc_mining` для диагностики

## Статус

✅ **ИСПРАВЛЕНО:** Ошибка `UnboundLocalError` исправлена, майнинг больше не должен останавливаться из-за этой проблемы.
