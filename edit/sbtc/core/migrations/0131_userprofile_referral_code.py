from django.db import migrations, models


def generate_referral_codes(apps, schema_editor):
    UserProfile = apps.get_model("core", "UserProfile")

    import secrets
    import string

    alphabet = string.ascii_lowercase + string.digits

    def generate_code(length=8):
        return "".join(secrets.choice(alphabet) for _ in range(length))

    existing_codes = set(
        UserProfile.objects.exclude(referral_code__isnull=True)
        .exclude(referral_code="")
        .values_list("referral_code", flat=True)
    )

    for user in UserProfile.objects.all().iterator():
        if user.referral_code:
            continue

        for _ in range(20):
            code = generate_code().lower()
            if code not in existing_codes:
                existing_codes.add(code)
                user.referral_code = code
                user.save(update_fields=["referral_code"])
                break


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0130_remove_solananetworksettings_is_active_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="userprofile",
            name="referral_code",
            field=models.CharField(blank=True, db_index=True, max_length=16, null=True, unique=True),
        ),
        migrations.RunPython(generate_referral_codes, migrations.RunPython.noop),
    ]


