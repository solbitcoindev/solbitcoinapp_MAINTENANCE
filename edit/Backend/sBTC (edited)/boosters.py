import time
import traceback
import django, os


os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tonbtc.settings")
django.setup()
from tasks.models import Booster
from core.models import JarvisEnergyStat, UserProfile, WalletInfo
from core.utils import add_chart_kw
import logging


def setup_logging(log_file):
    logging.basicConfig(
        level=logging.INFO,  # Set the minimum logging level for the root logger
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
        handlers=[
            logging.FileHandler(log_file),  # Log to the specified file
            logging.StreamHandler(),  # Log to the console
        ],
    )

    # Create a custom logger
    logger = logging.getLogger("log_boost")
    logger.setLevel(logging.DEBUG)  # Set the minimum logging level

    logger.propagate = False

    # Create handlers
    file_handler = logging.FileHandler(log_file)
    # console_handler = logging.StreamHandler()

    # Set logging levels for handlers
    file_handler.setLevel(logging.DEBUG)
    # console_handler.setLevel(logging.INFO)

    # Create formatters and add them to the handlers
    formatter = logging.Formatter(
        "%(asctime)s - %(name)s - %(levelname)s - %(message)s"
    )
    file_handler.setFormatter(formatter)
    # console_handler.setFormatter(formatter)

    # Add handlers to the logger
    logger.addHandler(file_handler)
    # logger.addHandler(console_handler)

    return logger


logger = setup_logging("logs/boost.log")

from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone


while True:
    start_time = time.time()
    try:
        booster = Booster.objects.filter(slug="jarvis").first()
        jarvis_percent = float(getattr(booster, "n1", 100) or 100)
        with transaction.atomic():
            now = timezone.now()

            # МИГРАЦИЯ NFT → SOLANA ASSETS: Используем get_active_boosts() вместо проверки jarvis_expires
            # ЛОГИКА ПРИМЕНЕНИЯ JARVIS НЕ МЕНЯЕТСЯ - меняется только способ проверки наличия буста
            for u in UserProfile.objects.filter(
                    (Q(building_until__lt=now) | Q(building_until__isnull=True))
                ).all():
                # Проверяем активные бусты (вечные из БД + временные)
                active_boosts = u.get_active_boosts()
                if 'jarvis' in active_boosts:  # Проверка БД вместо проверки NFT на кошельке
                    # ЛОГИКА ПРИМЕНЕНИЯ JARVIS (ОСТАЕТСЯ ПРЕЖНЕЙ)
                    added_kw = float(u.generation_rate) * float(u.power) / 100 / 1800 * jarvis_percent / 100 * u.sbt_get_jarvis()
                    UserProfile.objects.filter(
                        id=u.id
                    ).update(
                        energy=F("energy")+ added_kw,
                        power=F("power") - 1 / 3600 * u.sbt_get_power(),
                    )
                    WalletInfo.objects.filter(user=u, wallet=u.ton_wallet).update(kw_amount=F("kw_amount") + added_kw)

                    add_chart_kw(added_kw)
                today = timezone.now().date()
                # JarvisEnergyStat.objects.update_or_create(date=today, defaults={"total_jarvis_energy": F("total_jarvis_energy") + added_kw})

            UserProfile.objects.filter(power__lt=0).update(power=0)

            logger.info(
                UserProfile.objects.filter(
                    autostart_count__gt=0, overheated_until__lt=now
                ).update(
                    overheated_until=None,
                    tap_count_since_overheat=0,
                    autostart_count=F("autostart_count") - 1,
                )
        )
    except Exception:
        traceback.print_exc()

    elapsed_time = time.time() - start_time
    logger.info(f"upd {elapsed_time}")
    sleep_time = max(2 - elapsed_time, 0)
    time.sleep(sleep_time)
