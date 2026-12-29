import { C, digit, lettering, splat, wall } from './art.js';
import { aura, calm, demoHands, useStage } from './scene.js';
import { getStage } from './stage3d.js';
import * as audio from './audio.js';
import * as api from './api.js';
import { LOBBY_MS, PULL_MS, REVEAL_MS, ROUND_MS, lastMidnight, now, season, setServerTime, split } from './clock.js';
import { lang, regionName, setLang, store, t } from './i18n.js';
import { pop, wipeTo } from './fx.js';
import { tierFor } from './tiers.js';
import { CameraError, askCamera, closeCamera, preload } from './detector.js';
import { drawGate } from './gate.js';
import { cleanName, isBadName } from '../worker/names.js';
import { testing } from './testmode.js';
import { playRound } from './game.js';
import { Story, warmUp } from './story.js';

const $ = (id) => document.getElementById(id), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
const inApp = /Instagram|FBAN|FBAV|Line\/|MicroMessenger|Threads/i.test(navigator.userAgent);
let shareKey = '', screen = 'home', makeP = 0, country = null, region = '', last = null, gated = true, nick = '', playing = false, noCamera = false, seenYear = 0, sending = 0, story = null, clip = null, clipUrl = '', job = null;

const keep = { get: (k) => { try { return JSON.parse(store.get(K(k))); } catch { return null; } }, set: (k, v) => store.set(K(k), JSON.stringify(v)) }, K = (k) => (testing ? `test-${k}` : k);
const clockText = (ms) => { const p = split(ms); return `${p.m + p.h * 60}:${String(p.s).padStart(2, '0')}`; };
const show = (name) => wipeTo(() => { for (const s of ['home', 'game', 'result', 'story']) $(s).hidden = s !== name; screen = name; $('bar').hidden = name === 'game'; $('three').hidden = name === 'game'; $('three').style.opacity = ''; shownAt = performance.now(); diveAt = 0; document.body.classList.remove('entering'); scrollTo(0, 0); window.dispatchEvent(new Event('resize')); });

// ------------------------------------------------------------ words
function words() {
  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
  document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
  $('lang').textContent = t('lang'); $('lang').lang = lang === 'zh' ? 'en' : 'zh-Hant'; $('sound').textContent = t(audio.muted ? 'soundOff' : 'soundOn');
  $('nick').placeholder = $('lateNick').placeholder = t('namePh'); $('wish').placeholder = t('wishPh');
  countKey = ''; if (last) fillResult(); if (shareKey) $('shareMsg').textContent = t(shareKey); drawBoard();
}

