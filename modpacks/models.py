import hashlib
import re
import secrets

from urllib.parse import parse_qs, urlparse

from django.conf import settings
from django.contrib.staticfiles import finders
from django.core.exceptions import ValidationError
from django.core.validators import RegexValidator
from django.db import models
from django.templatetags.static import static
from django.utils import timezone
from django.utils.text import slugify

# Unambiguous alphabet for game keys: no 0/O, 1/I/L, so codes are easy to type.
KEY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
KEY_GROUPS = 4
KEY_GROUP_LENGTH = 5


def generate_key_code():
    """Return a random key such as ``7KQ2M-XW4PA-93HTN-RC8VE``."""
    groups = [
        "".join(secrets.choice(KEY_ALPHABET) for _ in range(KEY_GROUP_LENGTH))
        for _ in range(KEY_GROUPS)
    ]
    return "-".join(groups)


def normalize_key_code(raw):
    """Uppercase a user-typed key and re-insert dashes, so ``7kq2m xw4pa…``
    and ``7KQ2MXW4PA…`` both match the stored ``7KQ2M-XW4PA-…``."""
    chars = "".join(c for c in (raw or "").upper() if c.isalnum())
    return "-".join(
        chars[i:i + KEY_GROUP_LENGTH] for i in range(0, len(chars), KEY_GROUP_LENGTH)
    )


def hash_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class ModpackQuerySet(models.QuerySet):
    def top_level(self):
        return self.filter(parent__isnull=True)

    def unlocked_for(self, client):
        """Packs unlocked by keys this launcher (or its signed-in account) redeemed."""
        return self.filter(id__in=KeyRedemption.objects.for_client(client).values("key__modpack"))

    def accessible_to(self, client):
        """Packs that are published, or unlocked for the client."""
        return self.filter(
            models.Q(is_published=True)
            | models.Q(id__in=KeyRedemption.objects.for_client(client).values("key__modpack"))
        )


