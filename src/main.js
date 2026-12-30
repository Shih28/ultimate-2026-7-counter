import * as audio from './audio.js';
import * as api from './api.js';
import { calm } from './scene.js';
import { ROUND_MS, lastMidnight, now, season, setServerTime } from './clock.js';
import { lang, setLang, store, t } from './i18n.js';
import { pop } from './fx.js';
import { tierFor } from './tiers.js';
import { CameraError, askCamera, closeCamera, preload } from './detector.js';
import { drawGate } from './gate.js';
import { testing } from './testmode.js';
import { playRound } from './game.js';
import { warmUp } from './story.js';
import { $, keep, S } from './state.js';
import { copyAddress, inApp, outsideWords } from './outside.js';
import { dropRound, getRound, putRound } from './vault.js';
import { show, fit, paintWall, stage, hero, room, resultNumber } from './view.js';
import { cutOff, countdown, toast, roundWaits } from './home.js';
import { boardMode, loadBoard, boardClock, drawBoard, placeClock } from './board.js';
import { takeName, hold, rescue, rankClock, fillResult } from './post.js';
import { makeStory, makingArt } from './share.js';

// ------------------------------------------------------------ words
function words() {
  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en';
  document.querySelectorAll('[data-t]').forEach((e) => {
    e.textContent = t(e.dataset.t);
  });
  $('lang').textContent = t('lang');
  $('lang').lang = lang === 'zh' ? 'en' : 'zh-Hant';
  $('sound').textContent = t(audio.muted ? 'soundOff' : 'soundOn');
  $('nick').placeholder = $('lateNick').placeholder = t('namePh');
  $('wish').placeholder = t('wishPh');
  outsideWords();
  S.countKey = '';
  if (S.last) fillResult();
  if (S.shareKey) $('shareMsg').textContent = t(S.shareKey);
  drawBoard();
}
let gateAt = performance.now() / 1000;
const tick = (ts) => {
  requestAnimationFrame(tick);
  if (S.gated) {
    const [g, W, H] = fit($('shutter'));
    drawGate(g, W, H, ts / 1000 - gateAt);
  }
  if (S.screen === 'home' && !S.playing) rescue();
  if (S.screen === 'home') {
    if (!S.gated) hero(ts);
    countdown();
    boardClock();
  } else if (S.screen === 'result') {
    resultNumber(ts);
    rankClock();
  } else if (S.screen === 'story') {
    rankClock();
    if (!$('making').hidden) makingArt(ts);
    else room('ready', ts);
  }
  if (S.screen !== 'game') placeClock();
  midnight();
  toast();
};
async function go(kind, { mode = 'camera', target = season().target, demo = false } = {}) {
  if (S.playing) return;
  S.playing = true;
  const live = kind === 'live',
    gone = live && !demo && target - now() < 4000,
    resume = live && !demo && !gone ? cutOff() : null;
  if (resume?.mode === 'tap') mode = 'tap';
  if (gone || demo) mode = 'watch'; // too late to play, never too late for the finale
  const camera = mode === 'camera' ? askCamera() : null;
  camera?.catch(() => {}); // asked for inside the tap itself
  try {
    audio.unlock();
    warmUp();
    if (S.screen === 'home' && stage && !calm && mode !== 'watch') {
      S.diveAt = performance.now();
      audio.play('whoosh', 0.45);
      await new Promise((r) => setTimeout(r, 300));
    }
    $('camErr').hidden = true;
    if (S.screen !== 'game') await show('game');
    if (gone) await new Promise((r) => setTimeout(r, Math.max(0, target - now())));
    if (resume?.name) S.nick = resume.name;
    else if (live) S.nick = '';
    $('nick').value = $('lateNick').value = keep.get('nick') ?? '';
    const res = await playRound({
      mode,
      live,
      target: mode === 'watch' ? 0 : target,
      camera,
      resume,
      playMs: kind === 'sprint' ? 10000 : ROUND_MS,
      name: S.nick,
      nick: () => S.nick,
      onName: takeName,
      nextLive: live ? 0 : target,
      onDraft: (raw) => {
        $('lateNick').value = raw;
      },
      onSwap: (r) => keep.set('live', { target, mode, name: S.nick, count: r.count, times: r.times }),
      onZero: (r) => {
        if (live && mode === 'camera') hold({ target, name: S.nick, count: r.count, times: r.times });
        keep.set('live', null);
      },
    });
    if (res?.pulled) return void setTimeout(() => go('live', { mode }));
    if (!res || res.watched) {
      await show('home');
      if (res) enterHome();
      return;
    }
    S.last = { ...res, kind, target, tier: tierFor(res.count, res.seconds) };
    if (live && mode === 'camera') keepRound();
    fillResult(true);
    await show('result');
    audio.play('hit', 0.6);
  } catch (e) {
    camera?.then(
      (s) => s.getTracks().forEach((x) => x.stop()),
      () => {},
    );
    closeCamera($('cam'));
    console.error(e);
    const why = e instanceof CameraError ? e.kind : 'load';
    $('camMsg').textContent = `${t(`cam_${why}`)}${inApp ? ` ${t('inapp')}` : ''}`;
    $('camErr').hidden = false;
    $('camRetry').onclick = () => go(kind, { target });
    $('camTap').onclick = () => go(kind, { target, mode: 'tap' });
    S.noCamera = true;
    S.countKey = '';
  } finally {
    S.playing = false;
  }
}
/** Stores the round, so the page can be closed while the ranking is worked out. */
function keepRound() {
  S.kept = S.storyMade = false;
  $('wish').value = '';
  putRound({ last: S.last, nick: S.nick }).then(
    () => {
      S.kept = true;
      fillResult();
    },
    (e) => console.warn(e),
  );
}
/** Brings a stored round back after the page was closed. */
async function restoreRound() {
  const kept = await getRound().catch(() => null);
  if (!kept || S.last || S.playing) return;
  if (kept.last.target !== lastMidnight() || now() - kept.last.target > 7 * 86400000) {
    if (now() > kept.last.target) dropRound(); // an old party
    return;
  }
  rescue(); // a score that never got through goes first
  const mine = keep.get('mine'),
    { target, count, times } = kept.last;
  S.last = kept.last;
  S.kept = true;
  S.nick = kept.nick || S.post?.name || mine?.name || '';
  $('wish').value = keep.get('wish') ?? '';
  S.post ??=
    mine?.target === target
      ? { ...mine, times, state: 'done', place: mine.final ? mine.rank : 0 }
      : { target, name: S.nick, count, times, state: 'fail', error: 'closed' };
}
$('wish').addEventListener('input', () => keep.set('wish', $('wish').value));
addEventListener('beforeunload', (e) => {
  if (S.last?.live && S.last.mode === 'camera' && !S.kept && !S.storyMade) e.preventDefault(); // the only copy is in this page
});
/** Anyone still on the site at zero gets the finale, playing or not. */
function midnight() {
  const { target } = season();
  if (target - now() < 1200 && S.seenYear !== target) {
    S.seenYear = target;
    if (!S.playing && (S.screen === 'home' || (S.screen === 'game' && !$('camErr').hidden))) {
      if (S.gated) raise();
      go('live', { target, mode: 'watch' });
    }
  }
}
$('drillAgain').onclick = $('moreBtn').onclick = () => {
  S.job?.abort();
  $('clip').pause();
  go(S.last.kind, { mode: S.last.mode });
};
const enterHome = () => {
  S.born = performance.now() + 500;
  S.countKey = '';
  S.bustKey = '';
};
const home = () => {
  if (S.playing) return;
  S.job?.abort();
  $('clip').pause();
  enterHome();
  return show('home');
};
$('againBtn').onclick = $('resHome').onclick = $('camHome').onclick = home;
$('camCopy').onclick = () => copyAddress($('camCopy'));
$('outCopy').onclick = () => copyAddress($('outCopy'));
$('toast').onclick = () => {
  if (S.playing) return;
  S.job?.abort();
  $('clip').pause();
  if (roundWaits()) {
    fillResult();
    show('result');
  } else go('live', { mode: S.last?.mode === 'tap' ? 'tap' : 'camera' });
};

