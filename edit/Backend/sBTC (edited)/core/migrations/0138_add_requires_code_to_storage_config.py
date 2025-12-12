# Generated manually

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0137_add_prev_station_building_until'),
    ]

    operations = [
        migrations.AddField(
            model_name='storagepowerstationconfig',
            name='requires_code',
            field=models.BooleanField(
                default=False,
                help_text='Требуется ли код для перехода на этот тип станции (только для level=1)',
                verbose_name='Requires code'
            ),
        ),
    ]

