from django.db import OperationalError, ProgrammingError
from django.shortcuts import render
from django.templatetags.static import static

from modpacks.models import Modpack

STUDIO_URL = "https://boloto.studio"


def index(request):
    """The Vatra promotional page: a camp and a tent to explore."""
    try:
        pack = Modpack.objects.top_level().filter(slug="vatra").first()
        trailers = list(pack.trailers.all()) if pack else []
    except (OperationalError, ProgrammingError):
        # Fresh or partially migrated database: the page works without it.
        pack, trailers = None, []

    return render(request, "vatra/index.html", {
        "pack": pack,
        "trailers": trailers,
        # Where "Get Vatra" leads: the pack once it can be played, us until then.
        "get_url": (pack.play_url if pack else "") or STUDIO_URL,
        "site_url": request.build_absolute_uri("/"),
        "share_image_url": request.build_absolute_uri(static("base/tapes/vatra_screen.jpg")),
    })