// ------------------------------------------------------------ canvases that redraw while visible
function fit(c) { const d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
let wallKey = '';
function paintWall() { const k = `${innerWidth}x${Math.round(innerHeight / 120)}`; if (k === wallKey) return; wallKey = k; const c = $('wall'), d = Math.min(1.5, devicePixelRatio || 1); c.width = innerWidth * d; c.height = Math.max(innerHeight, 400) * d; const g = c.getContext('2d'); g.scale(d, d); wall(g, innerWidth, Math.max(innerHeight, 400)); }
addEventListener('resize', paintWall);
const inView = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
let born = performance.now(), poke = -1e9, nudge = -1e9, resAt = 0;

const stage = getStage(); useStage(stage);
const ptr = { x: 0, y: 0, sx: 0, sy: 0 }; let diveAt = 0, shownAt = 0;
addEventListener('pointermove', (e) => { ptr.x = (e.clientX / innerWidth) * 2 - 1; ptr.y = (e.clientY / innerHeight) * 2 - 1; });
addEventListener('deviceorientation', (e) => { if (e.gamma == null) return; ptr.x = Math.max(-1, Math.min(1, e.gamma / 25)); ptr.y = Math.max(-1, Math.min(1, (e.beta - 45) / 25)); });
function hero3d(ts) {
  const r = $('juggle').getBoundingClientRect(), k = 0.07, top = $('board').offsetTop, p = scrollY / (top / 2); ptr.sx += (ptr.x - ptr.sx) * k; ptr.sy += (ptr.y - ptr.sy) * k;
  const scroll = p < 1 ? p * 3 : 3 + Math.min(1, p - 1); // one wordless flight, then the board
  stage.home((ts - born) / 1000, ts / 1000, { W: innerWidth, H: innerHeight, rect: { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2, h: r.height, w: innerWidth > innerHeight * 1.4 && innerHeight < 480 ? r.width : innerWidth }, scroll, px: ptr.sx, py: ptr.sy, dive: diveAt ? Math.min(1, (ts - diveAt) / 420) : 0, poke: Math.min(1, Math.max(0, (ts - poke) / 700)), beat: 5.2, throne: bust, nudge: (ts - nudge) / 1000, slide: Math.max(0, scrollY - top) });
  document.body.classList.toggle('entering', ts - born < 1500 && !calm);
}
function hero(ts) {
  if (stage && !stage.lost) return hero3d(ts);
  const c = $('juggle'); if (!inView(c)) return; const [g, W, H] = fit(c), tt = (ts - born) / 1000, S = Math.min(H * 1.25, W * 1.02);
  const inn = calm ? 1 : Math.min(1, tt / 0.5), beat = calm ? 0 : Math.abs(Math.sin(tt * 6.2)) * 0.03, hit = Math.max(0, 1 - (ts - poke) / 400);
  splat(g, W / 2, H * 0.52, S * (1 - (1 - inn) ** 3) * (1 + beat + hit * 0.12), C.pink, 2, 0.5 + (calm ? 0 : Math.sin(tt * 0.5) * 0.05));
  g.save(); if (inn < 1) g.translate(0, -((1 - inn) ** 2) * H); demoHands(g, W, H, tt); g.restore();
}
function room(kind, ts, box) {
  if (!stage || stage.lost) return false; ptr.sx += (ptr.x - ptr.sx) * 0.07; ptr.sy += (ptr.y - ptr.sy) * 0.07; const r = box?.getBoundingClientRect();
  stage.room(kind, (ts - shownAt) / 1000, ts / 1000, { W: innerWidth, H: innerHeight, rect: r && { y: r.top + r.height / 2, h: r.height }, n: last?.count, p: makeP, px: ptr.sx, py: ptr.sy }); return true;
}
function resultNumber(ts) {
  const c = $('resCount'); if (!last) return; if (room('result', ts, c)) return; if (!inView(c)) return; const [g, W, H] = fit(c), k = Math.min(1, (ts - resAt) / 900), n = Math.round(last.count * (1 - (1 - k) ** 3)), col = tierOf().color === '#ffffff' ? C.yellow : tierOf().color;
  if (k < 1 && n !== resultNumber.n) { resultNumber.n = n; if (n % 3 === 0) audio.play('tick', false); }
  const slam = Math.max(0, 1 - Math.abs(ts - resAt - 950) / 160);
  splat(g, W / 2, H / 2, Math.min(W * 1.05, H * 1.75) * (0.75 + 0.25 * k + slam * 0.08), col === C.pink ? C.cyan : C.pink, 1, 0.3);
  lettering(g, String(n), W / 2, H * 0.5, H * 0.72, { fill: col === C.pink ? C.yellow : col, scale: 1 + slam * 0.25, rot: -0.03, max: W * 0.8 });
}
let gateAt = performance.now() / 1000;
const tick = (ts) => {
  requestAnimationFrame(tick);
  if (gated) { const [g, W, H] = fit($('shutter')); drawGate(g, W, H, ts / 1000 - gateAt); }
  if (screen === 'home' && !playing) rescue();
  if (screen === 'home') { if (!gated) hero(ts); countdown(); boardClock(); } else if (screen === 'result') { resultNumber(ts); rankClock(); } else if (screen === 'story') { rankClock(); if (!$('making').hidden) makingArt(ts); else room('ready', ts); }
  midnight();
  toast();
};

// ------------------------------------------------------------ countdown and doors
let countKey = '', soonSnooze = 0, lockSaid = 0, lockN = 0;
const liveOpen = () => { const { target } = season(); const left = target - now(); return left <= LOBBY_MS && left > 0; };
/** A live round this device started and lost sight of: a reload, a crash, a stray tap on Quit. */
const cutOff = () => { const c = keep.get('live'), { target } = season(); return c?.target === target && target - now() < ROUND_MS && target - now() > 4000 ? c : null; };
function countdown() {
  const { year, target } = season(), left = target - now(), p = split(left), years = Math.floor(p.d / 365.25), open = liveOpen(), tight = open && left < PULL_MS, key = `${p.d}:${p.h}:${p.m}:${p.s}:${open}:${lang}:${noCamera}`;
  if (key === countKey) return; countKey = key;
  const parts = years ? [[years, 'y'], [Math.floor(p.d - years * 365.25), 'd'], [p.h, 'h'], [p.m, 'm'], [p.s, 's']] : [...(p.d ? [[p.d, 'd']] : []), [p.h, 'h'], [p.m, 'm'], [p.s, 's']];
  const box = $('count');
  if (box.children.length !== parts.length || box.dataset.lang !== lang) { box.dataset.lang = lang; box.replaceChildren(...parts.map(([, u]) => { const d = el('div'); d.append(el('b'), el('small', '', t(u))); return d; })); }
  parts.forEach(([v, u], i) => { const b = box.children[i].firstChild, s = u === 'd' || u === 'y' ? String(v) : String(v).padStart(2, '0'); box.children[i].lastChild.textContent = t(u); if (b.textContent !== s) { b.textContent = s; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); } });
  const over = year !== 2027, back = open && cutOff(), cls = (id, big) => { $(id).className = big ? 'big' : 'link'; };
  box.classList.toggle('soon', open); $('untilLabel').hidden = !over;
  $('liveBtn').hidden = !open; $('liveBtn').textContent = t(back ? 'rejoin' : 'live');
  $('lockBtn').hidden = open; $('lockName').textContent = t('lockName', { y: `${year - 1}/${year % 10}` }); if (performance.now() > lockSaid) $('lockWhen').textContent = t(over ? 'lockWhen2' : 'lockWhen');
  $('kingBtn').hidden = !over; $('practiceBtn').hidden = tight; $('sprintBtn').hidden = tight || over; $('tapBtn').hidden = !noCamera || tight;
  $('practiceBtn').textContent = t(over ? 'train' : 'practice'); cls('practiceBtn', !open && !over);
  $('sub').textContent = back || open ? t(back ? 'sub_rejoin' : 'sub_live') : '';
}
let crownSeen = false;
function toast() {
  if (screen !== 'game' && screen !== 'result' && !crownSeen && !gated && iAmKing() && story?.kind !== 'king') { const s = `${t('rankKing')} ${t('makeKing')}`; if ($('toast').textContent !== s) $('toast').textContent = s; $('toast').hidden = false; return; } // crowned while looking elsewhere
  const open = liveOpen() && (screen === 'result' || screen === 'story') && now() > soonSnooze; if ($('toast').hidden === open) $('toast').hidden = !open; if (open) { const s = t('liveSoon', { t: clockText(season().target - now()) }); if ($('toast').textContent !== s) $('toast').textContent = s; } }

