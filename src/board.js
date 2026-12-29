import * as api from './api.js';
import { REVEAL_MS, lastMidnight, now } from './clock.js';
import { regionName, t } from './i18n.js';
import { $, clockText, el, keep, S } from './state.js';
import { fillRank } from './post.js';

// ------------------------------------------------------------ leaderboard
// Three faces: a vacancy before midnight, "working out the ranking" for one minute, then the king.
let boardMiss = 0;
export const boardWait = () => (S.boardState === 'ok' ? 600000 : Math.min(60000, 5000 * 2 ** boardMiss));

/** Milliseconds until the ranking is announced. */
export const untilReveal = () => lastMidnight() + REVEAL_MS - now();
export const boardMode = () => {
  const m = lastMidnight();
  return !m ? 'hire' : now() < m + REVEAL_MS ? 'count' : 'king';
};
const myEntry = () => {
  const e = keep.get('mine');
  return e?.target === lastMidnight() ? e : null;
};
export async function loadBoard(r = S.region) {
  if (boardMode() !== 'king') return drawBoard();
  const target = lastMidnight();
  S.region = r;
  S.boardState = 'loading';
  S.boardAt = now();
  drawBoard();
  try {
    const b = await api.getBoard(r, target);
    if (S.region !== r || target !== lastMidnight()) return;
    S.board = b;
    S.region = b.region;
    S.boardState = b.open ? 'ok' : 'off';
    boardMiss = b.open ? 0 : boardMiss + 1;
  } catch {
    S.boardState = 'off';
    boardMiss++;
  }
  drawBoard();
  if (S.screen === 'result') fillRank();
}
export function bigClock(box) {
  const text = clockText(Math.max(0, untilReveal()));
  if (box.textContent !== text) box.textContent = text;
}
let askAt = 0,
  asked = 0;
/** The place told right after the round is only the place so far. Once the ranking is out, settle the final one: from the board if it is on it, else by asking. */
export async function placeClock() {
  const mine = myEntry();
  if (!mine || boardMode() !== 'king') return void (askAt = asked = 0);
  if (mine.final) {
    if (S.post?.id === mine.id) S.post.place = mine.rank;
    return;
  }
  if (S.boardState === 'loading') return;
  let place = S.board?.open && S.region === mine.region ? S.board.rows.findIndex((r) => r.id === mine.id) + 1 : 0;
  if (!place) {
    askAt ||= now() + Math.random() * 3000; // not everybody in the same instant
    if (now() < askAt) return;
    askAt = now() + 9500 + 3000 * 2 ** Math.min(4, asked++); // longer than one request can take
    place = await api.getRank(mine.id, mine.target).then(
      (r) => r?.rank,
      () => 0,
    );
    if (!place) return;
  }
  keep.set('mine', { ...mine, rank: place, final: true });
  if (S.post?.id === mine.id) S.post.place = place;
  drawBoard();
}
/** Moves from one face to the next on time, and tries again when the board could not be reached. */
export function boardClock() {
  const mode = boardMode();
  if (mode !== S.bustKey) {
    S.bustKey = mode;
    S.board = null;
    S.boardState = 'off';
    S.boardAt = 0;
    boardMiss = 0;
    if (mode === 'king') loadBoard(S.region);
    else drawBoard();
  }
  if (mode === 'count') bigClock($('bWho'));
  if (mode === 'king' && S.boardState !== 'loading' && now() - S.boardAt > boardWait() && !document.hidden) loadBoard(S.region);
}
export function drawBoard() {
  const mode = boardMode(),
    rows = mode === 'king' && S.board?.open ? S.board.rows : [],
    king = rows[0],
    empty = mode === 'king' && S.boardState === 'ok' && !king,
    waiting = mode === 'king' && !S.board;
  const [title, sub, foot] =
    mode === 'hire'
      ? ['hireTitle', 'hireSub', 'hireFoot']
      : mode === 'count'
        ? ['countTitle', 'countSub', 'countFoot']
        : [
            'kingTitle',
            empty ? 'nobodySub' : waiting ? (S.boardState === 'loading' ? 'boardLoading' : 'boardOff') : 'kingSub',
            'kingFoot',
          ];
  $('bTitle').textContent = t(empty ? 'nobody' : title);
  $('bSub').textContent = t(sub);
  $('bFoot').textContent = t(foot);
  S.bust = king ? 'king' : 'empty';
  $('bWho').classList.toggle('clock', mode === 'count');
  if (mode === 'count') bigClock($('bWho'));
  else $('bWho').replaceChildren(...(king ? [document.createTextNode(king.name), el('small', '', `67 × ${king.count}`)] : []));
  const mine = myEntry(),
    at = rows.findIndex((r) => r.id === mine?.id);
  $('rows').replaceChildren(
    ...rows.slice(1).map((r, i) => {
      const li = el('li', r.id === mine?.id ? 'me' : '');
      li.style.setProperty('--i', Math.min(i, 14));
      li.append(
        el('span', 'no', i + 2),
        el('span', 'nm', S.region === 'ALL' ? `${r.name} · ${regionName(r.region)}` : r.name),
        el('span', 'ct', r.count),
      );
      return li;
    }),
  );
  $('bMine').textContent =
    mode === 'king' && mine?.final && at < 0 && S.board?.open
      ? t('mine', { region: regionName(mine.region), n: mine.rank, c: mine.count })
      : '';
  const own = mine?.region ?? S.country; // two boards to choose from: the visitor's own country and the world
  $('pick').hidden = mode !== 'king' || !S.board || !own;
  for (const [id, region] of [
    ['pickOwn', own],
    ['pickAll', 'ALL'],
  ]) {
    $(id).textContent = region ? regionName(region) : '';
    $(id).setAttribute('aria-pressed', S.region === region);
    $(id).onclick = () => S.region !== region && loadBoard(region);
  }
}
