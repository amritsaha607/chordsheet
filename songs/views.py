import json
from urllib.parse import urlparse

from django.conf import settings
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, render
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import Song
from .romanize import romanize
from .search import SearchError, search_lyrics, search_synced_lyrics, search_videos
from .timing import best_line_times, sheet_words, sung_language
from .youtube import extract_video_id

SCROLL_MODES = ('manual', 'video', 'mic')
INVALID_YOUTUBE_LINK = 'Please enter a valid link to a YouTube or YouTube Music video.'


def _is_valid_ajax_origin(request):
    if request.headers.get('X-Requested-With') != 'XMLHttpRequest':
        return False
    origin = request.headers.get('Origin')
    if origin:
        parsed = urlparse(origin)
        allowed_host = request.headers.get('X-Forwarded-Host') or request.get_host()
        if parsed.netloc and allowed_host and parsed.netloc != allowed_host:
            return False
    return True


def _parse_json_body(request):
    try:
        data = json.loads(request.body.decode('utf-8'))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict):
        return None
    return data


def _parse_youtube_url(value):
    """Return '' for a blank link, the video ID for a valid one, or None if invalid."""
    url = str(value or '').strip()
    return extract_video_id(url) if url else ''


def _timing_source(song):
    """The fields that line times are worked out from."""
    return {name: getattr(song, name) for name in ('title', 'artist', 'content', 'youtube_id')}


def index(request):
    songs = list(Song.objects.all())
    songs_data = [song.to_dict() for song in songs]
    return render(request, 'songs/index.html', {
        'initial_songs': songs_data,
    })


@csrf_exempt
@require_http_methods(['GET', 'POST'])
def songs_collection(request):
    if request.method == 'GET':
        songs = [song.to_dict() for song in Song.objects.all()]
        return JsonResponse({'songs': songs})

    if not _is_valid_ajax_origin(request):
        return JsonResponse({'error': 'Invalid request origin or header.'}, status=403)

    data = _parse_json_body(request)
    if data is None:
        return JsonResponse({'error': 'Invalid JSON payload.'}, status=400)

    title = str(data.get('title', '')).strip()
    artist = str(data.get('artist', '')).strip()
    content = str(data.get('content', ''))

    if not title:
        return JsonResponse({'error': 'Song title is required.'}, status=400)
    if not content.strip():
        return JsonResponse({'error': 'Lyrics and chords content cannot be empty.'}, status=400)

    youtube_id = _parse_youtube_url(data.get('youtube_url'))
    if youtube_id is None:
        return JsonResponse({'error': INVALID_YOUTUBE_LINK}, status=400)

    try:
        default_transpose = int(data.get('default_transpose', 0))
    except (TypeError, ValueError):
        return JsonResponse({'error': 'Transpose must be an integer.'}, status=400)

    try:
        scroll_speed = max(1, min(20, int(data.get('scroll_speed', 4))))
    except (TypeError, ValueError):
        return JsonResponse({'error': 'Scroll speed must be an integer.'}, status=400)

    simplify_default = bool(data.get('simplify_default', False))
    accidental_mode = str(data.get('accidental_mode', 'auto'))
    if accidental_mode not in ('auto', 'sharp', 'flat'):
        accidental_mode = 'auto'
    scroll_mode = str(data.get('scroll_mode', 'manual'))
    if scroll_mode not in SCROLL_MODES:
        scroll_mode = 'manual'

    song = Song.objects.create(
        title=title[:200],
        artist=artist[:200],
        content=content,
        youtube_id=youtube_id,
        default_transpose=default_transpose,
        simplify_default=simplify_default,
        scroll_mode=scroll_mode,
        scroll_speed=scroll_speed,
        accidental_mode=accidental_mode,
    )
    return JsonResponse({'song': song.to_dict()}, status=201)


