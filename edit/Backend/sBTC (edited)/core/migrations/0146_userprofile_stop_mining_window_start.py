# Generated migration for stop_mining_window_start field
# This field tracks the start of 24-hour window for stop dates generation

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0145_withdrawalrequest_total_mining_speed'),
    ]

    operations = [
        migrations.AddField(
            model_name='userprofile',
            name='stop_mining_window_start',
            field=models.DateTimeField(blank=True, null=True, help_text='Начало 24-часового окна для генерации дат остановки'),
        ),
    ]

