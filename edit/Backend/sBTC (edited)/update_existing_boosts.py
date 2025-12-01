#!/usr/bin/env python
import os
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tonbtc.settings")
django.setup()

from core.models import UserProfile, BoostAsset
from datetime import datetime
from django.utils import timezone

# Устанавливаем expires в 2100 год для всех существующих вечных бустов
infinite_date = datetime(2100, 1, 1, 0, 0, 0)
infinite_date = timezone.make_aware(infinite_date) if timezone.is_naive(infinite_date) else infinite_date

boost_assets = BoostAsset.objects.filter(status='success')

print(f"Найдено {boost_assets.count()} активных бустов")
updated_count = 0

for asset in boost_assets:
    user = asset.user
    update_fields = []
    
    if asset.boost_type == 'jarvis' and (not user.jarvis_expires or user.jarvis_expires.year != 2100):
        user.jarvis_expires = infinite_date
        update_fields.append('jarvis_expires')
    elif asset.boost_type == 'asic_manager' and (not user.manager_expires or user.manager_expires.year != 2100):
        user.manager_expires = infinite_date
        update_fields.append('manager_expires')
    elif asset.boost_type == 'magnit' and (not user.magnit_expires or user.magnit_expires.year != 2100):
        user.magnit_expires = infinite_date
        update_fields.append('magnit_expires')
    elif asset.boost_type == 'cryo' and (not user.cryo_expires or user.cryo_expires.year != 2100):
        user.cryo_expires = infinite_date
        update_fields.append('cryo_expires')
    elif asset.boost_type == 'electrics' and (not user.electrics_expires or user.electrics_expires.year != 2100):
        user.electrics_expires = infinite_date
        update_fields.append('electrics_expires')
    
    if update_fields:
        user.save(update_fields=update_fields)
        updated_count += 1
        print(f"Обновлен пользователь {user.user_id}: {asset.boost_type} class {asset.boost_class}")

print(f"\nВсего обновлено: {updated_count} пользователей")

