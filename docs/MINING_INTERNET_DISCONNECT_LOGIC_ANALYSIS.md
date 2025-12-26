# Анализ логики отключения интернета в майнинге

## Проблема
Пользователи жалуются, что интернет отключается очень часто в течение 24 часов, хотя по задумке должно быть максимум 3 отключения за 24 часа майнинга.

## Требования к функционалу
- Интернет должен отключаться не больше **3 раз** в течение 24 часов майнинга
- В течение 24 часов может быть 1, 2 или 3 отключения, но 3 - это максимум
- **ВАЖНО:** Интернет НЕ должен отключаться при активном ASIC Manager
- Переменные: `stop_mining_at1`, `stop_mining_at2`, `stop_mining_at3`, `stop_mining_next`

## Анализ кода

### 1. Функция генерации дат остановки

**Файл:** `edit/Backend/sBTC (edited)/core/models.py:1332-1377`

```1332:1377:edit/Backend/sBTC (edited)/core/models.py
    def upd_stopper(self):
        # ЛОГИКА: Даты остановки должны генерироваться и без менеджера.
        # Если менеджер активен — сами остановки не сработают (проверка в mining.py),
        # но даты можно генерировать; при отсутствии менеджера они нужны для триггера.
        active_boosts = self.get_active_boosts()
        is_manager_active = 'asic_manager' in active_boosts

        manager = Booster.objects.filter(slug="asic_manager").first()
        stop_count = max(int(manager.n1), 1) if manager and manager.n1 and manager.n1.isdigit() else 3
        now = timezone.now()
        
        # Генерируем даты остановки если их нет или если прошли старые
        # Также генерируем если все даты None (буст был отключен и включен заново)
        should_generate = (
            self.stop_mining_next is None or 
            self.stop_mining_next.date() <= now.date() or
            (self.stop_mining_at1 is None and self.stop_mining_at2 is None and self.stop_mining_at3 is None)
        )
        
        if should_generate:
            dates = generate_random_dates(now, n=stop_count)
            UserProfile.objects.filter(user_id=self.user_id).update(
                stop_mining_next=now + timedelta(days=1),
                stop_mining_at1=dates.pop(0) if dates else None,
                stop_mining_at2=dates.pop(0) if dates else None,
                stop_mining_at3=dates.pop(0) if dates else None,
            )
            self.refresh_from_db()

        UserProfile.objects.filter(user_id=self.user_id).update(
            stop_mining_at1=(
                None
                if (self.stop_mining_at1 and self.stop_mining_at1 < now)
                else self.stop_mining_at1
            ),
            stop_mining_at2=(
                None
                if (self.stop_mining_at2 and self.stop_mining_at2 < now)
                else self.stop_mining_at2
            ),
            stop_mining_at3=(
                None
                if (self.stop_mining_at3 and self.stop_mining_at3 < now)
                else self.stop_mining_at3
            ),
        )
```

### 2. Проверка остановки майнинга

**Файл:** `edit/Backend/sBTC (edited)/mining.py:136-158`

```136:158:edit/Backend/sBTC (edited)/mining.py
            if not is_active_manager and not user_profile.mining_was_stopped:
                if (
                    (
                        user_profile.stop_mining_at1
                        and user_profile.stop_mining_at1 < timezone.now()
                    )
                    or (
                        user_profile.stop_mining_at2
                        and user_profile.stop_mining_at2 < timezone.now()
                    )
                    or (
                        user_profile.stop_mining_at3
                        and user_profile.stop_mining_at3 < timezone.now()
                    )
                ):
                    user_profile.upd_stopper()
                    UserProfile.objects.filter(user_id=user_profile.user_id).update(
                        mining_was_stopped=True,
                        mining_last_stopped=timezone.now(),
                    )
                    user_profile.refresh_from_db()
                    send_mining_stopped_email(user_profile)
                    continue
```

### 3. Вызовы upd_stopper()

Метод `upd_stopper()` вызывается в следующих местах:

1. **При остановке майнинга** (`mining.py:151`) - когда срабатывает одна из дат остановки
2. **При обновлении периода майнинга** (`mining.py:170`) - каждые 30-60 минут (когда `mining_period` истекает)
3. **При перезапуске майнинга** (`views.py:5830`) - когда пользователь перезапускает майнинг после остановки
4. **При других действиях пользователя** (`views.py:1689, 4115`)

## Найденные логические ошибки

### ❌ ОШИБКА #1: Частая регенерация дат при обновлении периода майнинга

