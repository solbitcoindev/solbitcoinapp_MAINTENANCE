#!/usr/bin/env python
"""
Скрипт для проверки истории остановок интернета у пользователя.
Проверяет логи и базу данных.
"""
import os
import django
import re
from datetime import datetime, timedelta
from collections import defaultdict

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "tonbtc.settings")
django.setup()

from core.models import UserProfile
from django.utils import timezone

def check_user_stops(user_id):
    """Проверяет историю остановок интернета для пользователя"""
    
    try:
        user = UserProfile.objects.get(user_id=user_id)
    except UserProfile.DoesNotExist:
        print(f"❌ Пользователь с id {user_id} не найден")
        return
    
    print(f"\n{'='*60}")
    print(f"Проверка остановок интернета для пользователя {user_id}")
    print(f"{'='*60}\n")
    
    # Текущее состояние
    print("📊 Текущее состояние:")
    print(f"  - is_mining: {user.is_mining}")
    print(f"  - mining_was_stopped: {user.mining_was_stopped}")
    print(f"  - mining_last_stopped: {user.mining_last_stopped}")
    print(f"  - started_mining_at: {user.started_mining_at}")
    print(f"  - stop_mining_window_start: {user.stop_mining_window_start}")
    print(f"  - stop_mining_at1: {user.stop_mining_at1}")
    print(f"  - stop_mining_at2: {user.stop_mining_at2}")
    print(f"  - stop_mining_at3: {user.stop_mining_at3}")
    
    # Проверка дат остановки
    now = timezone.now()
    print(f"\n📅 Запланированные даты остановки:")
    dates_info = []
    if user.stop_mining_at1:
        status = "✅ Будущая" if user.stop_mining_at1 > now else "❌ Прошла"
        dates_info.append((user.stop_mining_at1, "stop_mining_at1", status))
    if user.stop_mining_at2:
        status = "✅ Будущая" if user.stop_mining_at2 > now else "❌ Прошла"
        dates_info.append((user.stop_mining_at2, "stop_mining_at2", status))
    if user.stop_mining_at3:
        status = "✅ Будущая" if user.stop_mining_at3 > now else "❌ Прошла"
        dates_info.append((user.stop_mining_at3, "stop_mining_at3", status))
    
    if dates_info:
        for date, field, status in sorted(dates_info):
            print(f"  - {field}: {date} ({status})")
    else:
        print("  - Нет запланированных дат")
    
    # Проверка логов
    print(f"\n📋 Проверка логов (logs/mining.log):")
    log_file = "logs/mining.log"
    
    if os.path.exists(log_file):
        # Читаем последние 10000 строк логов
        with open(log_file, 'r', encoding='utf-8', errors='ignore') as f:
            lines = f.readlines()
            # Берем последние 10000 строк для анализа
            recent_lines = lines[-10000:] if len(lines) > 10000 else lines
        
        # Ищем записи об отправке писем для этого пользователя
        email_sent_pattern = re.compile(
            rf'.*Mining stop email sent.*user_id.*{user_id}.*stop_time.*'
        )
        
        # Ищем записи об остановке майнинга
        stop_pattern = re.compile(
            rf'.*user.*{user_id}.*stop|.*user_id.*{user_id}.*stop'
        )
        
        email_sent_count = 0
        stop_count = 0
        email_times = []
        stop_times = []
        
        for line in recent_lines:
            if email_sent_pattern.search(line):
                email_sent_count += 1
                # Пытаемся извлечь время из лога
                time_match = re.search(r'(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})', line)
                if time_match:
                    try:
                        log_time = datetime.strptime(time_match.group(1), '%Y-%m-%d %H:%M:%S')
                        email_times.append(log_time)
                    except:
                        pass
            
            if stop_pattern.search(line) and 'stop' in line.lower():
                stop_count += 1
                time_match = re.search(r'(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})', line)
                if time_match:
                    try:
                        log_time = datetime.strptime(time_match.group(1), '%Y-%m-%d %H:%M:%S')
                        stop_times.append(log_time)
                    except:
                        pass
        
        print(f"  - Найдено записей об отправке писем: {email_sent_count}")
        print(f"  - Найдено записей об остановке: {stop_count}")
        
        # Показываем последние остановки за последние 24 часа
        now_dt = datetime.now()
        last_24h = now_dt - timedelta(hours=24)
        
        recent_email_times = [t for t in email_times if t > last_24h]
        recent_stop_times = [t for t in stop_times if t > last_24h]
        
        print(f"\n⏰ Остановки за последние 24 часа:")
        if recent_email_times:
            print(f"  - Отправок писем: {len(recent_email_times)}")
            for t in sorted(recent_email_times)[-10:]:  # Последние 10
                print(f"    • {t.strftime('%Y-%m-%d %H:%M:%S')}")
        else:
            print(f"  - Нет отправок писем за последние 24 часа")
        
        if recent_stop_times:
            print(f"  - Остановок в логах: {len(recent_stop_times)}")
            for t in sorted(recent_stop_times)[-10:]:  # Последние 10
                print(f"    • {t.strftime('%Y-%m-%d %H:%M:%S')}")
        
        # Проверка за последние 7 дней
        last_7d = now_dt - timedelta(days=7)
        email_7d = [t for t in email_times if t > last_7d]
        stop_7d = [t for t in stop_times if t > last_7d]
        
        print(f"\n📈 Статистика за последние 7 дней:")
        print(f"  - Отправок писем: {len(email_7d)}")
        print(f"  - Остановок в логах: {len(stop_7d)}")
        
    else:
        print(f"  ⚠️  Файл логов не найден: {log_file}")
        print(f"     Убедитесь, что вы запускаете скрипт из корневой директории проекта")
    
    print(f"\n{'='*60}\n")

if __name__ == "__main__":
    import sys
    
    if len(sys.argv) > 1:
        user_id = int(sys.argv[1])
    else:
        user_id = 130  # По умолчанию пользователь 130
    
    check_user_stops(user_id)

