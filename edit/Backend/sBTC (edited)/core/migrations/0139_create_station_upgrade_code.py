# Generated manually

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0138_add_requires_code_to_storage_config'),
    ]

    operations = [
        migrations.CreateModel(
            name='StationUpgradeCode',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('code', models.CharField(db_index=True, max_length=6, unique=True, verbose_name='Code')),
                ('created_at', models.DateTimeField(auto_now_add=True, verbose_name='Created At')),
                ('expires_at', models.DateTimeField(verbose_name='Expires At')),
                ('status', models.CharField(choices=[('active', 'Active'), ('used', 'Used'), ('expired', 'Expired')], default='active', max_length=10, verbose_name='Status')),
                ('used_at', models.DateTimeField(blank=True, null=True, verbose_name='Used At')),
                ('used_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='used_codes', to='core.userprofile', verbose_name='Used By')),
            ],
            options={
                'verbose_name': 'Station Upgrade Code',
                'verbose_name_plural': 'Station Upgrade Codes',
                'ordering': ['-created_at'],
            },
        ),
        migrations.AddIndex(
            model_name='stationupgradecode',
            index=models.Index(fields=['code', 'status'], name='core_statio_code_s_idx'),
        ),
        migrations.AddIndex(
            model_name='stationupgradecode',
            index=models.Index(fields=['status', 'expires_at'], name='core_statio_status_idx'),
        ),
    ]

