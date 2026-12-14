"""Song lookups against external services: LRCLIB for lyrics, YouTube for videos."""
import json
import re
from html import unescape
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from .romanize import romanize, romanize_name, uses_latin_script

LRCLIB_URL = 'https://lrclib.net/api/search'
YOUTUBE_URL = 'https://www.googleapis.com/youtube/v3/search'
YOUTUBE_DETAILS_URL = 'https://www.googleapis.com/youtube/v3/videos'
TIMEOUT_SECONDS = 10
MAX_LYRICS = 8
MAX_VIDEOS = 6


class SearchError(Exception):
    """A lookup failed; the message is safe to show to the user."""


def _get_json(url, params, headers):
    request = Request(f'{url}?{urlencode(params)}', headers=headers)
    with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return json.loads(response.read().decode('utf-8'))


def _is_same_recording(a, b):
    def core_title(song):
        return re.sub(r'\W', '', re.sub(r'[(\[].*?[)\]]', '', song['title'])).lower()

    return (
        bool(a['duration'] and b['duration'])
        and abs(a['duration'] - b['duration']) <= 3
        and core_title(a) == core_title(b)
    )


def _prefer_english_letters(songs):
    """Swap converted lyrics for a human-written version of the same recording if there is one.

    The human-written version takes over the original text, so both can still be shown.
    """
    written = [song for song in songs if not song['romanized'] and uses_latin_script(song['lyrics'])]
    preferred = []
    for song in songs:
        if song['romanized']:
            match = next((other for other in written if _is_same_recording(song, other)), None)
            if match:
                match['original'] = match['original'] or song['original']
                song = match
        if song not in preferred:
            preferred.append(song)
    # Scripts that can't be converted go last
    return sorted(preferred, key=lambda song: not uses_latin_script(song['lyrics']))


def _search_lrclib(query):
    try:
        return _get_json(LRCLIB_URL, {'q': query}, {'User-Agent': 'ChordSheet/1.0'})
    except (OSError, HTTPException, ValueError) as exc:
        raise SearchError('Lyrics search is unavailable right now. Please try again.') from exc


def search_synced_lyrics(query):
    """Return [(time-stamped lyrics, recording length in seconds)]."""
    return [
        (item['syncedLyrics'], item.get('duration') or 0)
        for item in _search_lrclib(query) if item.get('syncedLyrics')
    ]


def search_lyrics(query):
    songs = []
    seen = set()
    for item in _search_lrclib(query):
        original = {
            'title': item.get('trackName') or '',
            'artist': item.get('artistName') or '',
            'lyrics': (item.get('plainLyrics') or '').strip(),
        }
        lyrics = romanize(original['lyrics'])
        romanized = lyrics != original['lyrics']
        # The same lyrics are often listed once per album or release
        key = ' '.join(lyrics.lower().split())
        if not lyrics or key in seen:
            continue
        seen.add(key)
        songs.append({
            'title': romanize_name(original['title']),
            'artist': romanize_name(original['artist']),
            'duration': int(item.get('duration') or 0),
            'lyrics': lyrics,
            'romanized': romanized,
            'original': original if romanized else None,
        })
    return _prefer_english_letters(songs)[:MAX_LYRICS]


def _youtube_error_message(error):
    try:
        details = json.loads(error.read().decode('utf-8'))['error']['errors']
        reason = details[0].get('reason', '')
    except (OSError, HTTPException, ValueError, LookupError, TypeError, AttributeError):
        reason = ''
    if error.code == 429 or reason in ('quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded'):
        return 'The YouTube search limit has been reached. Try again later or paste a link below.'
    if error.code in (400, 401, 403):
        return ('YouTube rejected the request. Check YOUTUBE_API_KEY and that '
                'YouTube Data API v3 is enabled for it.')
    return 'YouTube search is unavailable right now. Please try again.'


def _parse_duration(value):
    """Convert an ISO 8601 duration such as PT5M6S to seconds (0 if unknown)."""
    match = re.fullmatch(r'P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?', value or '')
    if not match:
        return 0
    days, hours, minutes, seconds = (int(part or 0) for part in match.groups())
    return ((days * 24 + hours) * 60 + minutes) * 60 + seconds


def _fetch_durations(video_ids, api_key):
    """Return {video ID: seconds}. Search results don't include durations."""
    if not video_ids:
        return {}
    params = {'part': 'contentDetails', 'id': ','.join(video_ids)}
    try:
        data = _get_json(YOUTUBE_DETAILS_URL, params, {'X-Goog-Api-Key': api_key})
    except (OSError, HTTPException, ValueError):
        return {}  # Results are still useful without durations
    return {
        item['id']: _parse_duration(item.get('contentDetails', {}).get('duration'))
        for item in data.get('items', [])
    }


def search_videos(query, api_key):
    params = {
        'part': 'snippet',
        'type': 'video',
        'videoEmbeddable': 'true',
        'maxResults': MAX_VIDEOS,
        'q': query,
    }
    try:
        # Send the key as a header to keep it out of URLs and logs
        data = _get_json(YOUTUBE_URL, params, {'X-Goog-Api-Key': api_key})
    except HTTPError as exc:
        raise SearchError(_youtube_error_message(exc)) from exc
    except (OSError, HTTPException, ValueError) as exc:
        raise SearchError('YouTube search is unavailable right now. Please try again.') from exc

    items = data.get('items', [])
    durations = _fetch_durations([item['id']['videoId'] for item in items], api_key)
    return [
        {
            'id': item['id']['videoId'],
            # YouTube returns HTML-escaped titles
            'title': unescape(item['snippet']['title']),
            'channel': unescape(item['snippet']['channelTitle']),
            'duration': durations.get(item['id']['videoId'], 0),
            'thumbnail': item['snippet']['thumbnails']['default']['url'],
        }
        for item in items
    ]
