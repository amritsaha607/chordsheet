"""Match a song sheet's lines to what is sung, including when, using time-stamped (LRC) lyrics."""
import re
from difflib import SequenceMatcher

from .romanize import romanize

STAMP_RE = re.compile(r'\[(\d+):(\d+(?:\.\d+)?)\]')
CHORD_RE = re.compile(r'[(|]*[A-G][#b♯♭]?(?:maj|min|dim|aug|sus|add|no|m|M|[-+°øΔ()#b,/\d])*(?:/[A-G][#b♯♭]?)?[)|*.,]*')
BAR_RE = re.compile(r'[|:/–-]+|N\.?C\.?|\(?x\d+\)?', re.IGNORECASE)

MIN_COVERAGE = 0.5  # Share of the sheet's words that must appear in the timed lyrics
MAX_DURATION_GAP = 20  # Seconds; beyond this the video is probably a different version
MAX_LINE_SECONDS = 8  # A longer gap before the next line is mostly instrumental

# Common Hindi words, as written in English letters, that aren't also English words
HINDI_WORDS = set(
    'hai hain mein meri mera mere teri tera tere tum tu ki ka ke ko se kya nahin nahi aur jo yeh ye woh wo '
    'hum dil bas har koi tujhe mujhe mujhko tujhko tumhe ho hi bhi ab jab tab kabhi pyaar ishq'.split())


def _words(text):
    return re.findall(r'\w+', re.sub("['’‘`]", '', romanize(text)).casefold())


def _is_chord_line(line):
    tokens = line.split()
    return any(CHORD_RE.fullmatch(token) for token in tokens) and all(
        CHORD_RE.fullmatch(token) or BAR_RE.fullmatch(token) for token in tokens)


def sheet_words(content):
    """Return [(word, line number)] for the sung words, leaving out chords and [Section] names."""
    return [
        (word, number)
        for number, line in enumerate(re.split(r'\r?\n', content))
        if not _is_chord_line(line)
        for word in _words(re.sub(r'\[[^\]]*\]', '', line))
    ]


def sung_language(words):
    """Return the speech recognition language for [(word, line number)]: Hindi or English."""
    hindi = sum(1 for word, _ in words if word in HINDI_WORDS)
    return 'hi-IN' if hindi * 10 > len(words) else 'en-US'


def _timed_words(synced_lyrics):
    """Return [(word, seconds)], spreading each line's words over the time until the next line."""
    lines = sorted(
        (int(minutes) * 60 + float(seconds), STAMP_RE.sub('', line))
        for line in synced_lyrics.splitlines()
        for minutes, seconds in STAMP_RE.findall(line)
    )
    timed = []
    for i, (start, text) in enumerate(lines):
        length = min(lines[i + 1][0] - start, MAX_LINE_SECONDS) if i + 1 < len(lines) else 0
        words = _words(text)
        timed += [(word, start + length * n / len(words)) for n, word in enumerate(words)]
    return timed


def match_lines(content, synced_lyrics):
    """Return ([[line number, seconds]], coverage), where coverage is the share of words matched."""
    sheet = sheet_words(content)
    timed = _timed_words(synced_lyrics)
    if not sheet or not timed:
        return [], 0

    matcher = SequenceMatcher(None, [word for word, _ in sheet], [word for word, _ in timed], autojunk=False)
    totals, matches = {}, {}
    for _, number in sheet:
        totals[number] = totals.get(number, 0) + 1
    for block in matcher.get_matching_blocks():
        for n in range(block.size):
            matches.setdefault(sheet[block.a + n][1], []).append(timed[block.b + n][1])

    # A stray word in common isn't enough to place a line
    lines = [
        [number, round(times[0], 2)]
        for number, times in sorted(matches.items()) if len(times) * 2 >= totals[number]
    ]
    return lines, sum(len(times) for times in matches.values()) / len(sheet)


def best_line_times(content, candidates, duration):
    """Return the line times from the (synced lyrics, seconds) candidate that fits best, or []."""
    best, best_score = [], 0
    for synced_lyrics, seconds in candidates:
        gap = abs(seconds - duration)
        if gap > MAX_DURATION_GAP:
            continue
        lines, coverage = match_lines(content, synced_lyrics)
        score = coverage - gap / 100
        if coverage >= MIN_COVERAGE and score > best_score:
            best, best_score = lines, score
    return best