**Проблема:**
Метод `upd_stopper()` вызывается каждые 30-60 минут при обновлении периода майнинга (строка 170 в `mining.py`). При каждом вызове проверяется условие `should_generate`, и если оно выполняется, генерируются **новые даты остановки**.

**Условие генерации (строка 1345-1349):**
```python
should_generate = (
    self.stop_mining_next is None or 
    self.stop_mining_next.date() <= now.date() or  # ⚠️ ПРОБЛЕМА: сравнение по ДАТЕ, не по времени!
    (self.stop_mining_at1 is None and self.stop_mining_at2 is None and self.stop_mining_at3 is None)
)
```

**Сценарий проблемы:**
1. Майнинг запущен в 10:00, генерируются даты остановки на сегодня (например, 14:00, 18:00, 22:00)
2. Устанавливается `stop_mining_next = now + timedelta(days=1)` = завтра 10:00
3. В 10:30 обновляется период майнинга → вызывается `upd_stopper()`
4. Проверка: `stop_mining_next.date() <= now.date()` → `завтра <= сегодня` → `False` ✅ (пока нормально)
5. Но если `stop_mining_next` был установлен на сегодняшнюю дату (из-за другой логики), то условие может сработать
6. Если все даты `None` (например, после очистки), то генерируются новые даты

**Последствие:** Даты могут регенерироваться несколько раз в течение дня, что приводит к большему количеству остановок, чем планировалось.

---

### ❌ ОШИБКА #2: Регенерация дат при остановке майнинга

**Проблема:**
Когда майнинг останавливается (строка 151 в `mining.py`), вызывается `upd_stopper()`. В этом методе:
1. Сначала проверяется условие `should_generate`
2. Если условие выполняется, генерируются **новые даты** (даже если старые еще не все сработали)
3. Затем очищаются прошедшие даты

**Сценарий проблемы:**
1. Генерируются даты: `stop_mining_at1 = 14:00`, `stop_mining_at2 = 18:00`, `stop_mining_at3 = 22:00`
2. В 14:00 срабатывает первая остановка → вызывается `upd_stopper()`
3. Проверка: `stop_mining_at1 is None and stop_mining_at2 is None and stop_mining_at3 is None` → `False` (есть еще 2 даты)
4. Но если `stop_mining_next.date() <= now.date()` (например, из-за предыдущей генерации), то генерируются **новые даты**
5. Новые даты могут быть на сегодня же (например, 15:00, 19:00, 23:00)
6. В итоге за день может быть 6 остановок вместо 3!

**Последствие:** При каждой остановке могут генерироваться новые даты, что приводит к превышению лимита в 3 остановки.

---

### ❌ ОШИБКА #3: Регенерация дат при перезапуске майнинга

**Проблема:**
При перезапуске майнинга (`views.py:5830`) вызывается `upd_stopper()`, который может сгенерировать новые даты, даже если пользователь только что перезапустил майнинг после остановки.

**Сценарий проблемы:**
1. Майнинг остановился в 14:00 (первая остановка)
2. Пользователь перезапускает майнинг в 14:05
3. Вызывается `upd_stopper()`
4. Если условие `should_generate` выполняется, генерируются новые даты на сегодня (например, 16:00, 20:00, 00:00)
5. В итоге за день может быть больше 3 остановок

**Последствие:** Каждый перезапуск может генерировать новые даты остановки, что нарушает лимит в 3 остановки за 24 часа.

---

### ❌ ОШИБКА #4: Нет проверки 24-часового окна

**Проблема:**
Логика не проверяет, что даты генерируются только один раз в 24 часа. Условие `stop_mining_next.date() <= now.date()` проверяет только **дату**, а не **время**.

**Сценарий проблемы:**
1. Майнинг запущен в 10:00, генерируются даты, `stop_mining_next = завтра 10:00`
2. В 23:00 обновляется период майнинга → вызывается `upd_stopper()`
3. Проверка: `stop_mining_next.date() <= now.date()` → `завтра <= сегодня` → `False` ✅
4. Но если `stop_mining_next` был установлен на сегодняшнюю дату (например, из-за бага), то условие сработает
5. Генерируются новые даты на сегодня же (23:30, 00:00, 00:30)
6. В итоге за последние часы может быть больше остановок

**Последствие:** Даты могут генерироваться несколько раз в течение дня, если `stop_mining_next` установлен неправильно.

---

### ❌ ОШИБКА #5: Очистка дат происходит после генерации

