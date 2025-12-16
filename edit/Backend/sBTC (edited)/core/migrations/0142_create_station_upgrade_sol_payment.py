from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0141_add_code_bypass_price_sol_to_storage_config'),
    ]

    operations = [
        migrations.CreateModel(
            name='StationUpgradeSolPayment',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('target_station_type', models.CharField(help_text='Тип станции, для которой был оплачен переход', max_length=50, verbose_name='Target Station Type')),
                ('expected_price_sol', models.DecimalField(decimal_places=9, max_digits=20, verbose_name='Expected Price in SOL')),
                ('used', models.BooleanField(default=False, help_text='Был ли платеж использован для улучшения станции', verbose_name='Used')),
                ('used_at', models.DateTimeField(blank=True, null=True, verbose_name='Used At')),
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='Created At')),
                ('payment', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='station_upgrade', to='core.solanapayment', verbose_name='SOL Payment')),
            ],
            options={
                'verbose_name': 'Station Upgrade SOL Payment',
                'verbose_name_plural': 'Station Upgrade SOL Payments',
                'ordering': ['-created_at'],
            },
        ),
        migrations.AddIndex(
            model_name='stationupgradesolpayment',
            index=models.Index(fields=['payment'], name='core_statio_payment_xxxx_idx'),
        ),
        migrations.AddIndex(
            model_name='stationupgradesolpayment',
            index=models.Index(fields=['target_station_type', 'used'], name='core_statio_target__xxxx_idx'),
        ),
        migrations.AddIndex(
            model_name='stationupgradesolpayment',
            index=models.Index(fields=['used', 'created_at'], name='core_statio_used_cr_xxxx_idx'),
        ),
    ]

