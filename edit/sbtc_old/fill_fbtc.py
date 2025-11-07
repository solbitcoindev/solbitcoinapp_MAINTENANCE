from core.models import EngineerConfig
from django.db import transaction

with transaction.atomic():
    configs = EngineerConfig.objects.all()
    for config in configs:
        if config.hire_cost_stars > 0:
            config.hire_cost_fbtc = config.hire_cost_stars
            config.save()
            print(f"Level {config.level}: Stars={config.hire_cost_stars} -> fBTC={config.hire_cost_fbtc}")