// ------------------------------------------------------------ wiring
$('liveBtn').onclick = () => go('live');
$('practiceBtn').onclick = () => go('practice');
$('sprintBtn').onclick = () => go('sprint');
$('tapBtn').onclick = () => go('practice', { mode: 'tap' });
$('lockBtn').onclick = () => {
  // still shut: it rattles and says so
  const says = t(season().year === 2027 ? 'lockSays' : 'lockSays2'),
    b = $('lockBtn');
  S.lockSaid = performance.now() + 2600;
  $('lockWhen').textContent = says[S.lockN++ % says.length];
  b.classList.remove('no');
  void b.offsetWidth;
  b.classList.add('no');
  audio.play('hit', 0.25);
  setTimeout(() => {
    S.countKey = '';
  }, 2700);
};
$('kingBtn').onclick = () => $('board').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
$('bSub').onclick = () => {
  if (boardMode() === 'king' && !S.board) loadBoard(S.region);
};
$('lang').onclick = () => {
  setLang(lang === 'zh' ? 'en' : 'zh');
  words();
  if (S.screen === 'story' && S.story?.lang !== lang) makeStory(); // the video speaks the same language as the page
};
const setSound = (on) => {
  audio.unlock();
  audio.setMuted(!on);
  store.set('muted', on ? '' : '1');
  $('sound').textContent = t(on ? 'soundOn' : 'soundOff');
};
function raise(loud) {
  // roll the shutter up and fly in
  if (!S.gated || $('gate').classList.contains('up')) return;
  if (loud != null) {
    setSound(loud);
    setTimeout(() => {
      audio.play('whoosh', 0.9);
      audio.play('chord', 0.5);
    }, 60);
  }
  S.gated = false;
  S.born = performance.now() + 250;
  document.body.classList.remove('gated');
  $('gate').classList.add('up');
  setTimeout(
    () => {
      $('gate').hidden = true;
    },
    calm ? 0 : 1050,
  );
}
$('enter').onclick = () => raise(true);
$('quiet').onclick = () => raise(false);
$('sound').onclick = () => {
  audio.unlock();
  audio.setMuted(!audio.muted);
  store.set('muted', audio.muted ? '1' : '');
  $('sound').textContent = t(audio.muted ? 'soundOff' : 'soundOn');
  audio.play('spray');
};
let popN = 0;
addEventListener('pointerup', () => {
  if (!S.gated) audio.unlock();
}); // phones accept the end of a touch, not its start
addEventListener('pointerdown', (e) => {
  if (S.screen === 'game' || S.gated) return;
  audio.unlock();
  pop(e.clientX, e.clientY, 110);
  audio.play('swap', popN++ % 2, popN % 40);
  if (e.target.id === 'juggle') {
    S.poke = performance.now();
    audio.play('spray');
  } else if (scrollY > $('board').offsetTop * 0.7 && !e.target.closest('button,select,#test')) S.nudge = performance.now();
});
if (store.get('muted')) audio.setMuted(true);

