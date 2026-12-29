import * as audio from './audio.js';
import { C, digit, splat } from './art.js';
import { aura, calm } from './scene.js';
import { lang, regionName, t } from './i18n.js';
import { pop } from './fx.js';
import { Story } from './story.js';
import { $, el, mobile, S } from './state.js';
import { show, fit, room } from './view.js';
import { iAmKing, storyReady } from './post.js';
import { testing } from './testmode.js';

const fresh = testing; // the place on the story and "by name" wait for approval: only test mode shows them

// ------------------------------------------------------------ story
let madeAt = 0;
export function makingArt(ts) {
  if (ts - madeAt < 45) return;
  madeAt = ts;
  if (room('making', ts, $('makeArt'))) return;
  const [g, W, H] = fit($('makeArt')),
    k = ts / 1000,
    p = S.makeP;
  splat(g, W / 2, H / 2, H * 1.05, C.cyan, 0, calm ? 0 : k * 0.3);
  aura(g, W / 2, H / 2, H * 0.5, Math.max(0.1, p), k);
  digit(g, '6', W / 2 + (calm ? 0 : Math.sin(k * 50) * p * 4), H / 2, H * 0.55 * (1 + p * 0.15), {
    rot: calm ? 0 : Math.sin(k * 5) * 0.2,
  });
}
$('wishForm').onsubmit = (e) => {
  e.preventDefault();
  $('wish').blur();
  makeStory();
};
export async function makeStory() {
  if (S.playing || !storyReady()) return;
  S.story?.dispose();
  S.job?.abort();
  const me = (S.job = new AbortController());
  S.makeP = 0;
  $('makeBar').style.width = '0';
  S.clip = null;
  audio.stopBeat();
  $('making').hidden = false;
  $('ready').hidden = true;
  await show('story');
  const lines = t('making');
  let i = 0;
  $('makeText').textContent = lines[0];
  const id = setInterval(() => {
    $('makeText').textContent = lines[++i % lines.length];
  }, 1800);
  const [name, quote] = S.last.tier[lang],
    kind = !S.last.live ? 'practice' : iAmKing() ? 'king' : 'live';
  $('redoBtn').textContent = t(S.last.live ? 'makeAgain' : 'storyAgain');
  $('redoBtn').hidden = !S.last.live;
  $('moreBtn').hidden = S.last.live;
  S.story = new Story({
    kind,
    lang,
    nick: S.last.mode === 'camera' ? S.nick : '',
    frames: S.last.frames,
    count: S.last.count,
    by: fresh,
    place: fresh && S.last.live && S.post?.place ? { region: regionName(S.post.region), n: S.post.place } : null,
    tier: { name, color: S.last.tier.color },
    quote,
    wish: S.last.live ? $('wish').value.trim() : '',
    site: __ARTIFACT__ ? 'ULTIMATE 2026/7' : location.hostname,
  });
  let still = null;
  try {
    await S.story.prepare();
    S.clip = await S.story.export((p) => {
      S.makeP = p;
      $('makeBar').style.width = `${p * 100}%`;
    }, me.signal);
  } catch (e) {
    if (me.signal.aborted) return clearInterval(id);
    console.warn(e);
    still = await S.story.poster();
  }
  clearInterval(id);
  if (me.signal.aborted) return;
  URL.revokeObjectURL(S.clipUrl);
  S.clipUrl = URL.createObjectURL(S.clip ?? still);
  $('clip').hidden = !S.clip;
  $('still').hidden = !!S.clip;
  $('saveBtn').hidden = !S.clip;
  if (S.clip) {
    $('clip').src = S.clipUrl;
    $('clip').muted = audio.muted;
    $('clip')
      .play()
      .catch(() => {
        $('clip').muted = true;
        $('clip')
          .play()
          .catch(() => {});
      });
  } else {
    $('still').src = S.clipUrl;
    S.clip = still;
  }
  const can = canShare();
  $('shareBtn').hidden = !can;
  $('igBtn').hidden = !mobile;
  $('saveBtn').classList.toggle('hot', !can);
  S.shareKey = still ? 'noVideo' : can ? 'shareHint' : 'shareNo';
  $('shareMsg').textContent = t(S.shareKey);
  $('making').hidden = true;
  $('ready').hidden = false;
  if (S.last.live) S.storyMade = true;
  audio.play('egg');
  pop(innerWidth / 2, innerHeight / 2, 700);
}
const fileOf = (b) =>
  new File([b], `ultimate-2026-7.${{ 'video/mp4': 'mp4', 'video/webm': 'webm' }[b.type] ?? 'jpg'}`, { type: b.type });
const canShare = () => {
  try {
    return !!navigator.canShare?.({ files: [fileOf(S.clip)] });
  } catch {
    return false;
  }
};
$('shareBtn').onclick = async () => {
  try {
    await navigator.share({ files: [fileOf(S.clip)] });
  } catch (e) {
    if (e.name !== 'AbortError') {
      S.shareKey = 'shareErr';
      $('shareMsg').textContent = t(S.shareKey);
    }
  }
};
async function save(blob) {
  const f = fileOf(blob);
  if (__ARTIFACT__) {
    const d = await window.claude?.use('downloads');
    try {
      await d?.save({ filename: f.name, data: f });
    } catch {
      /* declined */
    }
    return;
  }
  const u = URL.createObjectURL(f),
    a = el('a');
  a.href = u;
  a.download = f.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
$('saveBtn').onclick = () => save(S.clip);
$('imgBtn').onclick = async () => save(await S.story.poster());
$('drillMake').onclick = () => makeStory();
$('redoBtn').onclick = () => {
  $('clip').pause();
  show('result');
};
