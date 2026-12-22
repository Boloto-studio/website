from django.contrib.staticfiles import finders
from django.test import TestCase

from modpacks.models import Modpack, ModpackTrailer

HOST = "vatra.boloto.studio"


class VatraSiteTests(TestCase):
    def get(self, path="/", host=HOST):
        return self.client.get(path, HTTP_HOST=host)

    def test_subdomain_serves_the_vatra_page_without_a_language_prefix(self):
        for host in (HOST, "vatra.localhost:8000"):
            with self.subTest(host=host):
                response = self.get(host=host)
                self.assertEqual(response.status_code, 200)
                self.assertTemplateUsed(response, "vatra/index.html")

    def test_main_site_and_subdomain_do_not_mix(self):
        self.assertEqual(self.get("/en/studio/").status_code, 404)
        self.assertEqual(self.get("/en/admin/").status_code, 404)
        self.assertRedirects(self.get(host="boloto.studio"), "/en/", fetch_redirect_response=False)

    def test_get_vatra_leads_to_the_studio_until_the_pack_is_playable(self):
        response = self.get()
        self.assertContains(response, 'data-get-url="https://boloto.studio"')
        self.assertContains(response, "Vatra is still being made")

        Modpack.objects.filter(slug="vatra").update(play_url="https://boloto.studio/play")
        response = self.get()
        self.assertContains(response, 'data-get-url="https://boloto.studio/play"')
        self.assertNotContains(response, "Vatra is still being made")

    def test_page_works_without_the_pack(self):
        Modpack.objects.all().delete()
        self.assertEqual(self.get().status_code, 200)

    def test_dream_shows_trailers_once_there_are_any(self):
        self.assertContains(self.get(), "Not filmed yet")
        ModpackTrailer.objects.create(
            modpack=Modpack.objects.get(slug="vatra"), title="Teaser", youtube_url="https://youtu.be/dQw4w9WgXcQ",
        )
        response = self.get()
        self.assertNotContains(response, "Not filmed yet")
        self.assertContains(response, "https://youtu.be/dQw4w9WgXcQ")

    def test_scene_files_are_bundled(self):
        for name in ("scene.js", "scene.css", "logo.jpg", "three/three.module.min.js", "snd/music.mp3"):
            with self.subTest(name=name):
                self.assertIsNotNone(finders.find(f"vatra/{name}"))
