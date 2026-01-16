# Инструкция: Добавление фильтра по статусу блокировки в админке UserProfile

## Анализ текущего кода

### Текущее состояние

1. **Модель UserProfile** (`edit/Backend/sBTC (edited)/core/models.py`):
   - Поле `blocked = models.BooleanField(default=False)` (строка 459)
   - Используется для блокировки пользователей

2. **Админка UserProfileAdmin** (`edit/Backend/sBTC (edited)/core/admin.py`):
   - Класс `UserProfileAdmin` зарегистрирован на строках 142-339
   - Уже есть actions для блокировки/разблокировки:
     - `mark_as_blocked` (строка 264)
     - `mark_as_unblocked` (строка 269)
   - В `list_filter` (строки 211-221) отсутствует фильтр по полю `blocked`

### Текущий list_filter

```python
list_filter = [
    "station_type",
    ("energy", NumericRangeFilter),
    ("kw_wallet", NumericRangeFilter),
    ("tbtc_wallet", NumericRangeFilter),
    ("user_id", NumericRangeFilter),
    ("storage_level", NumericRangeFilter),
    ("generation_level", NumericRangeFilter),
    ("register_date", DateTimeRangeFilter),
    ("referrer__user_id", NumericRangeFilter),
]
```

## Задача

1. Добавить фильтр по полю `blocked` с опциями:
   - **Active** - не заблокированные пользователи (`blocked=False`)
   - **Blocked** - заблокированные пользователи (`blocked=True`)

2. Установить фильтр **Active** по умолчанию при открытии страницы админки

## Реализация

### Шаг 1: Создание кастомного фильтра

Создать кастомный фильтр для более удобного отображения опций "Active" и "Blocked" вместо стандартного "Yes/No".

**Файл:** `edit/Backend/sBTC (edited)/core/admin.py`

**Добавить в начало файла (после импортов, перед классом UserProfileAdmin):**

```python
from django.contrib.admin import SimpleListFilter

class BlockedStatusFilter(SimpleListFilter):
    """
    Кастомный фильтр для статуса блокировки пользователей
    Отображает опции: Active (не заблокированные) и Blocked (заблокированные)
    """
    title = 'Blocked Status'  # Название фильтра в интерфейсе
    parameter_name = 'blocked_status'  # Параметр в URL

    def lookups(self, request, model_admin):
        """
        Возвращает список опций для фильтра
        """
        return (
            ('active', 'Active'),  # (значение, отображаемое название)
            ('blocked', 'Blocked'),
        )

    def queryset(self, request, queryset):
        """
        Фильтрует queryset в зависимости от выбранной опции
        """
        if self.value() == 'active':
            return queryset.filter(blocked=False)
        elif self.value() == 'blocked':
            return queryset.filter(blocked=True)
        # Если ничего не выбрано, возвращаем все записи
        return queryset
```

### Шаг 2: Добавление фильтра в list_filter

**Файл:** `edit/Backend/sBTC (edited)/core/admin.py`

**Найти класс `UserProfileAdmin` и обновить `list_filter`:**

```python
list_filter = [
    BlockedStatusFilter,  # Добавить в начало списка
    "station_type",
    ("energy", NumericRangeFilter),
    ("kw_wallet", NumericRangeFilter),
    ("tbtc_wallet", NumericRangeFilter),
    ("user_id", NumericRangeFilter),
    ("storage_level", NumericRangeFilter),
    ("generation_level", NumericRangeFilter),
    ("register_date", DateTimeRangeFilter),
    ("referrer__user_id", NumericRangeFilter),
]
```

### Шаг 3: Установка фильтра Active по умолчанию

Для установки фильтра "Active" по умолчанию нужно переопределить метод `get_queryset` в классе `UserProfileAdmin`.

**Файл:** `edit/Backend/sBTC (edited)/core/admin.py`

**Добавить метод в класс `UserProfileAdmin` (после метода `short_first_name`, примерно после строки 209):**

