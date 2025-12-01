#!/usr/bin/env python
import os
import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tonbtc.settings")
django.setup()

from core.models import UserProfile

user_id = 468
user = UserProfile.objects.get(user_id=user_id)

print(f"User ID: {user.user_id}")
print(f"manager_expires: {user.manager_expires}")
print(f"jarvis_expires: {user.jarvis_expires}")
print(f"magnit_expires: {user.magnit_expires}")
print(f"cryo_expires: {user.cryo_expires}")

