# Data migration for syncing stop_mining_window_start for existing users
# This migration safely syncs existing users without stopping their mining

from django.db import migrations
from django.utils import timezone
from django.db.models import Q


def sync_stop_mining_window_start(apps, schema_editor):
    UserProfile = apps.get_model('core', 'UserProfile')
    now = timezone.now()
    
    # Проверяем активность ASIC Manager через manager_expires
    # Менеджер активен если manager_expires установлен и больше текущего времени
    # или если manager_expires.year == 2100 (вечный менеджер)
    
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
        # Менеджер активен если expires > now или expires.year == 2100
        is_manager_active = (
            user.manager_expires and 
            (user.manager_expires > now or user.manager_expires.year == 2100)
        )
        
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
        is_manager_active = (
            user.manager_expires and 
            (user.manager_expires > now or user.manager_expires.year == 2100)
        )
        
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
        ('core', '0146_userprofile_stop_mining_window_start'),
    ]

    operations = [
        migrations.RunPython(sync_stop_mining_window_start, reverse_sync),
    ]

