"""Write Hindi and Punjabi lyrics in English letters, using everyday spelling.

Both scripts leave out vowels that are spoken and write some that aren't, so this
follows pronunciation rules rather than swapping letters one for one. Other scripts
are returned unchanged.
"""
import re
import unicodedata

VIRAMA = '्'
NUKTA = '़'
NASALS = 'ँं'

CONSONANTS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
    'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
    'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
    'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
    'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
}
# Letters whose sound changes with a dot (nukta)
DOTTED = {'क': 'q', 'ज': 'z', 'झ': 'zh', 'फ': 'f', 'स': 'sh'}

VOWELS = {
    'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri',
    'ऍ': 'e', 'ऎ': 'e', 'ए': 'e', 'ऐ': 'ai', 'ऑ': 'o', 'ऒ': 'o', 'ओ': 'o', 'औ': 'au',
}
VOWEL_SIGNS = {
    'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
    'ॅ': 'e', 'ॆ': 'e', 'े': 'e', 'ै': 'ai', 'ॉ': 'o', 'ॊ': 'o', 'ो': 'o', 'ौ': 'au',
}
WORD_FINAL = {'aa': 'a', 'ee': 'i', 'oo': 'u'}

# Common words whose usual spelling doesn't follow the rules
EXCEPTIONS = {unicodedata.normalize('NFC', word): spelling for word, spelling in {
    'यह': 'yeh', 'ये': 'ye', 'वह': 'woh', 'वो': 'woh', 'नहीं': 'nahin', 'न': 'na', 'व': 'va', 'ॐ': 'om',
    'हम': 'hum', 'हमें': 'humein', 'हमको': 'humko', 'हमसे': 'humse', 'हमने': 'humne',
    'हमसफ़र': 'humsafar', 'हमसफर': 'humsafar', 'हमदम': 'humdum',
}.items()}

WORD_RE = re.compile('[ऀ-ॣ॰-ॿ]+')


class _Sound:
    """A consonant and/or vowel. vowel is None for an unwritten 'a', '' for no vowel."""

    def __init__(self, consonant, vowel):
        self.consonant = consonant
        self.vowel = vowel
        self.nasal = False


def _gurmukhi_to_devanagari(text):
    # The two Unicode blocks are laid out in parallel, 0x100 apart
    text = re.sub('ੱ(.)(਼?)', r'\1\2' + '੍' + r'\1\2', text)  # Addak doubles the next letter
    text = text.replace('ੰ', 'ਂ')  # Tippi is a nasal sign
    return re.sub('[ਁ-੯]', lambda match: chr(ord(match.group()) - 0x100), text)


def _split_sounds(word):
    sounds = []
    for char in word:
        last = sounds[-1] if sounds else None
        if char in CONSONANTS:
            # फ is often typed without its dot; inside a word it's usually an f (taraf, safar)
            sounds.append(_Sound('f' if char == 'फ' and last else CONSONANTS[char], None))
            sounds[-1].letter = char
        elif char in VOWELS:
            sounds.append(_Sound('', VOWELS[char]))
        elif last is None:
            continue
        elif char == NUKTA and last.consonant:
            last.consonant = DOTTED.get(last.letter, last.consonant)
        elif char in VOWEL_SIGNS:
            last.vowel = VOWEL_SIGNS[char]
        elif char == VIRAMA:
            last.vowel = ''
        elif char in NASALS:
            last.nasal = True
    return sounds


def _drop_silent_vowels(sounds):
    """Decide which unwritten 'a' sounds are spoken: मनमानी is manmaani, not manamaani."""
    for i in range(len(sounds) - 1, -1, -1):
        sound = sounds[i]
        if sound.vowel is not None:
            continue
        sound.vowel = 'a'
        if i == 0 or sound.nasal:
            continue
        previous = sounds[i - 1]
        if i == len(sounds) - 1:
            # Kept after a cluster that needs it (mitra) or an i sound (priya)
            needs_vowel = (
                (previous.vowel == '' and (sound.consonant in ('y', 'v') or previous.consonant + sound.consonant == 'tr'))
                or (sound.consonant == 'y' and previous.vowel == 'i')
            )
            if not needs_vowel:
                sound.vowel = ''
        elif previous.vowel != '' and not previous.nasal and sounds[i + 1].consonant and sounds[i + 1].vowel:
            sound.vowel = ''


def _romanize_word(word):
    if word in EXCEPTIONS:
        return EXCEPTIONS[word]
    sounds = _split_sounds(word)
    _drop_silent_vowels(sounds)

    out = []
    for i, sound in enumerate(sounds):
        following = sounds[i + 1] if i + 1 < len(sounds) else None
        vowel = sound.vowel
        if following is None and not sound.nasal and (i > 0 or sound.consonant):
            vowel = WORD_FINAL.get(vowel, vowel)
        elif following is None and sound.nasal and vowel == 'e':
            vowel = 'ei'  # baatein, mein
        elif vowel == 'aa' and sound.consonant and following and following.consonant == '' \
                and following.vowel in ('i', 'ee'):
            vowel = 'a'  # bhai, judai
        elif vowel == 'ee' and following and following.consonant == '':
            vowel = 'i'
        elif i == 0 and vowel == 'a' and following and following.consonant == 'h' and following.vowel == '':
            vowel = 'e'  # kehna, shehar

        if sound.consonant == '' and vowel == 'e' and i > 0 and sounds[i - 1].vowel in ('a', 'aa'):
            out.append('y')  # gaye, jaaye
        out.append(sound.consonant + vowel)
        if sound.nasal:
            out.append('m' if following and following.consonant[:1] in ('p', 'b', 'm') else 'n')

    spelling = re.sub('chchh?|chhchh', 'cch', ''.join(out))
    return re.sub(r'([bdgjkpt])h\1h', r'\1\1h', spelling)  # akkhaan, not akhkhaan


def romanize(text):
    """Return text with any Hindi or Punjabi written in English letters."""
    converted = unicodedata.normalize('NFC', _gurmukhi_to_devanagari(text))
    if not re.search('[ऀ-ॿ]', converted):
        return text
    converted = re.sub('[​-‍]', '', converted)
    converted = re.sub('[।॥]', '.', converted)
    converted = re.sub('[०-९]', lambda match: str(ord(match.group()) - 0x0966), converted)
    converted = WORD_RE.sub(lambda match: _romanize_word(match.group()), converted)
    # These scripts have no capitals, so start each line with one
    return re.sub(r'^([^\w\n]*)([a-z])', lambda m: m.group(1) + m.group(2).upper(), converted, flags=re.MULTILINE)


def romanize_name(text):
    """Like romanize, but capitalises every converted word, for titles and artists."""
    converted = romanize(text)
    if converted == text:
        return text
    return re.sub(r"(?<![\w'’])[a-z]", lambda match: match.group().upper(), converted)


def uses_latin_script(text):
    """True when most letters are Latin, allowing for the odd foreign word."""
    letters = [char for char in text if char.isalpha()]
    latin = sum(1 for char in letters if unicodedata.name(char, '').startswith('LATIN'))
    return latin * 10 >= len(letters) * 9