// ------------------------------------------------------------ leaderboard
// Three faces: a vacancy before midnight, "counting" for three minutes, then the king.
let boardMiss = 0; const boardWait = () => (boardState === 'ok' ? 60000 : Math.min(60000, 5000 * 2 ** boardMiss));
let board = null, boardState = 'off', bust = 'empty', bustKey = '', boardAt = 0;
const boardMode = () => { const m = lastMidnight(); return !m ? 'hire' : now() < m + REVEAL_MS ? 'count' : 'king'; };
const myEntry = () => { const e = keep.get('mine'); return e?.target === lastMidnight() ? e : null; };
async function loadBoard(r = region) {
  if (boardMode() !== 'king') return drawBoard();
  const target = lastMidnight(); region = r; boardState = 'loading'; boardAt = now(); drawBoard();
  try { const b = await api.getBoard(r, target); if (region !== r || target !== lastMidnight()) return; board = b; region = b.region; boardState = b.open ? 'ok' : 'off'; boardMiss = b.open ? 0 : boardMiss + 1; } catch { boardState = 'off'; boardMiss++; }
  if (boardState === 'ok') finalPlace(target);
  drawBoard(); if (screen === 'result') fillRank();
}
/** The place told right after the round was only the place so far. Below the 67 names shown, ask once more when the count is closed. */
async function finalPlace(target) {
  const mine = myEntry(); if (!mine || mine.final || (region === mine.region && board.rows.some((r) => r.id === mine.id))) return;
  try { const got = await api.getRank(mine.id, target); if (!got) return; keep.set('mine', { ...mine, rank: got.rank, final: true }); if (post?.id === mine.id) post.rank = got.rank; rankText = ''; drawBoard(); } catch { /* the place so far stays; the next refresh asks again */ }
}
/** Moves from one face to the next on time, and tries again when the board could not be reached. */
function boardClock() {
  const mode = boardMode(); if (mode !== bustKey) { bustKey = mode; board = null; boardState = 'off'; boardAt = 0; boardMiss = 0; if (mode === 'king') loadBoard(region); else drawBoard(); }
  if (mode === 'king' && boardState !== 'loading' && now() - boardAt > boardWait() && !document.hidden) loadBoard(region);
}
function drawBoard() {
  const mode = boardMode(), rows = mode === 'king' && board?.open ? board.rows : [], king = rows[0], empty = mode === 'king' && boardState === 'ok' && !king, waiting = mode === 'king' && !board;
  const [title, sub, foot] = mode === 'hire' ? ['hireTitle', 'hireSub', 'hireFoot'] : mode === 'count' ? ['countTitle', 'countSub', 'countFoot'] : ['kingTitle', empty ? 'nobodySub' : waiting ? (boardState === 'loading' ? 'boardLoading' : 'boardOff') : 'kingSub', 'kingFoot'];
  $('bTitle').textContent = t(empty ? 'nobody' : title); $('bSub').textContent = t(sub); $('bFoot').textContent = t(foot); bust = king ? 'king' : 'empty';
  $('bWho').replaceChildren(...(king ? [document.createTextNode(king.name), el('small', '', `67 × ${king.count}`)] : []));
  const mine = myEntry(), at = rows.findIndex((r) => r.id === mine?.id);
  $('rows').replaceChildren(...rows.slice(1).map((r, i) => { const li = el('li', r.id === mine?.id ? 'me' : ''); li.style.setProperty('--i', Math.min(i, 14)); li.append(el('span', 'no', i + 2), el('span', 'nm', region === 'ALL' ? `${r.name} · ${regionName(r.region)}` : r.name), el('span', 'ct', r.count)); return li; }));
  $('bMine').textContent = mode === 'king' && mine && at < 0 && board?.open ? t('mine', { region: regionName(mine.region), n: mine.rank, c: mine.count }) : '';
  const seen = board?.regions ?? [], list = [...new Set([country, region, ...seen.map((x) => x.region)].filter((x) => x && x !== 'ALL'))]; $('pick').hidden = mode !== 'king' || !board || list.length < 2;
  $('region').replaceChildren(...[...list, 'ALL'].map((c) => { const o = el('option', '', regionName(c)); o.value = c; o.selected = c === region; return o; }));
}

