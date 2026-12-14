// Works out where in a song someone is singing, from the last few words heard.
(() => {
  'use strict';

  const TAIL = 12; // Heard words considered at once
  const AHEAD = 30; // Words ahead that count as nearby
  const NEAR_SCORE = 1.5; // Evidence needed to move to a nearby word
  const JUMP_SCORE = 4; // Evidence needed to skip or repeat a section...
  const JUMP_MARGIN = 1.5; // ...and how far it must beat the best nearby place
  const MISSED_WORD = 0.4;
  const WRONG_WORD = 0.5;

  function splitWords(text) {
    return text.toLowerCase().replace(/['’‘`]/g, '').match(/[\p{L}\p{N}\p{M}]+/gu) || [];
  }

  // Hindi has many spellings in English letters, so compare a simplified form
  function simplifyHindi(word) {
    return word
      .replace(/aa/g, 'a')
      .replace(/ee|y$/g, 'i')
      .replace(/oo/g, 'u')
      .replace(/w/g, 'v')
      .replace(/z/g, 'j')
      .replace(/(.)\1/g, '$1')
      .replace(/([bcdgjkpt])h/g, '$1')
      .replace(/n$/, '');
  }

  function editDistance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      const next = [i];
      for (let j = 1; j <= b.length; j += 1) {
        next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      row = next;
    }
    return row[b.length];
  }

  class LyricFollower {
    // sheetWords is [[word, line number]] in the order they're sung
    constructor(sheetWords, language) {
      this.key = language === 'hi-IN' ? simplifyHindi : (word) => word;
      this.words = sheetWords.map(([word]) => this.key(word));
      this.lines = sheetWords.map(([, line]) => line);
      this.position = -1;
      this.similarities = new Map();

      // A word that's all over the song says little about where we are
      const counts = new Map();
      for (const word of this.words) counts.set(word, (counts.get(word) || 0) + 1);
      this.rarity = this.words.map((word) => Math.min(1, 2 / Math.sqrt(counts.get(word))));
    }

    // The line being sung, or null before anything has matched
    get line() {
      return this.position < 0 ? null : this.lines[this.position];
    }

    similarity(a, b) {
      if (a === b) return a.length <= 2 ? 0.5 : 1;
      if (Math.min(a.length, b.length) < 4) return 0;
      const pair = `${a} ${b}`;
      if (!this.similarities.has(pair)) {
        const alike = 1 - editDistance(a, b) / Math.max(a.length, b.length);
        this.similarities.set(pair, alike >= 0.7 ? alike * 0.8 : 0);
      }
      return this.similarities.get(pair);
    }

    // Lines the heard words up with the sheet, allowing for missed and wrong words. Returns how
    // well they fit when the singer has just reached each sheet word.
    score(heard, weights) {
      const best = new Array(this.words.length).fill(0);
      let previous = new Array(this.words.length + 1).fill(0);
      heard.forEach((word, i) => {
        const row = [0];
        const unexplained = (heard.length - 1 - i) * MISSED_WORD; // Newer words that don't fit here
        for (let j = 1; j <= this.words.length; j += 1) {
          const match = this.similarity(word, this.words[j - 1]) * (weights ? weights[j - 1] : 1);
          const matched = previous[j - 1] + (match || -WRONG_WORD);
          row[j] = Math.max(0, matched, previous[j] - MISSED_WORD, row[j - 1] - MISSED_WORD);
          if (match) best[j - 1] = Math.max(best[j - 1], matched - unexplained);
        }
        previous = row;
      });
      return best;
    }

    // Updates the position from everything heard so far. Staying put is the default.
    hear(words) {
      const heard = words.slice(-TAIL).map(this.key);
      if (heard.length === 0) return;
      const scores = this.score(heard);
      const telling = this.score(heard, this.rarity);

      let near = { position: this.position, value: this.position < 0 ? 0 : scores[this.position] };
      let far = { position: -1, value: 0 };
      let nearTelling = 0;
      for (let j = 0; j < this.words.length; j += 1) {
        const step = j - this.position;
        if (step >= -TAIL && step <= AHEAD) {
          nearTelling = Math.max(nearTelling, telling[j]);
          const value = scores[j] - step * 0.05;
          if (step > 0 && scores[j] >= NEAR_SCORE && value > near.value) near = { position: j, value };
        } else {
          const value = telling[j] - Math.min(Math.abs(step), 200) * 0.002; // Prefer the closest repeat
          if (value > far.value) far = { position: j, value };
        }
      }

      const jump = far.value >= JUMP_SCORE && far.value >= nearTelling + JUMP_MARGIN;
      this.position = jump ? far.position : near.position;
    }
  }

  window.LyricFollower = LyricFollower;
  window.splitWords = splitWords;
})();
