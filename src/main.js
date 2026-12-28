import { C, digit, glove, lettering, splat, wall } from './art.js';
import { aura, calm, demoHands, useStage } from './scene.js';
import { getStage } from './stage3d.js';
import * as audio from './audio.js';
import * as api from './api.js';
import { LOBBY_MS, ROUND_MS, now, season, setServerTime, split } from './clock.js';
import { lang, regionName, setLang, store, t } from './i18n.js';
import { pop, wipeTo } from './fx.js';
import { tierFor } from './tiers.js';
import { CameraError, preload } from './detector.js';
import { playRound } from './game.js';
import { Story } from './story.js';

const $ = (id) => document.getElementById(id), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
const inApp = /Instagram|FBAN|FBAV|Line\/|MicroMessenger|Threads/i.test(navigator.userAgent);
let screen = 'home', country = null, region = '', last = null, myRow = null, story = null, clip = null, clipUrl = '', job = null;

const show = (name) => wipeTo(() => { for (const s of ['home', 'game', 'result', 'story']) $(s).hidden = s !== name; screen = name; $('bar').hidden = name === 'game'; $('three').hidden = name !== 'home'; diveAt = 0; document.body.classList.remove('entering'); scrollTo(0, 0); window.dispatchEvent(new Event('resize')); });

// ------------------------------------------------------------ words
function words() {
  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
  document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
  $('lang').textContent = t('lang'); $('lang').lang = lang === 'zh' ? 'en' : 'zh-Hant'; $('sound').textContent = t(audio.muted ? 'soundOff' : 'soundOn');
  $('nick').placeholder = t('namePh'); $('wish').placeholder = t('wishPh');
  $('how').replaceChildren(...t('how').map((s, i) => { const li = el('li'), c = el('canvas'); c.dataset.i = i; li.append(c, el('span', '', s)); return li; }));
  countKey = ''; if (last) fillResult(); drawBoard();
}