**Проблема:**
В методе `upd_stopper()` сначала генерируются новые даты (строки 1351-1359), а затем очищаются прошедшие даты (строки 1361-1377). Это означает, что если генерируются новые даты, а затем сразу же очищаются (если они в прошлом), то может возникнуть ситуация, когда все даты становятся `None`, и при следующем вызове генерируются новые даты.

**Сценарий проблемы:**
1. Генерируются даты: `stop_mining_at1 = 14:00`, `stop_mining_at2 = 18:00`, `stop_mining_at3 = 22:00`
2. В 15:00 вызывается `upd_stopper()` (например, при обновлении периода)
3. Проверка: `should_generate` → если условие выполняется, генерируются новые даты
4. Но если новые даты генерируются на сегодня (например, 16:00, 20:00, 00:00), а старые даты (14:00, 18:00, 22:00) еще не все прошли, то:
   - Старые даты перезаписываются новыми
   - Но затем в блоке очистки (строки 1361-1377) проверяются **старые значения** из `self.stop_mining_at1/2/3` (до обновления БД)
   - После `refresh_from_db()` в строке 1359, значения обновляются, но логика очистки работает со старыми значениями

**Последствие:** Может возникнуть рассинхронизация между сгенерированными датами и очисткой прошедших дат.

---

### ❌ ОШИБКА #6: Нет отслеживания времени начала 24-часового окна

**Проблема:**
Логика не отслеживает, когда началось 24-часовое окно майнинга. Переменная `stop_mining_next` устанавливается на `now + timedelta(days=1)`, но это не гарантирует, что даты генерируются только один раз в 24 часа.

**Требование:** Даты должны генерироваться один раз в 24 часа с момента начала майнинга или с момента последней генерации.

**Текущая логика:** Даты генерируются, если:
- `stop_mining_next is None` (первый раз)
- `stop_mining_next.date() <= now.date()` (прошла дата, но не обязательно 24 часа)
- Все даты `None`

**Проблема:** Если майнинг запущен в 23:00, а `stop_mining_next` установлен на завтра 23:00, то в 00:00 следующего дня условие `stop_mining_next.date() <= now.date()` будет `False`, но это не означает, что прошло 24 часа с момента генерации.

---

### ⚠️ ПРОБЛЕМА #7: Генерация дат при активном ASIC Manager

**Текущая логика:**
В коде есть проверка на активный ASIC Manager при остановке майнинга:

```136:158:edit/Backend/sBTC (edited)/mining.py
            if not is_active_manager and not user_profile.mining_was_stopped:
                if (
                    (
                        user_profile.stop_mining_at1
                        and user_profile.stop_mining_at1 < timezone.now()
                    )
                    or (
                        user_profile.stop_mining_at2
                        and user_profile.stop_mining_at2 < timezone.now()
                    )
                    or (
                        user_profile.stop_mining_at3
                        and user_profile.stop_mining_at3 < timezone.now()
                    )
                ):
                    user_profile.upd_stopper()
                    UserProfile.objects.filter(user_id=user_profile.user_id).update(
                        mining_was_stopped=True,
                        mining_last_stopped=timezone.now(),
                    )
                    user_profile.refresh_from_db()
                    send_mining_stopped_email(user_profile)
                    continue
```

**Что работает правильно:**
- ✅ Остановки майнинга **НЕ происходят** при активном ASIC Manager (проверка `if not is_active_manager`)

**Потенциальная проблема:**
В методе `upd_stopper()` даты генерируются **даже при активном ASIC Manager**:

```1332:1359:edit/Backend/sBTC (edited)/core/models.py
    def upd_stopper(self):
        # ЛОГИКА: Даты остановки должны генерироваться и без менеджера.
        # Если менеджер активен — сами остановки не сработают (проверка в mining.py),
        # но даты можно генерировать; при отсутствии менеджера они нужны для триггера.
        active_boosts = self.get_active_boosts()
        is_manager_active = 'asic_manager' in active_boosts

        manager = Booster.objects.filter(slug="asic_manager").first()
        stop_count = max(int(manager.n1), 1) if manager and manager.n1 and manager.n1.isdigit() else 3
        now = timezone.now()
        
        # Генерируем даты остановки если их нет или если прошли старые
        # Также генерируем если все даты None (буст был отключен и включен заново)
        should_generate = (
            self.stop_mining_next is None or 
            self.stop_mining_next.date() <= now.date() or
            (self.stop_mining_at1 is None and self.stop_mining_at2 is None and self.stop_mining_at3 is None)
        )
        
        if should_generate:
            dates = generate_random_dates(now, n=stop_count)
            UserProfile.objects.filter(user_id=self.user_id).update(
                stop_mining_next=now + timedelta(days=1),
                stop_mining_at1=dates.pop(0) if dates else None,
                stop_mining_at2=dates.pop(0) if dates else None,
                stop_mining_at3=dates.pop(0) if dates else None,
            )
            self.refresh_from_db()
```

