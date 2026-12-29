// The test-mode remote: jump to any moment of New Year's Eve on the real site. Loaded only with a valid test code.
import { REVEAL_MS, midnightOf, now } from './clock.js';
import { rivals, setRivals, setShift, shift } from './testmode.js';
const M = 60000,
  S = 1000;
const JUMPS = [
  ['12/31 中午：跨年前', -12 * 60 * M],
  ['23:29:50：開放進場前 10 秒', -30 * M - 10 * S],
  ['23:45：跨年場開放中', -15 * M],
  ['23:57:10：先按練習，20 秒後會被叫停', -2 * M - 50 * S],
  ['23:58:00：開打前 53 秒', -2 * M],
  ['23:59:20：晚到，剩 40 秒', -40 * S],
  ['23:59:45：在首頁看跨年動畫', -15 * S],
  ['00:00:20：排名處理中', 20 * S],
  ['00:00:50：公布 67 王前 10 秒', REVEAL_MS - 10 * S],
  ['1/1 中午：跨年後', 12 * 60 * M],
];
export function open({ reset, finale, playing, screen, home, redraw }) {
  const box = document.createElement('div');
  box.id = 'test';
  box.innerHTML = `<button id="testChip" class="chip" type="button"></button><div id="testMenu" hidden><p>測試模式：時間是假的，成績只進測試榜，不會影響正式榜。</p><button id="testFinale" type="button">▶ 馬上播跨年動畫（2026 變 2027）</button><p>跳到某個時間：</p><div id="testJumps"></div><label>假對手 <select id="testRivals"><option value="slow">很慢：你會當上 67 王</option><option value="fast">超快：你當不了王</option><option value="none">沒有對手</option></select></label><button id="testReset" type="button">重設這台裝置（可以再甩一次跨年場）</button></div>`;
  document.body.append(box);
  const $ = (id) => document.getElementById(id),
    menu = $('testMenu'),
    target = midnightOf(2027),
    clear = () => {
      for (const k of ['live', 'pending', 'mine', 'device-test']) {
        try {
          localStorage.removeItem(k === 'device-test' ? k : `test-${k}`);
        } catch {
          /* private mode */
        }
      }
    };
  $('testChip').onclick = () => {
    menu.hidden = !menu.hidden;
  };
  $('testRivals').value = rivals;
  $('testRivals').onchange = (e) => {
    setRivals(e.target.value);
    redraw();
  };
  $('testReset').onclick = () => {
    if (playing()) return;
    clear();
    reset();
    redraw();
    menu.hidden = true;
    home();
  };
  $('testFinale').onclick = () => {
    menu.hidden = true;
    if (!playing()) finale();
  };
  for (const [name, at] of JUMPS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.onclick = () => {
      menu.hidden = true;
      if (playing()) return;
      setShift(shift + target + at - now());
      if (at < 0) {
        clear();
        reset();
        redraw();
        if (screen() !== 'home') home();
      } else redraw();
    };
    $('testJumps').append(b);
  }
  setInterval(() => {
    box.hidden = playing();
    const d = new Date(now());
    $('testChip').textContent = `測試 ${d.getMonth() + 1}/${d.getDate()} ${d.toTimeString().slice(0, 8)}`;
  }, 250);
}
