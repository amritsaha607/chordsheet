import re
from urllib.parse import parse_qs, urlparse

VIDEO_ID_PATTERN = r'^[A-Za-z0-9_-]{11}\Z'

_YOUTUBE_HOSTS = {'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'}
_SHORT_HOSTS = {'youtu.be', 'www.youtu.be'}


def extract_video_id(url):
    """Return the video ID from a YouTube or YouTube Music link, or None."""
    url = url.strip()
    if '://' not in url:
        url = f'https://{url}'
    try:
        parsed = urlparse(url)
        host = parsed.hostname
    except ValueError:
        return None
    if parsed.scheme not in ('http', 'https'):
        return None

    parts = [part for part in parsed.path.split('/') if part]
    candidate = ''
    if host in _SHORT_HOSTS and parts:
        candidate = parts[0]
    elif host in _YOUTUBE_HOSTS:
        if parts == ['watch']:
            candidate = parse_qs(parsed.query).get('v', [''])[0]
        elif len(parts) >= 2 and parts[0] in ('embed', 'shorts', 'live'):
            candidate = parts[1]

    return candidate if re.match(VIDEO_ID_PATTERN, candidate) else None