class Modpack(models.Model):
    """A modpack shown in the Boloto launcher.

    A pack with no parent is a list entry, and is itself the release build.
    Packs whose ``parent`` is set are extra builds of that entry (dev, beta…).
    """

    LOADER_CHOICES = [
        ("forge", "Forge"),
        ("neoforge", "NeoForge"),
        ("fabric", "Fabric"),
        ("quilt", "Quilt"),
    ]

    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="builds",
        limit_choices_to={"parent__isnull": True},
        help_text="Leave empty for a top-level pack. Set it to make this a build "
                  "(dev, beta…) of another pack.",
    )
    name = models.CharField(max_length=100)
    slug = models.SlugField(unique=True)
    description = models.TextField(blank=True)
    version = models.CharField(max_length=50, blank=True)

    git_url = models.URLField(
        max_length=500,
        blank=True,
        help_text="Repository the launcher pulls the pack from. Required before publishing.",
    )
    git_branch = models.CharField(max_length=200, default="main")

    minecraft_version = models.CharField(max_length=20, blank=True)
    mod_loader = models.CharField(max_length=20, choices=LOADER_CHOICES, blank=True)
    loader_version = models.CharField(max_length=50, blank=True)

    # How the pack is drawn in the launcher. Only used on top-level packs.
    code = models.CharField(max_length=12, blank=True, help_text='Short tape label, e.g. "VTR-02".')
    status_label = models.CharField(max_length=40, blank=True, help_text='e.g. "IN DEVELOPMENT".')
    color = models.CharField(
        max_length=7,
        blank=True,
        validators=[RegexValidator(r"^#[0-9A-Fa-f]{6}$", "Use a hex color like #FFB000.")],
        help_text="Tape label color, e.g. #FFB000.",
    )
    features = models.TextField(blank=True, help_text="Track list shown in the launcher, one feature per line.")

    icon = models.ImageField(
        upload_to="modpacks/icons/", blank=True, null=True,
        help_text="Square logo on a transparent background; the launcher tints it.",
    )
    logo = models.ImageField(upload_to="modpacks/logos/", blank=True, null=True)
    background = models.ImageField(upload_to="modpacks/backgrounds/", blank=True, null=True)

    # The website's tape rack. Only used on top-level packs.
    on_tape_rack = models.BooleanField(
        default=False,
        help_text="Show this pack as a tape on the website. Separate from publishing it in the launcher.",
    )
    tagline = models.CharField(max_length=200, blank=True, help_text="One line shown on the TV when the tape is loaded.")
    explore_url = models.URLField(
        blank=True, help_text="The pack's own website, e.g. https://vatra.boloto.studio.",
    )
    play_url = models.URLField(
        blank=True,
        help_text="Where people get and play the pack. Leave empty until it is playable: "
                  "Explore is the main button until this is set, then Play is.",
    )
    tape_lines = models.TextField(
        blank=True, help_text='Text the deck prints while loading the tape, one line each, e.g. "reading weather: snow".',
    )

    is_published = models.BooleanField(
        default=False,
        help_text="Published packs show up for everyone. Unpublished ones only "
                  "show up for launchers that redeemed a key for them.",
    )
    order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = ModpackQuerySet.as_manager()

    class Meta:
        ordering = ["order", "name"]

    def __str__(self):
        if self.parent_id:
            return f"{self.parent.name} / {self.name}"
        return self.name

    @property
    def icon_asset_name(self):
        """Bundled icon in base/static/base/icons/, e.g. ``vatra_icon.png``
        (used by the frogs.net server list and profiles)."""
        return f"{slugify(self.name).replace('-', '_')}_icon.png"

    def _tape_art(self, filename, upload):
        """Art bundled in base/static/base/tapes/, else the uploaded image."""
        path = f"base/tapes/{filename}"
        if finders.find(path):
            return static(path)
        return upload.url if upload else ""

    @property
    def tape_logo_url(self):
        return self._tape_art(f"{self.slug}.jpg", self.logo)

    @property
    def tape_screen_url(self):
        return self._tape_art(f"{self.slug}_screen.jpg", self.background)

    @property
    def tape_line_list(self):
        return [line.strip() for line in self.tape_lines.splitlines() if line.strip()]

    def _parent_error(self):
        """Packs are at most two levels deep: a top-level pack and its builds.
        A build's parent must be top-level, and a pack with builds can't
        become a build itself."""
        if self.parent_id is None:
            return None
        if self.pk is not None and self.parent_id == self.pk:
            return "A pack cannot be its own parent."
        if Modpack.objects.filter(pk=self.parent_id, parent__isnull=False).exists():
            return "Builds cannot have builds of their own; pick a top-level pack."
        if self.pk is not None and Modpack.objects.filter(parent_id=self.pk).exists():
            return "This pack has builds, so it must stay top-level."
        return None

    def clean(self):
        if self.is_published and not self.git_url:
            raise ValidationError({"git_url": "Published packs need a repository for the launcher to pull from."})
        error = self._parent_error()
        if error:
            raise ValidationError({"parent": error})

    def save(self, *args, **kwargs):
        # Enforced on every save, not just admin forms, so scripts and the
        # shell can't build grandchildren either.
        error = self._parent_error()
        if error:
            raise ValidationError({"parent": error})
        super().save(*args, **kwargs)


def youtube_id(url):
    """The video id in a YouTube link, or ``""`` if it isn't one."""
    parts = urlparse(url or "")
    host = (parts.hostname or "").removeprefix("www.").removeprefix("m.")
    path = parts.path.strip("/").split("/")
    video_id = ""
    if host == "youtu.be":
        video_id = path[0]
    elif host == "youtube.com":
        if path[0] == "watch":
            video_id = parse_qs(parts.query).get("v", [""])[0]
        elif path[0] in ("embed", "shorts", "live") and len(path) > 1:
            video_id = path[1]
    return video_id if re.fullmatch(r"[\w-]{11}", video_id) else ""


