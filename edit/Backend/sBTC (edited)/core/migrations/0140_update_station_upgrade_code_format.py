from django.db import migrations, models


STATION_PREFIX_MAP = {
    '1s': "Boiler house",
    '2s': "Coal power plant",
    '3s': "Thermal power plant",
    '4s': "Geothermal power plant",
    '5s': "Nuclear power plant",
    '6s': "Thermonuclear power plant",
    '7s': "Dyson Sphere",
    '8s': "Neutron star",
    '9s': "Antimatter",
    '10s': "Galactic core",
}


def set_station_type_and_expire_old_codes(apps, schema_editor):
    StationUpgradeCode = apps.get_model('core', 'StationUpgradeCode')

    # Проставляем station_type по префиксу для кодов нового формата, остальные помечаем как expired
    for code_obj in StationUpgradeCode.objects.all():
        code_value = (code_obj.code or "").lower().strip()
        matched_type = None
        for prefix, st_type in STATION_PREFIX_MAP.items():
            if code_value.startswith(prefix) and len(code_value) == len(prefix) + 6 and code_value[len(prefix):].isdigit():
                matched_type = st_type
                break
        if matched_type:
            if code_obj.station_type != matched_type:
                code_obj.station_type = matched_type
                code_obj.save(update_fields=['station_type'])
        else:
            # Старые 6-символьные и любые неподходящие форматы отключаем
            if code_obj.status != 'expired':
                code_obj.status = 'expired'
                code_obj.save(update_fields=['status'])


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0139_create_station_upgrade_code'),
    ]

    operations = [
        migrations.AddField(
            model_name='stationupgradecode',
            name='station_type',
            field=models.CharField(blank=True, choices=[('Boiler house', 'Boiler house'), ('Coal power plant', 'Coal power plant'), ('Thermal power plant', 'Thermal power plant'), ('Geothermal power plant', 'Geothermal power plant'), ('Nuclear power plant', 'Nuclear power plant'), ('Thermonuclear power plant', 'Thermonuclear power plant'), ('Dyson Sphere', 'Dyson Sphere'), ('Neutron star', 'Neutron star'), ('Antimatter', 'Antimatter'), ('Galactic core', 'Galactic core')], db_index=True, max_length=50, null=True, verbose_name='Station Type'),
        ),
        migrations.AlterField(
            model_name='stationupgradecode',
            name='code',
            field=models.CharField(db_index=True, max_length=8, unique=True, verbose_name='Code'),
        ),
        migrations.AddIndex(
            model_name='stationupgradecode',
            index=models.Index(fields=['station_type', 'status'], name='core_statio_station_0fc6f5_idx'),
        ),
        migrations.RunPython(set_station_type_and_expire_old_codes, reverse_code=migrations.RunPython.noop),
    ]

