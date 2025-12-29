import os
import time
import traceback
from pytonapi import AsyncTonapi
import django


os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tonbtc.settings")
django.setup()
from core.models import (
    AsicsCoefs,
    BufferTransaction,
    MiningStats,
    UserProfile,
    add_mining_commission,
)
from tasks.models import Booster
from django.utils import timezone

import logging
from django.conf import settings
from django.core.mail import EmailMultiAlternatives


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
    logger = logging.getLogger("my_logger")
    logger.setLevel(logging.DEBUG)  # Set the minimum logging level

    logger.propagate = False

    # Create handlers
    file_handler = logging.FileHandler(log_file)
    console_handler = logging.StreamHandler()

    # Set logging levels for handlers
    file_handler.setLevel(logging.DEBUG)
    console_handler.setLevel(logging.INFO)

    # Create formatters and add them to the handlers
    formatter = logging.Formatter(
        "%(asctime)s - %(name)s - %(levelname)s - %(message)s"
    )
    file_handler.setFormatter(formatter)
    console_handler.setFormatter(formatter)

    # Add handlers to the logger
    logger.addHandler(file_handler)
    logger.addHandler(console_handler)

    return logger


logger = setup_logging("logs/mining.log")

from django.db.models import F

# Кеш для отслеживания отправленных писем об остановке майнинга
# Ключ: (user_id, stop_time), где stop_time округлен до секунды
# Используется для предотвращения множественных отправок писем для одной остановки
_mining_stop_email_sent_cache = {}


def should_send_mining_stop_email(user_profile):
    """
    Feature flag:
    - True  -> send only to test user_id defined in settings (default 468)
    - False -> send to everyone.
    """
    if settings.MINING_STOP_EMAIL_TEST_MODE:
        return user_profile.user_id == settings.MINING_STOP_EMAIL_TEST_USER_ID
    return True


def send_mining_stopped_email(user_profile, stop_time):
    """
    Отправляет письмо об остановке майнинга.
    КРИТИЧНО: Письмо отправляется только один раз для каждой остановки.
    1 остановка = 1 письмо.
    stop_time - время остановки (mining_last_stopped), используется как уникальный идентификатор остановки.
    """
    if not should_send_mining_stop_email(user_profile):
        logger.info(
            "Skip mining stop email due to test flag",
            extra={"user_id": user_profile.user_id},
        )
        return
    
    if not user_profile.email:
        logger.warning(
            "Cannot send mining stop email: user has no email",
            extra={"user_id": user_profile.user_id},
        )
        return
    
    # КРИТИЧНО: Проверяем, что письмо еще не отправлялось для этой остановки
    # Используем (user_id, stop_time) как уникальный идентификатор остановки
    # stop_time округляем до секунды для точности
    stop_time_key = (user_profile.user_id, stop_time.replace(microsecond=0))
    
    # Очищаем старые записи из кеша (старше 1 часа), чтобы избежать утечки памяти
    now = timezone.now()
    keys_to_remove = []
    for key, cached_value in _mining_stop_email_sent_cache.items():
        if isinstance(cached_value, tuple) and len(cached_value) == 2:
            cached_time = cached_value[1]
            if (now - cached_time).total_seconds() > 3600:
                keys_to_remove.append(key)
    for key in keys_to_remove:
        _mining_stop_email_sent_cache.pop(key, None)
    
    # Проверяем, не отправляли ли мы уже письмо для этой остановки
    if stop_time_key in _mining_stop_email_sent_cache:
        logger.info(
            f"Skip mining stop email: already sent for this stop (stop_time={stop_time})",
            extra={"user_id": user_profile.user_id},
        )
        return

    subject = "Attention! – Mining Equipment Issue"
    text_body = (
        "Internet connection interruptions have been detected.\n"
        "Your sBTC balance is not updating.\n\n"
        "Please open the application https://app.sbtc.mn/ and check your connection."
    )
    html_body = """
    <p>Internet connection interruptions have been detected. 🔌⚡️<br/>
    Your sBTC balance is not updating.</p>
    <p>Please <a href="https://app.sbtc.mn/">open the application</a> and check your connection. 📲✅</p>
    """

    try:
        msg = EmailMultiAlternatives(
            subject=subject,
            body=text_body,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[user_profile.email],
        )
        msg.attach_alternative(html_body, "text/html")
        msg.send()
        
        # КРИТИЧНО: Помечаем, что письмо отправлено для этой остановки
        # 1 остановка = 1 письмо
        # Сохраняем время отправки для последующей очистки старых записей
        _mining_stop_email_sent_cache[stop_time_key] = (True, now)
        
        logger.info(
            "Mining stop email sent",
            extra={"user_id": user_profile.user_id, "email": user_profile.email, "stop_time": stop_time},
        )
    except Exception:
        logger.exception(
            "Failed to send mining stop email",
            extra={"user_id": user_profile.user_id, "email": user_profile.email, "stop_time": stop_time},
        )


