# Put Vatra on the website's tape rack. Reuses the existing pack if there is
# one and only fills in fields nobody has set; otherwise creates it
# unpublished, so nothing new appears in the launcher.
from django.db import migrations

VATRA = {
    "tagline": "A Minecraft modpack of Carpathian folklore, steel and steam.",
    "explore_url": "https://vatra.boloto.studio",
    "tape_lines": "winding to the start of side A\nreading mountains\nreading weather: snow\nlighting the fire",
}


def add_vatra(apps, schema_editor):
    Modpack = apps.get_model("modpacks", "Modpack")
    top_level = Modpack.objects.filter(parent__isnull=True)
    pack = top_level.filter(slug="vatra").first() or top_level.filter(name__iexact="vatra").first()
    if pack is None:
        if Modpack.objects.filter(slug="vatra").exists():
            return  # the slug belongs to another pack's build; leave it to the admin
        pack = Modpack(name="Vatra", slug="vatra", is_published=False)
    for field, value in VATRA.items():
        if not getattr(pack, field):
            setattr(pack, field, value)
    pack.on_tape_rack = True
    pack.save()


class Migration(migrations.Migration):

    dependencies = [
        ("modpacks", "0005_tape_rack"),
    ]

    operations = [
        migrations.RunPython(add_vatra, migrations.RunPython.noop),
    ]
