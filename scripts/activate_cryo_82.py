from core.models import UserProfile, BoostAsset
from datetime import datetime, timezone as dt_timezone

user = UserProfile.objects.get(user_id=82)
print(f"User: {user.user_id}")
print(f"Station: {user.station_type}")
print(f"Premium Station: {user.premium_station_type}")
print(f"Station Level: {user.get_station_level()}")

# Находим криокамеры класса 3
cryo_boosts = BoostAsset.objects.filter(
    user=user,
    boost_type="cryo",
    boost_class=3,
    status="success"
).order_by("-purchase_time")

print(f"\nCryo Class 3 boosts: {cryo_boosts.count()}")
for b in cryo_boosts:
    print(f"  ID: {b.id}, Enabled: {b.is_enabled}, Hash: {b.asset_hash[:20]}...")

# Активируем первую криокамеру класса 3
if cryo_boosts.exists():
    first_cryo = cryo_boosts.first()
    print(f"\nActivating Cryo ID: {first_cryo.id}")
    
    # Включаем криокамеру
    first_cryo.is_enabled = True
    first_cryo.save(update_fields=["is_enabled"])
    
    # Устанавливаем expires в 2100
    infinite_date = datetime(2100, 1, 1, 0, 0, 0, tzinfo=dt_timezone.utc)
    user.cryo_expires = infinite_date
    user.save(update_fields=["cryo_expires"])
    
    print(f"✓ Cryo activated! is_enabled={first_cryo.is_enabled}, cryo_expires={user.cryo_expires}")
else:
    print("\n✗ No Cryo Class 3 boosts found")
    # Проверяем все криокамеры
    all_cryo = BoostAsset.objects.filter(
        user=user,
        boost_type="cryo",
        status="success"
    )
    print(f"\nAll Cryo boosts: {all_cryo.count()}")
    for b in all_cryo:
        print(f"  ID: {b.id}, Class: {b.boost_class}, Enabled: {b.is_enabled}")

