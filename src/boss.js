// The owner's page: look at a leaderboard and take a name off it. Every delete needs ADMIN_KEY, which the server checks.
import { SEASONS } from '../worker/rules.js';
import { midnightOf } from './clock.js';
import { code, testing } from './testmode.js';

const $ = (id) => document.getElementById(id),
  say = (s) => ($('msg').textContent = s),
  NAMES = new Intl.DisplayNames('zh-Hant', { type: 'region' }),
  nameOf = (r) => (r === 'ALL' ? '全世界' : NAMES.of(r));
const last = SEASONS.filter((y) => midnightOf(y) <= Date.now()).at(-1) ?? SEASONS[0],
  target = midnightOf(testing ? 2027 : last),
  year = testing ? 9027 : last;
let key = localStorage.getItem('boss') ?? '',
  home = 'TW';

async function ask(path, method = 'GET') {
  const headers = { ...(testing && { 'X-Test-Code': code }), ...(method !== 'GET' && { Authorization: `Bearer ${key}` }) };
  const r = await fetch(path, { method, headers });
  if (r.status === 401) throw new Error('密碼不對，或是 Cloudflare 還沒設定 ADMIN_KEY');
  if (r.status === 429) throw new Error('按太快了，等一分鐘再試');
  if (!r.ok) throw new Error('伺服器沒回應，等一下再試');
  return r.json();
}
const board = (region) =>
  ask(`/api/board?region=${region}&target=${target}${testing ? `&test=${target + 3600000 - Date.now()}` : ''}`);

async function show(region = $('region').value || home) {
  say('讀取中…');
  const [b, all] = await Promise.all([board(region), board('ALL')]);
  const regions = ['ALL', ...new Set([home, region, ...all.rows.map((r) => r.region)].filter((r) => r !== 'ALL'))];
  $('region').replaceChildren(...regions.map((r) => new Option(nameOf(r), r, false, r === region)));
  $('rows').replaceChildren(...b.rows.map(line));
  say(!b.open ? '1/1 00:01 公布後才看得到名單' : b.rows.length ? '' : '這個榜還沒有人');
}
function line(r) {
  const li = document.createElement('li'),
    box = document.createElement('div'),
    who = document.createElement('span'),
    del = document.createElement('button');
  who.textContent = `${r.name}　67 × ${r.count}　${nameOf(r.region)}`;
  del.textContent = '刪除';
  del.onclick = async () => {
    if (!del.classList.toggle('sure')) {
      del.disabled = true;
      try {
        await ask(`/api/score/${r.id}?year=${year}`, 'DELETE');
        li.remove();
        say(`已刪除「${r.name}」。已經開著網頁的人，重新整理後就看不到了`);
      } catch (e) {
        say(e.message);
        del.disabled = false;
        del.textContent = '刪除';
      }
      return;
    }
    del.textContent = '確定刪除？';
    setTimeout(() => {
      if (del.disabled) return;
      del.classList.remove('sure');
      del.textContent = '刪除';
    }, 4000);
  };
  box.append(who, del);
  li.append(box);
  return li;
}
async function enter() {
  try {
    await ask(`/api/score/${'0'.repeat(20)}?year=${year}`, 'DELETE'); // nobody has this id: it only tries the key
    localStorage.setItem('boss', key);
    $('login').hidden = true;
    $('list').hidden = false;
    await show();
  } catch (e) {
    say(e.message);
  }
}
$('mode').hidden = !testing;
$('login').onsubmit = (e) => {
  e.preventDefault();
  key = $('key').value.trim();
  enter();
};
$('make').onclick = async () => {
  const k = [...crypto.getRandomValues(new Uint8Array(20))].map((x) => x.toString(16).padStart(2, '0')).join('');
  $('key').value = k;
  $('key').type = 'text';
  try {
    await navigator.clipboard.writeText(k);
    $('make').textContent = '已複製，也填在上面了';
  } catch {
    $('make').textContent = '已填在上面，請自己複製';
  }
};
$('region').onchange = $('again').onclick = () => show().catch((e) => say(e.message));
$('out').onclick = () => {
  localStorage.removeItem('boss');
  location.reload();
};
if (key) enter();