let syncedAt = 0;
async function sync() {
  const a = Date.now();
  if (a - syncedAt < 25 * 60000) return;
  syncedAt = a;
  try {
    const r = await api.getTime();
    setServerTime(r.now, a, Date.now());
    S.country = r.country;
    S.countKey = '';
    if (!S.region) S.region = S.country;
  } catch {
    /* device clock is fine */
  }
}
document.body.classList.add('gated');
paintWall();
words();
requestAnimationFrame(tick);
document.documentElement.dataset.ready = '1'; // for public/boot.js
setInterval(() => {
  if (!document.hidden) sync();
}, 60 * 60000); // each one counts against the free plan's daily requests
sync().then(() => {
  rescue(); // a score that was still on its way
  restoreRound();
});
if (testing)
  import('./testpanel.js').then((m) =>
    m.open({
      reset: () => {
        clearTimeout(S.sending);
        S.post = null;
        S.last = null;
        S.board = null;
        S.bustKey = '';
        S.countKey = '';
        S.nick = '';
        S.seenYear = 0;
        S.storyMade = S.kept = false;
        dropRound();
      },
      finale: () => go('live', { demo: true }),
      playing: () => S.playing,
      screen: () => S.screen,
      home,
      redraw: () => {
        S.countKey = '';
        S.bustKey = '';
        S.board = null;
        S.boardAt = 0;
        S.rankText = '';
      },
    }),
  );
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) sync();
});
Promise.all([document.fonts.load("40px 'Titan One'"), document.fonts.load("900 40px 'Chiron GoRound TC'", '新')]);
(window.requestIdleCallback ?? ((f) => setTimeout(f, 1500)))(() => preload().catch(() => {}));