// ------------------------------------------------------------ playing
const tierOf = () => last.tier;
/** Returns what is wrong with a nickname, or '' and remembers it. */
function takeName(raw) { const n = cleanName(raw); if (!n) return t('err_name_empty'); if (isBadName(n)) return t('err_name_bad'); nick = n; keep.set('nick', n); return ''; }
async function go(kind, { mode = 'camera', target = season().target, demo = false } = {}) {
  if (playing) return; playing = true;
  const live = kind === 'live', gone = live && !demo && target - now() < 4000, resume = live && !demo && !gone ? cutOff() : null; if (resume?.mode === 'tap') mode = 'tap'; if (gone || demo) mode = 'watch'; // too late to play, never too late for the finale
  const camera = mode === 'camera' ? askCamera() : null; camera?.catch(() => {}); // asked for inside the tap itself
  try {
    audio.unlock(); warmUp();
    if (screen === 'home' && stage && !calm && mode !== 'watch') { diveAt = performance.now(); audio.play('whoosh', 0.45); await new Promise((r) => setTimeout(r, 300)); }
    $('camErr').hidden = true; if (screen !== 'game') await show('game');
    if (gone) await new Promise((r) => setTimeout(r, Math.max(0, target - now())));
    if (resume?.name) nick = resume.name; else if (live) nick = ''; $('nick').value = $('lateNick').value = keep.get('nick') ?? '';
    const res = await playRound({
      mode, live, target: mode === 'watch' ? 0 : target, camera, resume, playMs: kind === 'sprint' ? 10000 : ROUND_MS, name: nick, nick: () => nick, onName: takeName, nextLive: live ? 0 : target,
      onDraft: (raw) => { $('lateNick').value = raw; },
      onSwap: (r) => keep.set('live', { target, mode, name: nick, count: r.count, times: r.times }),
      onZero: (r) => { if (live && mode === 'camera') hold({ target, name: nick, count: r.count, times: r.times }); keep.set('live', null); },
    });
    if (res?.pulled) return void setTimeout(() => go('live', { mode }));
    if (!res || res.watched) { await show('home'); if (res) enterHome(); return; }
    last = { ...res, kind, target, tier: tierFor(res.count, res.seconds) }; fillResult(true);
    await show('result'); audio.play('hit', 0.6);
  } catch (e) {
    camera?.then((s) => s.getTracks().forEach((x) => x.stop()), () => {}); closeCamera($('cam'));
    console.error(e); const why = e instanceof CameraError ? e.kind : 'load';
    $('camMsg').textContent = `${t(`cam_${why}`)}${inApp ? ` ${t('inapp')}` : ''}`; $('camErr').hidden = false;
    $('camRetry').onclick = () => go(kind, { target }); $('camTap').onclick = () => go(kind, { target, mode: 'tap' }); noCamera = true; countKey = '';
  } finally { playing = false; }
}
/** Anyone still on the site at zero gets the finale, playing or not. */
function midnight() {
  const { target } = season();
  if (target - now() < 1200 && seenYear !== target) { seenYear = target; if (!playing && (screen === 'home' || (screen === 'game' && !$('camErr').hidden))) { if (gated) raise(); go('live', { target, mode: 'watch' }); } }
}

