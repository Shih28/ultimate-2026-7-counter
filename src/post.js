import * as audio from './audio.js';
import * as api from './api.js';
import { REVEAL_MS, lastMidnight, now } from './clock.js';
import { lang, regionName, t } from './i18n.js';
import { pop } from './fx.js';
import { cleanName, isBadName } from '../worker/names.js';
import { $, el, keep, S } from './state.js';
import { bigClock, boardWait, boardMode, loadBoard, untilReveal } from './board.js';

/** Returns what is wrong with a nickname, or '' and remembers it. */
export function takeName(raw) {
  const n = cleanName(raw);
  if (!n) return t('err_name_empty');
  if (isBadName(n)) return t('err_name_bad');
  S.nick = n;
  keep.set('nick', n);
  return '';
}

// The score posts itself. It waits in storage until it is through, so a dead spot or a reload does not lose it.
const closing = (p) => now() > p.target + REVEAL_MS - 4000;
/** Keeps the score safe, then sends it within a few seconds: spread out, so midnight is not one big stampede. */
export function hold(p, wait = Math.random() * 20000) {
  S.post = { ...p, state: 'wait', tries: 0 };
  keep.set('pending', p);
  setTimeout(send, wait);
}
/** A round that never reached its end here: the page was reloaded, or the phone fell asleep. The swaps still count. */
export function rescue() {
  const at = lastMidnight();
  if (!at || S.post?.target === at) return;
  const p = keep.get('pending'),
    l = keep.get('live');
  if (p?.target === at) {
    S.nick = p.name;
    hold(p, 300);
  } else if (l?.target === at && l.mode === 'camera' && l.count) {
    S.nick = l.name;
    keep.set('live', null);
    hold({ target: at, name: l.name, count: l.count, times: l.times }, 300);
  }
}
async function send() {
  const p = S.post;
  if (!p || p.state === 'done' || p.busy) return;
  clearTimeout(S.sending);
  if (closing(p)) {
    p.state = 'fail';
    p.error = 'closed';
    keep.set('pending', null);
    return fillRank();
  }
  if (!p.name) {
    p.state = 'name';
    return fillRank();
  } // came in too late to be asked
  // Backs off, so a struggling server is not trampled.
  const fail = (error, retry) => {
    p.state = retry ? 'retry' : 'fail';
    p.error = error;
    if (retry)
      S.sending = setTimeout(
        send,
        Math.min(closing({ target: p.target - 45000 }) ? 5000 : 20000, 2500 * 2 ** p.tries++) * (0.7 + Math.random() * 0.6),
      );
    else keep.set('pending', null);
  };
  p.busy = true;
  p.state = 'busy';
  fillRank();
  try {
    const r = await api.postScore({ target: p.target, name: p.name, count: p.count, times: p.times });
    if (r.ok) {
      Object.assign(p, { state: 'done', id: r.id, name: r.name, region: r.region, rank: r.rank });
      keep.set('pending', null);
      keep.set('live', null);
      keep.set('mine', { target: p.target, id: r.id, name: r.name, region: r.region, rank: r.rank, count: r.count });
      if (S.screen === 'result') cheer();
      if (boardMode() === 'king') loadBoard(r.region);
    } else if (r.error === 'name_bad' || r.error === 'name_empty') {
      p.name = '';
      p.state = 'name';
      $('nameMsg').textContent = t(`err_${r.error}`);
    } else fail(r.error, r.error === 'busy');
  } catch {
    fail('server', true);
  }
  p.busy = false;
  fillRank();
}
const cheer = () => {
  audio.play('egg');
  for (let i = 0; i < 6; i++)
    setTimeout(() => pop(Math.random() * innerWidth, innerHeight * (0.3 + Math.random() * 0.5), 220), i * 70);
};
export const iAmKing = () => !!S.last?.live && S.post?.place === 1;
/** A New Year story carries the final place, so it waits for it. Without a score, or if the server stays away, it goes on without. */
export const storyReady = () => {
  const p = S.post;
  return !S.last?.live || S.last.mode !== 'camera' || !p || !!p.place || p.state === 'fail' || untilReveal() < -30000;
};
let told = false; // the verdict makes a noise once
/** The wait, then the verdict, without touching anything. */
export function rankClock() {
  const p = S.post;
  if (!p || !S.last?.live) return;
  if (p.state === 'name' && closing(p)) send();
  const mine = S.board?.open && S.region === p.region;
  if (p.state === 'done' && boardMode() === 'king' && !mine && S.boardState !== 'loading' && now() - S.boardAt > boardWait())
    loadBoard(p.region);
  fillRank();
}
export function fillRank() {
  const on = !!S.last?.live && S.last.mode === 'camera' && !!S.post,
    p = S.post ?? {},
    box = $('rank');
  if (S.screen === 'home') S.countKey = '';
  $('nameForm').hidden = !p.count || p.state !== 'name';
  if (!$('nameForm').hidden) {
    const spot = S.screen === 'home' ? $('sub') : box;
    if (spot.previousElementSibling !== $('nameForm')) spot.before($('nameForm'));
  }
  box.hidden = !on || (p.state === 'name' && untilReveal() < 0);
  $('rankRetry').hidden = !on || p.state !== 'retry';
  const ready = storyReady(),
    label = t(!ready ? 'makeWait' : iAmKing() ? 'makeKing' : 'make');
  $('makeBtn').disabled = !ready;
  if ($('makeBtn').textContent !== label) $('makeBtn').textContent = label;
  if (!on) return;
  const waiting = p.state !== 'fail' && untilReveal() > 0,
    king = S.board?.open && S.region === p.region ? S.board.rows[0] : null;
  let a,
    b = '';
  if (waiting) {
    a = t('rankTitle');
    b =
      p.state === 'done'
        ? p.rank
          ? t('rankNow', { region: regionName(p.region), n: p.rank })
          : t('countFoot')
        : p.state === 'retry'
          ? t(`err_${p.error}`)
          : p.state === 'name'
            ? t('countFoot')
            : t('rankSending');
  } else if (p.state === 'fail' || p.state === 'retry') a = t(`err_${p.error}`) ?? t('err_server');
  else if (p.place === 1) [a, b] = [t('rankKing'), t('rankKingSub')];
  else if (p.place)
    [a, b] = [
      t('ranked', { region: regionName(p.region), n: p.place }),
      king ? t('rankLost', { name: king.name, c: king.count }) : '',
    ];
  else a = t('rankChecking');
  if (p.place && !told && S.screen === 'result') {
    told = true;
    audio.play('chord', 1);
    if (p.place === 1) cheer();
  }
  const key = `${a}|${b}|${waiting}`;
  if (key !== S.rankText) {
    S.rankText = key;
    box.replaceChildren(document.createTextNode(a), ...(waiting ? [el('b', 'clock')] : []), ...(b ? [el('small', '', b)] : []));
  }
  if (waiting) bigClock(box.querySelector('.clock'));
}
$('rankRetry').onclick = send;
$('nameForm').onsubmit = (e) => {
  e.preventDefault();
  const why = takeName($('lateNick').value);
  $('nameMsg').textContent = why;
  if (why || !S.post) return;
  $('lateNick').blur();
  S.post.name = S.nick;
  keep.set('pending', { target: S.post.target, name: S.nick, count: S.post.count, times: S.post.times });
  send();
};
export function fillResult(fresh = false) {
  const [name, quote] = S.last.tier[lang],
    live = S.last.live;
  $('resYear').textContent = t(live ? 'newYear' : 'drillYear');
  $('resTier').textContent = name;
  $('resTier').style.setProperty('--c', S.last.tier.color);
  $('resQuote').textContent = quote;
  if (fresh) {
    S.rankText = '';
    told = false;
    $('resCount').setAttribute('aria-label', String(S.last.count));
    $('nameMsg').textContent = '';
    $('resTier').style.animation = 'none';
    void $('resTier').offsetWidth;
    $('resTier').style.animation = '';
  }
  $('wishForm').hidden = !live;
  $('wishNote').textContent = t(S.kept ? 'wishNote' : 'wishNoteStay');
  $('drill').hidden = live && S.last.mode === 'camera';
  $('drillMake').hidden = $('drillAgain').hidden = live;
  $('resNote').textContent = t(live ? 'tapNote' : 'resultPractice');
  S.rankText = '';
  fillRank();
}
