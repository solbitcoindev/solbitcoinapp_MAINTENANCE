# Data migration for filling metadata for existing premium stations
# This migration fills storage and generation in metadata for existing premium stations
# if they are missing, using default values from premium_stations_data

from django.db import migrations


def fill_premium_stations_metadata(apps, schema_editor):
    """Заполняет metadata для существующих премиум станций дефолтными значениями"""
    UserAsset = apps.get_model('core', 'UserAsset')
    
    # Дефолтные значения из premium_stations_data
    premium_stations_data = {
        'Hydroelectric Power Plant': {
            'storage': 1000,
            'generation': 250,
            'engineers': 25,
            'station_type_mapping': 'Nuclear power plant',
        },
        'Orbital Power Plant': {
            'storage': 2320,
            'generation': 580,
            'engineers': 35,
            'station_type_mapping': 'Thermonuclear power plant',
        },
        'Singularity Reactor': {
            'storage': 2690,
            'generation': 800,
            'engineers': 45,
            'station_type_mapping': 'Dyson Sphere',
        },
        'Proton Star': {
            'storage': 5350,
            'generation': 1400,
            'engineers': 55,
            'station_type_mapping': 'Neutron star',
        },
        'Dark Matter': {
            'storage': 9450,
            'generation': 2430,
            'engineers': 64,
            'station_type_mapping': 'Antimatter',
        },
    }
    
    premium_station_names = list(premium_stations_data.keys())
    
    # Находим все премиум станции
    premium_stations = UserAsset.objects.filter(
        asset_name__in=premium_station_names,
        status='success'
    )
    
    updated_count = 0
    for asset in premium_stations:
        station_config = premium_stations_data.get(asset.asset_name)
        if not station_config:
            continue
        
        # Получаем текущий metadata или создаем новый
        metadata = asset.metadata or {}
        needs_update = False
        
        # Заполняем storage, если отсутствует
        if 'storage' not in metadata or metadata.get('storage') is None:
            metadata['storage'] = station_config['storage']
            needs_update = True
        
        # Заполняем generation, если отсутствует
        if 'generation' not in metadata or metadata.get('generation') is None:
            metadata['generation'] = station_config['generation']
            needs_update = True
        
        # Заполняем остальные поля, если отсутствуют
        if 'station_type' not in metadata:
            metadata['station_type'] = asset.asset_name
            needs_update = True
        
        if 'engineers' not in metadata:
            metadata['engineers'] = station_config['engineers']
            needs_update = True
        
        if 'station_type_mapping' not in metadata:
            metadata['station_type_mapping'] = station_config['station_type_mapping']
            needs_update = True
        
        # Сохраняем, если были изменения
        if needs_update:
            asset.metadata = metadata
            asset.save(update_fields=['metadata'])
            updated_count += 1
    
    print(f"Updated metadata for {updated_count} premium stations")


def reverse_fill_metadata(apps, schema_editor):
    # При откате ничего не делаем - metadata остается как есть
    pass


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0147_sync_stop_mining_window_start'),
    ]

    operations = [
        migrations.RunPython(fill_premium_stations_metadata, reverse_fill_metadata),
    ]