// The score posts itself. It waits in storage until it is through, so a dead spot or a reload does not lose it.
let post = null; // { target, name, count, times, state, error, rank, id, region }
const closing = (p) => now() > p.target + REVEAL_MS - 4000;
function hold(p, wait = Math.random() * 7000) { post = { ...p, state: 'wait', tries: 0 }; keep.set('pending', p); setTimeout(send, wait); } // spread out, so midnight is not one big stampede
/** A round that never reached its end here: the page was reloaded, or the phone fell asleep. The swaps still count. */
function rescue() {
  const at = lastMidnight(); if (!at || post?.target === at) return; const p = keep.get('pending'), l = keep.get('live');
  if (p?.target === at) { nick = p.name; hold(p, 300); } else if (l?.target === at && l.mode === 'camera' && l.count) { nick = l.name; keep.set('live', null); hold({ target: at, name: l.name, count: l.count, times: l.times }, 300); }
}
async function send() {
  const p = post; if (!p || p.state === 'done' || p.busy) return; clearTimeout(sending);
  if (closing(p)) { p.state = 'fail'; p.error = 'closed'; keep.set('pending', null); return fillRank(); }
  if (!p.name) { p.state = 'name'; return fillRank(); } // came in too late to be asked
  // Backs off, so a struggling server is not trampled.
  const fail = (error, retry) => { p.state = retry ? 'retry' : 'fail'; p.error = error; if (retry) sending = setTimeout(send, Math.min(closing({ target: p.target - 45000 }) ? 5000 : 20000, 2500 * 2 ** p.tries++) * (0.7 + Math.random() * 0.6)); else keep.set('pending', null); };
  p.busy = true; p.state = 'busy'; fillRank();
  try {
    const r = await api.postScore({ target: p.target, name: p.name, count: p.count, times: p.times });
    if (r.ok) { Object.assign(p, { state: 'done', id: r.id, name: r.name, region: r.region, rank: r.rank }); keep.set('pending', null); keep.set('live', null); keep.set('mine', { target: p.target, id: r.id, name: r.name, region: r.region, rank: r.rank, count: r.count }); if (screen === 'result') cheer(); if (boardMode() === 'king') loadBoard(r.region); }
    else if (r.error === 'name_bad' || r.error === 'name_empty') { p.name = ''; p.state = 'name'; $('nameMsg').textContent = t(`err_${r.error}`); }
    else fail(r.error, r.error === 'busy');
  } catch { fail('server', true); }
  p.busy = false; fillRank();
}
const cheer = () => { audio.play('egg'); for (let i = 0; i < 6; i++) setTimeout(() => pop(Math.random() * innerWidth, innerHeight * (0.3 + Math.random() * 0.5), 220), i * 70); };
const iAmKing = () => !!(board?.open && region === post?.region && last?.live && post?.state === 'done' && post.target === lastMidnight() && board.rows[0]?.id === post.id);
let crowned = false, rankText = '';
function rankClock() { // the wait, then the verdict, without touching anything
  if (post?.state === 'name' && closing(post)) send();
  if (post?.state !== 'done' || !last?.live) return;
  if (boardMode() === 'king' && boardState !== 'loading' && (!board?.open || region !== post.region) && now() - boardAt > boardWait()) loadBoard(post.region);
  else if (boardMode() !== 'king' || rankText === '') fillRank();
}
function fillRank() {
  const box = $('rank'); if (screen === 'home') countKey = ''; const on = !!last?.live && last.mode === 'camera' && !!post, p = post ?? {}; box.hidden = !on || p.state === 'name'; $('nameForm').hidden = !p.count || p.state !== 'name'; if (!$('nameForm').hidden) { const spot = screen === 'home' ? $('sub') : $('rank'); if (spot.previousElementSibling !== $('nameForm')) spot.before($('nameForm')); } $('rankRetry').hidden = !on || p.state !== 'retry'; if (!on) return;
  let a = '', b = ''; const king = board?.open && region === p.region ? board.rows[0] : null;
  if (p.state === 'done') {
    if (iAmKing()) { a = t('rankKing'); b = t('rankKingSub'); if (!crowned) { crowned = true; cheer(); audio.play('chord', 1); } }
    else { const at = king ? board.rows.findIndex((r) => r.id === p.id) : -1; const n = at >= 0 ? at + 1 : p.rank; a = n ? t('ranked', { region: regionName(p.region), n }) : t('posted'); b = king ? t('rankLost', { name: king.name, c: king.count }) : boardMode() === 'king' ? t('boardLoading') : t('rankWait', { t: clockText(p.target + REVEAL_MS - now()) }); }
  } else if (p.state === 'fail' || p.state === 'retry') a = t(`err_${p.error}`) ?? t('err_server'); else a = t('rankSending');
  $('makeBtn').textContent = t(iAmKing() ? 'makeKing' : 'make');
  const key = `${a}|${b}`; if (key === rankText) return; rankText = key; box.replaceChildren(document.createTextNode(a), ...(b ? [el('small', '', b)] : []));
}
$('rankRetry').onclick = send;
$('nameForm').onsubmit = (e) => { e.preventDefault(); const why = takeName($('lateNick').value); $('nameMsg').textContent = why; if (why || !post) return; $('lateNick').blur(); post.name = nick; keep.set('pending', { target: post.target, name: nick, count: post.count, times: post.times }); send(); };
function fillResult(fresh = false) {
  const [name, quote] = last.tier[lang], live = last.live; $('resYear').textContent = t(live ? 'newYear' : 'drillYear'); $('resTier').textContent = name; $('resTier').style.setProperty('--c', last.tier.color); $('resQuote').textContent = quote;
  if (fresh) { rankText = ''; crowned = false; $('resCount').setAttribute('aria-label', String(last.count)); $('nameMsg').textContent = ''; $('resTier').style.animation = 'none'; void $('resTier').offsetWidth; $('resTier').style.animation = ''; }
  $('wishForm').hidden = !live; $('drill').hidden = live && last.mode === 'camera'; $('drillMake').hidden = $('drillAgain').hidden = live; $('resNote').textContent = t(live ? 'tapNote' : 'resultPractice'); rankText = ''; fillRank();
}
$('drillAgain').onclick = $('moreBtn').onclick = () => { job?.abort(); $('clip').pause(); go(last.kind, { mode: last.mode }); };

