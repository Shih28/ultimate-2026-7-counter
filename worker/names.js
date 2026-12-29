// Basic nickname clean-up and profanity check. Not exhaustive on purpose; the admin
// delete endpoint is there for whatever slips through.
const EN = [
  'fuck',
  'shit',
  'cunt',
  'bitch',
  'nigg',
  'faggot',
  'whore',
  'slut',
  'penis',
  'vagina',
  'pussy',
  'asshole',
  'dickhead',
  'motherf',
  'hitler',
  'nazi',
  'retard',
  'porn',
  'rapist',
  'wank',
  'blowjob',
  'jizz',
];
const EN_WORD = ['ass', 'dick', 'cock', 'cum', 'rape', 'fag', 'tits', 'sex', 'kkk', 'cnm', 'nmsl', 'gan', 'tmd'];
const ZH = [
  '幹你',
  '干你',
  '幹妳',
  '干妳',
  '操你',
  '操妳',
  '肏',
  '靠北',
  '靠杯',
  '雞掰',
  '機掰',
  '鸡掰',
  '機八',
  '雞巴',
  '鸡巴',
  '屌',
  '懶叫',
  '懶覺',
  '婊',
  '賤人',
  '贱人',
  '妓',
  '傻逼',
  '傻屄',
  '煞筆',
  '屄',
  '王八蛋',
  '去死',
  '死全家',
  '強姦',
  '强奸',
  '輪姦',
  '他媽的',
  '他妈的',
  '你媽',
  '你妈',
  '破麻',
  '北七',
  '腦殘',
  '脑残',
  '智障',
  '支那',
  '黑鬼',
  '納粹',
  '希特勒',
  '陰莖',
  '陰道',
  '打炮',
  '約炮',
  '做愛',
  '自慰',
  'ㄍㄢˋ',
  '塞你娘',
  '賽你娘',
  '林娘',
  '你娘',
];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

export function cleanName(raw) {
  const s = String(raw ?? '')
    .normalize('NFKC')
    .replace(/[\p{C}\p{Zl}\p{Zp}<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...s].slice(0, 12).join('').trim();
}
export function isBadName(name) {
  const low = name.toLowerCase();
  if (low === '幹' || low === '操' || low === '干') return true;
  const words = low.split(/[^a-z]+/);
  if (words.some((w) => EN_WORD.includes(w))) return true;
  const zh = low.replace(/[^\p{Script=Han}\p{Script=Bopomofo}ˋˊˇ˙]/gu, '');
  if (ZH.some((w) => zh.includes(w))) return true;
  const plain = [...low]
    .map((c) => LEET[c] ?? c)
    .join('')
    .replace(/[^a-z]/g, '');
  const squeezed = plain.replace(/(.)\1+/g, '$1');
  return EN.some((w) => plain.includes(w) || (squeezed.includes(w.replace(/(.)\1+/g, '$1')) && !/(.)\1/.test(w)));
}
