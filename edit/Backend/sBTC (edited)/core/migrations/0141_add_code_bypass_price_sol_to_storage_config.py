from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0140_update_station_upgrade_code_format'),
    ]

    operations = [
        migrations.AddField(
            model_name='storagepowerstationconfig',
            name='code_bypass_price_sol',
            field=models.DecimalField(
                blank=True,
                decimal_places=9,
                default=None,
                max_digits=20,
                null=True,
                verbose_name='Code bypass price in SOL',
                help_text='Цена в SOL для обхода требования кода при переходе на этот тип станции. Применяется только для level=1.'
            ),
        ),
    ]