@csrf_exempt
@require_http_methods(['GET', 'PUT', 'PATCH', 'DELETE'])
def song_detail(request, song_id):
    song = get_object_or_404(Song, pk=song_id)

    if request.method == 'GET':
        return JsonResponse({'song': song.to_dict()})

    if not _is_valid_ajax_origin(request):
        return JsonResponse({'error': 'Invalid request origin or header.'}, status=403)

    if request.method == 'DELETE':
        song.delete()
        return JsonResponse({'deleted': True, 'id': song_id})

    data = _parse_json_body(request)
    if data is None:
        return JsonResponse({'error': 'Invalid JSON payload.'}, status=400)

    timing_source = _timing_source(song)

    if 'title' in data:
        title = str(data['title']).strip()
        if not title:
            return JsonResponse({'error': 'Song title cannot be empty.'}, status=400)
        song.title = title[:200]

    if 'artist' in data:
        song.artist = str(data['artist']).strip()[:200]

    if 'content' in data:
        content = str(data['content'])
        if not content.strip():
            return JsonResponse({'error': 'Lyrics and chords content cannot be empty.'}, status=400)
        song.content = content

    if 'youtube_url' in data:
        youtube_id = _parse_youtube_url(data['youtube_url'])
        if youtube_id is None:
            return JsonResponse({'error': INVALID_YOUTUBE_LINK}, status=400)
        song.youtube_id = youtube_id

    if 'default_transpose' in data:
        try:
            song.default_transpose = int(data['default_transpose'])
        except (TypeError, ValueError):
            return JsonResponse({'error': 'Transpose must be an integer.'}, status=400)

    if 'simplify_default' in data:
        song.simplify_default = bool(data['simplify_default'])

    if 'scroll_speed' in data:
        try:
            song.scroll_speed = max(1, min(20, int(data['scroll_speed'])))
        except (TypeError, ValueError):
            return JsonResponse({'error': 'Scroll speed must be an integer.'}, status=400)

    if 'accidental_mode' in data:
        mode = str(data['accidental_mode'])
        if mode in ('auto', 'sharp', 'flat'):
            song.accidental_mode = mode

    if 'scroll_mode' in data:
        scroll_mode = str(data['scroll_mode'])
        if scroll_mode in SCROLL_MODES:
            song.scroll_mode = scroll_mode

    if _timing_source(song) != timing_source:
        song.line_times = None
    song.save()
    return JsonResponse({'song': song.to_dict()})


@require_http_methods(['GET'])
def song_line_times(request, song_id):
    if not _is_valid_ajax_origin(request):
        return JsonResponse({'error': 'Invalid request origin or header.'}, status=403)
    song = get_object_or_404(Song, pk=song_id)
    if song.line_times is not None:
        return JsonResponse({'line_times': song.line_times})

    try:
        duration = int(request.GET.get('duration', ''))
    except ValueError:
        return JsonResponse({'error': 'Duration must be an integer.'}, status=400)
    try:
        candidates = search_synced_lyrics(f'{song.title} {song.artist}'.strip())
    except SearchError as exc:
        return JsonResponse({'error': str(exc)}, status=502)

    line_times = best_line_times(song.content, candidates, duration)
    # update() leaves updated_at alone, and the filter skips a song edited during the lookup
    Song.objects.filter(pk=song_id, **_timing_source(song)).update(line_times=line_times)
    return JsonResponse({'line_times': line_times})


@require_http_methods(['GET'])
def song_words(request, song_id):
    """The sung words and their lines, for following a singer through the mic."""
    words = sheet_words(get_object_or_404(Song, pk=song_id).content)
    return JsonResponse({'words': words, 'language': sung_language(words)})


@csrf_exempt
@require_http_methods(['POST'])
def romanize_text(request):
    if not _is_valid_ajax_origin(request):
        return JsonResponse({'error': 'Invalid request origin or header.'}, status=403)
    data = _parse_json_body(request)
    if data is None:
        return JsonResponse({'error': 'Invalid JSON payload.'}, status=400)
    return JsonResponse({'text': romanize(str(data.get('text', ''))[:2000])})


def _search_response(request, search):
    # Only the app's own page may trigger lookups, since they use up API quota
    if not _is_valid_ajax_origin(request):
        return JsonResponse({'error': 'Invalid request origin or header.'}, status=403)
    query = request.GET.get('q', '').strip()[:200]
    if not query:
        return JsonResponse({'error': 'Enter a song name to search.'}, status=400)
    try:
        return JsonResponse(search(query))
    except SearchError as exc:
        return JsonResponse({'error': str(exc)}, status=502)


@require_http_methods(['GET'])
def lyrics_search(request):
    return _search_response(request, lambda query: {'results': search_lyrics(query)})


@require_http_methods(['GET'])
def video_search(request):
    api_key = settings.YOUTUBE_API_KEY
    if not api_key:
        return _search_response(request, lambda query: {'configured': False, 'results': []})
    return _search_response(
        request, lambda query: {'configured': True, 'results': search_videos(query, api_key)},
    )
