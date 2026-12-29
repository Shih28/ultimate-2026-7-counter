import { LOBBY_MS, PULL_MS, ROUND_MS, now, season, split } from './clock.js';
import { lang, t, regionName } from './i18n.js';
import { $, el, keep, clockText, S } from './state.js';
import { iAmKing } from './post.js';

// ------------------------------------------------------------ countdown and doors
let soonSnooze = 0;
const liveOpen = () => {
  const { target } = season();
  const left = target - now();
  return left <= LOBBY_MS && left > 0;
};
/** A live round this device started and lost sight of: a reload, a crash, a stray tap on Quit. */
export const cutOff = () => {
  const c = keep.get('live'),
    { target } = season();
  return c?.target === target && target - now() < ROUND_MS && target - now() > 4000 ? c : null;
};
export function countdown() {
  const { year, target } = season(),
    left = target - now(),
    p = split(left),
    years = Math.floor(p.d / 365.25),
    open = liveOpen(),
    tight = open && left < PULL_MS,
    key = `${p.d}:${p.h}:${p.m}:${p.s}:${open}:${lang}:${S.noCamera}`;
  if (key === S.countKey) return;
  S.countKey = key;
  const parts = years
    ? [
        [years, 'y'],
        [Math.floor(p.d - years * 365.25), 'd'],
        [p.h, 'h'],
        [p.m, 'm'],
        [p.s, 's'],
      ]
    : [...(p.d ? [[p.d, 'd']] : []), [p.h, 'h'], [p.m, 'm'], [p.s, 's']];
  const box = $('count');
  if (box.children.length !== parts.length || box.dataset.lang !== lang) {
    box.dataset.lang = lang;
    box.replaceChildren(
      ...parts.map(([, u]) => {
        const d = el('div');
        d.append(el('b'), el('small', '', t(u)));
        return d;
      }),
    );
  }
  parts.forEach(([v, u], i) => {
    const b = box.children[i].firstChild,
      s = u === 'd' || u === 'y' ? String(v) : String(v).padStart(2, '0');
    box.children[i].lastChild.textContent = t(u);
    if (b.textContent !== s) {
      b.textContent = s;
      b.classList.remove('hit');
      void b.offsetWidth;
      b.classList.add('hit');
    }
  });
  const over = year !== 2027,
    back = open && cutOff(),
    cls = (id, big) => {
      $(id).className = big ? 'big' : 'link';
    };
  box.classList.toggle('soon', open);
  $('untilLabel').hidden = !over;
  $('liveBtn').hidden = !open;
  $('liveBtn').textContent = t(back ? 'rejoin' : 'live');
  $('lockBtn').hidden = open;
  $('lockName').textContent = t('lockName', { y: `${year - 1}/${year % 10}` });
  if (performance.now() > S.lockSaid) $('lockWhen').textContent = t(over ? 'lockWhen2' : 'lockWhen');
  $('kingBtn').hidden = !over;
  $('practiceBtn').hidden = tight;
  $('sprintBtn').hidden = tight || over;
  $('tapBtn').hidden = !S.noCamera || tight;
  $('practiceBtn').textContent = t(over ? 'train' : 'practice');
  cls('practiceBtn', !open && !over);
  $('sub').textContent = back || open ? t(back ? 'sub_rejoin' : 'sub_live') : '';
}

/** The New Year round is still here to make a story of, and the player is on the home page. */
export const roundWaits = () =>
  S.screen === 'home' && !S.gated && !S.playing && !S.storyMade && !!S.last?.live && S.last.mode === 'camera';
export function toast() {
  if (roundWaits()) {
    const s = !S.post?.place
      ? t('backToRound')
      : iAmKing()
        ? `${t('rankKing')} ${t('makeKing')}`
        : `${t('ranked', { region: regionName(S.post.region), n: S.post.place })} · ${t('make')}`;
    if ($('toast').textContent !== s) $('toast').textContent = s;
    $('toast').hidden = false;
    return;
  }
  const open = liveOpen() && (S.screen === 'result' || S.screen === 'story') && now() > soonSnooze;
  if ($('toast').hidden === open) $('toast').hidden = !open;
  if (open) {
    const s = t('liveSoon', { t: clockText(season().target - now()) });
    if ($('toast').textContent !== s) $('toast').textContent = s;
  }
}
