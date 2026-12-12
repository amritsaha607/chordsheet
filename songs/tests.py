import json

from django.test import Client, SimpleTestCase, TestCase
from .models import Song
from .youtube import extract_video_id


class SongApiTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.ajax_headers = {'HTTP_X_REQUESTED_WITH': 'XMLHttpRequest'}

    def test_index_renders_seeded_songs(self):
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'ChordSheet')
        self.assertContains(response, 'initial-songs-data')
        self.assertContains(response, 'House of the Rising Sun')
        self.assertContains(response, 'id="chord-popover"')

    def test_create_update_delete_song_persistence(self):
        create_resp = self.client.post(
            '/api/songs/',
            data=json.dumps({
                'title': 'Test Ballad',
                'artist': 'Studio Artist',
                'content': '[Verse 1]\nC   G/B   Am7\nTesting chords above words',
            }),
            content_type='application/json',
            **self.ajax_headers,
        )
        self.assertEqual(create_resp.status_code, 201)
        created = create_resp.json()['song']
        song_id = created['id']
        self.assertEqual(Song.objects.filter(pk=song_id).count(), 1)

        patch_resp = self.client.patch(
            f'/api/songs/{song_id}/',
            data=json.dumps({
                'default_transpose': 3,
                'simplify_default': True,
                'scroll_speed': 7,
                'accidental_mode': 'flat',
            }),
            content_type='application/json',
            **self.ajax_headers,
        )
        self.assertEqual(patch_resp.status_code, 200)
        updated = patch_resp.json()['song']
        self.assertEqual(updated['default_transpose'], 3)
        self.assertTrue(updated['simplify_default'])
        self.assertEqual(updated['scroll_speed'], 7)
        self.assertEqual(updated['accidental_mode'], 'flat')

        delete_resp = self.client.delete(
            f'/api/songs/{song_id}/',
            **self.ajax_headers,
        )
        self.assertEqual(delete_resp.status_code, 200)
        self.assertFalse(Song.objects.filter(pk=song_id).exists())

    def test_rejects_post_without_ajax_header(self):
        resp = self.client.post(
            '/api/songs/',
            data=json.dumps({'title': 'X', 'content': 'C G'}),
            content_type='application/json',
        )
        self.assertEqual(resp.status_code, 403)

    def test_youtube_link_create_update_and_clear(self):
        def send(method, url, payload):
            return getattr(self.client, method)(
                url, data=json.dumps(payload), content_type='application/json', **self.ajax_headers,
            )

        resp = send('post', '/api/songs/', {
            'title': 'X', 'content': 'C G', 'youtube_url': 'https://youtu.be/dQw4w9WgXcQ?si=abc',
        })
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.json()['song']['youtube_id'], 'dQw4w9WgXcQ')
        url = f"/api/songs/{resp.json()['song']['id']}/"

        # Saving other preferences must not drop the video
        resp = send('patch', url, {'scroll_speed': 6})
        self.assertEqual(resp.json()['song']['youtube_id'], 'dQw4w9WgXcQ')

        resp = send('patch', url, {'youtube_url': 'https://example.com/watch?v=dQw4w9WgXcQ'})
        self.assertEqual(resp.status_code, 400)

        resp = send('patch', url, {'youtube_url': ''})
        self.assertEqual(resp.json()['song']['youtube_id'], '')

    def test_create_rejects_invalid_youtube_link(self):
        resp = self.client.post(
            '/api/songs/',
            data=json.dumps({'title': 'Bad link', 'content': 'C G', 'youtube_url': 'not a link'}),
            content_type='application/json',
            **self.ajax_headers,
        )
        self.assertEqual(resp.status_code, 400)
        self.assertFalse(Song.objects.filter(title='Bad link').exists())


class ExtractVideoIdTests(SimpleTestCase):
    def test_supported_links(self):
        for url in (
            'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            'https://www.youtube.com/watch?list=PL123&v=dQw4w9WgXcQ&t=42s',
            'https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc',
            'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
            'https://youtu.be/dQw4w9WgXcQ?si=abc',
            'https://www.youtube.com/embed/dQw4w9WgXcQ',
            'https://www.youtube.com/shorts/dQw4w9WgXcQ',
            'youtube.com/watch?v=dQw4w9WgXcQ',
        ):
            with self.subTest(url=url):
                self.assertEqual(extract_video_id(url), 'dQw4w9WgXcQ')

    def test_rejected_links(self):
        for url in (
            'https://www.youtube.com/playlist?list=PL123',
            'https://www.youtube.com/watch?v=short',
            'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
            'javascript://youtube.com/watch?v=dQw4w9WgXcQ',
            'https://[bad/watch?v=dQw4w9WgXcQ',
            'https://youtu.be/',
        ):
            with self.subTest(url=url):
                self.assertIsNone(extract_video_id(url))