**Сценарий проблемы:**
1. Пользователь активирует ASIC Manager на 7 дней
2. В течение этих 7 дней метод `upd_stopper()` вызывается (например, при обновлении периода майнинга)
3. Даты остановки генерируются и накапливаются, но остановки не происходят (из-за проверки в `mining.py`)
4. Через 7 дней ASIC Manager истекает
5. Все накопленные даты (которые могли быть сгенерированы несколько раз) могут сработать сразу или в течение короткого времени
6. В итоге пользователь получает больше 3 остановок за короткий период

**Сценарий правильного поведения (требуется реализовать):**
1. Пользователь активирует ASIC Manager на 7 дней
2. В течение этих 7 дней даты остановки **НЕ генерируются** (менеджер активен)
3. Через 7 дней ASIC Manager истекает, майнинг продолжает работать
4. При следующей проверке в `mining.py` обнаруживается, что менеджер не активен, а дат остановки нет
5. Генерируются **новые** даты остановки (1-3 даты на следующие 24 часа)
6. Эти даты срабатывают в течение следующих 24 часов, но не более 3 раз

**Последствие:** При активном ASIC Manager даты могут накапливаться, а после истечения менеджера все остановки могут произойти быстро, что нарушает лимит в 3 остановки за 24 часа.

**ВАЖНО:** Когда майнинг активен с проставленными датами остановки, и пользователь покупает ASIC Manager, даты остановки должны быть **очищены**, чтобы интернет не отключался. См. Проблему #8 ниже.

**ВАЖНО:** Когда ASIC Manager истекает, а майнинг продолжает работать, интернет **ДОЛЖЕН** отключаться. Это означает, что:
- При истечении менеджера нужно сгенерировать новые даты остановки
- Эти даты должны сработать, если майнинг продолжается
- Но не более 3 остановок за 24 часа

**Рекомендация:** 
- Не генерировать даты остановки при активном ASIC Manager
- При истечении ASIC Manager (когда `is_active_manager` меняется с `True` на `False`) нужно сгенерировать новые даты остановки
- Генерировать даты также при первом запуске майнинга без менеджера

---

## Рекомендации по исправлению

### 1. Добавить отслеживание времени начала 24-часового окна

Добавить поле `stop_mining_window_start` для отслеживания начала 24-часового окна:

```python
stop_mining_window_start = models.DateTimeField(null=True, blank=True)
```

### 2. Изменить условие генерации дат

Вместо проверки `stop_mining_next.date() <= now.date()` проверять, что прошло 24 часа с момента `stop_mining_window_start`:

```python
should_generate = (
    self.stop_mining_window_start is None or
    (timezone.now() - self.stop_mining_window_start).total_seconds() >= 24 * 3600 or
    (self.stop_mining_at1 is None and self.stop_mining_at2 is None and self.stop_mining_at3 is None)
)
```

### 3. Не генерировать новые даты при остановке майнинга

При остановке майнинга (строка 151 в `mining.py`) не вызывать `upd_stopper()` для генерации новых дат. Вместо этого только очищать прошедшую дату:

```python
# Очистить только прошедшую дату, не генерировать новые
if user_profile.stop_mining_at1 and user_profile.stop_mining_at1 < timezone.now():
    UserProfile.objects.filter(user_id=user_profile.user_id).update(
        stop_mining_at1=None
    )
# Аналогично для stop_mining_at2 и stop_mining_at3
```

### 4. Не вызывать upd_stopper() при обновлении периода майнинга

Убрать вызов `upd_stopper()` из строки 170 в `mining.py` (при обновлении периода майнинга). Генерировать даты только:
- При первом запуске майнинга
- Когда прошло 24 часа с момента последней генерации
- При перезапуске майнинга (если прошло 24 часа)

### 5. Разделить логику генерации и очистки

Создать отдельные методы:
- `generate_stop_dates()` - генерирует новые даты только при необходимости
- `clean_passed_dates()` - очищает прошедшие даты

### 6. Добавить проверку количества оставшихся остановок

Перед генерацией новых дат проверять, сколько остановок уже произошло в текущем 24-часовом окне, и генерировать только недостающее количество.

### 7. Очищать даты остановки при активации ASIC Manager

При активации ASIC Manager (установке `manager_expires`) нужно очищать все даты остановки:

