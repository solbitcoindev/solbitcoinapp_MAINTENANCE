# Полная миграция tbtc → sbtc: Безопасный план

## 🎯 Цель
Полностью перенести все упоминания `tbtc` на `sbtc` в бэкенде, сохранив работоспособность всей системы.

## ⚠️ КРИТИЧЕСКИ ВАЖНО: Разделение ответственности

### Что МОЖНО менять безопасно:
- ✅ `chart_type` в модели `ChartData` (только для dashboard графиков)
- ✅ Ключи в ответе API `all-charts-dashboard`
- ✅ Названия функций (`add_chart_tbtc` → `add_chart_sbtc`)
- ✅ Комментарии и строки в коде

### Что НЕЛЬЗЯ менять без миграции БД:
- ❌ **`tbtc_wallet`** - поле в модели `UserProfile` (баланс токенов)
- ❌ **`tbtc_address`** - поле в модели `UserProfile` (адрес кошелька)
- ❌ **`total_tbtc_mined`** - поле в модели (если есть)

**Эти поля используются в бизнес-логике и требуют миграции БД!**

## 📋 План миграции (пошагово)

### Этап 1: Подготовка (без изменений в коде)

1. **Создать резервную копию БД**
2. **Протестировать текущую работу системы**
3. **Подготовить скрипт отката изменений**

### Этап 2: Миграция ChartData (БЕЗОПАСНО)

#### Шаг 2.1: Добавить новые варианты в CHART_TYPE_CHOICES

**Файл:** `core/models.py` (строки 1897-1910)

```python
CHART_TYPE_CHOICES = [
    ("station_power", "Station Power"),
    ("network_hashrate", "Network Hashrate"),
    ("active_stations", "Active Stations"),
    ("active_asics", "Active ASICs"),
    ("kw_price", "kW Price"),
    ("tbtc_price", "tBTC Price"),  # Оставить для обратной совместимости
    ("sbtc_price", "sBTC Price"),  # ✅ ДОБАВИТЬ
    ("kw_mined", "kW Mined"),
    ("tbtc_mined", "tBTC Mined"),  # Оставить для обратной совместимости
    ("sbtc_mined", "sBTC Mined"),  # ✅ ДОБАВИТЬ
    ("kw_per_tbtc", "kW per tBTC"),
    ("energy_burned", "Energy Burned"),
    ("tbtc_remaining", "tBTC Remaining"),  # Оставить для обратной совместимости
    ("sbtc_remaining", "sBTC Remaining"),  # ✅ ДОБАВИТЬ
    ("tbtc_staked", "tBTC Staked"),  # Оставить для обратной совместимости
    ("sbtc_staked", "sBTC Staked"),  # ✅ ДОБАВИТЬ
]
```

#### Шаг 2.2: Создать Django миграцию для обновления данных ChartData

**Создать файл:** `core/migrations/XXXX_rename_tbtc_to_sbtc_chartdata.py`

```python
from django.db import migrations

def migrate_chartdata_tbtc_to_sbtc(apps, schema_editor):
    ChartData = apps.get_model('core', 'ChartData')
    
    # Миграция данных
    ChartData.objects.filter(chart_type='tbtc_price').update(chart_type='sbtc_price')
    ChartData.objects.filter(chart_type='tbtc_mined').update(chart_type='sbtc_mined')
    ChartData.objects.filter(chart_type='tbtc_remaining').update(chart_type='sbtc_remaining')
    ChartData.objects.filter(chart_type='tbtc_staked').update(chart_type='sbtc_staked')

def reverse_migration(apps, schema_editor):
    ChartData = apps.get_model('core', 'ChartData')
    
    # Откат изменений
    ChartData.objects.filter(chart_type='sbtc_price').update(chart_type='tbtc_price')
    ChartData.objects.filter(chart_type='sbtc_mined').update(chart_type='tbtc_mined')
    ChartData.objects.filter(chart_type='sbtc_remaining').update(chart_type='tbtc_remaining')
    ChartData.objects.filter(chart_type='sbtc_staked').update(chart_type='tbtc_staked')

class Migration(migrations.Migration):
    dependencies = [
        ('core', 'XXXX_previous_migration'),  # Заменить на последнюю миграцию
    ]

    operations = [
        migrations.RunPython(migrate_chartdata_tbtc_to_sbtc, reverse_migration),
    ]
```