class ModpackTrailer(models.Model):
    """A video people can play on the tape rack's TV once the tape is loaded."""

    modpack = models.ForeignKey(Modpack, on_delete=models.CASCADE, related_name="trailers")
    title = models.CharField(max_length=40, help_text='Short button label, e.g. "Teaser".')
    youtube_url = models.URLField()
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "pk"]

    def __str__(self):
        return f"{self.modpack} / {self.title}"

    @property
    def youtube_id(self):
        return youtube_id(self.youtube_url)

    def clean(self):
        if not self.youtube_id:
            raise ValidationError({"youtube_url": "Use a link to a YouTube video."})


class LauncherClient(models.Model):
    """One launcher install. It authenticates with a random token the server
    issued; only the token's hash is stored. When someone signs in with their
    website account, ``user`` is set; once Microsoft sign-in exists, the
    Minecraft account can be attached here too."""

    token_hash = models.CharField(max_length=64, unique=True, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="launcher_clients",
        help_text="Website account signed in on this launcher, if any.",
    )
    minecraft_uuid = models.CharField(max_length=36, blank=True)
    minecraft_username = models.CharField(max_length=32, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(default=timezone.now)

    def __str__(self):
        if self.user_id:
            return f"Launcher #{self.pk} ({self.user})"
        return self.minecraft_username or f"Launcher #{self.pk}"

    def rotate_token(self):
        """Give this launcher a new token (e.g. on sign-in) and return it."""
        token = secrets.token_urlsafe(32)
        self.token_hash = hash_token(token)
        return token

    @classmethod
    def create_with_token(cls):
        token = secrets.token_urlsafe(32)
        client = cls.objects.create(token_hash=hash_token(token))
        return client, token

    @classmethod
    def from_token(cls, token):
        if not token:
            return None
        return cls.objects.select_related("user").filter(token_hash=hash_token(token)).first()


class GameKey(models.Model):
    """A key that unlocks one pack (a top-level pack or one of its builds)."""

    code = models.CharField(max_length=32, unique=True, default=generate_key_code)
    modpack = models.ForeignKey(Modpack, on_delete=models.CASCADE, related_name="game_keys")
    max_uses = models.PositiveIntegerField(default=1, help_text="How many launchers can redeem this key.")
    expires_at = models.DateTimeField(blank=True, null=True)
    is_active = models.BooleanField(default=True)
    note = models.CharField(max_length=200, blank=True, help_text="Who the key was given to, etc.")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.code} → {self.modpack}"

    def save(self, *args, **kwargs):
        self.code = normalize_key_code(self.code)
        super().save(*args, **kwargs)

    @property
    def is_expired(self):
        return self.expires_at is not None and self.expires_at <= timezone.now()


class KeyRedemptionQuerySet(models.QuerySet):
    def for_client(self, client):
        """Redemptions that count for a launcher: its account's if someone is
        signed in, otherwise the ones made on this install while signed out."""
        if client is None:
            return self.none()
        if client.user_id:
            return self.filter(user_id=client.user_id)
        return self.filter(client=client, user__isnull=True)


class KeyRedemption(models.Model):
    """A key redeemed on a launcher. ``user`` is set when the key belongs to a
    website account (redeemed while signed in, or claimed on sign-in)."""

    key = models.ForeignKey(GameKey, on_delete=models.CASCADE, related_name="redemptions")
    client = models.ForeignKey(LauncherClient, on_delete=models.CASCADE, related_name="redemptions")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="key_redemptions",
    )
    redeemed_at = models.DateTimeField(auto_now_add=True)

    objects = KeyRedemptionQuerySet.as_manager()

    class Meta:
        ordering = ["-redeemed_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["key", "client"],
                condition=models.Q(user__isnull=True),
                name="unique_key_per_anonymous_client",
            ),
            models.UniqueConstraint(
                fields=["key", "user"],
                condition=models.Q(user__isnull=False),
                name="unique_key_per_user",
            ),
        ]

    def __str__(self):
        return f"{self.key.code} by {self.user or self.client}"