**В BoostPurchaseSuccessView:**
```python
elif boost_type == 'asic_manager':
    user_profile.manager_expires = infinite_date
    # Очищаем даты остановки при активации менеджера
    user_profile.stop_mining_at1 = None
    user_profile.stop_mining_at2 = None
    user_profile.stop_mining_at3 = None
    user_profile.stop_mining_next = None
    update_fields.append('manager_expires')
    update_fields.extend(['stop_mining_at1', 'stop_mining_at2', 'stop_mining_at3', 'stop_mining_next'])
```

**В ToggleBoostAssetView:**
```python
elif boost_asset.boost_type == 'asic_manager':
    user_profile.manager_expires = infinite_date
    # Очищаем даты остановки при активации менеджера
    user_profile.stop_mining_at1 = None
    user_profile.stop_mining_at2 = None
    user_profile.stop_mining_at3 = None
    user_profile.stop_mining_next = None
    update_fields_list.append('manager_expires')
    update_fields_list.extend(['stop_mining_at1', 'stop_mining_at2', 'stop_mining_at3', 'stop_mining_next'])
```

**В ActivateBoosterFTBCView:**
```python
elif booster.slug == "asic_manager":
    # ... существующая логика ...
    UserProfile.objects.filter(id=user_profile.id).update(
        manager_expires=manager_expires,
        manager_buy_hashrate=F("mining_farm_speed"),
        # Очищаем даты остановки при активации менеджера
        stop_mining_at1=None,
        stop_mining_at2=None,
        stop_mining_at3=None,
        stop_mining_next=None,
    )
```

**В apply_booster_reward:**
```python
elif reward.asset_type in ["jarvis", "magnit", "asic_manager"]:
    # ... существующая логика ...
    if reward.asset_type == 'asic_manager':
        # Очищаем даты остановки при активации менеджера
        UserProfile.objects.filter(id=user.id).update(
            **{field_name: new_expiry},
            stop_mining_at1=None,
            stop_mining_at2=None,
            stop_mining_at3=None,
            stop_mining_next=None,
        )
    else:
        UserProfile.objects.filter(id=user.id).update(**{field_name: new_expiry})
```

### 8. Правильная логика генерации дат при ASIC Manager

В методе `upd_stopper()` добавить проверку на активный ASIC Manager:

```python
def upd_stopper(self):
    active_boosts = self.get_active_boosts()
    is_manager_active = 'asic_manager' in active_boosts
    
    now = timezone.now()
    
    # НЕ генерируем даты остановки при активном ASIC Manager
    if is_manager_active:
        # Только очищаем прошедшие даты, но не генерируем новые
        UserProfile.objects.filter(user_id=self.user_id).update(
            stop_mining_at1=(
                None if (self.stop_mining_at1 and self.stop_mining_at1 < now)
                else self.stop_mining_at1
            ),
            stop_mining_at2=(
                None if (self.stop_mining_at2 and self.stop_mining_at2 < now)
                else self.stop_mining_at2
            ),
            stop_mining_at3=(
                None if (self.stop_mining_at3 and self.stop_mining_at3 < now)
                else self.stop_mining_at3
            ),
        )
        return  # Выходим, не генерируя новые даты
    
    # Если менеджер НЕ активен - генерируем даты (если нужно)
    # Остальная логика генерации дат...
```

**ВАЖНО:** В `mining.py` нужно добавить проверку на истечение менеджера и генерацию дат:

```python
# В mining.py, в функции main()
active_boosts = user_profile.get_active_boosts()
is_active_manager = 'asic_manager' in active_boosts

# Если менеджер НЕ активен и майнинг работает
if not is_active_manager and not user_profile.mining_was_stopped:
    # Проверяем, есть ли даты остановки
    # Если дат нет - значит менеджер только что истек (или майнинг запущен впервые без менеджера)
    # Нужно сгенерировать новые даты
    if (not user_profile.stop_mining_at1 and 
        not user_profile.stop_mining_at2 and 
        not user_profile.stop_mining_at3):
        # Дат нет - генерируем новые
        # upd_stopper() проверит менеджера внутри и не будет генерировать, если менеджер активен
        # Но мы уже проверили, что менеджер НЕ активен, поэтому даты будут сгенерированы
        user_profile.upd_stopper()
        user_profile.refresh_from_db()
    
    # Проверяем, нужно ли остановить майнинг (по сгенерированным датам)
    if (
        (user_profile.stop_mining_at1 and user_profile.stop_mining_at1 < timezone.now())
        or (user_profile.stop_mining_at2 and user_profile.stop_mining_at2 < timezone.now())
        or (user_profile.stop_mining_at3 and user_profile.stop_mining_at3 < timezone.now())
    ):
        # Очистить прошедшую дату (но НЕ генерировать новые, если еще есть неиспользованные даты)
        # Вызываем upd_stopper() для очистки, но он не должен генерировать новые даты,
        # если еще есть неиспользованные даты в текущем 24-часовом окне
        user_profile.upd_stopper()
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            mining_was_stopped=True,
            mining_last_stopped=timezone.now(),
        )
        user_profile.refresh_from_db()
        send_mining_stopped_email(user_profile)
        continue
```