#### Шаг 2.3: Обновить функцию add_chart_tbtc

**Файл:** `core/models.py` (строки 18-26)

```python
def add_chart_sbtc(value: float):  # Переименовать функцию
    today = timezone.now().date()
    with transaction.atomic():
        # Пробуем новый тип, если нет - создаем
        chart_data = ChartData.objects.filter(
            date=today, 
            chart_type="sbtc_mined"
        ).first()
        
        if chart_data:
            ChartData.objects.filter(
                date=today, 
                chart_type="sbtc_mined"
            ).update(value=F("value") + value)
        else:
            # Проверяем старый тип для миграции
            old_chart = ChartData.objects.filter(
                date=today, 
                chart_type="tbtc_mined"
            ).first()
            
            if old_chart:
                # Мигрируем старую запись
                old_chart.chart_type = "sbtc_mined"
                old_chart.value = F("value") + value
                old_chart.save()
            else:
                ChartData.objects.create(
                    date=today, 
                    chart_type="sbtc_mined", 
                    value=value
                )

# Оставить старую функцию для обратной совместимости (опционально)
def add_chart_tbtc(value: float):
    add_chart_sbtc(value)  # Перенаправляем на новую
```

### Этап 3: Обновление API endpoint

#### Шаг 3.1: Обновить all-charts-dashboard

**Файл:** `core/views.py` (строки 6413-6509)

```python
chart_types = [
    "station_power",
    "network_hashrate",
    "active_stations",
    "active_asics",
    "kw_price",
    "sbtc_price",  # ✅ ИЗМЕНИТЬ с tbtc_price
    "kw_mined",
    "sbtc_mined",  # ✅ ИЗМЕНИТЬ с tbtc_mined
    "kw_per_tbtc",
    "energy_burned",
    "sbtc_remaining",  # ✅ ИЗМЕНИТЬ с tbtc_remaining
    "sbtc_staked",  # ✅ ИЗМЕНИТЬ с tbtc_staked
]

sum_types = {
    "kw_mined",
    "sbtc_mined",  # ✅ ИЗМЕНИТЬ с tbtc_mined
    "energy_burned",
}

# В цикле обработки - поддержка обоих форматов для плавной миграции
for chart_type in chart_types:
    # Маппинг для обратной совместимости
    read_types = [chart_type]
    
    # Если новый тип, пробуем и старый
    if chart_type == "sbtc_price":
        read_types = ["sbtc_price", "tbtc_price"]
    elif chart_type == "sbtc_mined":
        read_types = ["sbtc_mined", "tbtc_mined"]
    elif chart_type == "sbtc_remaining":
        read_types = ["sbtc_remaining", "tbtc_remaining"]
    elif chart_type == "sbtc_staked":
        read_types = ["sbtc_staked", "tbtc_staked"]
    
    # Пробуем найти данные по новому типу, если нет - по старому
    queryset = ChartData.objects.filter(chart_type__in=read_types)
    
    # ... остальная логика обработки ...
    
    # Возвращаем с новым ключом
    all_charts_data[chart_type] = chart_data
```

#### Шаг 3.2: Обновить get_total_investor_wallet_balance

**Файл:** `core/views.py` (строки 6619-6622)

```python
def get_total_investor_wallet_balance():
    # Пробуем новый тип, потом старый (для обратной совместимости)
    last = ChartData.objects.filter(chart_type="sbtc_staked").order_by("-date").first()
    if not last:
        last = ChartData.objects.filter(chart_type="tbtc_staked").order_by("-date").first()
    return last.value if last else 0
```

### Этап 4: Обновление скрипта charts.py

**Файл:** `charts.py`

