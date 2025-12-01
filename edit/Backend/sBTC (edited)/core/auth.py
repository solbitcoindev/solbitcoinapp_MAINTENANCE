from django.contrib.auth.backends import BaseBackend
from .models import UserProfile

# class UserProfileBackend(BaseBackend):
#     def authenticate(self, request, email=None, username=None, password=None, **kwargs):
#         try:
#             if email:
#                 user = UserProfile.objects.get(email=email)
#             elif username:
#                 user = UserProfile.objects.get(username=username)
#             else:
#                 return None
#         except UserProfile.DoesNotExist:
#             return None

#         if user.check_password(password):
#             return user
#         return None

#     def get_user(self, user_id):
#         try:
#             return UserProfile.objects.get(pk=user_id)
#         except UserProfile.DoesNotExist:
#             return None