// ------------------------------------------------------------ canvases that redraw while visible
function fit(c) { const d = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
let wallKey = '';
function paintWall() { const k = `${innerWidth}x${Math.round(innerHeight / 120)}`; if (k === wallKey) return; wallKey = k; const c = $('wall'), d = Math.min(1.5, devicePixelRatio || 1); c.width = innerWidth * d; c.height = Math.max(innerHeight, 400) * d; const g = c.getContext('2d'); g.scale(d, d); wall(g, innerWidth, Math.max(innerHeight, 400)); }
addEventListener('resize', paintWall);
const inView = (e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
let born = performance.now(), poke = -1e9, resAt = 0;

const stage = getStage(); useStage(stage);
const ptr = { x: 0, y: 0, sx: 0, sy: 0 }; let diveAt = 0;
addEventListener('pointermove', (e) => { ptr.x = (e.clientX / innerWidth) * 2 - 1; ptr.y = (e.clientY / innerHeight) * 2 - 1; });
addEventListener('deviceorientation', (e) => { if (e.gamma == null) return; ptr.x = Math.max(-1, Math.min(1, e.gamma / 25)); ptr.y = Math.max(-1, Math.min(1, (e.beta - 45) / 25)); });
function hero3d(ts) {
  const r = $('juggle').getBoundingClientRect(), k = 0.07, sc = scrollY / innerHeight; ptr.sx += (ptr.x - ptr.sx) * k; ptr.sy += (ptr.y - ptr.sy) * k;
  stage.home((ts - born) / 1000, ts / 1000, { W: innerWidth, H: innerHeight, rect: { y: r.top + scrollY + r.height / 2, h: r.height }, scroll: sc, px: ptr.sx, py: ptr.sy, dive: diveAt ? Math.min(1, (ts - diveAt) / 420) : 0, poke: Math.min(1, Math.max(0, (ts - poke) / 700)), beat: 6.2 });
  stage.canvas.style.opacity = 1 - Math.min(0.62, Math.max(0, sc - 0.35));
  document.body.classList.toggle('entering', ts - born < 1500 && !calm);
}
function hero(ts) {
  if (stage && !stage.lost) return hero3d(ts);
  const c = $('juggle'); if (!inView(c)) return; const [g, W, H] = fit(c), tt = (ts - born) / 1000, S = Math.min(H * 1.25, W * 1.02);
  const inn = calm ? 1 : Math.min(1, tt / 0.5), beat = calm ? 0 : Math.abs(Math.sin(tt * 6.2)) * 0.03, hit = Math.max(0, 1 - (ts - poke) / 400);
  splat(g, W / 2, H * 0.52, S * (1 - (1 - inn) ** 3) * (1 + beat + hit * 0.12), C.pink, 2, 0.5 + (calm ? 0 : Math.sin(tt * 0.5) * 0.05));
  g.save(); if (inn < 1) g.translate(0, -((1 - inn) ** 2) * H); demoHands(g, W, H, tt); g.restore();
}
function how(ts) {
  for (const c of $('how').querySelectorAll('canvas')) {
    if (!inView(c)) continue; const [g, W, H] = fit(c), i = +c.dataset.i, k = ts / 1000, a = calm ? 0.4 : Math.sin(k * 6);
    if (i === 0) { glove(g, W / 2 - 54, H * 0.55, 96); glove(g, W / 2 + 54, H * 0.55, 96, true); }
    if (i === 1) { glove(g, W / 2 - 54, H * 0.55 + a * 34, 96); glove(g, W / 2 + 54, H * 0.55 - a * 34, 96, true); }
    if (i === 2) { const p = calm ? 0.55 : (k * 0.55) % 1, hit = 0.42; const six = p < hit ? W * 0.3 - Math.sin((p / hit) * 3.1) * 20 : W * 0.46; const q = Math.max(0, (p - hit) / (1 - hit)); if (p < hit) aura(g, six, H * 0.55, 96, p / hit, k); digit(g, '7', W * 0.66 + q * W * 0.5, H * 0.52 - q * H * 0.9, 90, { rot: q * 9 }); digit(g, '6', six, H * 0.52, 100, { rot: p >= hit && p < hit + 0.1 ? 0.3 : -0.08 }); }
  }
}
function resultNumber(ts) {
  const c = $('resCount'); if (!last || !inView(c)) return; const [g, W, H] = fit(c), k = Math.min(1, (ts - resAt) / 900), n = Math.round(last.count * (1 - (1 - k) ** 3)), col = tierOf().color === '#ffffff' ? C.yellow : tierOf().color;
  if (k < 1 && n !== resultNumber.n) { resultNumber.n = n; if (n % 3 === 0) audio.play('tick', false); }
  const slam = Math.max(0, 1 - Math.abs(ts - resAt - 950) / 160);
  splat(g, W / 2, H / 2, Math.min(W * 1.05, H * 1.75) * (0.75 + 0.25 * k + slam * 0.08), col === C.pink ? C.cyan : C.pink, 1, 0.3);
  lettering(g, String(n), W / 2, H * 0.5, H * 0.72, { fill: col === C.pink ? C.yellow : col, scale: 1 + slam * 0.25, rot: -0.03, max: W * 0.8 });
}
const tick = (ts) => {
  if (screen === 'home') { hero(ts); how(ts); countdown(); } else if (screen === 'result') resultNumber(ts); else if (screen === 'story' && !$('making').hidden) makingArt(ts);
  toast(); requestAnimationFrame(tick);
};

// ------------------------------------------------------------ countdown and doors
let countKey = '', soonSnooze = 0;
const liveOpen = () => { const { target } = season(); const left = target - now(); return left <= LOBBY_MS && left > 4000; };
function countdown() {
  const { year, target } = season(), left = target - now(), p = split(left), years = Math.floor(p.d / 365.25), key = `${p.d}:${p.h}:${p.m}:${p.s}:${liveOpen()}:${lang}`;
  if (key === countKey) return; countKey = key;
  const parts = years ? [[years, 'y'], [Math.floor(p.d - years * 365.25), 'd'], [p.h, 'h'], [p.m, 'm'], [p.s, 's']] : [...(p.d ? [[p.d, 'd']] : []), [p.h, 'h'], [p.m, 'm'], [p.s, 's']];
  const box = $('count');
  if (box.children.length !== parts.length || box.dataset.lang !== lang) { box.dataset.lang = lang; box.replaceChildren(...parts.map(([, u]) => { const d = el('div'); d.append(el('b'), el('small', '', t(u))); return d; })); }
  parts.forEach(([v, u], i) => { const b = box.children[i].firstChild, s = u === 'd' || u === 'y' ? String(v) : String(v).padStart(2, '0'); box.children[i].lastChild.textContent = t(u); if (b.textContent !== s) { b.textContent = s; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); } });
  const open = liveOpen(); box.classList.toggle('soon', open);
  $('liveBtn').hidden = !open; $('liveBtn').textContent = t('live');
  const tight = open && left < ROUND_MS + 95000; $('practiceBtn').hidden = $('sprintBtn').hidden = tight;
  $('sub').textContent = t(open ? 'sub_live' : year === 2027 ? 'sub_wait' : 'sub_after');
}
function toast() { const open = liveOpen() && (screen === 'result' || screen === 'story') && now() > soonSnooze; if ($('toast').hidden === open) $('toast').hidden = !open; if (open) { const p = split(season().target - now()), s = t('liveSoon', { t: `${p.m}:${String(p.s).padStart(2, '0')}` }); if ($('toast').textContent !== s) $('toast').textContent = s; } }

// ------------------------------------------------------------ leaderboard
let board = null, boardState = 'loading';
async function loadBoard(r = region) {
  region = r; boardState = 'loading'; drawBoard();
  try { const b = await api.getBoard(r); if (region !== r) return; board = b; region = b.region; boardState = 'ok'; } catch { boardState = 'off'; }
  drawBoard();
}
function drawBoard() {
  const list = [...new Set([country, region, ...(board?.regions ?? []).map((x) => x.region)].filter((x) => x && x !== 'ALL'))], num = Object.fromEntries((board?.regions ?? []).map((x) => [x.region, x.players]));
  $('region').replaceChildren(...['ALL', ...list].map((c) => { const o = el('option', '', regionName(c) + (num[c] ? ` (${t('players', { n: num[c] })})` : '')); o.value = c; o.selected = c === region; return o; }));
  $('region').parentElement.hidden = boardState === 'off';
  const rows = boardState === 'ok' ? board.rows : [];
  $('rows').replaceChildren(...rows.map((r, i) => { const li = el('li', r.id === myRow ? 'me' : ''); li.style.setProperty('--i', Math.min(i, 14)); li.append(el('span', 'no', i + 1), el('span', 'nm', region === 'ALL' ? `${r.name} · ${regionName(r.region)}` : r.name), el('span', 'ct', r.count)); return li; }));
  $('boardMsg').textContent = boardState === 'loading' ? t('boardLoading') : boardState === 'off' ? t('boardOff') : rows.length ? '' : t('boardEmpty');
}

// ------------------------------------------------------------ playing
const tierOf = () => last.tier;
async function go(kind) {
  audio.unlock(); if (screen === 'home' && stage && !calm) { diveAt = performance.now(); audio.play('whoosh', 0.45); await new Promise((r) => setTimeout(r, 300)); } await show('game'); $('camErr').hidden = true;
  const live = kind === 'live', { target } = season(); let round = null, stop = false;
  if (live) (async () => { while (!round && !stop && now() < target - 3500) { try { const r = await api.startRound(target); if (r.ok) round = r.round; } catch { /* retry */ } if (!round) await new Promise((r) => setTimeout(r, 3000 + Math.random() * 3000)); } })();
  try {
    const res = await playRound({ live, target, playMs: kind === 'sprint' ? 10000 : ROUND_MS });
    stop = true;
    if (!res) return show('home');
    window.__last = { c: res.count, n: res.frames.length, times: res.times.length }; last = { ...res, round, tier: tierFor(res.count, res.seconds) }; myRow = null; fillResult(true);
    await show('result'); resAt = performance.now(); audio.play('hit', 0.6);
  } catch (e) {
    stop = true; console.error(e); const kindOf = e instanceof CameraError ? e.kind : 'load';
    $('camMsg').textContent = `${t(`cam_${kindOf}`)}${inApp ? ` ${t('inapp')}` : ''}`; $('camErr').hidden = false; $('camRetry').onclick = () => go(kind);
  }
}
function fillResult(fresh = false) {
  const [name, quote] = last.tier[lang]; $('resTier').textContent = name; $('resTier').style.setProperty('--c', last.tier.color); $('resQuote').textContent = quote;
  if (fresh) { $('nameForm').hidden = !last.live; $('nameMsg').textContent = ''; $('nick').value = store.get('nick') ?? ''; $('nick').disabled = $('nameGo').disabled = false; $('resTier').style.animation = 'none'; void $('resTier').offsetWidth; $('resTier').style.animation = ''; }
  $('resNote').textContent = last.live ? '' : t('resultPractice');
}
$('nameForm').onsubmit = async (e) => {
  e.preventDefault(); const name = $('nick').value.trim(), msg = $('nameMsg'); if (!name) { msg.textContent = t('err_name_empty'); return; }
  if (!last.round) { msg.textContent = t('err_round'); return; }
  $('nameGo').disabled = true; msg.textContent = t('sending');
  try {
    const r = await api.postScore({ round: last.round, name, count: last.count, times: last.times });
    if (r.ok) { store.set('nick', name); myRow = r.id; $('nick').value = r.name; $('nick').disabled = true; msg.textContent = t('ranked', { region: regionName(r.region), n: r.rank, w: r.worldRank }); audio.play('egg'); const b = $('nameGo').getBoundingClientRect(); for (let i = 0; i < 6; i++) setTimeout(() => pop(Math.random() * innerWidth, b.top - Math.random() * 300, 220), i * 70); loadBoard(r.region); return; }
    msg.textContent = t(`err_${r.error}`) ?? t('err_net');
  } catch { msg.textContent = t('err_net'); }
  $('nameGo').disabled = false;
};

// ------------------------------------------------------------ story
let makeP = 0;
function makingArt(ts) { const [g, W, H] = fit($('makeArt')), k = ts / 1000, p = makeP; splat(g, W / 2, H / 2, H * 1.05, C.cyan, 0, calm ? 0 : k * 0.3); aura(g, W / 2, H / 2, H * 0.5, Math.max(0.1, p), k); digit(g, '6', W / 2 + (calm ? 0 : Math.sin(k * 50) * p * 4), H / 2, H * 0.55 * (1 + p * 0.15), { rot: calm ? 0 : Math.sin(k * 5) * 0.2 }); }
$('wishForm').onsubmit = (e) => { e.preventDefault(); $('wish').blur(); makeStory(); };
async function makeStory() {
  job?.abort(); const me = (job = new AbortController()); makeP = 0; $('makeBar').style.width = '0'; clip = null; audio.stopBeat();
  $('making').hidden = false; $('ready').hidden = true; await show('story');
  const lines = t('making'); let i = 0; $('makeText').textContent = lines[0]; const id = setInterval(() => { $('makeText').textContent = lines[++i % lines.length]; }, 1800);
  const [name, quote] = last.tier[lang];
  story = new Story({ frames: last.frames, count: last.count, tier: { name, color: last.tier.color }, quote, wish: $('wish').value.trim(), site: __ARTIFACT__ ? 'ULTIMATE 2026/7' : location.host });
  let still = null;
  try { await story.prepare(); clip = await story.export((p) => { makeP = p; $('makeBar').style.width = `${p * 100}%`; }, me.signal); }
  catch (e) { if (me.signal.aborted) return clearInterval(id); console.warn(e); still = await story.poster(); }
  clearInterval(id); if (me.signal.aborted) return;
  URL.revokeObjectURL(clipUrl); clipUrl = URL.createObjectURL(clip ?? still);
  $('clip').hidden = !clip; $('still').hidden = !!clip; $('saveBtn').hidden = !clip;
  if (clip) { $('clip').src = clipUrl; $('clip').muted = audio.muted; $('clip').play().catch(() => { $('clip').muted = true; $('clip').play().catch(() => {}); }); } else { $('still').src = clipUrl; clip = still; }
  const can = canShare(); $('shareBtn').hidden = !can; $('igBtn').hidden = !mobile; $('saveBtn').classList.toggle('hot', !can);
  $('shareMsg').textContent = still ? t('noVideo') : can ? t('shareHint') : t('shareNo');
  $('making').hidden = true; $('ready').hidden = false; audio.play('egg'); pop(innerWidth / 2, innerHeight / 2, 700);
}
const fileOf = (b) => new File([b], `ultimate-2026-7.${{ 'video/mp4': 'mp4', 'video/webm': 'webm' }[b.type] ?? 'jpg'}`, { type: b.type });
const canShare = () => { try { return !!navigator.canShare?.({ files: [fileOf(clip)] }); } catch { return false; } };
$('shareBtn').onclick = async () => { try { await navigator.share({ files: [fileOf(clip)] }); } catch (e) { if (e.name !== 'AbortError') $('shareMsg').textContent = t('shareErr'); } };
async function save(blob) {
  const f = fileOf(blob);
  if (__ARTIFACT__) { const d = await window.claude?.use('downloads'); try { await d?.save({ filename: f.name, data: f }); } catch { /* declined */ } return; }
  const u = URL.createObjectURL(f), a = el('a'); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}
$('saveBtn').onclick = () => save(clip);
$('imgBtn').onclick = async () => save(await story.poster());
$('redoBtn').onclick = () => { $('clip').pause(); show('result'); };
const home = () => { job?.abort(); $('clip').pause(); born = performance.now() + 500; loadBoard(region); return show('home'); };
$('againBtn').onclick = $('resHome').onclick = $('camHome').onclick = home;
$('camCopy').onclick = async () => { try { await navigator.clipboard.writeText(location.href); $('camCopy').textContent = t('copied'); } catch { /* no clipboard */ } };
$('toast').onclick = () => { job?.abort(); $('clip').pause(); go('live'); };

// ------------------------------------------------------------ wiring
$('liveBtn').onclick = () => go('live'); $('practiceBtn').onclick = () => go('practice'); $('sprintBtn').onclick = () => go('sprint');
$('lang').onclick = () => { setLang(lang === 'zh' ? 'en' : 'zh'); words(); };
$('sound').onclick = () => { audio.unlock(); audio.setMuted(!audio.muted); store.set('muted', audio.muted ? '1' : ''); $('sound').textContent = t(audio.muted ? 'soundOff' : 'soundOn'); audio.play('spray'); };
$('region').onchange = (e) => loadBoard(e.target.value);
let popN = 0;
addEventListener('pointerdown', (e) => { if (screen === 'game') return; audio.unlock(); pop(e.clientX, e.clientY, 110); audio.play('swap', popN++ % 2, popN % 40); if (e.target.id === 'juggle') { poke = performance.now(); audio.play('spray'); } });
if (store.get('muted')) audio.setMuted(true);

async function sync() { const a = Date.now(); try { const r = await api.getTime(); setServerTime(r.now, a, Date.now()); country = r.country; countKey = ''; } catch { /* device clock is fine */ } }
paintWall(); words(); requestAnimationFrame(tick);
sync().then(() => loadBoard('')); setInterval(sync, 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
Promise.all([document.fonts.load("40px 'Titan One'"), document.fonts.load("40px 'LXGW Marker Gothic'", '新')]);
(window.requestIdleCallback ?? ((f) => setTimeout(f, 1500)))(() => preload().catch(() => {}));