```python
# Строка 152 - обновить на sbtc_price
ChartData.objects.update_or_create(
    chart_type="sbtc_price",  # ✅ ИЗМЕНИТЬ
    date=today,
    defaults={
        "value": float(gecko_data["data"]["attributes"]["base_token_price_usd"]),
    },
)

# Строка 160 - обновить на sbtc_remaining
ChartData.objects.update_or_create(
    chart_type="sbtc_remaining",  # ✅ ИЗМЕНИТЬ
    date=today,
    defaults={"value": get_tbtc_remaining()},
)

# Строка 166 - обновить на sbtc_staked
ChartData.objects.update_or_create(
    chart_type="sbtc_staked",  # ✅ ИЗМЕНИТЬ
    date=today,
    defaults={"value": get_tbtc_staking()},
)
```

### Этап 5: Обновление всех вызовов функций

#### Шаг 5.1: Найти все вызовы add_chart_tbtc

```bash
grep -r "add_chart_tbtc" edit/Backend/
```

Заменить на `add_chart_sbtc` во всех местах.

### Этап 6: Тестирование

1. **Проверить API endpoint:**
   ```bash
   curl https://api.sbtc.mn/api/all-charts-dashboard/?filter_type=all_time
   ```
   Должны вернуться ключи `sbtc_*` вместо `tbtc_*`

2. **Проверить создание новых записей:**
   - Запустить скрипт `charts.py`
   - Проверить, что создаются записи с `sbtc_*`

3. **Проверить бизнес-логику:**
   - Убедиться, что `tbtc_wallet` продолжает работать
   - Проверить все операции с токенами

### Этап 7: Очистка (опционально, после проверки)

После успешного тестирования можно удалить старые варианты из CHART_TYPE_CHOICES:

```python
CHART_TYPE_CHOICES = [
    # ... остальные ...
    ("sbtc_price", "sBTC Price"),  # Оставить только новые
    ("sbtc_mined", "sBTC Mined"),
    ("sbtc_remaining", "sBTC Remaining"),
    ("sbtc_staked", "sBTC Staked"),
    # Удалить старые tbtc_* варианты
]
```

## 🔒 Гарантии безопасности

### Что НЕ изменится:
- ✅ `tbtc_wallet` в UserProfile - остается без изменений
- ✅ `tbtc_address` в UserProfile - остается без изменений
- ✅ Вся бизнес-логика с токенами - не затронута
- ✅ Все API endpoints кроме `all-charts-dashboard` - не затронуты

### Что изменится:
- ⚠️ Типы графиков в ChartData: `tbtc_*` → `sbtc_*`
- ⚠️ Ключи в ответе API `all-charts-dashboard`
- ⚠️ Названия функций для работы с графиками

## 📝 Чеклист выполнения

- [ ] Создать резервную копию БД
- [ ] Добавить новые варианты в CHART_TYPE_CHOICES
- [ ] Создать миграцию Django для ChartData
- [ ] Обновить функцию `add_chart_tbtc` → `add_chart_sbtc`
- [ ] Обновить API endpoint `all-charts-dashboard`
- [ ] Обновить `get_total_investor_wallet_balance`
- [ ] Обновить скрипт `charts.py`
- [ ] Найти и обновить все вызовы `add_chart_tbtc`
- [ ] Протестировать API endpoint
- [ ] Протестировать создание новых записей
- [ ] Протестировать бизнес-логику
- [ ] (Опционально) Удалить старые варианты из CHART_TYPE_CHOICES

## 🚨 Важные предупреждения

1. **НЕ менять `tbtc_wallet`** - это поле модели, требует миграции БД и изменения всей бизнес-логики
2. **Тестировать на dev/staging** перед продакшеном
3. **Иметь план отката** на случай проблем
4. **Мониторить логи** после деплоя

## 📊 Оценка рисков

- **Риск поломки бизнес-логики:** 🟢 НИЗКИЙ (не затрагивает `tbtc_wallet`)
- **Риск потери данных:** 🟡 СРЕДНИЙ (нужна миграция ChartData)
- **Риск проблем с API:** 🟡 СРЕДНИЙ (нужно тестирование)
- **Сложность отката:** 🟢 НИЗКАЯ (есть обратная совместимость)

## ✅ Итоговый вывод

**Миграция безопасна**, если:
1. Следовать плану пошагово
2. Тестировать на каждом этапе
3. Сохранить обратную совместимость
4. НЕ трогать `tbtc_wallet` и `tbtc_address`

