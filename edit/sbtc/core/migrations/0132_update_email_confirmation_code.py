from django.db import migrations, models


def regenerate_codes(apps, schema_editor):
    UserProfile = apps.get_model("core", "UserProfile")

    import secrets
    import string

    alphabet = string.ascii_uppercase + string.digits

    def generate_code(length=8):
        return "".join(secrets.choice(alphabet) for _ in range(length))

    existing_codes = set(
        UserProfile.objects.exclude(email_confirmation_code__isnull=True)
        .exclude(email_confirmation_code="")
        .values_list("email_confirmation_code", flat=True)
    )

    for user in UserProfile.objects.all().iterator():
        if not user.email_confirmation_code:
            continue

        # Skip if already short and uppercase
        current = str(user.email_confirmation_code).upper()
        if len(current) <= 8 and current.isalnum():
            user.email_confirmation_code = current
            user.save(update_fields=["email_confirmation_code"])
            existing_codes.add(current)
            continue

        for _ in range(50):
            code = generate_code()
            if code not in existing_codes:
                existing_codes.add(code)
                user.email_confirmation_code = code
                user.save(update_fields=["email_confirmation_code"])
                break


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0131_userprofile_referral_code"),
    ]

    operations = [
        migrations.AlterField(
            model_name="userprofile",
            name="email_confirmation_code",
            field=models.CharField(blank=True, db_index=True, max_length=36, null=True),
        ),
        migrations.RunPython(regenerate_codes, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="userprofile",
            name="email_confirmation_code",
            field=models.CharField(blank=True, db_index=True, max_length=16, null=True),
        ),
    ]