**Примечание:** Логика в `upd_stopper()` должна быть обновлена так, чтобы:
- При активном менеджере - не генерировать даты
- При неактивном менеджере - генерировать даты только если их нет или прошло 24 часа с последней генерации
- При остановке майнинга - только очищать прошедшую дату, не генерировать новые (если еще есть неиспользованные даты)

**Ключевые моменты:**
- При активном ASIC Manager даты НЕ генерируются
- При истечении ASIC Manager (когда `is_active_manager` становится `False`) нужно проверить наличие дат
- Если дат нет - сгенерировать новые (менеджер только что истек, майнинг продолжается)
- Сгенерированные даты должны сработать, если майнинг продолжается
- Но не более 3 остановок за 24 часа

---

## Выводы

1. **Основная проблема:** Метод `upd_stopper()` вызывается слишком часто и может генерировать новые даты остановки несколько раз в течение дня, что приводит к превышению лимита в 3 остановки за 24 часа.

2. **Критические места:**
   - Вызов `upd_stopper()` при обновлении периода майнинга (каждые 30-60 минут)
   - Вызов `upd_stopper()` при остановке майнинга
   - Вызов `upd_stopper()` при перезапуске майнинга

3. **Необходимые изменения:**
   - Добавить отслеживание времени начала 24-часового окна
   - Изменить условие генерации дат на проверку 24-часового интервала
   - Убрать лишние вызовы `upd_stopper()`
   - Разделить логику генерации и очистки дат
   - **Не генерировать даты при активном ASIC Manager** (критично!)
   - **Очищать даты остановки при активации ASIC Manager** (критично!)

4. **Ожидаемый результат:** 
   - После исправления интернет будет отключаться максимум 3 раза в течение 24 часов майнинга, как и задумано изначально
   - При активном ASIC Manager интернет не будет отключаться вообще
   - **ВАЖНО:** После истечения ASIC Manager, если майнинг продолжает работать, интернет ДОЛЖЕН начать отключаться (генерируются новые даты остановки)
   - После истечения ASIC Manager даты будут генерироваться заново, но не более 3 раз за 24 часа

---

## Миграция данных и синхронизация для существующих пользователей

### Критически важно: Безопасная миграция без остановки майнинга

При деплое новой логики необходимо синхронизировать состояние для всех пользователей с активным майнингом, **не останавливая майнинг** и **не требуя перезапуска**.

### Сценарии пользователей при миграции

#### 1. Пользователь с активным майнингом и существующими датами остановки

**Текущее состояние:**
- `is_mining = True`
- `stop_mining_at1`, `stop_mining_at2`, `stop_mining_at3` - установлены (например, на сегодня)
- `stop_mining_next` - установлен (например, на завтра)
- `stop_mining_window_start` - **NULL** (новое поле)

**Действия при миграции:**
- Если есть хотя бы одна не прошедшая дата остановки → установить `stop_mining_window_start = min(не прошедшие даты) - 24 часа` или `started_mining_at` (если доступно)
- Если все даты в прошлом → установить `stop_mining_window_start = now()` (начать новый 24-часовой цикл)
- Очистить прошедшие даты (`stop_mining_at1/2/3 = None` если они в прошлом)

#### 2. Пользователь с активным майнингом БЕЗ дат остановки

**Текущее состояние:**
- `is_mining = True`
- `stop_mining_at1`, `stop_mining_at2`, `stop_mining_at3` - все `NULL`
- `stop_mining_next` - `NULL` или установлен
- `stop_mining_window_start` - **NULL**

**Действия при миграции:**
- Установить `stop_mining_window_start = started_mining_at` (если доступно) или `now()`
- Если `started_mining_at` доступно и прошло меньше 24 часов → оставить как есть
- Если прошло больше 24 часов → установить `stop_mining_window_start = now()` (начать новый цикл)
- Даты остановки будут сгенерированы при следующем вызове `upd_stopper()` (если менеджер не активен)

