from django.http import JsonResponse


class HealthCheckMiddleware:
    """
    Responds immediately on / and /api/health/ before CommonMiddleware host checks
    so platform load-balancer probes (Render internal IPs/hostnames) never receive 400 DisallowedHost.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path in ('/', '/api/health/') and request.method in ('GET', 'HEAD'):
            return JsonResponse({'status': 'ok', 'service': 'batchwise-api'})
        return self.get_response(request)
