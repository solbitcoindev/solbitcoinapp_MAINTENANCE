# План изменения tbtc_* на sbtc_* в бэкенде

## ⚠️ ВАЖНО: Что НЕ затронет переименование

**Переименование `tbtc_*` → `sbtc_*` касается ТОЛЬКО типов графиков в модели `ChartData` для dashboard API.**

### НЕ затронуто (безопасно):
- ✅ **`tbtc_wallet`** - поле в модели `UserProfile` (баланс токенов пользователя) - **НЕ ИЗМЕНЯЕТСЯ**
- ✅ **`tbtc_address`** - поле в модели `UserProfile` - **НЕ ИЗМЕНЯЕТСЯ**
- ✅ **Вся бизнес-логика** работы с кошельками пользователей (`user_profile.tbtc_wallet`)
- ✅ **Операции с токенами** (пополнение, вывод, транзакции)
- ✅ **Платежи и покупки** (используют `tbtc_wallet`)
- ✅ **Реферальная система** (использует `tbtc_wallet`)
- ✅ **Задачи и награды** (используют `tbtc_wallet`)
- ✅ **Все API endpoints**, кроме `all-charts-dashboard`

### Затронуто (требует изменений):
- ⚠️ **`chart_type`** в модели `ChartData` (только для dashboard графиков)
- ⚠️ **Ключи в ответе API** `all-charts-dashboard` (`tbtc_price`, `tbtc_mined`, `tbtc_remaining`, `tbtc_staked`)

## Анализ текущего состояния

### 1. Места использования `tbtc_*` в коде:

#### A. Модель ChartData (`core/models.py`)
- **CHART_TYPE_CHOICES** (строки 1897-1910):
  - `"tbtc_price"` → нужно изменить на `"sbtc_price"`
  - `"tbtc_mined"` → нужно изменить на `"sbtc_mined"`
  - `"tbtc_remaining"` → нужно изменить на `"sbtc_remaining"`
  - `"tbtc_staked"` → нужно изменить на `"sbtc_staked"`

- **Функция add_chart_tbtc** (строки 18-26):
  - Использует `chart_type="tbtc_mined"` → изменить на `"sbtc_mined"`

#### B. API Endpoint `all-charts-dashboard` (`core/views.py`)
- **Строки 6413-6426**: Список `chart_types` содержит:
  - `"tbtc_price"` → изменить на `"sbtc_price"`
  - `"tbtc_mined"` → изменить на `"sbtc_mined"`
  - `"tbtc_remaining"` → изменить на `"sbtc_remaining"`
  - `"tbtc_staked"` → изменить на `"sbtc_staked"`

- **Строка 6429**: `sum_types` содержит `"tbtc_mined"` → изменить на `"sbtc_mined"`

- **Строка 6509**: Ответ API возвращает `all_charts_data` с ключами `tbtc_*` → нужно изменить ключи на `sbtc_*`

#### C. Скрипт обновления графиков (`charts.py`)
- **Строка 152**: `chart_type="tbtc_price"` → изменить на `"sbtc_price"`
- **Строка 160**: `chart_type="tbtc_remaining"` → изменить на `"sbtc_remaining"`
- **Строка 166**: `chart_type="tbtc_staked"` → изменить на `"sbtc_staked"`

#### D. Функция получения баланса (`core/views.py`)
- **Строка 6620**: `chart_type="tbtc_staked"` → изменить на `"sbtc_staked"`

## План изменений

### Вариант 1: Полная замена (рекомендуется с миграцией данных)

1. **Создать миграцию Django** для:
   - Обновления существующих записей ChartData с `tbtc_*` на `sbtc_*`
   - Обновления CHART_TYPE_CHOICES в модели

2. **Изменить код**:
   - `core/models.py`: Обновить CHART_TYPE_CHOICES и функцию `add_chart_tbtc`
   - `core/views.py`: Обновить список chart_types и ключи в ответе API
   - `charts.py`: Обновить chart_type при создании записей
   - `core/views.py`: Обновить функцию `get_total_investor_wallet_balance`

### Вариант 2: Поддержка обоих форматов (обратная совместимость)

1. **Добавить новые варианты в CHART_TYPE_CHOICES** (не удаляя старые)
2. **В API endpoint** делать маппинг:
   - Читать данные по старым ключам `tbtc_*`
   - Возвращать в ответе с новыми ключами `sbtc_*`
3. **Постепенно мигрировать** создание новых записей на `sbtc_*`

## Рекомендуемый подход

**Вариант 2** - более безопасный, так как:
- Не сломает существующие данные
- Позволит постепенную миграцию
- Фронтенд уже поддерживает оба формата

