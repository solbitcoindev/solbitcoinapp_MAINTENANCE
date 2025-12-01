#!/usr/bin/env python
import os
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tonbtc.settings")
django.setup()

from core.models import UserProfile, BoostAsset
from core.utils import check_boost_class_conditions

user_id = 468
user = UserProfile.objects.get(user_id=user_id)

print(f"User ID: {user.user_id}")
print(f"mining_farm_speed: {user.mining_farm_speed} Gh/s")
print(f"mining_farm_speed in Mh/s: {user.mining_farm_speed * 1000} Mh/s")
print(f"\nBoostAssets:")
boosts = BoostAsset.objects.filter(user=user)
for b in boosts:
    print(f"  - {b.boost_type} class {b.boost_class}, status: {b.status}")
    # Проверяем условия
    meets_conditions = check_boost_class_conditions(user, b.boost_type, b.boost_class)
    print(f"    Meets conditions: {meets_conditions}")

# Проверяем get_active_boosts
print(f"\nActive boosts (get_active_boosts):")
active_boosts = user.get_active_boosts()
for boost_type, boost_info in active_boosts.items():
    print(f"  - {boost_type}: {boost_info}")

