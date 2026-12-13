import io
import json
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from django.test import Client, SimpleTestCase, TestCase, override_settings
from .models import Song
from .romanize import romanize, romanize_name, uses_latin_script
from .search import _parse_duration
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


@patch('songs.search.urlopen')
class SearchApiTests(SimpleTestCase):
    ajax_headers = {'HTTP_X_REQUESTED_WITH': 'XMLHttpRequest'}

    def search(self, kind, query='tum tak'):
        return self.client.get(f'/api/search/{kind}/', {'q': query}, **self.ajax_headers)

    def respond(self, urlopen, payload):
        urlopen.return_value = io.BytesIO(json.dumps(payload).encode())

    def test_lyrics_skips_duplicates_and_instrumentals(self, urlopen):
        self.respond(urlopen, [
            {'trackName': 'Tum Tak', 'artistName': 'Javed Ali', 'duration': 306.0, 'plainLyrics': 'one\ntwo'},
            {'trackName': 'Tum Tak', 'artistName': 'A.R. Rahman', 'duration': 304.0, 'plainLyrics': 'One\n\ntwo '},
            {'trackName': 'Tum Tak', 'artistName': 'Karaoke', 'duration': None, 'plainLyrics': None},
        ])
        resp = self.search('lyrics')
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()['results'], [
            {'title': 'Tum Tak', 'artist': 'Javed Ali', 'duration': 306, 'lyrics': 'one\ntwo',
             'romanized': False, 'original': None},
        ])

    def test_lyrics_are_shown_in_english_letters(self, urlopen):
        self.respond(urlopen, [
            {'trackName': 'பாடல்', 'artistName': 'T', 'duration': 100, 'plainLyrics': 'நிலவிடம் வாடகை'},
            {'trackName': 'तुम तक', 'artistName': 'जावेद अली', 'duration': 306, 'plainLyrics': 'मेरी हर मनमानी'},
            {'trackName': 'केसरिया', 'artistName': 'Arijit', 'duration': 269, 'plainLyrics': 'मुझको इतना बताए कोई'},
            {'trackName': 'Tum Tak (From "Raanjhanaa")', 'artistName': 'Javed Ali', 'duration': 305,
             'plainLyrics': 'Meri har mann-maani'},
        ])
        results = self.search('lyrics').json()['results']
        self.assertEqual([(song['lyrics'], song['romanized']) for song in results], [
            ('Meri har mann-maani', False),  # Human-written version replaces the converted one
            ('Mujhko itna bataaye koi', True),
            ('நிலவிடம் வாடகை', False),  # Can't be converted, so it goes last
        ])
        self.assertEqual(results[1]['title'], 'Kesriya')
        # Originals stay available, including for the human-written version
        self.assertEqual(
            results[0]['original'], {'title': 'तुम तक', 'artist': 'जावेद अली', 'lyrics': 'मेरी हर मनमानी'})
        self.assertEqual(results[1]['original']['lyrics'], 'मुझको इतना बताए कोई')
        self.assertIsNone(results[2]['original'])

    def test_lyrics_service_failure(self, urlopen):
        urlopen.side_effect = URLError('down')
        resp = self.search('lyrics')
        self.assertEqual(resp.status_code, 502)
        self.assertIn('unavailable', resp.json()['error'])

    @override_settings(YOUTUBE_API_KEY='')
    def test_videos_without_key(self, urlopen):
        self.assertEqual(self.search('videos').json(), {'configured': False, 'results': []})
        urlopen.assert_not_called()

    @override_settings(YOUTUBE_API_KEY='secret')
    def test_videos_with_key(self, urlopen):
        found = {'items': [{
            'id': {'videoId': 'dQw4w9WgXcQ'},
            'snippet': {
                'title': 'Can&#39;t Help', 'channelTitle': 'A &amp; B',
                'thumbnails': {'default': {'url': 'https://i.ytimg.com/x.jpg'}},
            },
        }]}
        details = {'items': [{'id': 'dQw4w9WgXcQ', 'contentDetails': {'duration': 'PT5M6S'}}]}
        expected = {
            'id': 'dQw4w9WgXcQ', 'title': "Can't Help", 'channel': 'A & B', 'duration': 306,
            'thumbnail': 'https://i.ytimg.com/x.jpg',
        }
        urlopen.side_effect = [io.BytesIO(json.dumps(body).encode()) for body in (found, details)]
        self.assertEqual(self.search('videos').json()['results'], [expected])
        for call in urlopen.call_args_list:
            self.assertNotIn('secret', call[0][0].full_url)

        # Videos are still listed when the duration lookup fails
        urlopen.side_effect = [io.BytesIO(json.dumps(found).encode()), URLError('down')]
        self.assertEqual(self.search('videos').json()['results'], [{**expected, 'duration': 0}])

    def test_parse_duration(self, urlopen):
        for value, seconds in (
            ('PT5M6S', 306), ('PT45S', 45), ('PT1H2M', 3720), ('P1DT1S', 86401), ('P0D', 0), ('', 0), (None, 0),
        ):
            with self.subTest(value=value):
                self.assertEqual(_parse_duration(value), seconds)

    @override_settings(YOUTUBE_API_KEY='secret')
    def test_videos_quota_exceeded(self, urlopen):
        body = io.BytesIO(json.dumps({'error': {'errors': [{'reason': 'quotaExceeded'}]}}).encode())
        urlopen.side_effect = HTTPError('url', 403, 'Forbidden', {}, body)
        resp = self.search('videos')
        self.assertEqual(resp.status_code, 502)
        self.assertIn('limit', resp.json()['error'])

    def test_rejects_blank_query_and_missing_header(self, urlopen):
        self.assertEqual(self.search('lyrics', ' ').status_code, 400)
        self.assertEqual(self.client.get('/api/search/lyrics/', {'q': 'x'}).status_code, 403)
        urlopen.assert_not_called()


class RomanizeTests(SimpleTestCase):
    def test_lyrics(self):
        for original, expected in (
            ('मेरी हर मनमानी बस तुम तक', 'Meri har manmaani bas tum tak'),
            ('आँखों में तुम को भरूँ', 'Aankhon mein tum ko bharoon'),
            ('तू या मैं, दिल की धड़कन का', 'Tu ya main, dil ki dhadkan ka'),
            ('हम रहना समझना नहीं', 'Hum rehna samajhna nahin'),
            ('अच्छा भाई, गए थे', 'Accha bhai, gaye the'),
            ('इश्क़ की तरफ फिर फ़िक्र', 'Ishq ki taraf phir fikr'),
            ('ਚੰਨਾ ਅੱਖਾਂ', 'Channa akkhaan'),
            ('(हो) yeah।\nबातें', '(Ho) yeah.\nBaatein'),
        ):
            with self.subTest(original=original):
                self.assertEqual(romanize(original), expected)

    def test_other_text_is_unchanged(self):
        for text in ("wise men say\nonly fools", 'Beyoncé', '보고 싶다', '', "don't"):
            with self.subTest(text=text):
                self.assertEqual(romanize(text), text)
                self.assertEqual(romanize_name(text), text)

    def test_names_are_capitalised(self):
        self.assertEqual(romanize_name('अरिजीत सिंह'), 'Arijeet Sinh')

    def test_uses_latin_script(self):
        self.assertTrue(uses_latin_script('Bogo shipda'))
        self.assertFalse(uses_latin_script('보고 싶다 yeah'))
