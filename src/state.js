import { split } from './clock.js';
import { store } from './i18n.js';
import { testing } from './testmode.js';

export const $ = (id) => document.getElementById(id),
  el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
export const mobile =
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
export const inApp = /Instagram|FBAN|FBAV|Line\/|MicroMessenger|Threads/i.test(navigator.userAgent);

export const keep = {
    get: (k) => {
      try {
        return JSON.parse(store.get(K(k)));
      } catch {
        return null;
      }
    },
    set: (k, v) => store.set(K(k), JSON.stringify(v)),
  },
  K = (k) => (testing ? `test-${k}` : k);
export const clockText = (ms) => {
  const p = split(ms);
  return `${p.m + p.h * 60}:${String(p.s).padStart(2, '0')}`;
};
/** What the page is doing right now, shared by every screen. */
export const S = {
  screen: 'home', // home, game, result or story
  gated: true, // the shutter is still down
  playing: false, // a round is running, or a screen is on its way in
  noCamera: false, // the camera failed here once, so offer the finger version
  seenYear: 0, // the midnight whose finale has been shown
  nick: '',
  last: null, // the round that just ended
  country: null, // where the server says this visitor is

  // home
  born: performance.now(),
  poke: -1e9,
  nudge: -1e9,
  diveAt: 0,
  countKey: '', // what the countdown shows; '' makes it draw again
  lockSaid: 0,
  lockN: 0,
  crownSeen: false,

  // leaderboard
  region: '',
  board: null,
  boardState: 'off', // off, loading or ok
  boardAt: 0,
  bust: 'empty',
  bustKey: '',

  // this player's score on its way to the leaderboard: { target, name, count, times, state, error, rank, id, region }
  post: null,
  sending: 0,
  rankText: '',

  // story
  story: null,
  clip: null,
  clipUrl: '',
  job: null,
  makeP: 0,
  shareKey: '',
};
