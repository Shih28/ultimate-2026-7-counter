import * as api from './api.js';
import { REVEAL_MS, lastMidnight, now } from './clock.js';
import { regionName, t } from './i18n.js';
import { $, el, keep, S } from './state.js';
import { fillRank } from './post.js';

// ------------------------------------------------------------ leaderboard
// Three faces: a vacancy before midnight, "counting" for three minutes, then the king.
let boardMiss = 0;
export const boardWait = () => (S.boardState === 'ok' ? 60000 : Math.min(60000, 5000 * 2 ** boardMiss));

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
  if (S.boardState === 'ok') finalPlace(target);
  drawBoard();
  if (S.screen === 'result') fillRank();
}
/** The place told right after the round was only the place so far. Below the 67 names shown, ask once more when the count is closed. */
async function finalPlace(target) {
  const mine = myEntry();
  if (!mine || mine.final || (S.region === mine.region && S.board.rows.some((r) => r.id === mine.id))) return;
  try {
    const got = await api.getRank(mine.id, target);
    if (!got) return;
    keep.set('mine', { ...mine, rank: got.rank, final: true });
    if (S.post?.id === mine.id) S.post.rank = got.rank;
    S.rankText = '';
    drawBoard();
  } catch {
    /* the place so far stays; the next refresh asks again */
  }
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
  $('bWho').replaceChildren(...(king ? [document.createTextNode(king.name), el('small', '', `67 × ${king.count}`)] : []));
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
    mode === 'king' && mine && at < 0 && S.board?.open
      ? t('mine', { region: regionName(mine.region), n: mine.rank, c: mine.count })
      : '';
  const seen = S.board?.regions ?? [],
    list = [...new Set([S.country, S.region, ...seen.map((x) => x.region)].filter((x) => x && x !== 'ALL'))];
  $('pick').hidden = mode !== 'king' || !S.board || list.length < 2;
  $('region').replaceChildren(
    ...[...list, 'ALL'].map((c) => {
      const o = el('option', '', regionName(c));
      o.value = c;
      o.selected = c === S.region;
      return o;
    }),
  );
}
