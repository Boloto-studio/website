"""Root URLconf for vatra.boloto.studio (see SUBDOMAIN_URLCONFS in settings)."""
from django.conf import settings
from django.urls import path
from django.views.generic import RedirectView

from . import views

urlpatterns = [
    path("", views.index, name="vatra_home"),
    path("favicon.ico", RedirectView.as_view(url=settings.STATIC_URL + "vatra/icon-96.png")),
]