### Шаги реализации (Вариант 2):

1. **Обновить `core/models.py`**:
```python
CHART_TYPE_CHOICES = [
    # ... существующие ...
    ("sbtc_price", "sBTC Price"),  # Добавить новый
    ("sbtc_mined", "sBTC Mined"),  # Добавить новый
    ("sbtc_remaining", "sBTC Remaining"),  # Добавить новый
    ("sbtc_staked", "sBTC Staked"),  # Добавить новый
    # Старые оставить для обратной совместимости
]
```

2. **Обновить `core/views.py` - all-charts-dashboard**:
```python
chart_types = [
    "station_power",
    "network_hashrate",
    "active_stations",
    "active_asics",
    "kw_price",
    "sbtc_price",  # Новый
    "kw_mined",
    "sbtc_mined",  # Новый
    "kw_per_tbtc",
    "energy_burned",
    "sbtc_remaining",  # Новый
    "sbtc_staked",  # Новый
]

# В цикле обработки добавить маппинг:
for chart_type in chart_types:
    # Читаем данные (поддерживаем старые ключи)
    read_type = chart_type
    if chart_type == "sbtc_price":
        read_type = "tbtc_price"
    elif chart_type == "sbtc_mined":
        read_type = "tbtc_mined"
    elif chart_type == "sbtc_remaining":
        read_type = "tbtc_remaining"
    elif chart_type == "sbtc_staked":
        read_type = "tbtc_staked"
    
    queryset = ChartData.objects.filter(chart_type=read_type, ...)
    # ... обработка ...
    all_charts_data[chart_type] = chart_data  # Возвращаем с новым ключом
```

3. **Обновить `charts.py`**:
```python
# Использовать новые chart_type
ChartData.objects.update_or_create(
    chart_type="sbtc_price",  # Было tbtc_price
    ...
)
```

4. **Обновить `core/models.py` - add_chart_tbtc**:
```python
def add_chart_sbtc(value: float):  # Переименовать функцию
    today = timezone.now().date()
    with transaction.atomic():
        if ChartData.objects.filter(date=today, chart_type="sbtc_mined").first():
            ChartData.objects.filter(date=today, chart_type="sbtc_mined").update(
                value=F("value") + value
            )
        else:
            ChartData.objects.create(date=today, chart_type="sbtc_mined", value=value)
```

5. **Обновить `core/views.py` - get_total_investor_wallet_balance**:
```python
def get_total_investor_wallet_balance():
    # Пробуем новый, потом старый
    last = ChartData.objects.filter(chart_type="sbtc_staked").order_by("-date").first()
    if not last:
        last = ChartData.objects.filter(chart_type="tbtc_staked").order_by("-date").first()
    return last.value if last else 0
```

## Файлы для изменения:

1. `edit/Backend/sBTC (edited)/core/models.py`
   - CHART_TYPE_CHOICES (строки 1897-1910)
   - Функция add_chart_tbtc (строки 18-26)

2. `edit/Backend/sBTC (edited)/core/views.py`
   - all-charts-dashboard endpoint (строки 6413-6509)
   - get_total_investor_wallet_balance (строки 6619-6622)

3. `edit/Backend/sBTC (edited)/charts.py`
   - Обновление tbtc_price (строка 152)
   - Обновление tbtc_remaining (строка 160)
   - Обновление tbtc_staked (строка 166)

## Важные замечания:

1. **Безопасность изменений**: Переименование НЕ затронет бизнес-логику, так как:
   - `tbtc_wallet` в UserProfile остается без изменений
   - Все операции с токенами пользователей работают через `tbtc_wallet`
   - Изменяются только типы графиков для dashboard

2. **Миграция данных**: Если выбираете Вариант 1, нужно создать скрипт миграции для обновления существующих записей ChartData в БД

3. **Обратная совместимость**: Вариант 2 безопаснее, но требует поддержки обоих форматов

4. **Тестирование**: После изменений проверить:
   - API `all-charts-dashboard` возвращает правильные данные с новыми ключами
   - Dashboard на фронтенде отображает данные корректно
   - Бизнес-логика с `tbtc_wallet` продолжает работать (не должна быть затронута)

5. **Фронтенд**: Уже готов к обоим форматам (fallback на старые поля)

## Вывод: Безопасность изменений

✅ **Переименование НЕ сломает логику работы бэкенда**, потому что:
- Изменяются только типы графиков в `ChartData` (для визуализации)
- НЕ изменяются поля моделей (`tbtc_wallet`, `tbtc_address`)
- НЕ изменяется бизнес-логика работы с токенами
- НЕ изменяются другие API endpoints

Это чисто косметическое изменение для единообразия названий в dashboard API.

