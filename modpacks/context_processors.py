from django.db import OperationalError, ProgrammingError
from django.utils.functional import SimpleLazyObject

from .models import Modpack

# The shelves always look like a rack, even with one tape on them.
HOME_SHELF_SLOTS = 3
DRAWER_SHELF_SLOTS = 6
SIDEBAR_TAPES = 3


def _load_rack():
    try:
        tapes = list(
            Modpack.objects.top_level().filter(on_tape_rack=True).prefetch_related("trailers")
        )
    except (OperationalError, ProgrammingError):
        # Fresh or partially migrated database: render the site without tapes.
        tapes = []
    return {
        "tapes": tapes,
        "newest": sorted(tapes, key=lambda pack: pack.created_at, reverse=True)[:SIDEBAR_TAPES],
        "home_empty_slots": range(-len(tapes) % HOME_SHELF_SLOTS),
        "drawer_empty_slots": range(-len(tapes) % DRAWER_SHELF_SLOTS),
    }


def tape_rack(request):
    # Lazy, so the admin and pages without the site sidebar don't query for it.
    return {"tape_rack": SimpleLazyObject(_load_rack)}