```python
def get_queryset(self, request):
    """
    Переопределяем queryset для установки фильтра Active по умолчанию
    """
    qs = super().get_queryset(request)
    
    # Проверяем, есть ли уже выбранный фильтр в параметрах запроса
    # Если фильтр не установлен, применяем фильтр Active по умолчанию
    if 'blocked_status' not in request.GET:
        # Устанавливаем фильтр Active (не заблокированные пользователи)
        qs = qs.filter(blocked=False)
    
    return qs
```

**Альтернативный вариант (более явный):**

Если нужно, чтобы фильтр всегда был активен и отображался в интерфейсе как выбранный, можно использовать другой подход:

```python
def get_queryset(self, request):
    """
    Переопределяем queryset для установки фильтра Active по умолчанию
    """
    qs = super().get_queryset(request)
    
    # Если фильтр не установлен в URL, устанавливаем его явно
    if 'blocked_status' not in request.GET:
        # Устанавливаем фильтр Active
        qs = qs.filter(blocked=False)
        # Можно также установить параметр в request.GET для отображения в интерфейсе
        # Но это может вызвать проблемы с редиректами, поэтому лучше оставить как есть
    
    return qs
```

### Шаг 4: Обновление changelist_view (опционально)

Если нужно, чтобы фильтр отображался как выбранный в интерфейсе, можно переопределить `changelist_view`:

```python
def changelist_view(self, request, extra_context=None):
    """
    Переопределяем changelist_view для установки фильтра Active по умолчанию
    """
    # Если фильтр не установлен, устанавливаем его
    if 'blocked_status' not in request.GET:
        # Создаем копию GET параметров
        get_params = request.GET.copy()
        get_params['blocked_status'] = 'active'
        # Перенаправляем с установленным фильтром
        from django.http import HttpResponseRedirect
        from django.urls import reverse
        url = reverse('admin:core_userprofile_changelist')
        return HttpResponseRedirect(f'{url}?{get_params.urlencode()}')
    
    return super().changelist_view(request, extra_context)
```

**Рекомендация:** Использовать вариант с `get_queryset` (Шаг 3), так как он проще и не требует редиректов.

## Итоговый код

### Полный код изменений в admin.py

1. **Импорты (добавить после существующих импортов):**
```python
from django.contrib.admin import SimpleListFilter
```

2. **Класс фильтра (добавить перед классом UserProfileAdmin):**
```python
class BlockedStatusFilter(SimpleListFilter):
    title = 'Blocked Status'
    parameter_name = 'blocked_status'

    def lookups(self, request, model_admin):
        return (
            ('active', 'Active'),
            ('blocked', 'Blocked'),
        )

    def queryset(self, request, queryset):
        if self.value() == 'active':
            return queryset.filter(blocked=False)
        elif self.value() == 'blocked':
            return queryset.filter(blocked=True)
        return queryset
```

3. **Обновить list_filter в UserProfileAdmin:**
```python
list_filter = [
    BlockedStatusFilter,  # Добавить в начало
    "station_type",
    # ... остальные фильтры
]
```

4. **Добавить метод get_queryset в UserProfileAdmin:**
```python
def get_queryset(self, request):
    qs = super().get_queryset(request)
    if 'blocked_status' not in request.GET:
        qs = qs.filter(blocked=False)
    return qs
```

## Тестирование

После внесения изменений:

1. Открыть страницу админки: `https://api.sbtc.mn/admpan12453/core/userprofile/`
2. Проверить, что:
   - В области "Filter" появился фильтр "Blocked Status" с опциями "Active" и "Blocked"
   - По умолчанию отображаются только не заблокированные пользователи (Active)
   - При выборе "Blocked" отображаются только заблокированные пользователи
   - При выборе "Active" отображаются только не заблокированные пользователи

## Примечания

- Фильтр будет работать независимо от других фильтров
- При первом открытии страницы будет автоматически применен фильтр "Active"
- Пользователь может снять фильтр, выбрав "All" (если нужно, можно убрать эту опцию)
- Если нужно, чтобы фильтр всегда был активен, можно модифицировать `get_queryset` для принудительной фильтрации