// ------------------------------------------------------------ story
let madeAt = 0;
function makingArt(ts) { if (ts - madeAt < 45) return; madeAt = ts; if (room('making', ts, $('makeArt'))) return; const [g, W, H] = fit($('makeArt')), k = ts / 1000, p = makeP; splat(g, W / 2, H / 2, H * 1.05, C.cyan, 0, calm ? 0 : k * 0.3); aura(g, W / 2, H / 2, H * 0.5, Math.max(0.1, p), k); digit(g, '6', W / 2 + (calm ? 0 : Math.sin(k * 50) * p * 4), H / 2, H * 0.55 * (1 + p * 0.15), { rot: calm ? 0 : Math.sin(k * 5) * 0.2 }); }
$('wishForm').onsubmit = (e) => { e.preventDefault(); $('wish').blur(); makeStory(); };
async function makeStory() {
  if (playing) return;
  story?.dispose(); job?.abort(); const me = (job = new AbortController()); makeP = 0; $('makeBar').style.width = '0'; clip = null; audio.stopBeat();
  $('making').hidden = false; $('ready').hidden = true; await show('story');
  const lines = t('making'); let i = 0; $('makeText').textContent = lines[0]; const id = setInterval(() => { $('makeText').textContent = lines[++i % lines.length]; }, 1800);
  const [name, quote] = last.tier[lang], kind = !last.live ? 'practice' : iAmKing() ? 'king' : 'live';
  $('redoBtn').textContent = t(last.live ? 'makeAgain' : 'storyAgain'); $('redoBtn').hidden = !last.live; $('moreBtn').hidden = last.live;
  story = new Story({ kind, lang, nick: last.mode === 'camera' ? nick : '', frames: last.frames, count: last.count, tier: { name, color: last.tier.color }, quote, wish: last.live ? $('wish').value.trim() : '', site: __ARTIFACT__ ? 'ULTIMATE 2026/7' : location.host });
  let still = null;
  try { await story.prepare(); clip = await story.export((p) => { makeP = p; $('makeBar').style.width = `${p * 100}%`; }, me.signal); }
  catch (e) { if (me.signal.aborted) return clearInterval(id); console.warn(e); still = await story.poster(); }
  clearInterval(id); if (me.signal.aborted) return;
  URL.revokeObjectURL(clipUrl); clipUrl = URL.createObjectURL(clip ?? still);
  $('clip').hidden = !clip; $('still').hidden = !!clip; $('saveBtn').hidden = !clip;
  if (clip) { $('clip').src = clipUrl; $('clip').muted = audio.muted; $('clip').play().catch(() => { $('clip').muted = true; $('clip').play().catch(() => {}); }); } else { $('still').src = clipUrl; clip = still; }
  const can = canShare(); $('shareBtn').hidden = !can; $('igBtn').hidden = !mobile; $('saveBtn').classList.toggle('hot', !can);
  shareKey = still ? 'noVideo' : can ? 'shareHint' : 'shareNo'; $('shareMsg').textContent = t(shareKey);
  $('making').hidden = true; $('ready').hidden = false; audio.play('egg'); pop(innerWidth / 2, innerHeight / 2, 700);
}
const fileOf = (b) => new File([b], `ultimate-2026-7.${{ 'video/mp4': 'mp4', 'video/webm': 'webm' }[b.type] ?? 'jpg'}`, { type: b.type });
const canShare = () => { try { return !!navigator.canShare?.({ files: [fileOf(clip)] }); } catch { return false; } };
$('shareBtn').onclick = async () => { try { await navigator.share({ files: [fileOf(clip)] }); } catch (e) { if (e.name !== 'AbortError') { shareKey = 'shareErr'; $('shareMsg').textContent = t(shareKey); } } };
async function save(blob) {
  const f = fileOf(blob);
  if (__ARTIFACT__) { const d = await window.claude?.use('downloads'); try { await d?.save({ filename: f.name, data: f }); } catch { /* declined */ } return; }
  const u = URL.createObjectURL(f), a = el('a'); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}