#### 3. Пользователь с активным майнингом и активным ASIC Manager

**Текущее состояние:**
- `is_mining = True`
- `manager_expires` - установлен и активен
- `stop_mining_at1`, `stop_mining_at2`, `stop_mining_at3` - могут быть установлены или `NULL`
- `stop_mining_window_start` - **NULL**

**Действия при миграции:**
- **ОЧИСТИТЬ все даты остановки** (`stop_mining_at1/2/3 = None`, `stop_mining_next = None`)
- Установить `stop_mining_window_start = NULL` (не начинать отсчет, пока менеджер активен)
- При истечении менеджера `stop_mining_window_start` будет установлен автоматически

#### 4. Пользователь с остановленным майнингом

**Текущее состояние:**
- `is_mining = False`
- `mining_was_stopped = True` или `False`
- Даты остановки могут быть установлены или `NULL`

**Действия при миграции:**
- Оставить `stop_mining_window_start = NULL`
- При следующем запуске майнинга `stop_mining_window_start` будет установлен автоматически

### План миграции данных

#### Шаг 1: Создать миграцию для нового поля

```python
# core/migrations/XXXX_userprofile_stop_mining_window_start.py
from django.db import migrations, models
from django.utils import timezone

class Migration(migrations.Migration):
    dependencies = [
        ('core', 'XXXX_previous_migration'),
    ]

    operations = [
        migrations.AddField(
            model_name='userprofile',
            name='stop_mining_window_start',
            field=models.DateTimeField(null=True, blank=True),
        ),
    ]
```

#### Шаг 2: Создать data migration для синхронизации данных

```python
# core/migrations/XXXX_sync_stop_mining_window_start.py
from django.db import migrations
from django.utils import timezone
from django.db.models import Q

def sync_stop_mining_window_start(apps, schema_editor):
    UserProfile = apps.get_model('core', 'UserProfile')
    now = timezone.now()
    
    # 1. Пользователи с активным майнингом и существующими датами остановки
    active_mining_with_dates = UserProfile.objects.filter(
        is_mining=True
    ).exclude(
        Q(stop_mining_at1__isnull=True) & 
        Q(stop_mining_at2__isnull=True) & 
        Q(stop_mining_at3__isnull=True)
    )
    
    for user in active_mining_with_dates:
        # Проверяем, активен ли ASIC Manager
        active_boosts = user.get_active_boosts()
        is_manager_active = 'asic_manager' in active_boosts
        
        if is_manager_active:
            # Менеджер активен - очищаем даты, не устанавливаем window_start
            UserProfile.objects.filter(id=user.id).update(
                stop_mining_at1=None,
                stop_mining_at2=None,
                stop_mining_at3=None,
                stop_mining_next=None,
                stop_mining_window_start=None,
            )
        else:
            # Менеджер не активен - синхронизируем window_start
            # Находим самую раннюю не прошедшую дату
            future_dates = [
                d for d in [user.stop_mining_at1, user.stop_mining_at2, user.stop_mining_at3]
                if d and d > now
            ]
            
            if future_dates:
                # Есть будущие даты - устанавливаем window_start на 24 часа назад от самой ранней
                earliest_date = min(future_dates)
                window_start = earliest_date - timezone.timedelta(hours=24)
                
                # Если есть started_mining_at, используем его как минимум
                if user.started_mining_at:
                    window_start = min(window_start, user.started_mining_at)
                
                UserProfile.objects.filter(id=user.id).update(
                    stop_mining_window_start=window_start,
                )
                
                # Очищаем прошедшие даты
                updates = {}
                if user.stop_mining_at1 and user.stop_mining_at1 < now:
                    updates['stop_mining_at1'] = None
                if user.stop_mining_at2 and user.stop_mining_at2 < now:
                    updates['stop_mining_at2'] = None
                if user.stop_mining_at3 and user.stop_mining_at3 < now:
                    updates['stop_mining_at3'] = None
                
                if updates:
                    UserProfile.objects.filter(id=user.id).update(**updates)
            else:
                # Все даты в прошлом или их нет - начинаем новый цикл
                window_start = user.started_mining_at if user.started_mining_at else now
                UserProfile.objects.filter(id=user.id).update(
                    stop_mining_window_start=window_start,
                    stop_mining_at1=None,
                    stop_mining_at2=None,
                    stop_mining_at3=None,
                    stop_mining_next=None,
                )
    
    # 2. Пользователи с активным майнингом БЕЗ дат остановки
    active_mining_no_dates = UserProfile.objects.filter(
        is_mining=True,
        stop_mining_at1__isnull=True,
        stop_mining_at2__isnull=True,
        stop_mining_at3__isnull=True,
    )
    
    for user in active_mining_no_dates:
        # Проверяем, активен ли ASIC Manager
        active_boosts = user.get_active_boosts()
        is_manager_active = 'asic_manager' in active_boosts
        
        if not is_manager_active:
            # Менеджер не активен - устанавливаем window_start
            window_start = user.started_mining_at if user.started_mining_at else now
            
            # Проверяем, не прошло ли уже 24 часа
            if window_start and (now - window_start).total_seconds() < 24 * 3600:
                # Меньше 24 часов - оставляем как есть
                UserProfile.objects.filter(id=user.id).update(
                    stop_mining_window_start=window_start,
                )
            else:
                # Больше 24 часов или нет started_mining_at - начинаем новый цикл
                UserProfile.objects.filter(id=user.id).update(
                    stop_mining_window_start=now,
                )

def reverse_sync(apps, schema_editor):
    # При откате просто очищаем поле
    UserProfile = apps.get_model('core', 'UserProfile')
    UserProfile.objects.all().update(stop_mining_window_start=None)

class Migration(migrations.Migration):
    dependencies = [
        ('core', 'XXXX_userprofile_stop_mining_window_start'),
    ]

    operations = [
        migrations.RunPython(sync_stop_mining_window_start, reverse_sync),
    ]
```

