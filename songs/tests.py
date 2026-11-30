import json

from django.test import Client, TestCase
from .models import Song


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
