from django.conf import settings
from django.http.request import split_domain_port


class SubdomainURLConfMiddleware:
    """Serve a different URLconf on the hosts listed in SUBDOMAIN_URLCONFS.

    Must come before LocaleMiddleware and CommonMiddleware, which both look
    at ``request.urlconf``.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        host, _port = split_domain_port(request.get_host())
        urlconf = settings.SUBDOMAIN_URLCONFS.get(host)
        if urlconf:
            request.urlconf = urlconf
        return self.get_response(request)
