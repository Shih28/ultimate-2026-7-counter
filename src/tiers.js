// Titles go by pace (count scaled to a full 67 seconds). Exactly 67 is its own title.
export const TIERS = [
  {
    id: 'king',
    min: 300,
    color: '#ffd91a',
    zh: ['67 之王', '你的手已經超越人類。今年請繼續超速，罰單我們幫你裱框。'],
    en: ['King of 67', 'Your hands are no longer human. Keep speeding this year. We will frame the ticket.'],
  },
  {
    id: 'legend',
    min: 201,
    color: '#ff7a1a',
    zh: ['人體電風扇', '全場都被你吹涼了。今年吹什麼風，由你決定。'],
    en: ['Human Ceiling Fan', 'You cooled the whole room. This year, you decide which way the wind blows.'],
  },
  {
    id: 'storm',
    min: 134,
    color: '#ff2d87',
    zh: ['手刀噴火龍', '手都冒煙了還不停，這種人今年做什麼都會成。'],
    en: ['Smoke Machine', "Your hands were smoking and you didn't stop. That's how things get done this year."],
  },
  {
    id: 'hero',
    min: 68,
    color: '#1fd5ff',
    zh: ['巷口扛霸子', '節奏穩、氣勢足。今年巷口歸你管，記得請大家喝飲料。'],
    en: ['Boss of the Block', 'Steady rhythm, big energy. The block is yours this year. Drinks are on you.'],
  },
  {
    id: 'rhythm',
    min: 20,
    color: '#a8ff2a',
    zh: ['暖身中的傳說', '傳說都有第一集，你的第一集已經播完，下一集更精彩。'],
    en: ['Legend, Loading', 'Every legend has an episode one. You just aired yours. The next one gets better.'],
  },
  {
    id: 'rookie',
    min: 0,
    color: '#ffffff',
    zh: ['佛系端盤子', '別人在趕路，你在端湯，一滴都沒灑。慢慢來也是一種超能力。'],
    en: ['Zen Waiter', "Everyone rushed. You carried the soup and didn't spill a drop. Slow is a superpower."],
  },
];
export const CHOSEN = {
  id: 'chosen',
  color: '#ffd91a',
  zh: ['天選 67 人', '不多不少，剛剛好 67。今年你連紅綠燈都會剛好變綠。'],
  en: ['The Chosen 67', 'Exactly 67. This year even the traffic lights turn green for you.'],
};
export function tierFor(count, seconds = 67) {
  if (count === 67) return CHOSEN;
  const pace = (count * 67) / Math.max(1, seconds);
  return TIERS.find((t) => pace >= t.min);
}
