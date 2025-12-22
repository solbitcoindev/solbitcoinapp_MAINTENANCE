# Scripts для управления бустами

## Активация криокамер

### activate_cryo_468.py
Активирует криокамеру класса 3 для пользователя 468.

**Использование:**
```bash
ssh projects-srv "cd sbtc && .venv/bin/python manage.py shell < scripts/activate_cryo_468.py"
```

### activate_cryo_82.py
Активирует криокамеру класса 3 для пользователя 82.

**Использование:**
```bash
ssh projects-srv "cd sbtc && .venv/bin/python manage.py shell < scripts/activate_cryo_82.py"
```

## Проверка статуса криокамер

### check_cryo_468.py
Проверяет активные бусты для пользователя 468.

**Использование:**
```bash
ssh projects-srv "cd sbtc && .venv/bin/python manage.py shell < scripts/check_cryo_468.py"
```

### check_cryo_82.py
Проверяет активные бусты для пользователя 82.

**Использование:**
```bash
ssh projects-srv "cd sbtc && .venv/bin/python manage.py shell < scripts/check_cryo_82.py"
```

## Общий скрипт для активации криокамеры

Для активации криокамеры для любого пользователя можно использовать:

```python
from core.models import UserProfile, BoostAsset
from datetime import datetime, timezone as dt_timezone

user_id = 468  # Замените на нужный user_id
boost_class = 3  # Замените на нужный класс

user = UserProfile.objects.get(user_id=user_id)
cryo_boosts = BoostAsset.objects.filter(
    user=user,
    boost_type="cryo",
    boost_class=boost_class,
    status="success"
).order_by("-purchase_time")

if cryo_boosts.exists():
    first_cryo = cryo_boosts.first()
    first_cryo.is_enabled = True
    first_cryo.save(update_fields=["is_enabled"])
    
    infinite_date = datetime(2100, 1, 1, 0, 0, 0, tzinfo=dt_timezone.utc)
    user.cryo_expires = infinite_date
    user.save(update_fields=["cryo_expires"])
    print(f"✓ Cryo activated! ID: {first_cryo.id}")
```