### Важные моменты при деплое

#### 1. Порядок деплоя

1. **Сначала деплой кода** (новая логика с проверками)
2. **Затем запуск миграций** (добавление поля и синхронизация данных)
3. **Проверка работы** (убедиться, что майнинг продолжается)

#### 2. Защита от остановки майнинга

В новой логике `mining.py` нужно добавить проверку на `stop_mining_window_start`:

```python
# В mining.py, в функции main()
for user_profile in UserProfile.objects.filter(is_mining=True):
    try:
        # Если window_start не установлен (старые данные), используем старую логику временно
        if user_profile.stop_mining_window_start is None:
            # Временная логика для пользователей без window_start (после миграции будет установлено)
            # Используем started_mining_at или now() как fallback
            if user_profile.started_mining_at:
                window_start = user_profile.started_mining_at
            else:
                window_start = timezone.now()
                # Устанавливаем для следующей итерации
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    stop_mining_window_start=window_start
                )
        
        # Остальная логика с использованием stop_mining_window_start
        # ...
```

#### 3. Обратная совместимость

Новая логика должна работать с пользователями, у которых:
- `stop_mining_window_start = NULL` (до миграции или после миграции для менеджера)
- Старые даты остановки (до миграции)
- Нет дат остановки (до миграции)

#### 4. Мониторинг после деплоя

После деплоя нужно проверить:
- Количество пользователей с `is_mining=True` не изменилось
- Количество пользователей с `mining_was_stopped=True` не увеличилось неожиданно
- Логи не показывают ошибки при обработке пользователей без `stop_mining_window_start`

### Тестирование миграции

#### Перед деплоем на production:

1. **Тест на staging:**
   - Создать тестовых пользователей с разными сценариями
   - Запустить миграцию
   - Проверить, что майнинг продолжается
   - Проверить, что даты остановки корректны

2. **Тест на production (на части пользователей):**
   - Можно запустить миграцию для небольшой группы пользователей
   - Мониторить их состояние
   - Если все ок - запустить для всех

#### Сценарии для тестирования:

1. Пользователь с активным майнингом, даты на сегодня (еще не прошли)
2. Пользователь с активным майнингом, даты в прошлом
3. Пользователь с активным майнингом и активным ASIC Manager
4. Пользователь с активным майнингом без дат остановки
5. Пользователь с остановленным майнингом

### Резюме миграции

**Критически важно:**
- ✅ Майнинг **НЕ должен остановиться** при обновлении
- ✅ Пользователям **НЕ нужно перезапускать** майнинг
- ✅ Существующие даты остановки должны быть **корректно синхронизированы**
- ✅ Пользователи с активным ASIC Manager должны иметь **очищенные даты**
- ✅ Новое поле `stop_mining_window_start` должно быть **корректно установлено** для всех активных пользователей

**Порядок действий:**
1. Создать миграцию для поля `stop_mining_window_start`
2. Создать data migration для синхронизации данных
3. Обновить код с обратной совместимостью
4. Деплой кода
5. Запуск миграций
6. Мониторинг и проверка