$('saveBtn').onclick = () => save(clip);
$('imgBtn').onclick = async () => save(await story.poster());
$('drillMake').onclick = () => makeStory();
$('redoBtn').onclick = () => { $('clip').pause(); show('result'); };
const enterHome = () => { born = performance.now() + 500; countKey = ''; bustKey = ''; };
const home = () => { if (playing) return; job?.abort(); $('clip').pause(); enterHome(); return show('home'); };
$('againBtn').onclick = $('resHome').onclick = $('camHome').onclick = home;
$('camCopy').onclick = async () => { try { await navigator.clipboard.writeText(location.href); $('camCopy').textContent = t('copied'); } catch { /* no clipboard */ } };
$('toast').onclick = () => { if (playing) return; job?.abort(); $('clip').pause(); if (iAmKing()) { crownSeen = true; fillResult(); show('result'); } else go('live', { mode: last?.mode === 'tap' ? 'tap' : 'camera' }); };

// ------------------------------------------------------------ wiring
$('liveBtn').onclick = () => go('live'); $('practiceBtn').onclick = () => go('practice'); $('sprintBtn').onclick = () => go('sprint'); $('tapBtn').onclick = () => go('practice', { mode: 'tap' });
$('lockBtn').onclick = () => { // still shut: it rattles and says so
  const says = t(season().year === 2027 ? 'lockSays' : 'lockSays2'), b = $('lockBtn'); lockSaid = performance.now() + 2600; $('lockWhen').textContent = says[lockN++ % says.length]; b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); audio.play('hit', 0.25); setTimeout(() => { countKey = ''; }, 2700);
};
$('kingBtn').onclick = () => $('board').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
$('bSub').onclick = () => { if (boardMode() === 'king' && !board) loadBoard(region); };
$('lang').onclick = () => { setLang(lang === 'zh' ? 'en' : 'zh'); words(); };
const setSound = (on) => { audio.unlock(); audio.setMuted(!on); store.set('muted', on ? '' : '1'); $('sound').textContent = t(on ? 'soundOn' : 'soundOff'); };
function raise(loud) { // roll the shutter up and fly in
  if (!gated || $('gate').classList.contains('up')) return; if (loud != null) { setSound(loud); setTimeout(() => { audio.play('whoosh', 0.9); audio.play('chord', 0.5); }, 60); }
  gated = false; born = performance.now() + 250; document.body.classList.remove('gated'); $('gate').classList.add('up'); setTimeout(() => { $('gate').hidden = true; }, calm ? 0 : 1050);
}
$('enter').onclick = () => raise(true); $('quiet').onclick = () => raise(false);
$('sound').onclick = () => { audio.unlock(); audio.setMuted(!audio.muted); store.set('muted', audio.muted ? '1' : ''); $('sound').textContent = t(audio.muted ? 'soundOff' : 'soundOn'); audio.play('spray'); };
$('region').onchange = (e) => loadBoard(e.target.value);
let popN = 0;
addEventListener('pointerup', () => { if (!gated) audio.unlock(); }); // phones accept the end of a touch, not its start
addEventListener('pointerdown', (e) => { if (screen === 'game' || gated) return; audio.unlock(); pop(e.clientX, e.clientY, 110); audio.play('swap', popN++ % 2, popN % 40); if (e.target.id === 'juggle') { poke = performance.now(); audio.play('spray'); } else if (scrollY > $('board').offsetTop * 0.7 && !e.target.closest('button,select,#test')) nudge = performance.now(); });
if (store.get('muted')) audio.setMuted(true);

let syncedAt = 0;
async function sync() { const a = Date.now(); if (a - syncedAt < 5 * 60000) return; syncedAt = a; try { const r = await api.getTime(); setServerTime(r.now, a, Date.now()); country = r.country; countKey = ''; if (!region) region = country; } catch { /* device clock is fine */ } }
document.body.classList.add('gated'); paintWall(); words(); requestAnimationFrame(tick);
setInterval(() => { if (!document.hidden) sync(); }, 15 * 60000);
sync().then(() => { rescue(); }); // a score that was still on its way
if (testing) import('./testpanel.js').then((m) => m.open({ reset: () => { clearTimeout(sending); post = null; last = null; board = null; bustKey = ''; countKey = ''; nick = ''; seenYear = 0; crownSeen = false; }, finale: () => go('live', { demo: true }), playing: () => playing, screen: () => screen, home, redraw: () => { countKey = ''; bustKey = ''; board = null; boardAt = 0; rankText = ''; } }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
Promise.all([document.fonts.load("40px 'Titan One'"), document.fonts.load("900 40px 'Chiron GoRound TC'", '新')]);
(window.requestIdleCallback ?? ((f) => setTimeout(f, 1500)))(() => preload().catch(() => {}));
