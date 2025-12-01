from django.middleware.csrf import get_token


class ForceCSRFCookieMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method in ("GET", "HEAD", "OPTIONS") and "csrftoken" not in request.COOKIES:
            get_token(request)
        response = self.get_response(request)
        return response
