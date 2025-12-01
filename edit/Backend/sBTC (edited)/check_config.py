import os
import django
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tonbtc.settings")
django.setup()

from core.models import WithdrawalConfig, GradationConfig

print("WithdrawalConfig:")
wc = WithdrawalConfig.objects.first()
if wc:
    print(f"gradation_minutes: {wc.gradation_minutes}, gradation_value: {wc.gradation_value}")

print("GradationConfig:")
for gc in GradationConfig.objects.all():
    print(f"{gc.name}: {gc.gradation_minutes} min, {gc.gradation_value} value")
