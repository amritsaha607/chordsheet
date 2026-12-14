(() => {
  'use strict';

  // --- Music Theory & Chord Parser ---
  const NOTE_TO_PITCH = {
    C: 0, 'B#': 0,
    'C#': 1, Db: 1,
    D: 2,
    'D#': 3, Eb: 3,
    E: 4, Fb: 4,
    F: 5, 'E#': 5,
    'F#': 6, Gb: 6,
    G: 7,
    'G#': 8, Ab: 8,
    A: 9,
    'A#': 10, Bb: 10,
    B: 11, Cb: 11,
  };

  const SHARP_SCALE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT_SCALE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const AUTO_SHARP_FRIENDLY = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
  const AUTO_FLAT_FRIENDLY = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  const QUALITY_RE = /^(?:(?:maj|Maj|min|dim|aug|sus|add|omit3|omit5|no3|no5|alt|m|M|Δ|ø|°|\+|-)?(?:2|4|5|6\/9|6|7|9|11|13|b5|#5|b9|#9|#11|b13)?|\((?:[A-Za-z0-9#b,+/-]+)\))*$/;
  const CHORD_CORE_RE = /^([A-G])([#b♯♭]?)(.*?)(?:\/([A-G])([#b♯♭]?))?$/;
  const BAR_OR_MARKER_RE = /^(?:\|+|:?\||\|:?|\/|-|–|N\.?C\.?|x\d+|\(x\d+\))$/i;

  function normalizeAccidental(acc) {
    if (!acc) return '';
    if (acc === '♯') return '#';
    if (acc === '♭') return 'b';
    return acc;
  }

  function parseChordToken(rawToken) {
    if (!rawToken) return null;

    // Strip optional outer bar/paren punctuation while preserving it
    const wrapperMatch = rawToken.match(/^([(|]*)(.*?)([)|*.,]*)$/);
    if (!wrapperMatch) return null;
    const prefix = wrapperMatch[1];
    const core = wrapperMatch[2];
    const suffix = wrapperMatch[3];
    if (!core) return null;

    const match = core.match(CHORD_CORE_RE);
    if (!match) return null;

    const root = match[1];
    const accidental = normalizeAccidental(match[2]);
    const quality = match[3] || '';
    const bassRoot = match[4] || '';
    const bassAccidental = normalizeAccidental(match[5] || '');

    if (!QUALITY_RE.test(quality)) {
      return null;
    }

    return {
      prefix,
      suffix,
      root,
      accidental,
      quality,
      bassRoot,
      bassAccidental,
    };
  }

  function isChordLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return false;
    if (/^\[[^\]]+\]$/.test(trimmed)) return false;

    const tokens = trimmed.split(/\s+/);
    let chordCount = 0;

    for (const token of tokens) {
      if (BAR_OR_MARKER_RE.test(token)) {
        continue;
      }
      if (parseChordToken(token)) {
        chordCount += 1;
      } else {
        return false;
      }
    }

    return chordCount > 0;
  }

  function detectSongUsesFlats(content) {
    let flatCount = 0;
    let sharpCount = 0;
    const lines = content.split(/\r?\n/);

    for (const line of lines) {
      if (!isChordLine(line)) continue;
      const tokens = line.trim().split(/\s+/);
      for (const token of tokens) {
        const parsed = parseChordToken(token);
        if (!parsed) continue;
        if (parsed.accidental === 'b') flatCount += 1;
        if (parsed.accidental === '#') sharpCount += 1;
        if (parsed.bassAccidental === 'b') flatCount += 1;
        if (parsed.bassAccidental === '#') sharpCount += 1;
      }
    }

    return flatCount > sharpCount;
  }

  function transposeNote(root, accidental, semitones, accidentalMode, songPrefersFlats) {
    const original = root + accidental;
    if (semitones === 0 && accidentalMode === 'auto') {
      return original;
    }

    const pitch = NOTE_TO_PITCH[original];
    if (pitch === undefined) {
      return original;
    }

    const targetPitch = ((pitch + semitones) % 12 + 12) % 12;

    if (accidentalMode === 'sharp') {
      return SHARP_SCALE[targetPitch];
    }
    if (accidentalMode === 'flat') {
      return FLAT_SCALE[targetPitch];
    }

    return songPrefersFlats
      ? AUTO_FLAT_FRIENDLY[targetPitch]
      : AUTO_SHARP_FRIENDLY[targetPitch];
  }

  function simplifyQuality(quality) {
    if (!quality) return '';
    const q = quality.trim();
    if (!q) return '';

    // Minor-family chords -> 'm'
    // Careful not to confuse 'maj' / 'Maj' with minor 'm'
    if (
      /^(?:min|dim|°|ø|-)/i.test(q) ||
      /^m(?!aj)/i.test(q)
    ) {
      // Check specifically for lowercase m followed by non-'aj', OR 'mMaj'
      if (/^m(?:aj)/i.test(q)) {
        // 'maj...' is major, unless lowercase 'm' followed by uppercase 'Maj' -> 'mMaj7'
        if (/^mMaj/.test(q)) {
          return 'm';
        }
        return '';
      }
      return 'm';
    }

    return '';
  }

  function formatTransformedChord(parsed, options) {
    const newRoot = transposeNote(
      parsed.root,
      parsed.accidental,
      options.transpose,
      options.accidentalMode,
      options.songPrefersFlats
    );

    const newQuality = options.simplify
      ? simplifyQuality(parsed.quality)
      : parsed.quality;

    let bassPart = '';
    if (parsed.bassRoot && !options.simplify) {
      const newBass = transposeNote(
        parsed.bassRoot,
        parsed.bassAccidental,
        options.transpose,
        options.accidentalMode,
        options.songPrefersFlats
      );
      bassPart = `/${newBass}`;
    }

    const chordCore = `${newRoot}${newQuality}${bassPart}`;
    return {
      chordCore,
      fullToken: `${parsed.prefix}${chordCore}${parsed.suffix}`,
    };
  }

  function transformChordLine(line, options, uniqueChords) {
    const segments = [];
    const tokenRe = /\S+/g;
    let match;
    let cursor = 0;

    while ((match = tokenRe.exec(line)) !== null) {
      const rawToken = match[0];
      const desiredCol = match.index;

      // Ensure at least 1 space between adjacent tokens if not at start of line
      const targetCol = cursor === 0 ? desiredCol : Math.max(desiredCol, cursor + 1);
      const spacesNeeded = targetCol - cursor;
      if (spacesNeeded > 0) {
        segments.push({ type: 'space', value: ' '.repeat(spacesNeeded) });
        cursor += spacesNeeded;
      }

      const parsed = !BAR_OR_MARKER_RE.test(rawToken) ? parseChordToken(rawToken) : null;
      if (parsed) {
        const { chordCore, fullToken } = formatTransformedChord(parsed, options);
        uniqueChords.add(chordCore);
        if (parsed.prefix) {
          segments.push({ type: 'text', value: parsed.prefix });
        }
        segments.push({ type: 'chord', value: chordCore });
        if (parsed.suffix) {
          segments.push({ type: 'text', value: parsed.suffix });
        }
        cursor += fullToken.length;
      } else {
        segments.push({ type: 'text', value: rawToken });
        cursor += rawToken.length;
      }
    }

    return segments;
  }

  function transformInlineBracketLyrics(line, options, uniqueChords) {
    const bracketRe = /\[([^\]]+)\]/g;
    const segments = [];
    let lastIndex = 0;
    let match;

    while ((match = bracketRe.exec(line)) !== null) {
      const inner = match[1].trim();
      const parsed = parseChordToken(inner);
      if (!parsed) {
        continue;
      }

      if (match.index > lastIndex) {
        segments.push({ type: 'text', value: line.slice(lastIndex, match.index) });
      }

      const { chordCore } = formatTransformedChord(parsed, options);
      uniqueChords.add(chordCore);
      segments.push({ type: 'inline-chord', value: `[${chordCore}]` });
      lastIndex = match.index + match[0].length;
    }

    if (segments.length === 0) {
      return null;
    }

    if (lastIndex < line.length) {
      segments.push({ type: 'text', value: line.slice(lastIndex) });
    }

    return segments;
  }

  // Following a singer needs speech recognition that runs on this computer
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micSupported = Boolean(
    SpeechRecognition && SpeechRecognition.available && 'processLocally' in SpeechRecognition.prototype,
  );
  const { LyricFollower, splitWords } = window;

  // --- App State ---
  const initialDataEl = document.getElementById('initial-songs-data');
  let songs = [];
  try {
    songs = initialDataEl ? JSON.parse(initialDataEl.textContent || '[]') : [];
  } catch {
    songs = [];
  }

  const SONGS_PER_PAGE = 10;

  // The selected song, page and filter live in the URL (?song=<id>&page=<n>&q=<text>) so they survive a refresh
  function songIdFromUrl(songList) {
    const id = Number(new URLSearchParams(window.location.search).get('song'));
    if (songList.some((s) => s.id === id)) return id;
    return songList.length > 0 ? songList[0].id : null;
  }

  const state = {
    songs,
    activeSongId: songIdFromUrl(songs),
    searchQuery: '',
    page: 1,
    editingSongId: null,
    deletingSongId: null,
    autoscroll: {
      active: false,
      rafId: null,
      lastTimestamp: 0,
      accumulator: 0,
      expectedTop: 0,
      holdUntil: 0,
    },
    video: {
      player: null,
      ready: false,
      playing: false,
      playWhenReady: false,
      blocked: false,
    },
    mic: {
      session: null, // The current attempt to listen; replaced or cleared to cancel it
      song: null,
      follower: null,
      targetLine: null,
    },
    savePrefTimer: null,
    playerVisible: true,
    finderRequest: 0,
    autofilledLyrics: '',
    englishLyrics: true,
    finderLyrics: [],
    pickedLyrics: null,
    finderVideos: [],
    suggestedVideoUrl: '',
  };

  // --- DOM References ---
  const dom = {
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebar-backdrop'),
    btnSidebarSearch: document.getElementById('btn-sidebar-search'),
    btnSidebarCollapse: document.getElementById('btn-sidebar-collapse'),
    btnMobileMenu: document.getElementById('btn-mobile-menu'),
    btnAddSong: document.getElementById('btn-add-song'),
    btnEmptyAdd: document.getElementById('btn-empty-add'),
    songSearch: document.getElementById('song-search'),
    songCountLabel: document.getElementById('song-count-label'),
    songPager: document.getElementById('song-pager'),
    btnPagePrev: document.getElementById('btn-page-prev'),
    btnPageNext: document.getElementById('btn-page-next'),
    pageLabel: document.getElementById('page-label'),
    songList: document.getElementById('song-list'),

    activeSongTitle: document.getElementById('active-song-title'),
    activeSongArtist: document.getElementById('active-song-artist'),
    btnEditSong: document.getElementById('btn-edit-song'),
    btnDeleteSong: document.getElementById('btn-delete-song'),
    btnThemeToggle: document.getElementById('btn-theme-toggle'),
    iconMoon: document.getElementById('icon-moon'),
    iconSun: document.getElementById('icon-sun'),

    toolbar: document.getElementById('performance-toolbar'),
    btnTransposeDown: document.getElementById('btn-transpose-down'),
    btnTransposeUp: document.getElementById('btn-transpose-up'),
    btnTransposeReset: document.getElementById('btn-transpose-reset'),
    transposeValue: document.getElementById('transpose-value'),
    accidentalButtons: Array.from(document.querySelectorAll('[data-accidental]')),
    btnSimplify: document.getElementById('btn-simplify'),

    btnAutoscrollToggle: document.getElementById('btn-autoscroll-toggle'),
    iconPlay: document.getElementById('icon-play'),
    iconPause: document.getElementById('icon-pause'),
    autoscrollLabel: document.getElementById('autoscroll-label'),
    btnSpeedDown: document.getElementById('btn-speed-down'),
    btnSpeedUp: document.getElementById('btn-speed-up'),
    speedValue: document.getElementById('speed-value'),
    scrollModeButtons: Array.from(document.querySelectorAll('[data-scroll-mode]')),
    btnScrollTop: document.getElementById('btn-scroll-top'),

    playerControls: document.getElementById('player-controls'),
    btnPlayerToggle: document.getElementById('btn-player-toggle'),
    videoPlayer: document.getElementById('video-player'),
    videoPlayerTitle: document.getElementById('video-player-title'),
    btnPlayerMinimize: document.getElementById('btn-player-minimize'),
    videoFrame: document.getElementById('video-frame'),

    sheetViewport: document.getElementById('sheet-viewport'),
    emptyState: document.getElementById('empty-state'),
    songSheet: document.getElementById('song-sheet'),
    chordSummary: document.getElementById('chord-summary'),
    sheetBody: document.getElementById('sheet-body'),

    songModal: document.getElementById('song-modal'),
    modalHeading: document.getElementById('modal-heading'),
    btnModalClose: document.getElementById('btn-modal-close'),
    btnModalCancel: document.getElementById('btn-modal-cancel'),
    btnModalSave: document.getElementById('btn-modal-save'),
    songForm: document.getElementById('song-form'),
    formError: document.getElementById('form-error'),
    finderQuery: document.getElementById('finder-query'),
    btnFinderSearch: document.getElementById('btn-finder-search'),
    finderResults: document.getElementById('finder-results'),
    btnEnglishLyrics: document.getElementById('btn-english-lyrics'),
    finderLyrics: document.getElementById('finder-lyrics'),
    finderVideos: document.getElementById('finder-videos'),
    finderMatchStatus: document.getElementById('finder-match-status'),
    btnFindChords: document.getElementById('btn-find-chords'),
    contentHint: document.getElementById('content-hint'),
    inputTitle: document.getElementById('input-title'),
    inputArtist: document.getElementById('input-artist'),
    inputYoutube: document.getElementById('input-youtube'),
    inputContent: document.getElementById('input-content'),

    deleteModal: document.getElementById('delete-modal'),
    btnDeleteClose: document.getElementById('btn-delete-close'),
    btnDeleteCancel: document.getElementById('btn-delete-cancel'),
    btnDeleteConfirm: document.getElementById('btn-delete-confirm'),
    deleteConfirmText: document.getElementById('delete-confirm-text'),

    toast: document.getElementById('toast'),

    chordPopover: document.getElementById('chord-popover'),
    chordPopoverName: document.getElementById('chord-popover-name'),
    chordPopoverQuality: document.getElementById('chord-popover-quality'),
    chordPopoverDiagram: document.getElementById('chord-popover-diagram'),
    chordPopoverNotes: document.getElementById('chord-popover-notes'),
  };

  // --- Helpers ---
  function getActiveSong() {
    return state.songs.find((s) => s.id === state.activeSongId) || null;
  }

  let toastTimer = null;
  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.hidden = true;
    }, 2400);
  }

  async function apiRequest(url, method, payload) {
    const options = {
      method,
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
      },
    };
    if (payload !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(payload);
    }
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }

  function schedulePreferenceSave(song) {
    if (!song) return;
    if (state.savePrefTimer) {
      clearTimeout(state.savePrefTimer);
    }
    const songId = song.id;
    const payload = {
      default_transpose: song.default_transpose,
      simplify_default: song.simplify_default,
      scroll_mode: song.scroll_mode,
      scroll_speed: song.scroll_speed,
      accidental_mode: song.accidental_mode,
    };
    state.savePrefTimer = setTimeout(() => {
      apiRequest(`/api/songs/${songId}/`, 'PATCH', payload).catch(() => {});
    }, 350);
  }

  // --- Theme ---
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const isDark = theme === 'dark';
    dom.iconMoon.hidden = isDark;
    dom.iconSun.hidden = !isDark;
    try {
      localStorage.setItem('chordsheet-theme', theme);
    } catch {
      // Ignore storage access restrictions
    }
  }

  function initTheme() {
    let saved = 'light';
    try {
      saved = localStorage.getItem('chordsheet-theme') || 'light';
    } catch {
      saved = 'light';
    }
    applyTheme(saved === 'dark' ? 'dark' : 'light');
  }

  // --- Sidebar & Drawer ---
  function closeMobileSidebar() {
    dom.sidebar.classList.remove('open');
    dom.sidebarBackdrop.classList.remove('open');
  }

  function openMobileSidebar() {
    dom.sidebar.classList.add('open');
    dom.sidebarBackdrop.classList.add('open');
  }

  // On wide screens the sidebar collapses to a strip; on small ones it's a drawer
  function isSidebarCollapsed() {
    return document.documentElement.dataset.sidebar === 'collapsed';
  }

  function updateSidebarButton() {
    const collapsed = isSidebarCollapsed();
    const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    dom.btnSidebarCollapse.setAttribute('aria-expanded', String(!collapsed));
    dom.btnSidebarCollapse.setAttribute('aria-label', label);
    dom.btnSidebarCollapse.title = label;
  }

  function setSidebarCollapsed(collapsed) {
    if (collapsed) {
      document.documentElement.dataset.sidebar = 'collapsed';
    } else {
      delete document.documentElement.dataset.sidebar;
    }
    try {
      localStorage.setItem('chordsheet-sidebar', collapsed ? 'collapsed' : 'expanded');
    } catch {
      // Ignore storage access restrictions
    }
    updateSidebarButton();
  }

  function getFilteredSongs() {
    const query = state.searchQuery.trim().toLowerCase();
    return state.songs.filter((song) => {
      if (!query) return true;
      return (
        song.title.toLowerCase().includes(query) ||
        (song.artist && song.artist.toLowerCase().includes(query))
      );
    });
  }

  function countPages() {
    return Math.max(1, Math.ceil(getFilteredSongs().length / SONGS_PER_PAGE));
  }

  function showActiveSongPage() {
    const index = getFilteredSongs().findIndex((song) => song.id === state.activeSongId);
    state.page = Math.floor(Math.max(index, 0) / SONGS_PER_PAGE) + 1;
  }

  function goToPage(page) {
    state.page = page;
    renderSidebar();
    syncUrl('pushState');
    dom.songList.scrollTop = 0;
    // Keep keyboard focus in the pager when the clicked button becomes disabled
    if (dom.btnPageNext.disabled) dom.btnPagePrev.focus();
    if (dom.btnPagePrev.disabled) dom.btnPageNext.focus();
  }

  function renderPager() {
    const pages = countPages();
    state.page = Math.min(Math.max(state.page, 1), pages);
    dom.songPager.hidden = pages === 1;
    dom.pageLabel.textContent = `Page ${state.page} of ${pages}`;
    dom.btnPagePrev.disabled = state.page === 1;
    dom.btnPageNext.disabled = state.page === pages;
  }

  function renderSidebar() {
    const query = state.searchQuery.trim();
    const filtered = getFilteredSongs();
    renderPager();

    const total = state.songs.length;
    dom.songCountLabel.textContent =
      query && filtered.length !== total
        ? `${filtered.length} of ${total} songs`
        : `${total} ${total === 1 ? 'song' : 'songs'}`;

    const fragment = document.createDocumentFragment();

    if (filtered.length === 0) {
      const emptyMsg = document.createElement('div');
      emptyMsg.className = 'song-list-empty';
      emptyMsg.textContent = total === 0
        ? 'No songs saved yet.'
        : 'No matching songs found.';
      fragment.appendChild(emptyMsg);
      dom.songList.replaceChildren(fragment);
      return;
    }

    const start = (state.page - 1) * SONGS_PER_PAGE;
    for (const song of filtered.slice(start, start + SONGS_PER_PAGE)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'song-item' + (song.id === state.activeSongId ? ' active' : '');
      btn.dataset.songId = String(song.id);

      const titleEl = document.createElement('span');
      titleEl.className = 'song-item-title';
      titleEl.textContent = song.title;

      const metaParts = [];
      if (song.artist) metaParts.push(song.artist);
      if (song.default_transpose !== 0) {
        const sign = song.default_transpose > 0 ? '+' : '';
        metaParts.push(`${sign}${song.default_transpose} st`);
      }
      if (song.simplify_default) {
        metaParts.push('Simplified');
      }

      const metaEl = document.createElement('span');
      metaEl.className = 'song-item-meta';
      metaEl.textContent = metaParts.length > 0 ? metaParts.join(' · ') : 'Original key';

      btn.appendChild(titleEl);
      btn.appendChild(metaEl);

      btn.addEventListener('click', () => {
        if (state.activeSongId !== song.id) {
          stopAutoscroll();
          state.activeSongId = song.id;
          dom.sheetViewport.scrollTop = 0;
          syncUrl('pushState');
          renderAll();
        }
        closeMobileSidebar();
      });

      fragment.appendChild(btn);
    }

    dom.songList.replaceChildren(fragment);
  }

  // --- Sheet Rendering ---
  function renderToolbar(song) {
    if (!song) {
      dom.toolbar.hidden = true;
      return;
    }
    dom.toolbar.hidden = false;

    const transpose = song.default_transpose || 0;
    dom.transposeValue.textContent = transpose > 0 ? `+${transpose}` : String(transpose);
    dom.btnTransposeReset.hidden = transpose === 0;

    const mode = song.accidental_mode || 'auto';
    for (const btn of dom.accidentalButtons) {
      btn.classList.toggle('active', btn.dataset.accidental === mode);
    }

    const simplify = Boolean(song.simplify_default);
    dom.btnSimplify.setAttribute('aria-pressed', String(simplify));

    renderScrollControls(song);
  }

  function renderScrollControls(song) {
    const mode = activeScrollMode(song);
    for (const btn of dom.scrollModeButtons) {
      const active = btn.dataset.scrollMode === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
      if (btn.dataset.scrollMode === 'video') {
        btn.disabled = !song.youtube_id;
        btn.title = song.youtube_id
          ? 'Follow the YouTube video as it plays'
          : 'Add a YouTube link to this song to use this';
      } else if (btn.dataset.scrollMode === 'mic') {
        btn.disabled = !micSupported;
        btn.title = micSupported
          ? 'Follow your singing through the microphone. The sound stays on this computer'
          : 'This needs an up-to-date desktop version of Chrome';
      }
    }

    // The speed only applies in manual mode
    const manual = mode === 'manual';
    const speed = song.scroll_speed || 4;
    dom.speedValue.textContent = String(speed);
    dom.speedValue.parentElement.classList.toggle('inactive', !manual);
    dom.btnSpeedDown.disabled = !manual || speed <= 1;
    dom.btnSpeedUp.disabled = !manual || speed >= 20;
  }

  function renderSheet(song) {
    if (!song) {
      dom.activeSongTitle.textContent = 'ChordSheet';
      dom.activeSongArtist.textContent = '';
      dom.btnEditSong.hidden = true;
      dom.btnDeleteSong.hidden = true;
      dom.songSheet.hidden = true;
      dom.emptyState.hidden = false;
      return;
    }

    dom.emptyState.hidden = true;
    dom.songSheet.hidden = false;
    dom.btnEditSong.hidden = false;
    dom.btnDeleteSong.hidden = false;

    dom.activeSongTitle.textContent = song.title;
    dom.activeSongArtist.textContent = song.artist || '';

    const options = {
      transpose: song.default_transpose || 0,
      simplify: Boolean(song.simplify_default),
      accidentalMode: song.accidental_mode || 'auto',
      songPrefersFlats: detectSongUsesFlats(song.content),
    };

    const uniqueChords = new Set();
    const lines = song.content.split(/\r?\n/);
    const sheetFragment = document.createDocumentFragment();

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();

      if (!trimmed) {
        const blankDiv = document.createElement('div');
        blankDiv.className = 'sheet-line sheet-line-blank';
        blankDiv.setAttribute('aria-hidden', 'true');
        sheetFragment.appendChild(blankDiv);
        continue;
      }

      // Section header like [Intro], [Verse 1], [Chorus]
      const sectionMatch = trimmed.match(/^\[([^\]]+)\]$/);
      if (sectionMatch) {
        const sectionDiv = document.createElement('div');
        sectionDiv.className = 'sheet-line sheet-line-section';
        sectionDiv.textContent = sectionMatch[1];
        sheetFragment.appendChild(sectionDiv);
        continue;
      }

      // Chord line above lyrics
      if (isChordLine(rawLine)) {
        const chordDiv = document.createElement('div');
        chordDiv.className = 'sheet-line sheet-line-chords';
        const segments = transformChordLine(rawLine, options, uniqueChords);

        for (const seg of segments) {
          if (seg.type === 'chord') {
            const span = document.createElement('span');
            span.className = 'chord-token';
            span.tabIndex = 0;
            span.dataset.chord = seg.value;
            span.textContent = seg.value;
            chordDiv.appendChild(span);
          } else {
            chordDiv.appendChild(document.createTextNode(seg.value));
          }
        }
        sheetFragment.appendChild(chordDiv);
        continue;
      }

      // Lyric line (also check for optional inline [Chord] markers)
      const lyricDiv = document.createElement('div');
      lyricDiv.className = 'sheet-line sheet-line-lyrics';
      const inlineSegments = transformInlineBracketLyrics(rawLine, options, uniqueChords);
      if (inlineSegments) {
        for (const seg of inlineSegments) {
          if (seg.type === 'inline-chord') {
            const span = document.createElement('span');
            span.className = 'chord-token';
            span.tabIndex = 0;
            span.dataset.chord = seg.value.slice(1, -1);
            span.textContent = seg.value;
            lyricDiv.appendChild(span);
          } else {
            lyricDiv.appendChild(document.createTextNode(seg.value));
          }
        }
      } else {
        lyricDiv.textContent = rawLine;
      }
      sheetFragment.appendChild(lyricDiv);
    }

    dom.sheetBody.replaceChildren(sheetFragment);
    markSungLine();

    // Render unboxed chord summary with hoverable chord tokens
    if (uniqueChords.size > 0) {
      const labelSpan = document.createElement('span');
      labelSpan.className = 'chord-summary-label';
      labelSpan.textContent = 'Chords used:';

      const listSpan = document.createElement('span');
      listSpan.className = 'chord-summary-list';
      const chordList = Array.from(uniqueChords);
      chordList.forEach((chordName, idx) => {
        if (idx > 0) {
          const sep = document.createElement('span');
          sep.className = 'chord-summary-sep';
          sep.setAttribute('aria-hidden', 'true');
          sep.textContent = '·';
          listSpan.appendChild(sep);
        }
        const tokenSpan = document.createElement('span');
        tokenSpan.className = 'chord-token';
        tokenSpan.tabIndex = 0;
        tokenSpan.dataset.chord = chordName;
        tokenSpan.textContent = chordName;
        listSpan.appendChild(tokenSpan);
      });

      dom.chordSummary.hidden = false;
      dom.chordSummary.replaceChildren(labelSpan, listSpan);
    } else {
      dom.chordSummary.hidden = true;
      dom.chordSummary.replaceChildren();
    }
  }

  // --- Video Player ---
  // Minimizing only clips the iframe, so playback continues
  function setPlayerMinimized(minimized) {
    const label = minimized ? 'Expand player' : 'Minimize player';
    dom.videoPlayer.classList.toggle('minimized', minimized);
    dom.btnPlayerMinimize.setAttribute('aria-expanded', String(!minimized));
    dom.btnPlayerMinimize.setAttribute('aria-label', label);
    dom.btnPlayerMinimize.title = label;
  }

  // Loads YouTube's player API once, when a song first needs it
  let youtubeApi = null;
  function loadYoutubeApi() {
    youtubeApi = youtubeApi || new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = () => resolve(window.YT);
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => {
        youtubeApi = null; // Try again with the next video
        script.remove();
        reject(new Error('Could not connect to the YouTube player'));
      };
      document.head.appendChild(script);
    });
    return youtubeApi;
  }

  // Reports playback from the iframe. The video still plays by itself if this fails.
  async function connectPlayer(iframe) {
    try {
      const YT = await loadYoutubeApi();
      if (!iframe.isConnected) return;
      const player = new YT.Player(iframe, {
        events: {
          onReady: () => {
            if (state.video.player !== player) return;
            state.video.ready = true;
            if (state.video.playWhenReady) player.playVideo();
            state.video.playWhenReady = false;
          },
          onStateChange: ({ data }) => {
            // Buffering is a short interruption, so it doesn't count as a pause
            if (state.video.player !== player || data === YT.PlayerState.BUFFERING) return;
            state.video.playing = data === YT.PlayerState.PLAYING;
            syncAutoscrollToVideo();
          },
          onError: () => {
            if (state.video.player === player) state.video.blocked = true;
          },
        },
      });
      state.video.player = player;
    } catch (err) {
      if (iframe.isConnected && followsVideo(getActiveSong())) showToast(err.message);
    }
  }

  function toggleVideo() {
    const { video } = state;
    if (video.playing) {
      video.player.pauseVideo();
      // YouTube doesn't report a pause made while buffering
      video.playing = false;
      syncAutoscrollToVideo();
    } else if (video.blocked) {
      // YouTube refuses many music videos on pages opened by IP address
      showToast(window.location.hostname === '127.0.0.1'
        ? 'YouTube blocked this video. Try opening the app at localhost instead of 127.0.0.1'
        : 'YouTube won’t play this video here. Try another link or a manual speed');
    } else if (video.ready) {
      video.player.playVideo();
    } else {
      if (!state.playerVisible) {
        state.playerVisible = true;
        renderPlayer(getActiveSong());
      }
      state.video.playWhenReady = true; // renderPlayer replaces state.video
    }
  }

  function renderPlayer(song) {
    const videoId = song ? song.youtube_id : '';
    dom.playerControls.hidden = !videoId;
    dom.btnPlayerToggle.setAttribute('aria-pressed', String(state.playerVisible));

    const nextId = state.playerVisible ? videoId : '';
    dom.videoPlayer.hidden = !nextId;
    dom.videoPlayerTitle.textContent = song ? song.title : '';

    // Keep the existing iframe when the video is unchanged so playback isn't interrupted
    if ((dom.videoPlayer.dataset.videoId || '') === nextId) {
      syncAutoscrollToVideo();
      return;
    }
    dom.videoPlayer.dataset.videoId = nextId;
    setPlayerMinimized(false);
    state.video = { player: null, ready: false, playing: false, playWhenReady: false, blocked: false };
    syncAutoscrollToVideo();

    if (!nextId) {
      dom.videoFrame.replaceChildren();
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.title = `YouTube video: ${song.title}`;
    iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    // YouTube rejects embeds without a referrer, which Django's default policy strips
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    const params = new URLSearchParams({ playsinline: 1, enablejsapi: 1, origin: window.location.origin });
    iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(nextId)}?${params}`;
    dom.videoFrame.replaceChildren(iframe);
    connectPlayer(iframe);
  }

  function syncUrl(method = 'replaceState') {
    const url = new URL(window.location.href);
    if (state.activeSongId === null) {
      url.searchParams.delete('song');
    } else {
      url.searchParams.set('song', state.activeSongId);
    }
    if (countPages() > 1) {
      url.searchParams.set('page', state.page);
    } else {
      url.searchParams.delete('page');
    }
    const query = state.searchQuery.trim();
    if (query) {
      url.searchParams.set('q', query);
    } else {
      url.searchParams.delete('q');
    }
    if (url.href !== window.location.href) {
      window.history[method](null, '', url);
    }
  }

  function readListFromUrl() {
    const params = new URLSearchParams(window.location.search);
    state.searchQuery = params.get('q') || '';
    dom.songSearch.value = state.searchQuery;
    const page = Number(params.get('page'));
    if (Number.isInteger(page) && page > 0) {
      state.page = page;
    } else {
      showActiveSongPage();
    }
  }

  function renderAll() {
    const song = getActiveSong();
    renderSidebar(); // Also corrects an out-of-range page before it goes in the URL
    syncUrl();
    renderToolbar(song);
    renderSheet(song);
    renderPlayer(song);
  }

  // --- Autoscroll Engine ---
  const READING_POSITION = 1 / 3; // How far down the screen synced scrolling keeps the current line
  const MANUAL_SCROLL_HOLD_MS = 3000;

  // The saved mode, or manual if the song no longer has what that mode needs
  function activeScrollMode(song) {
    if (song.scroll_mode === 'video' && song.youtube_id) return 'video';
    if (song.scroll_mode === 'mic' && micSupported) return 'mic';
    return 'manual';
  }

  function followsVideo(song) {
    return Boolean(song) && activeScrollMode(song) === 'video';
  }

  // In video mode, scrolling is on exactly while the video plays
  function syncAutoscrollToVideo() {
    if (!followsVideo(getActiveSong())) return;
    if (state.video.playing) {
      startAutoscroll();
    } else {
      stopAutoscroll();
    }
  }

  function toggleAutoscroll() {
    const song = getActiveSong();
    if (followsVideo(song)) {
      toggleVideo();
    } else if (song && activeScrollMode(song) === 'mic') {
      if (state.mic.session) {
        stopAutoscroll();
      } else {
        startListening(song);
      }
    } else if (state.autoscroll.active) {
      stopAutoscroll();
    } else {
      startAutoscroll();
    }
  }

  // Sets song.lineTimes to [[line number, seconds]], or [] to scroll evenly. An edited song is a
  // new object, so it gets looked up again.
  async function loadLineTimes(song, duration) {
    song.lineTimes = null;
    try {
      const url = `/api/songs/${song.id}/line-times/?duration=${Math.round(duration)}`;
      song.lineTimes = (await apiRequest(url, 'GET')).line_times;
    } catch {
      song.lineTimes = [];
    }
    if (song.lineTimes.length === 0 && song === getActiveSong()) {
      showToast('No synced lyrics found, so scrolling evenly');
    }
  }

  // Where the song has got to, in pixels from the top of the scrollable content
  function songPosition(lineTimes, time, duration) {
    const toContent = dom.sheetViewport.scrollTop - dom.sheetViewport.getBoundingClientRect().top;
    const next = lineTimes.findIndex(([, seconds]) => seconds > time);
    const previous = next === -1 ? lineTimes.length - 1 : next - 1;
    const lineTop = ([line]) => dom.sheetBody.children[line].getBoundingClientRect().top + toContent;

    // With no line on one side, use the start or end of the sheet
    const [fromTime, fromY] = previous >= 0
      ? [lineTimes[previous][1], lineTop(lineTimes[previous])]
      : [0, 0];
    const [toTime, toY] = next >= 0
      ? [lineTimes[next][1], lineTop(lineTimes[next])]
      : [duration, dom.sheetBody.getBoundingClientRect().bottom + toContent];
    const progress = toTime > fromTime ? Math.min((time - fromTime) / (toTime - fromTime), 1) : 1;
    return fromY + (toY - fromY) * progress;
  }

  // If someone else moved the sheet, leave it alone for a while. Returns whether they just did.
  function holdAfterManualScroll(timestamp) {
    const { autoscroll } = state;
    const moved = Math.abs(dom.sheetViewport.scrollTop - autoscroll.expectedTop) > 2;
    if (moved) {
      autoscroll.holdUntil = timestamp + MANUAL_SCROLL_HOLD_MS;
      autoscroll.expectedTop = dom.sheetViewport.scrollTop;
    }
    return moved;
  }

  function followVideo(song, timestamp, dtSeconds) {
    const { autoscroll, video } = state;
    holdAfterManualScroll(timestamp);

    const duration = video.player.getDuration();
    if (!duration) return;
    if (song.lineTimes === undefined) loadLineTimes(song, duration);
    if (!song.lineTimes || timestamp < autoscroll.holdUntil) return;

    easeTo(songPosition(song.lineTimes, video.player.getCurrentTime(), duration), dtSeconds);
  }

  function followSinger(timestamp, dtSeconds) {
    const { autoscroll, mic } = state;
    // After a manual scroll, stay there until the singer reaches another line
    if (holdAfterManualScroll(timestamp)) mic.targetLine = null;
    if (mic.targetLine === null || timestamp < autoscroll.holdUntil) return;
    const line = dom.sheetBody.children[mic.targetLine];
    if (!line) return;
    const viewport = dom.sheetViewport;
    const top = line.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    easeTo(top + viewport.scrollTop, dtSeconds);
  }

  // Moves the sheet smoothly towards having this position (in pixels) at the reading height
  function easeTo(position, dtSeconds) {
    const { autoscroll } = state;
    const viewport = dom.sheetViewport;
    const maxScroll = viewport.scrollHeight - viewport.clientHeight;
    const target = Math.max(0, Math.min(maxScroll, position - viewport.clientHeight * READING_POSITION));

    // The accumulator keeps the fraction of a pixel that scrollTop may round away
    const exact = viewport.scrollTop + autoscroll.accumulator;
    const moved = exact + (target - exact) * (1 - Math.exp(-4 * dtSeconds));
    viewport.scrollTop = moved;
    autoscroll.expectedTop = viewport.scrollTop;
    autoscroll.accumulator = moved - autoscroll.expectedTop;
  }

  // --- Following a singer ---
  const MAX_QUICK_FAILURES = 5;

  function markSungLine() {
    const { mic } = state;
    const line = mic.session && mic.follower ? mic.follower.line : null;
    for (const el of dom.sheetBody.querySelectorAll('.current')) el.classList.remove('current');
    if (line !== null && dom.sheetBody.children[line]) dom.sheetBody.children[line].classList.add('current');
  }

  // Downloads the language the first time. Never uses a recognition server.
  async function prepareRecognition(language) {
    const options = { langs: [language], processLocally: true };
    let status = await SpeechRecognition.available(options);
    if (status === 'downloadable' || status === 'downloading') {
      showToast('Downloading speech recognition for this language. This only happens once');
      await SpeechRecognition.install(options);
      status = await SpeechRecognition.available(options);
    }
    if (status !== 'available') throw new Error('Speech recognition for this language isn’t available');
  }

  async function startListening(song) {
    const { mic } = state;
    const session = { heard: [], language: '', recognition: null, failures: 0, queue: Promise.resolve() };
    mic.session = session;
    updateAutoscrollButton();
    try {
      const { words, language } = await apiRequest(`/api/songs/${song.id}/words/`, 'GET');
      if (words.length === 0) throw new Error('This song has no lyrics to follow');
      await prepareRecognition(language);
      if (mic.session !== session) return; // Cancelled while preparing

      session.language = language;
      // Carry on from the same place after a pause, unless back at the top. An edited song is a new object.
      if (mic.song !== song || !mic.follower || dom.sheetViewport.scrollTop < 5) {
        mic.follower = new LyricFollower(words, language);
        mic.song = song;
      }
      mic.targetLine = null;
      listen(session);
      startAutoscroll();
      markSungLine();
    } catch (err) {
      if (mic.session !== session) return;
      stopAutoscroll();
      showToast(err.message || 'Could not start listening');
    }
  }

  function stopListening() {
    const { session } = state.mic;
    if (!session) return;
    state.mic.session = null;
    if (session.recognition) session.recognition.abort();
    markSungLine();
  }

  function listen(session) {
    const { mic } = state;
    const recognition = new SpeechRecognition();
    const startedAt = performance.now();
    let finished = 0;
    let fatalError = '';
    session.recognition = recognition;
    recognition.lang = session.language;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.processLocally = true;

    // Results are handled in order, as Hindi ones need a request to convert them
    const queue = (text, isFinal) => {
      session.queue = session.queue.then(() => hearText(session, text, isFinal)).catch(() => {});
    };
    recognition.onresult = ({ results }) => {
      session.failures = 0;
      while (finished < results.length && results[finished].isFinal) {
        queue(results[finished][0].transcript, true);
        finished += 1;
      }
      const interim = Array.from(results).slice(finished).map((result) => result[0].transcript).join(' ');
      if (interim.trim()) queue(interim, false);
    };
    recognition.onerror = ({ error }) => {
      if (error === 'not-allowed') fatalError = 'Allow the microphone for this page to follow your singing';
      if (error === 'audio-capture') fatalError = 'No microphone was found';
      if (error === 'language-not-supported') fatalError = 'Speech recognition for this language isn’t available';
    };
    // Chrome ends recognition after a silence, so start it again
    recognition.onend = () => {
      if (mic.session !== session) return;
      session.failures = performance.now() - startedAt < 1000 ? session.failures + 1 : 0;
      if (fatalError || session.failures > MAX_QUICK_FAILURES) {
        stopAutoscroll();
        showToast(fatalError || 'Speech recognition keeps stopping. Try again');
        return;
      }
      setTimeout(() => {
        if (mic.session === session) listen(session);
      }, 50);
    };
    recognition.start();
  }

  async function hearText(session, text, isFinal) {
    const { mic } = state;
    let latin = text;
    if (/[\u0900-\u097F]/.test(text)) {
      latin = (await apiRequest('/api/romanize/', 'POST', { text })).text;
    }
    if (mic.session !== session) return;
    const words = session.heard.concat(splitWords(latin));
    if (isFinal) session.heard = words.slice(-40);

    const before = mic.follower.line;
    mic.follower.hear(words);
    if (mic.follower.line !== before) {
      mic.targetLine = mic.follower.line;
      markSungLine();
    }
  }

  function updateAutoscrollButton() {
    const active = state.autoscroll.active || Boolean(state.mic.session);
    dom.btnAutoscrollToggle.setAttribute('aria-pressed', String(active));
    dom.iconPlay.hidden = active;
    dom.iconPause.hidden = !active;
    const preparing = state.mic.session && !state.autoscroll.active;
    dom.autoscrollLabel.textContent = preparing ? 'Preparing…' : active ? 'Pause' : 'Autoscroll';
  }

  function stepAutoscroll(timestamp) {
    if (!state.autoscroll.active) return;

    const song = getActiveSong();
    if (!song) {
      stopAutoscroll();
      return;
    }

    if (!state.autoscroll.lastTimestamp) {
      state.autoscroll.lastTimestamp = timestamp;
    }

    const dtSeconds = Math.min((timestamp - state.autoscroll.lastTimestamp) / 1000, 0.1);
    state.autoscroll.lastTimestamp = timestamp;

    const mode = activeScrollMode(song);
    if (mode !== 'manual') {
      if (mode === 'video') {
        followVideo(song, timestamp, dtSeconds);
      } else {
        followSinger(timestamp, dtSeconds);
      }
      state.autoscroll.rafId = requestAnimationFrame(stepAutoscroll);
      return;
    }

    const speed = song.scroll_speed || 4;
    const pxPerSec = 8 + (speed - 1) * 9; // 8 px/s at speed 1 -> 179 px/s at speed 20
    state.autoscroll.accumulator += pxPerSec * dtSeconds;

    if (state.autoscroll.accumulator >= 1) {
      const wholePx = Math.floor(state.autoscroll.accumulator);
      state.autoscroll.accumulator -= wholePx;
      dom.sheetViewport.scrollTop += wholePx;
    }

    const maxScroll = dom.sheetViewport.scrollHeight - dom.sheetViewport.clientHeight;
    if (dom.sheetViewport.scrollTop >= maxScroll - 1) {
      stopAutoscroll();
      return;
    }

    state.autoscroll.rafId = requestAnimationFrame(stepAutoscroll);
  }

  function startAutoscroll() {
    const song = getActiveSong();
    if (!song) return;
    if (state.autoscroll.active) return;

    const maxScroll = dom.sheetViewport.scrollHeight - dom.sheetViewport.clientHeight;
    if (activeScrollMode(song) === 'manual' && dom.sheetViewport.scrollTop >= maxScroll - 1) {
      dom.sheetViewport.scrollTop = 0;
    }

    state.autoscroll.active = true;
    state.autoscroll.lastTimestamp = 0;
    state.autoscroll.accumulator = 0;
    state.autoscroll.expectedTop = dom.sheetViewport.scrollTop;
    state.autoscroll.holdUntil = 0;
    updateAutoscrollButton();
    state.autoscroll.rafId = requestAnimationFrame(stepAutoscroll);
  }

  function stopAutoscroll() {
    stopListening();
    state.autoscroll.active = false;
    if (state.autoscroll.rafId) {
      cancelAnimationFrame(state.autoscroll.rafId);
      state.autoscroll.rafId = null;
    }
    updateAutoscrollButton();
  }

  // --- Song Finder ---
  const CONTENT_HINT = 'Place chords on the line directly above lyrics. Pasted chord sheets are tidied automatically.';

  function resetFinder(song) {
    state.finderRequest += 1;
    state.autofilledLyrics = '';
    state.suggestedVideoUrl = '';
    clearFinderPicks();
    dom.finderQuery.value = song ? [song.title, song.artist].filter(Boolean).join(' ') : '';
    dom.finderResults.hidden = true;
    dom.finderLyrics.replaceChildren();
    dom.finderVideos.replaceChildren();
    dom.contentHint.textContent = CONTENT_HINT;
  }

  function clearFinderPicks() {
    state.pickedLyrics = null;
    state.finderLyrics = [];
    state.finderVideos = [];
    dom.finderMatchStatus.textContent = '';
  }

  function showFinderMessage(container, message, link) {
    const p = document.createElement('p');
    p.className = 'finder-message';
    p.textContent = message;
    if (link) {
      const a = document.createElement('a');
      a.href = link.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = link.text;
      p.append(' ', a);
    }
    container.replaceChildren(p);
  }

  function createFinderItem({ title, meta, preview, thumbnail, badge, selected, onPick }) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'finder-item';
    btn.setAttribute('aria-pressed', String(Boolean(selected)));

    if (thumbnail) {
      const img = document.createElement('img');
      img.src = thumbnail;
      img.alt = '';
      btn.appendChild(img);
    }

    const text = document.createElement('span');
    text.className = 'finder-item-text';
    for (const [className, value] of [
      ['finder-item-badge', badge],
      ['finder-item-title', title],
      ['finder-item-meta', meta],
      ['finder-item-meta', preview],
    ]) {
      if (!value) continue;
      const line = document.createElement('span');
      line.className = className;
      line.textContent = value;
      text.appendChild(line);
    }
    btn.appendChild(text);

    btn.addEventListener('click', () => {
      if (onPick() === false) return;
      for (const item of btn.parentElement.children) {
        item.setAttribute('aria-pressed', String(item === btn));
      }
    });
    return btn;
  }

  function formatDuration(seconds) {
    return seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';
  }

  // The title, artist and lyrics to show for a result, depending on the English letters toggle
  function lyricsVersion(result) {
    return !state.englishLyrics && result.original ? result.original : result;
  }

  function renderFinderLyrics() {
    dom.finderLyrics.replaceChildren(...state.finderLyrics.map((result) => {
      const version = lyricsVersion(result);
      return createFinderItem({
        title: version.title,
        meta: [version.artist, formatDuration(result.duration)].filter(Boolean).join(' · '),
        badge: version.romanized ? 'Converted to English letters' : '',
        preview: version.lyrics.split('\n', 1)[0],
        selected: result === state.pickedLyrics,
        onPick: () => pickLyrics(result),
      });
    }));
  }

  function fillLyrics(version) {
    dom.inputContent.value = version.lyrics;
    state.autofilledLyrics = dom.inputContent.value;
    const spellingNote = version.romanized ? ' Some spellings may need a fix.' : '';
    dom.contentHint.textContent = `Lyrics added.${spellingNote} To add chords, use Find Chords, then paste the chord sheet here to replace them.`;
  }

  function toggleEnglishLyrics() {
    const picked = state.pickedLyrics;
    const before = picked && lyricsVersion(picked);
    state.englishLyrics = !state.englishLyrics;
    dom.btnEnglishLyrics.setAttribute('aria-pressed', String(state.englishLyrics));
    if (state.finderLyrics.length === 0) return;

    const scrollTop = dom.finderLyrics.scrollTop;
    renderFinderLyrics();
    dom.finderLyrics.scrollTop = scrollTop;

    // Switch what was filled in too, except for anything the user has since changed
    const after = picked && lyricsVersion(picked);
    if (before === after) return;
    for (const [input, key] of [[dom.inputTitle, 'title'], [dom.inputArtist, 'artist']]) {
      if (input.value === before[key].slice(0, 200)) input.value = after[key].slice(0, 200);
    }
    if (dom.inputContent.value === state.autofilledLyrics) {
      fillLyrics(after);
    } else {
      dom.contentHint.textContent = 'Your edited lyrics were kept. Pick the result again to replace them.';
    }
  }

  function pickLyrics(result) {
    const current = dom.inputContent.value;
    if (
      current.trim() &&
      current !== state.autofilledLyrics &&
      !window.confirm('Replace the current lyrics and chords with these lyrics?')
    ) {
      return false;
    }
    const version = lyricsVersion(result);
    dom.inputTitle.value = version.title.slice(0, 200);
    dom.inputArtist.value = version.artist.slice(0, 200);
    fillLyrics(version);
    state.pickedLyrics = result;
    suggestVideo();
    return true;
  }

  function videoUrl(video) {
    return `https://www.youtube.com/watch?v=${video.id}`;
  }

  function pickVideo(video, query) {
    dom.inputYoutube.value = videoUrl(video);
    state.suggestedVideoUrl = ''; // The user's own choice, so later suggestions leave it alone
    dom.finderMatchStatus.textContent = '';
    if (!dom.inputTitle.value.trim()) {
      dom.inputTitle.value = query;
    }
    return true;
  }

  // --- Best Video Match ---
  const MIN_MATCH_SCORE = 3;
  const SONG_UPLOAD_RE = /\b(?:official|lyrics?|lyrical|audio)\b/;
  // Channels run by the artist or label, which are less likely to disappear than re-uploads
  const OFFICIAL_CHANNEL_RE = /vevo$|\btopic$|^(?:t series|sony music|zee music|saregama|yrf|tips|universal music|warner)/;
  // Versions that differ from the original recording
  const VARIANT_RES = [
    /\b(?:live|concert|performance|performs)\b/,
    /\bcovers?\b/,
    /\b(?:karaoke|instrumental|backing track)\b/,
    /\b(?:remix|mix|mashup|dj)\b/,
    /\b(?:version|rendition)\b/,
    /\b(?:lofi|lo fi)\b/,
    /\b(?:slowed|reverb|sped up|nightcore|8d)\b/,
    /\b(?:unplugged|acoustic)\b/,
    /\breprise\b/,
    /\b(?:tutorial|lesson|how to play|chords?)\b/,
    /\b(?:reaction|teaser|trailer|promo|jukebox|status|shorts)\b/,
  ];

  function normalizeText(text) {
    return text
      .normalize('NFKD')
      .replace(/[̀-ͯ'’‘`]/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
      .trim();
  }

  // Whole-word match, ignoring spacing for longer names ("Tum Hi Ho" / "Tumhi Ho", "A.R." / "AR")
  function mentions(haystack, needle) {
    if (!needle) return false;
    if (` ${haystack} `.includes(` ${needle} `)) return true;
    const compact = needle.replace(/ /g, '');
    return compact.length >= 6 && haystack.replace(/ /g, '').includes(compact);
  }

  function scoreDuration(expected, actual) {
    if (!expected || !actual) return 0;
    const diff = Math.abs(expected - actual);
    if (diff <= 3) return 4;
    if (diff <= 8) return 3;
    if (diff <= 20) return 1.5;
    if (diff <= 60) return 0;
    return diff <= 180 ? -2 : -5;
  }

  // Returns null when the video isn't for this song at all
  function scoreVideo(lyrics, video) {
    const artists = lyrics.artist
      .split(/[,&;/]|\s(?:and|feat\.?|ft\.?|x)\s/i)
      .map(normalizeText)
      .filter(Boolean);
    const fullTitle = normalizeText(lyrics.title);
    // Drop extras such as (From "Film"), - Remastered, or a leading "Artist - "
    const titleParts = lyrics.title.replace(/[([].*?[)\]]/g, ' ').split(/\s[-–|]\s/).map(normalizeText);
    const coreTitle = titleParts.find((part) => part && !artists.includes(part));
    const videoTitle = normalizeText(video.title);
    const channel = normalizeText(video.channel);
    if (!mentions(videoTitle, coreTitle || fullTitle)) return null;

    let score = scoreDuration(lyrics.duration, video.duration);

    const creditsArtist = artists.some((artist) => mentions(`${videoTitle} ${channel}`, artist));
    const officialChannel = OFFICIAL_CHANNEL_RE.test(channel) || artists.includes(channel);
    if (creditsArtist) {
      score += 2;
    } else if (artists.length > 0 && !officialChannel) {
      score -= 1.5; // A similar length alone could be someone else's cover
    }
    if (officialChannel) score += 1.5;
    if (SONG_UPLOAD_RE.test(videoTitle)) score += 1;
    if (VARIANT_RES.some((re) => re.test(fullTitle) !== re.test(videoTitle))) score -= 5;
    return score;
  }

  function findBestVideo(lyrics, videos) {
    let best = null;
    let bestScore = MIN_MATCH_SCORE;
    for (const video of videos) {
      const score = scoreVideo(lyrics, video);
      // On a tie, keep the one YouTube ranked higher
      if (score !== null && (best ? score > bestScore : score >= bestScore)) {
        best = video;
        bestScore = score;
      }
    }
    return best;
  }

  function renderFinderVideos(best = null) {
    const query = dom.finderVideos.dataset.query;
    const ordered = best
      ? [best, ...state.finderVideos.filter((video) => video !== best)]
      : state.finderVideos;
    dom.finderVideos.replaceChildren(...ordered.map((video) => createFinderItem({
      title: video.title,
      meta: [video.channel, formatDuration(video.duration)].filter(Boolean).join(' · '),
      thumbnail: video.thumbnail,
      badge: video === best ? 'Best match' : '',
      selected: dom.inputYoutube.value.trim() === videoUrl(video),
      onPick: () => pickVideo(video, query),
    })));
    dom.finderVideos.scrollTop = 0;
  }

  // Runs once both the picked lyrics and the video results are available, in either order
  function suggestVideo() {
    if (!state.pickedLyrics || state.finderVideos.length === 0) return;

    const best = findBestVideo(state.pickedLyrics, state.finderVideos);
    const current = dom.inputYoutube.value.trim();
    const canFill = !current || current === state.suggestedVideoUrl;
    if (canFill) {
      state.suggestedVideoUrl = best ? videoUrl(best) : '';
      dom.inputYoutube.value = state.suggestedVideoUrl;
    }

    if (!best) {
      dom.finderMatchStatus.textContent = canFill ? '· No close match, pick one' : '';
    } else if (canFill || current === videoUrl(best)) {
      dom.finderMatchStatus.textContent = '· Best match selected';
    } else {
      dom.finderMatchStatus.textContent = '· Your link was kept';
    }
    renderFinderVideos(best);
  }

  async function runFinder() {
    const query = dom.finderQuery.value.trim();
    if (!query) {
      dom.finderQuery.focus();
      return;
    }

    state.finderRequest += 1;
    const requestId = state.finderRequest;
    const params = new URLSearchParams({ q: query });
    const youtubeLink = {
      href: `https://www.youtube.com/results?${new URLSearchParams({ search_query: query })}`,
      text: 'Search on YouTube ↗',
    };

    clearFinderPicks();
    dom.finderVideos.dataset.query = query;
    dom.finderResults.hidden = false;
    showFinderMessage(dom.finderLyrics, 'Searching…');
    showFinderMessage(dom.finderVideos, 'Searching…');

    // Each list loads on its own, so one service failing doesn't block the other
    const load = async (kind, container, render, link) => {
      try {
        const data = await apiRequest(`/api/search/${kind}/?${params}`, 'GET');
        if (requestId === state.finderRequest) render(data);
      } catch (err) {
        if (requestId === state.finderRequest) {
          showFinderMessage(container, err.message || 'Search failed.', link);
        }
      }
    };

    await Promise.all([
      load('lyrics', dom.finderLyrics, ({ results }) => {
        if (results.length === 0) {
          showFinderMessage(dom.finderLyrics, 'No lyrics found. Try adding the artist or another spelling.');
          return;
        }
        state.finderLyrics = results;
        renderFinderLyrics();
      }),
      load('videos', dom.finderVideos, ({ configured, results }) => {
        if (!configured) {
          showFinderMessage(
            dom.finderVideos,
            'Video results need a YouTube API key (see the README). You can also find a video yourself and paste its link below.',
            youtubeLink,
          );
          return;
        }
        if (results.length === 0) {
          showFinderMessage(dom.finderVideos, 'No videos found.', youtubeLink);
          return;
        }
        state.finderVideos = results;
        renderFinderVideos();
        suggestVideo();
      }, youtubeLink),
    ]);
  }

  // --- Chord Sheet Paste ---
  const SECTION_HEADER_RE = /^(?:intro|verse|pre[- ]?chorus|chorus|bridge|outro|interlude|instrumental|solo|refrain|hook|coda|mukhda|antara)(?:\s+\d+)?\s*:?$/i;

  function expandTabs(line) {
    let out = '';
    for (const char of line) {
      out += char === '\t' ? ' '.repeat(8 - (out.length % 8)) : char;
    }
    return out;
  }

  function tidyChordSheet(text) {
    let lines = text
      .replace(/\r\n?/g, '\n')
      .replace(/[​﻿]/g, '')
      .replace(/[  -  ]/g, ' ')
      .replace(/\[\/?(?:tab|ch)\]/gi, '')
      .split('\n')
      .map((line) => expandTabs(line).trimEnd());

    // Some sites copy with a blank line after every line, separating chords from lyrics
    const textLines = lines.filter(Boolean).length;
    const doubleSpaced = textLines >= 6 && lines.every((line, i) => !line || !lines[i + 1]);
    if (doubleSpaced) {
      lines = lines.filter((line, i) => line || i === 0 || !lines[i - 1]);
    }

    return lines
      .map((line) => {
        const trimmed = line.trim();
        return SECTION_HEADER_RE.test(trimmed) ? `[${trimmed.replace(/\s*:$/, '')}]` : line;
      })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+/, '')
      .trimEnd();
  }

  function looksLikeChordSheet(text) {
    const lines = text.split('\n');
    if (lines.length < 3) return false;
    const inlineChords = (text.match(/\[([^\]\n]+)\]/g) || [])
      .filter((token) => parseChordToken(token.slice(1, -1)));
    return lines.filter(isChordLine).length >= 2 || inlineChords.length >= 2;
  }

  function handleContentPaste(e) {
    const pasted = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    const tidied = tidyChordSheet(pasted);
    if (!looksLikeChordSheet(tidied)) return; // Leave ordinary pastes to the browser

    e.preventDefault();
    const replacesLyrics = Boolean(state.autofilledLyrics) && dom.inputContent.value === state.autofilledLyrics;
    if (replacesLyrics) dom.inputContent.select();
    // execCommand keeps the paste undoable, unlike setting the value directly
    if (!document.execCommand('insertText', false, tidied)) {
      dom.inputContent.setRangeText(tidied, dom.inputContent.selectionStart, dom.inputContent.selectionEnd, 'end');
    }
    dom.contentHint.textContent = replacesLyrics
      ? 'Chord sheet pasted in place of the lyrics, and tidied. Undo to go back.'
      : 'Chord sheet pasted and tidied.';
  }

  function openChordSearch() {
    const title = dom.inputTitle.value.trim() || dom.finderQuery.value.trim();
    if (!title) {
      dom.contentHint.textContent = 'Enter a song title first.';
      dom.inputTitle.focus();
      return;
    }
    const query = [title, dom.inputArtist.value.trim(), 'chords'].filter(Boolean).join(' ');
    window.open(`https://www.google.com/search?${new URLSearchParams({ q: query })}`, '_blank', 'noopener,noreferrer');
  }

  // --- Modals ---
  function openSongModal(songToEdit = null) {
    stopAutoscroll();
    state.editingSongId = songToEdit ? songToEdit.id : null;
    dom.modalHeading.textContent = songToEdit ? 'Edit Song' : 'Add Song';
    dom.btnModalSave.textContent = songToEdit ? 'Save Changes' : 'Save Song';
    dom.formError.hidden = true;
    dom.formError.textContent = '';

    dom.inputTitle.value = songToEdit ? songToEdit.title : '';
    dom.inputArtist.value = songToEdit ? (songToEdit.artist || '') : '';
    dom.inputYoutube.value = songToEdit && songToEdit.youtube_id
      ? `https://www.youtube.com/watch?v=${songToEdit.youtube_id}`
      : '';
    dom.inputContent.value = songToEdit ? songToEdit.content : '';

    resetFinder(songToEdit);

    dom.songModal.hidden = false;
    (songToEdit ? dom.inputTitle : dom.finderQuery).focus();
  }

  function closeSongModal() {
    dom.songModal.hidden = true;
    state.editingSongId = null;
    state.finderRequest += 1; // Ignore any search still in flight
    syncAutoscrollToVideo();
  }

  function openDeleteModal(song) {
    if (!song) return;
    stopAutoscroll();
    state.deletingSongId = song.id;
    dom.deleteConfirmText.textContent = `Delete "${song.title}"? This action cannot be undone.`;
    dom.deleteModal.hidden = false;
    dom.btnDeleteConfirm.focus();
  }

  function closeDeleteModal() {
    dom.deleteModal.hidden = true;
    state.deletingSongId = null;
    syncAutoscrollToVideo();
  }

  // --- Event Handlers ---
  // Back/forward between songs
  window.addEventListener('popstate', () => {
    const songId = songIdFromUrl(state.songs);
    if (songId !== state.activeSongId) {
      stopAutoscroll();
      state.activeSongId = songId;
      dom.sheetViewport.scrollTop = 0;
    }
    readListFromUrl();
    renderAll();
  });

  dom.btnMobileMenu.addEventListener('click', openMobileSidebar);
  dom.btnSidebarCollapse.addEventListener('click', () => setSidebarCollapsed(!isSidebarCollapsed()));
  // Anywhere on the collapsed strip expands it, apart from its own buttons and the home link
  dom.sidebar.addEventListener('click', (e) => {
    const isDrawer = dom.sidebar.classList.contains('open');
    if (isSidebarCollapsed() && !isDrawer && !e.target.closest('a, button')) setSidebarCollapsed(false);
  });
  dom.btnSidebarSearch.addEventListener('click', () => {
    setSidebarCollapsed(false);
    dom.songSearch.focus();
  });
  dom.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

  dom.btnThemeToggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  dom.songSearch.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    if (state.searchQuery.trim()) {
      state.page = 1;
    } else {
      showActiveSongPage();
    }
    renderSidebar();
    syncUrl();
  });

  dom.btnPagePrev.addEventListener('click', () => goToPage(state.page - 1));
  dom.btnPageNext.addEventListener('click', () => goToPage(state.page + 1));

  dom.btnAddSong.addEventListener('click', () => {
    closeMobileSidebar();
    openSongModal(null);
  });

  dom.btnEmptyAdd.addEventListener('click', () => openSongModal(null));

  dom.btnEditSong.addEventListener('click', () => {
    const song = getActiveSong();
    if (song) openSongModal(song);
  });

  dom.btnDeleteSong.addEventListener('click', () => {
    const song = getActiveSong();
    if (song) openDeleteModal(song);
  });

  dom.btnModalClose.addEventListener('click', closeSongModal);
  dom.btnModalCancel.addEventListener('click', closeSongModal);
  dom.songModal.addEventListener('click', (e) => {
    if (e.target === dom.songModal) closeSongModal();
  });

  dom.btnDeleteClose.addEventListener('click', closeDeleteModal);
  dom.btnDeleteCancel.addEventListener('click', closeDeleteModal);
  dom.deleteModal.addEventListener('click', (e) => {
    if (e.target === dom.deleteModal) closeDeleteModal();
  });

  dom.btnFinderSearch.addEventListener('click', runFinder);
  dom.finderQuery.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault(); // Search instead of submitting the song form
      if (!e.isComposing) runFinder();
    }
  });
  dom.btnEnglishLyrics.addEventListener('click', toggleEnglishLyrics);
  dom.btnFindChords.addEventListener('click', openChordSearch);
  dom.inputContent.addEventListener('paste', handleContentPaste);

  dom.songForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = dom.inputTitle.value.trim();
    const artist = dom.inputArtist.value.trim();
    const youtubeUrl = dom.inputYoutube.value.trim();
    const content = dom.inputContent.value;

    if (!title) {
      dom.formError.textContent = 'Please enter a song title.';
      dom.formError.hidden = false;
      dom.inputTitle.focus();
      return;
    }
    if (!content.trim()) {
      dom.formError.textContent = 'Please paste the lyrics and chords.';
      dom.formError.hidden = false;
      dom.inputContent.focus();
      return;
    }

    dom.btnModalSave.disabled = true;
    dom.formError.hidden = true;

    try {
      if (state.editingSongId) {
        const { song } = await apiRequest(`/api/songs/${state.editingSongId}/`, 'PUT', {
          title,
          artist,
          youtube_url: youtubeUrl,
          content,
        });
        state.songs = state.songs.map((s) => (s.id === song.id ? song : s));
        state.activeSongId = song.id;
        showToast('Song updated');
      } else {
        const { song } = await apiRequest('/api/songs/', 'POST', {
          title,
          artist,
          youtube_url: youtubeUrl,
          content,
        });
        state.songs.unshift(song);
        state.activeSongId = song.id;
        showActiveSongPage();
        dom.sheetViewport.scrollTop = 0;
        showToast('Song saved');
      }
      closeSongModal();
      renderAll();
    } catch (err) {
      dom.formError.textContent = err.message || 'Could not save song.';
      dom.formError.hidden = false;
    } finally {
      dom.btnModalSave.disabled = false;
    }
  });

  dom.btnDeleteConfirm.addEventListener('click', async () => {
    const idToDelete = state.deletingSongId;
    if (!idToDelete) return;

    dom.btnDeleteConfirm.disabled = true;
    try {
      await apiRequest(`/api/songs/${idToDelete}/`, 'DELETE');
      state.songs = state.songs.filter((s) => s.id !== idToDelete);
      if (state.activeSongId === idToDelete) {
        state.activeSongId = state.songs.length > 0 ? state.songs[0].id : null;
        showActiveSongPage();
        dom.sheetViewport.scrollTop = 0;
      }
      closeDeleteModal();
      renderAll();
      showToast('Song deleted');
    } catch (err) {
      showToast(err.message || 'Could not delete song');
    } finally {
      dom.btnDeleteConfirm.disabled = false;
    }
  });

  dom.btnPlayerToggle.addEventListener('click', () => {
    state.playerVisible = !state.playerVisible;
    renderPlayer(getActiveSong());
  });

  dom.btnPlayerMinimize.addEventListener('click', () => {
    setPlayerMinimized(!dom.videoPlayer.classList.contains('minimized'));
  });

  // Transpose & Simplify Controls
  function adjustTranspose(delta) {
    const song = getActiveSong();
    if (!song) return;
    song.default_transpose = (song.default_transpose || 0) + delta;
    renderAll();
    schedulePreferenceSave(song);
  }

  dom.btnTransposeDown.addEventListener('click', () => adjustTranspose(-1));
  dom.btnTransposeUp.addEventListener('click', () => adjustTranspose(1));
  dom.btnTransposeReset.addEventListener('click', () => {
    const song = getActiveSong();
    if (!song) return;
    song.default_transpose = 0;
    renderAll();
    schedulePreferenceSave(song);
  });

  for (const btn of dom.accidentalButtons) {
    btn.addEventListener('click', () => {
      const song = getActiveSong();
      if (!song) return;
      song.accidental_mode = btn.dataset.accidental;
      renderAll();
      schedulePreferenceSave(song);
    });
  }

  dom.btnSimplify.addEventListener('click', () => {
    const song = getActiveSong();
    if (!song) return;
    song.simplify_default = !song.simplify_default;
    renderAll();
    schedulePreferenceSave(song);
  });

  // Autoscroll Controls
  dom.btnAutoscrollToggle.addEventListener('click', toggleAutoscroll);

  function adjustSpeed(delta) {
    const song = getActiveSong();
    if (!song) return;
    song.scroll_speed = Math.max(1, Math.min(20, (song.scroll_speed || 4) + delta));
    renderScrollControls(song);
    schedulePreferenceSave(song);
  }

  function setScrollMode(mode) {
    const song = getActiveSong();
    if (!song || activeScrollMode(song) === mode) return;
    if (mode === 'mic' || activeScrollMode(song) === 'mic') stopAutoscroll();
    song.scroll_mode = mode;
    state.autoscroll.accumulator = 0;
    state.autoscroll.expectedTop = dom.sheetViewport.scrollTop;
    renderScrollControls(song);
    syncAutoscrollToVideo();
    schedulePreferenceSave(song);
  }

  for (const btn of dom.scrollModeButtons) {
    btn.addEventListener('click', () => setScrollMode(btn.dataset.scrollMode));
  }

  dom.btnSpeedDown.addEventListener('click', () => adjustSpeed(-1));
  dom.btnSpeedUp.addEventListener('click', () => adjustSpeed(1));

  dom.btnScrollTop.addEventListener('click', () => {
    dom.sheetViewport.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // --- Chord Diagram & Hover Preview Engine ---
  const OPEN_VOICINGS = {
    C: [-1, 3, 2, 0, 1, 0],
    'C/G': [3, 3, 2, 0, 1, 0],
    'C/E': [0, 3, 2, 0, 1, 0],
    Cmaj7: [-1, 3, 2, 0, 0, 0],
    C7: [-1, 3, 2, 3, 1, 0],
    Cadd9: [-1, 3, 2, 0, 3, 0],
    Csus4: [-1, 3, 3, 0, 1, 1],
    Csus2: [-1, 3, 0, 0, 1, 3],
    Cm: [-1, 3, 5, 5, 4, 3],
    Cm7: [-1, 3, 5, 3, 4, 3],

    D: [-1, -1, 0, 2, 3, 2],
    'D/F#': [2, -1, 0, 2, 3, 2],
    'D/A': [-1, 0, 0, 2, 3, 2],
    Dm: [-1, -1, 0, 2, 3, 1],
    'Dm/A': [-1, 0, 0, 2, 3, 1],
    D7: [-1, -1, 0, 2, 1, 2],
    Dmaj7: [-1, -1, 0, 2, 2, 2],
    Dm7: [-1, -1, 0, 2, 1, 1],
    Dsus2: [-1, -1, 0, 2, 3, 0],
    Dsus4: [-1, -1, 0, 2, 3, 3],

    E: [0, 2, 2, 1, 0, 0],
    'E/G#': [4, 2, 2, 1, 0, 0],
    Em: [0, 2, 2, 0, 0, 0],
    'Em/B': [-1, 2, 2, 0, 0, 0],
    'Em/G': [3, 2, 2, 0, 0, 0],
    E7: [0, 2, 0, 1, 0, 0],
    Emaj7: [0, 2, 1, 1, 0, 0],
    Em7: [0, 2, 2, 0, 3, 0],
    E7sus4: [0, 2, 0, 2, 0, 0],
    Esus4: [0, 2, 2, 2, 0, 0],

    F: [1, 3, 3, 2, 1, 1],
    'F/C': [-1, 3, 3, 2, 1, 1],
    Fm: [1, 3, 3, 1, 1, 1],
    F7: [1, 3, 1, 2, 1, 1],
    Fmaj7: [-1, -1, 3, 2, 1, 0],
    Fm7: [1, 3, 1, 1, 1, 1],

    G: [3, 2, 0, 0, 0, 3],
    'G/B': [-1, 2, 0, 0, 0, 3],
    'G/D': [-1, -1, 0, 0, 0, 3],
    Gm: [3, 5, 5, 3, 3, 3],
    G7: [3, 2, 0, 0, 0, 1],
    Gmaj7: [3, 2, 0, 0, 0, 2],
    Gm7: [3, 5, 3, 3, 3, 3],
    Gsus4: [3, 3, 0, 0, 1, 3],
    G6: [3, 2, 0, 0, 0, 0],

    A: [-1, 0, 2, 2, 2, 0],
    'A/C#': [-1, 4, 2, 2, 2, 0],
    Am: [-1, 0, 2, 2, 1, 0],
    'Am/G': [3, 0, 2, 2, 1, 0],
    'Am/E': [0, 0, 2, 2, 1, 0],
    A7: [-1, 0, 2, 0, 2, 0],
    Amaj7: [-1, 0, 2, 1, 2, 0],
    Am7: [-1, 0, 2, 0, 1, 0],
    Asus2: [-1, 0, 2, 2, 0, 0],
    Asus4: [-1, 0, 2, 2, 3, 0],

    B: [-1, 2, 4, 4, 4, 2],
    Bm: [-1, 2, 4, 4, 3, 2],
    B7: [-1, 2, 1, 2, 0, 2],
    Bm7: [-1, 2, 4, 2, 3, 2],
    Bm7b5: [-1, 2, 3, 2, 3, -1],
  };

  const ENHARMONIC_ALIASES = {
    'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb',
    Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#',
  };

  function normalizeShapeQuality(quality) {
    if (!quality) return 'maj';
    const q = quality.trim();
    if (!q) return 'maj';
    if (/^(?:dim7|°7)$/i.test(q)) return 'dim7';
    if (/^(?:dim|°)$/i.test(q)) return 'dim';
    if (/^(?:m7b5|ø7?)$/i.test(q)) return 'm7b5';
    if (/^(?:aug|\+)$/i.test(q)) return 'aug';
    if (/^7sus4$/i.test(q)) return '7sus4';
    if (/^sus2$/i.test(q)) return 'sus2';
    if (/^sus4?$/i.test(q)) return 'sus4';
    if (/^(?:maj7|maj9|M7|Δ7?)/.test(q)) return 'maj7';
    if (/^(?:m|min)(?:7|9|11|13)/.test(q) && !/^mMaj/.test(q)) return 'm7';
    if (/^(?:m|min|-)/.test(q) && !/^maj/i.test(q)) return 'm';
    if (/^(?:7|9|11|13)/.test(q)) return '7';
    if (/^add9/.test(q)) return 'add9';
    if (/^5$/.test(q)) return '5';
    return 'maj';
  }

  function shiftTemplate(template, offset) {
    return template.map((f) => (f < 0 ? -1 : f + offset));
  }

  function getMovableVoicing(pitch, shapeKey) {
    const eOffset = (pitch - 4 + 12) % 12 || 12;
    const aOffset = (pitch - 9 + 12) % 12 || 12;

    const eShapes = {
      maj: [0, 2, 2, 1, 0, 0],
      m: [0, 2, 2, 0, 0, 0],
      7: [0, 2, 0, 1, 0, 0],
      m7: [0, 2, 0, 0, 0, 0],
      maj7: [0, -1, 1, 1, 0, -1],
      sus4: [0, 2, 2, 2, 0, 0],
      '7sus4': [0, 2, 0, 2, 0, 0],
      5: [0, 2, 2, -1, -1, -1],
      dim: [0, -1, 2, 0, -1, -1],
      dim7: [0, -1, -1, 0, -1, -1],
      aug: [0, -1, 2, 1, 1, -1],
      m7b5: [0, -1, 0, 0, -1, -1],
    };

    const aShapes = {
      maj: [-1, 0, 2, 2, 2, 0],
      m: [-1, 0, 2, 2, 1, 0],
      7: [-1, 0, 2, 0, 2, 0],
      m7: [-1, 0, 2, 0, 1, 0],
      maj7: [-1, 0, 2, 1, 2, 0],
      sus2: [-1, 0, 2, 2, 0, 0],
      sus4: [-1, 0, 2, 2, 3, 0],
      '7sus4': [-1, 0, 2, 0, 3, 0],
      5: [-1, 0, 2, 2, -1, -1],
      dim: [-1, 0, 1, 2, 1, -1],
      dim7: [-1, 0, 1, 2, 1, -1],
      m7b5: [-1, 0, 1, 0, 1, -1],
      add9: [-1, 0, 2, 4, 2, 0],
    };

    // Pick whichever barre shape sits lower on the neck for natural playability
    const useA = aShapes[shapeKey] && (!eShapes[shapeKey] || aOffset < eOffset);
    if (useA) {
      return shiftTemplate(aShapes[shapeKey], aOffset);
    }
    const base = eShapes[shapeKey] || eShapes.maj;
    return shiftTemplate(base, eOffset);
  }

  function lookupChordVoicing(chordName) {
    if (OPEN_VOICINGS[chordName]) {
      return OPEN_VOICINGS[chordName];
    }

    const parsed = parseChordToken(chordName);
    if (!parsed) return null;

    const rootName = parsed.root + parsed.accidental;
    const bassPart = parsed.bassRoot ? `/${parsed.bassRoot}${parsed.bassAccidental}` : '';
    const aliasRoot = ENHARMONIC_ALIASES[rootName];

    // Try direct enharmonic alias (e.g. G# -> Ab, or D/Gb -> D/F#)
    if (aliasRoot) {
      const aliasKey = `${aliasRoot}${parsed.quality}${bassPart}`;
      if (OPEN_VOICINGS[aliasKey]) return OPEN_VOICINGS[aliasKey];
    }

    // Try base chord without slash bass in open voicings
    const noBassKey = `${rootName}${parsed.quality}`;
    if (OPEN_VOICINGS[noBassKey]) {
      return OPEN_VOICINGS[noBassKey];
    }
    if (aliasRoot && OPEN_VOICINGS[`${aliasRoot}${parsed.quality}`]) {
      return OPEN_VOICINGS[`${aliasRoot}${parsed.quality}`];
    }

    const shapeKey = normalizeShapeQuality(parsed.quality);
    const pitch = NOTE_TO_PITCH[rootName];
    if (pitch === undefined) return null;

    // Check simplified quality in open voicings for open-position chords with extensions
    const openShapeLookup = {
      maj: rootName,
      m: `${rootName}m`,
      7: `${rootName}7`,
      m7: `${rootName}m7`,
      maj7: `${rootName}maj7`,
      sus4: `${rootName}sus4`,
      sus2: `${rootName}sus2`,
      '7sus4': `${rootName}7sus4`,
      add9: `${rootName}add9`,
      m7b5: `${rootName}m7b5`,
    };
    const candidateKey = openShapeLookup[shapeKey];
    if (candidateKey && OPEN_VOICINGS[candidateKey]) {
      return OPEN_VOICINGS[candidateKey];
    }

    return getMovableVoicing(pitch, shapeKey);
  }

  function describeChordQuality(parsed) {
    if (!parsed) return '';
    const q = parsed.quality || '';
    if (!q) return 'Major';
    if (/^(?:m|min)(?!aj)/i.test(q) && !/^mMaj/.test(q)) {
      if (q.includes('7b5')) return 'Half-dim';
      if (q.includes('7')) return 'Minor 7th';
      if (q.includes('9')) return 'Minor 9th';
      return 'Minor';
    }
    if (/^mMaj/.test(q)) return 'Minor maj7';
    if (/^(?:maj|M|Δ)/.test(q)) return 'Major 7th';
    if (/^(?:dim|°)/.test(q)) return 'Diminished';
    if (/^(?:aug|\+)/.test(q)) return 'Augmented';
    if (/^7sus4/.test(q)) return '7sus4';
    if (/^sus2/.test(q)) return 'Sus2';
    if (/^sus/.test(q)) return 'Sus4';
    if (/^add9/.test(q)) return 'Add9';
    if (/^5$/.test(q)) return 'Power (5)';
    if (/^7/.test(q)) return 'Dominant 7th';
    if (/^6/.test(q)) return '6th';
    if (/^9/.test(q)) return '9th';
    return q;
  }

  function getChordNotes(chordName) {
    const parsed = parseChordToken(chordName);
    if (!parsed) return [];
    const rootName = parsed.root + parsed.accidental;
    const rootPitch = NOTE_TO_PITCH[rootName];
    if (rootPitch === undefined) return [];

    const useFlats = parsed.accidental === 'b' || ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'].includes(rootName);
    const scale = useFlats ? FLAT_SCALE : SHARP_SCALE;
    const shapeKey = normalizeShapeQuality(parsed.quality);

    const intervalMap = {
      maj: [0, 4, 7],
      m: [0, 3, 7],
      7: [0, 4, 7, 10],
      m7: [0, 3, 7, 10],
      maj7: [0, 4, 7, 11],
      sus2: [0, 2, 7],
      sus4: [0, 5, 7],
      '7sus4': [0, 5, 7, 10],
      dim: [0, 3, 6],
      dim7: [0, 3, 6, 9],
      m7b5: [0, 3, 6, 10],
      aug: [0, 4, 8],
      add9: [0, 4, 7, 2],
      5: [0, 7],
    };

    const intervals = intervalMap[shapeKey] || intervalMap.maj;
    const notes = intervals.map((iv) => scale[(rootPitch + iv) % 12]);

    if (parsed.bassRoot) {
      const bass = parsed.bassRoot + parsed.bassAccidental;
      return `${notes.join(' · ')}  (bass ${bass})`;
    }
    return notes.join(' · ');
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function buildChordDiagramSvg(frets) {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 136 122',
      'aria-hidden': 'true',
    });

    const positiveFrets = frets.filter((f) => f > 0);
    const minFret = positiveFrets.length > 0 ? Math.min(...positiveFrets) : 1;
    const maxFret = positiveFrets.length > 0 ? Math.max(...positiveFrets) : 1;
    const baseFret = maxFret <= 4 ? 1 : minFret;

    const startX = 28;
    const startY = 24;
    const width = 88;
    const height = 80;
    const numStrings = 6;
    const numFrets = 4;
    const stringStep = width / (numStrings - 1);
    const fretStep = height / numFrets;

    // Top nut or base fret label
    if (baseFret === 1) {
      svg.appendChild(createSvgEl('rect', {
        x: startX - 1,
        y: startY - 3,
        width: width + 2,
        height: 4,
        rx: 1,
        fill: 'var(--text-primary)',
      }));
    } else {
      const fretLabel = createSvgEl('text', {
        x: startX - 10,
        y: startY + fretStep * 0.65,
        'text-anchor': 'end',
        'font-family': 'var(--font-mono)',
        'font-size': '10',
        'font-weight': '700',
        fill: 'var(--text-secondary)',
      });
      fretLabel.textContent = `${baseFret}fr`;
      svg.appendChild(fretLabel);
    }

    // Fret lines
    for (let f = 0; f <= numFrets; f++) {
      const y = startY + f * fretStep;
      svg.appendChild(createSvgEl('line', {
        x1: startX,
        y1: y,
        x2: startX + width,
        y2: y,
        stroke: 'var(--border-strong)',
        'stroke-width': f === 0 ? 1.5 : 1,
      }));
    }

    // String lines
    for (let s = 0; s < numStrings; s++) {
      const x = startX + s * stringStep;
      svg.appendChild(createSvgEl('line', {
        x1: x,
        y1: startY,
        x2: x,
        y2: startY + height,
        stroke: 'var(--border-strong)',
        'stroke-width': 1.2,
      }));
    }

    // Detect barre at baseFret if 3+ strings share the lowest fingered fret and no open strings lie between
    if (positiveFrets.length >= 4) {
      const lowestFret = Math.min(...positiveFrets);
      const indicesAtLowest = frets
        .map((f, idx) => (f === lowestFret ? idx : -1))
        .filter((idx) => idx >= 0);
      if (indicesAtLowest.length >= 2) {
        const firstIdx = indicesAtLowest[0];
        const lastIdx = indicesAtLowest[indicesAtLowest.length - 1];
        const hasOpenBetween = frets.slice(firstIdx, lastIdx + 1).some((f) => f === 0 || f === -1);
        const relFret = lowestFret - baseFret + 1;
        if (!hasOpenBetween && lastIdx - firstIdx >= 2 && relFret >= 1 && relFret <= numFrets) {
          const barreY = startY + (relFret - 0.5) * fretStep;
          const x1 = startX + firstIdx * stringStep;
          const x2 = startX + lastIdx * stringStep;
          svg.appendChild(createSvgEl('line', {
            x1,
            y1: barreY,
            x2,
            y2: barreY,
            stroke: 'var(--chord-color)',
            'stroke-width': 9,
            'stroke-linecap': 'round',
            opacity: '0.85',
          }));
        }
      }
    }

    // Open, muted, and fingered fret dots
    frets.forEach((fret, stringIdx) => {
      const x = startX + stringIdx * stringStep;
      if (fret === -1) {
        const muteText = createSvgEl('text', {
          x,
          y: startY - 8,
          'text-anchor': 'middle',
          'font-family': 'var(--font-mono)',
          'font-size': '11',
          'font-weight': '600',
          fill: 'var(--text-muted)',
        });
        muteText.textContent = '×';
        svg.appendChild(muteText);
      } else if (fret === 0) {
        svg.appendChild(createSvgEl('circle', {
          cx: x,
          cy: startY - 11,
          r: 3.5,
          fill: 'none',
          stroke: 'var(--text-secondary)',
          'stroke-width': 1.5,
        }));
      } else {
        const relFret = fret - baseFret + 1;
        if (relFret >= 1 && relFret <= numFrets) {
          const cy = startY + (relFret - 0.5) * fretStep;
          svg.appendChild(createSvgEl('circle', {
            cx: x,
            cy,
            r: 5.5,
            fill: 'var(--chord-color)',
          }));
        }
      }
    });

    // Subtle string labels at bottom
    const stringNames = ['E', 'A', 'D', 'G', 'B', 'e'];
    stringNames.forEach((name, idx) => {
      const label = createSvgEl('text', {
        x: startX + idx * stringStep,
        y: startY + height + 13,
        'text-anchor': 'middle',
        'font-family': 'var(--font-mono)',
        'font-size': '8.5',
        fill: 'var(--text-muted)',
      });
      label.textContent = name;
      svg.appendChild(label);
    });

    return svg;
  }

  let activePreviewTarget = null;
  let audioCtx = null;

  function playChordStrum(chordName) {
    const frets = lookupChordVoicing(chordName);
    if (!frets) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    const openMidi = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
    const now = audioCtx.currentTime;
    let strumDelay = 0;

    frets.forEach((fret, idx) => {
      if (fret < 0) return;
      const midi = openMidi[idx] + fret;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const startTime = now + strumDelay;
      strumDelay += 0.022;

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(0.08, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 1.1);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(startTime);
      osc.stop(startTime + 1.15);
    });
  }

  function showChordPreview(targetEl) {
    const chordName = targetEl.dataset.chord;
    if (!chordName) return;

    const frets = lookupChordVoicing(chordName);
    if (!frets) return;

    if (activePreviewTarget && activePreviewTarget !== targetEl) {
      activePreviewTarget.classList.remove('is-previewing');
    }
    activePreviewTarget = targetEl;
    activePreviewTarget.classList.add('is-previewing');

    const parsed = parseChordToken(chordName);
    dom.chordPopoverName.textContent = chordName;
    dom.chordPopoverQuality.textContent = describeChordQuality(parsed);
    dom.chordPopoverDiagram.replaceChildren(buildChordDiagramSvg(frets));
    dom.chordPopoverNotes.textContent = getChordNotes(chordName);

    dom.chordPopover.hidden = false;
    dom.chordPopover.setAttribute('aria-hidden', 'false');

    const rect = targetEl.getBoundingClientRect();
    const popWidth = dom.chordPopover.offsetWidth || 172;
    const popHeight = dom.chordPopover.offsetHeight || 190;
    const margin = 10;

    let left = rect.left + rect.width / 2 - popWidth / 2;
    left = Math.max(margin, Math.min(window.innerWidth - popWidth - margin, left));

    let top = rect.top - popHeight - 8;
    if (top < margin) {
      top = Math.min(window.innerHeight - popHeight - margin, rect.bottom + 8);
    }

    dom.chordPopover.style.left = `${Math.round(left)}px`;
    dom.chordPopover.style.top = `${Math.round(top)}px`;
    dom.chordPopover.classList.add('visible');
  }

  function hideChordPreview() {
    if (activePreviewTarget) {
      activePreviewTarget.classList.remove('is-previewing');
      activePreviewTarget = null;
    }
    dom.chordPopover.classList.remove('visible');
    dom.chordPopover.setAttribute('aria-hidden', 'true');
    dom.chordPopover.hidden = true;
  }

  dom.songSheet.addEventListener('mouseover', (e) => {
    const token = e.target.closest('.chord-token');
    if (token) {
      showChordPreview(token);
    }
  });

  dom.songSheet.addEventListener('mouseout', (e) => {
    const token = e.target.closest('.chord-token');
    if (!token) return;
    if (!e.relatedTarget || !token.contains(e.relatedTarget)) {
      hideChordPreview();
    }
  });

  dom.songSheet.addEventListener('focusin', (e) => {
    const token = e.target.closest('.chord-token');
    if (token) {
      showChordPreview(token);
    }
  });

  dom.songSheet.addEventListener('focusout', (e) => {
    const token = e.target.closest('.chord-token');
    if (token) {
      hideChordPreview();
    }
  });

  dom.songSheet.addEventListener('click', (e) => {
    const token = e.target.closest('.chord-token');
    if (token && token.dataset.chord) {
      showChordPreview(token);
      playChordStrum(token.dataset.chord);
    }
  });

  dom.sheetViewport.addEventListener('scroll', hideChordPreview, { passive: true });
  window.addEventListener('resize', hideChordPreview, { passive: true });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hideChordPreview();
      if (!dom.songModal.hidden) closeSongModal();
      if (!dom.deleteModal.hidden) closeDeleteModal();
      closeMobileSidebar();
      return;
    }

    const tag = document.activeElement ? document.activeElement.tagName : '';
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if (isTyping || !dom.songModal.hidden || !dom.deleteModal.hidden) {
      return;
    }

    if (e.code === 'Space' && getActiveSong()) {
      e.preventDefault();
      toggleAutoscroll();
    }
  });

  // Initialize
  initTheme();
  updateSidebarButton();
  readListFromUrl();
  renderAll();
})();
