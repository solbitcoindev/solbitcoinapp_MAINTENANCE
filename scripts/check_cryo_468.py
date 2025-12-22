from core.models import UserProfile

user = UserProfile.objects.get(user_id=468)
active = user.get_active_boosts()
print('Active boosts:', active)
print('Cryo active:', 'cryo' in active)
if 'cryo' in active:
    print('Cryo data:', active['cryo'])

