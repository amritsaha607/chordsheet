"""Song lookups against external services: LRCLIB for lyrics, YouTube for videos."""
import json
from html import unescape
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

LRCLIB_URL = 'https://lrclib.net/api/search'
YOUTUBE_URL = 'https://www.googleapis.com/youtube/v3/search'
TIMEOUT_SECONDS = 10
MAX_LYRICS = 8
MAX_VIDEOS = 6


class SearchError(Exception):
    """A lookup failed; the message is safe to show to the user."""


def _get_json(url, params, headers):
    request = Request(f'{url}?{urlencode(params)}', headers=headers)
    with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return json.loads(response.read().decode('utf-8'))


def search_lyrics(query):
    try:
        results = _get_json(LRCLIB_URL, {'q': query}, {'User-Agent': 'ChordSheet/1.0'})
    except (OSError, HTTPException, ValueError) as exc:
        raise SearchError('Lyrics search is unavailable right now. Please try again.') from exc

    songs = []
    seen = set()
    for item in results:
        lyrics = (item.get('plainLyrics') or '').strip()
        # The same lyrics are often listed once per album or release
        key = ' '.join(lyrics.lower().split())
        if not lyrics or key in seen:
            continue
        seen.add(key)
        songs.append({
            'title': item.get('trackName') or '',
            'artist': item.get('artistName') or '',
            'duration': int(item.get('duration') or 0),
            'lyrics': lyrics,
        })
        if len(songs) == MAX_LYRICS:
            break
    return songs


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

    return [
        {
            'id': item['id']['videoId'],
            # YouTube returns HTML-escaped titles
            'title': unescape(item['snippet']['title']),
            'channel': unescape(item['snippet']['channelTitle']),
            'thumbnail': item['snippet']['thumbnails']['default']['url'],
        }
        for item in data.get('items', [])
    ]