def main():
    booster = Booster.objects.filter(slug="magnit").first()
    for user_profile in UserProfile.objects.filter(is_mining=True):
        try:
            if not user_profile.mining_was_stopped:
                user_profile.add_tbtc_mining()
            # МИГРАЦИЯ NFT → SOLANA ASSETS: Используем get_active_boosts() вместо проверки manager_expires
            active_boosts = user_profile.get_active_boosts()
            is_active_manager = 'asic_manager' in active_boosts

            # Обратная совместимость: если stop_mining_window_start не установлен, устанавливаем его
            # КРИТИЧНО: Устанавливаем только один раз, не при каждом цикле
            # Проверяем, что майнинг действительно только что запущен (started_mining_at недавно)
            if user_profile.stop_mining_window_start is None:
                now = timezone.now()
                # Устанавливаем window_start только если майнинг недавно запущен
                # (started_mining_at в пределах последних 5 минут) или если его вообще нет
                # КРИТИЧНО: Если майнинг запущен давно, используем started_mining_at, чтобы не сбрасывать окно
                if user_profile.started_mining_at:
                    time_since_start = (now - user_profile.started_mining_at).total_seconds()
                    # Если майнинг запущен недавно (менее 5 минут назад), устанавливаем window_start
                    if time_since_start < 300:  # 5 минут
                        window_start = user_profile.started_mining_at
                    else:
                        # Майнинг запущен давно, но window_start не установлен
                        # Используем started_mining_at, чтобы не сбрасывать 24-часовое окно
                        # Это предотвращает регенерацию дат, если window_start стал None из-за бага
                        window_start = user_profile.started_mining_at
                else:
                    # started_mining_at нет - устанавливаем на текущее время (первый запуск)
                    window_start = now
                
                UserProfile.objects.filter(user_id=user_profile.user_id).update(
                    stop_mining_window_start=window_start
                )
                user_profile.refresh_from_db()

            # Если менеджер НЕ активен и майнинг работает
            if not is_active_manager and not user_profile.mining_was_stopped:
                # Проверяем, есть ли даты остановки
                # Если дат нет - значит менеджер только что истек (или майнинг запущен впервые без менеджера)
                # Нужно сгенерировать новые даты, НО только если прошло 24 часа с начала окна
                # КРИТИЧНО: НЕ используем force=True, чтобы не обходить проверку 24-часового окна
                if (not user_profile.stop_mining_at1 and 
                    not user_profile.stop_mining_at2 and 
                    not user_profile.stop_mining_at3):
                    # Дат нет - генерируем новые, но только если прошло 24 часа
                    user_profile.generate_stop_dates(force=False)
                    user_profile.refresh_from_db()
                
                # Проверяем, нужно ли остановить майнинг (по сгенерированным датам)
                # КРИТИЧНО: Проверяем только даты, которые сработали ПОСЛЕ последней остановки майнинга
                # Если майнинг был остановлен до момента срабатывания даты, эта дата не должна триггерить новую остановку
                now = timezone.now()
                last_stopped = user_profile.mining_last_stopped
                
                # Проверяем каждую дату отдельно, чтобы определить, нужно ли останавливать майнинг
                should_stop = False
                updates = {}
                
                # Функция для проверки, нужно ли триггерить остановку для даты
                def should_trigger_stop(stop_date):
                    """
                    Проверяет, нужно ли триггерить остановку для данной даты.
                    Возвращает True, если дата должна триггерить остановку, False если нужно только очистить.
                    """
                    if not stop_date or stop_date >= now:
                        return False
                    
                    # Если майнинг уже был остановлен ДО момента срабатывания этой даты, просто очищаем дату
                    if last_stopped and last_stopped > stop_date:
                        # Майнинг уже был остановлен до этой даты - просто очищаем, не триггерим остановку
                        return False
                    
                    # Майнинг не был остановлен до этой даты - триггерим остановку
                    return True
                
                # Проверяем stop_mining_at1
                if user_profile.stop_mining_at1 and user_profile.stop_mining_at1 < now:
                    if should_trigger_stop(user_profile.stop_mining_at1):
                        should_stop = True
                    updates['stop_mining_at1'] = None
                
                # Проверяем stop_mining_at2
                if user_profile.stop_mining_at2 and user_profile.stop_mining_at2 < now:
                    if should_trigger_stop(user_profile.stop_mining_at2):
                        should_stop = True
                    updates['stop_mining_at2'] = None
                
                # Проверяем stop_mining_at3
                if user_profile.stop_mining_at3 and user_profile.stop_mining_at3 < now:
                    if should_trigger_stop(user_profile.stop_mining_at3):
                        should_stop = True
                    updates['stop_mining_at3'] = None
                
                # Очищаем прошедшие даты (если есть)
                if updates:
                    UserProfile.objects.filter(user_id=user_profile.user_id).update(**updates)
                    user_profile.refresh_from_db()
                
                # Останавливаем майнинг только если нужно
                if should_stop:
                    # КРИТИЧНО: Обновляем mining_last_stopped ПЕРЕД отправкой письма
                    # stop_time используется как уникальный идентификатор остановки
                    stop_time = timezone.now()
                    UserProfile.objects.filter(user_id=user_profile.user_id).update(
                        mining_was_stopped=True,
                        mining_last_stopped=stop_time,
                    )
                    user_profile.refresh_from_db()
                    # Отправляем письмо только один раз для каждой остановки
                    # 1 остановка = 1 письмо
                    send_mining_stopped_email(user_profile, stop_time)
                    continue

            if (
                timezone.now() - user_profile.started_mining_at
            ).total_seconds() > user_profile.mining_period:
                # if user_profile.mining_was_stopped:
                #     UserProfile.objects.filter(user_id=user_profile.user_id).update(
                #         is_mining=False,
                #         battery_balance=0,
                #         mining_period=0,
                #     )
                #     continue
                # УБРАН вызов upd_stopper() при обновлении периода майнинга
                # Даты генерируются только при первом запуске, при истечении 24 часов или при перезапуске
                user_profile.recalc_rent()
                user_profile.refresh_from_db()

                farm_consumption = (
                    user_profile.total_farm_consumption
                    - user_profile.rent_farm_consumption_minus
                    + user_profile.rent_farm_consumption_plus
                )
                if user_profile.is_powerbank_active:
                    farm_consumption -= user_profile.powerbank_max_consume

                energy_saved_magnet = 0
                magnit_percent = float(getattr(booster, "n1", 20))
                if user_profile.premium_sub_expires and user_profile.premium_sub_expires > timezone.now():
                    magnit_percent = 24
                if (
                    user_profile.magnit_expires
                    and user_profile.magnit_expires > timezone.now()
                ):
                    energy_saved_magnet = farm_consumption * (magnit_percent / 100)
                    farm_consumption = farm_consumption * (1 - magnit_percent / 100)

                if farm_consumption == 0:
                    farm_consumption == 1

                if farm_consumption > user_profile.kw_wallet:
                    if farm_consumption / 2 > user_profile.kw_wallet:
                        UserProfile.objects.filter(user_id=user_profile.user_id).update(
                            is_mining=False,
                            battery_balance=0,
                            mining_period=0,
                        )
                        continue
                    else:
                        UserProfile.objects.filter(user_id=user_profile.user_id).update(
                            kw_wallet=F("kw_wallet") - farm_consumption / 2,
                            battery_balance=farm_consumption / 2,
                            mining_period=1800,
                            is_mining=True,
                            started_mining_at=timezone.now(),
                            last_tbtc_added=timezone.now(),
                            farm_runtime=F("kw_wallet") / float(1),
                        )
                        add_mining_commission(farm_consumption / 2)
                        MiningStats.objects.update(energy_spent_mining=F("energy_spent_mining") + farm_consumption / 2)

                else:
                    UserProfile.objects.filter(user_id=user_profile.user_id).update(
                        kw_wallet=F("kw_wallet") - farm_consumption,
                        battery_balance=farm_consumption,
                        mining_period=3600,
                        is_mining=True,
                        started_mining_at=timezone.now(),
                        last_tbtc_added=timezone.now(),
                        farm_runtime=F("kw_wallet") / float(1),
                    )
                    add_mining_commission(farm_consumption)
                    MiningStats.objects.update(energy_spent_mining=F("energy_spent_mining") + farm_consumption)
                if user_profile.is_powerbank_active:
                    UserProfile.objects.filter(user_id=user_profile.user_id).update(
                        is_powerbank_active=False,
                        powerbank_activated=timezone.now(),
                    )
                    MiningStats.objects.update(energy_saved_powerbank=F("energy_saved_powerbank") + user_profile.powerbank_max_consume)
                MiningStats.objects.update(energy_saved_magnet=F("energy_saved_magnet") + energy_saved_magnet)
        except Exception as e:
            # КРИТИЧЕСКИ ВАЖНО: НЕ останавливаем майнинг при временных ошибках
            # Временные ошибки (BrokenPipeError, проблемы с БД и т.д.) не должны останавливать майнинг
            # Майнинг должен продолжаться даже при временных сбоях
            
            error_type = type(e).__name__
            error_message = str(e)
            
            # Список временных ошибок, которые НЕ должны останавливать майнинг
            temporary_errors = [
                'BrokenPipeError',
                'ConnectionError',
                'TimeoutError',
                'OperationalError',  # Django DB временные ошибки
                'DatabaseError',     # Django DB общие ошибки
                'UnboundLocalError', # Ошибка инициализации переменных (временная проблема кода)
            ]
            
            is_temporary_error = any(temp_err in error_type for temp_err in temporary_errors)
            
            if is_temporary_error:
                # Временная ошибка - логируем, но НЕ останавливаем майнинг
                logger.warning(
                    f"Temporary error in mining loop for user {user_profile.user_id}: {error_type} - {error_message}. Mining continues.",
                    extra={"user_id": user_profile.user_id, "error_type": error_type}
                )
                # Продолжаем работу - майнинг не останавливается
                continue
            else:
                # Критическая ошибка - логируем детально, но ВСЕ РАВНО НЕ останавливаем майнинг автоматически
                # Автоматическая остановка майнинга должна происходить только в явных случаях:
                # - Недостаточно энергии (уже обрабатывается выше)
                # - Плановые остановки (уже обрабатывается выше)
                # - Ручная остановка пользователем
                logger.error(
                    f"Error in mining loop for user {user_profile.user_id}: {error_type} - {error_message}",
                    extra={"user_id": user_profile.user_id, "error_type": error_type},
                    exc_info=True
                )
                # НЕ вызываем stop_mining() - майнинг продолжает работать
                # Если ошибка критическая, она повторится и будет видна в логах
                # Администратор может вручную остановить майнинг при необходимости
                continue


if __name__ == "__main__":
    # Run the asynchronous function
    # asyncio.run(main())
    while True:
        try:
            main()
            time.sleep(3)
        except Exception:
            traceback.print_exc()
            logger.exception(f"error")
