// Calendar logic. Pure functions so they can be tested in Node.
// All dates are local calendar dates; day differences use UTC midnights to stay
// correct across daylight-saving changes.

export const pad2 = n => String(n).padStart(2, '0');
export const dateKey = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
const dayNum = (y, m, d) => Math.round(Date.UTC(y, m, d) / 86400000);
export const daysBetween = (a, b) => dayNum(b.getFullYear(), b.getMonth(), b.getDate()) - dayNum(a.getFullYear(), a.getMonth(), a.getDate());
export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

// Where we stand relative to Christmas.
//  phase: 'before' (Jan..Nov), 'advent' (Dec 1-23), 'eve' (Dec 24), 'christmas' (Dec 25), 'after' (Dec 26-31)
export function christmasInfo(now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  let phase;
  if (m < 11) phase = 'before';
  else if (d <= 23) phase = 'advent';
  else if (d === 24) phase = 'eve';
  else if (d === 25) phase = 'christmas';
  else phase = 'after';
  const targetYear = phase === 'after' ? y + 1 : y;
  const target = new Date(targetYear, 11, 25, 0, 0, 0, 0);
  const daysLeft = daysBetween(now, target);
  const ms = Math.max(0, target - now);
  const res = {
    phase, year: y, seasonYear: phase === 'after' ? y : y, targetYear, target, daysLeft,
    hours: Math.floor(ms / 3600000) % 24, minutes: Math.floor(ms / 60000) % 60, seconds: Math.floor(ms / 1000) % 60, totalMs: ms,
    daysSince: phase === 'after' ? daysBetween(new Date(y, 11, 25), now) : 0,
    adventDay: m === 11 ? Math.min(d, 25) : 0,
  };
  res.headline = headline(res);
  return res;
}
function headline(c) {
  switch (c.phase) {
    case 'eve': return '今晚就是平安夜';
    case 'christmas': return '圣诞快乐！';
    case 'after': return `圣诞已过 ${c.daysSince} 天 · 距离 ${c.targetYear} 年圣诞还有 ${c.daysLeft} 天`;
    default: return c.daysLeft === 1 ? '明天就是圣诞节' : `距离圣诞还有 ${c.daysLeft} 天`;
  }
}

// 6x7 grid for a month view, weeks start on Sunday (matches most Chinese wall calendars).
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const start = first.getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const dn = i - start + 1;
    const date = new Date(year, month, dn);
    cells.push({ date, key: dateKey(date), day: date.getDate(), inMonth: dn >= 1 && dn <= days });
  }
  return { year, month, cells, weeks: Math.ceil((start + days) / 7) };
}

// Which advent doors can be opened. Doors never lock you out: opening the game
// for the first time on Christmas Eve lets you open every door up to 24.
export function doorState(day, now = new Date(), opened = []) {
  const c = christmasInfo(now);
  if (opened.includes(day)) return 'opened';
  if (c.phase === 'after' || c.phase === 'christmas') return 'open';
  if (c.phase === 'advent' || c.phase === 'eve') return day <= c.adventDay ? 'open' : 'locked';
  return 'locked';
}
// Out of season there is still one small door a day, so the cabinet is never dead.
export function offSeasonDoor(now = new Date()) {
  const start = new Date(now.getFullYear(), 0, 1);
  return (daysBetween(start, now) % 24) + 1;
}

// The 24 advent stories (+ Christmas Day). Each one comes with a small surprise
// that changes the village for a while.
export const ADVENT = [
  null,
  { t: '第一片雪', s: '今年的第一片雪落在钟楼的指针上。丁爷爷说，这是雪在提醒大家：日子开始往圣诞数了。', fx: 'snowburst' },
  { t: '烤炉醒了', s: '糖霜婆婆把烤炉擦得发亮，第一炉姜饼的香味顺着风，一直飘到冰湖。', fx: 'cocoa' },
  { t: '迷路的手套', s: '小栗在冰面上捡到一只红手套。整个下午，村里人都在比谁的手更冷。', fx: 'cat' },
  { t: '邮包山', s: '阿饼的邮局堆起了小山一样的邮包。他说今年的信特别多，好多都写着“谢谢”。', fx: 'ribbon' },
  { t: '会眨眼的月亮', s: '有人说，在平安夜前，月亮每晚都会偷偷眨一次眼。你今晚抬头看看。', fx: 'stars' },
  { t: '风车的秘密', s: '风车转得慢的时候，就是在给面包房磨明天的糖粉。', fx: 'snowburst' },
  { t: '第一盏灯', s: '村长姜伯伯在广场挂上第一串灯，说：“亮一盏，就有人知道回家的路。”', fx: 'lanterns' },
  { t: '雪人议会', s: '雪人们每晚开会，讨论谁的胡萝卜鼻子最直。今天还没吵出结果。', fx: 'cat' },
  { t: '冰湖的声音', s: '把耳朵贴在冰面上，能听到湖水在下面慢慢唱歌。小栗说那是鱼在练合唱。', fx: 'aurora' },
  { t: '糖霜的配方', s: '糖霜婆婆的配方只有三样：糖粉、蛋白，和一点点耐心。', fx: 'cocoa' },
  { t: '钟楼的齿轮', s: '丁爷爷给钟楼的齿轮抹上蜂蜜油，钟声一下子变得更甜了。', fx: 'bells' },
  { t: '雪橇试跑', s: '阿饼的雪橇在山坡上划出两道长长的线，像有人在雪上写信。', fx: 'trail' },
  { t: '窗花', s: '每扇窗上的霜花都不一样。夜里亮灯时，你能看见里面的人影在忙着过节。', fx: 'stars' },
  { t: '小猫的散步', s: '面包房的橘猫每晚绕村子一圈，好像在点名：谁家的灯还没亮？', fx: 'cat' },
  { t: '红莓果酱', s: '红莓家的果酱熬好了，整条湖边路都是酸酸甜甜的味道。', fx: 'cocoa' },
  { t: '北方的光', s: '今晚的天空像被谁刷了一层薄荷糖釉，绿色的光在山脊上慢慢流。', fx: 'aurora' },
  { t: '迟到的信', s: '一封去年的信今天才送到。信上只有一句话：“明年也要一起过圣诞。”', fx: 'ribbon' },
  { t: '彩灯测试', s: '村长偷偷测试广场的彩灯，结果整棵大树眨了三下，把雪人都吓了一跳。', fx: 'lanterns' },
  { t: '冬至的汤圆', s: '冬至快到了。肉桂家煮了一大锅姜糖汤圆，邻居们捧着碗站在门口吃。', fx: 'cocoa' },
  { t: '钟声排练', s: '丁爷爷在排练平安夜的钟声。他说今年想让每一口钟都唱一句。', fx: 'bells' },
  { t: '最长的夜', s: '冬至是一年里最长的夜。所以大家把灯点得更早一点，也睡得更晚一点。', fx: 'lanterns' },
  { t: '礼物清单', s: '小栗的礼物清单写满了三页，最后一行是：“希望大家都开心。”', fx: 'trail' },
  { t: '前夜', s: '明天就是平安夜了。整个村子都很安静，像一块刚出炉、还在冷却的姜饼。', fx: 'stars' },
  { t: '平安夜', s: '今晚，所有的灯都在等一个信号。把两盏愿望之灯带到大树下，村子会记住这一夜。', fx: 'fireworks' },
  { t: '圣诞快乐', s: '圣诞早晨，雪地上全是脚印和雪橇印。昨晚的每一条路，都通向一扇亮着的窗。', fx: 'fireworks' },
];
export const FX_LABEL = {
  snowburst: '一阵大雪', cocoa: '面包房飘香', cat: '橘猫跟着你', ribbon: '薄荷色雪橇灯', stars: '流星划过',
  lanterns: '天灯升起', aurora: '极光出现', bells: '钟声响起', trail: '雪橇印发光', fireworks: '烟花',
};
const OFF_SEASON = [
  { t: '慢慢来', s: '离圣诞还早。姜饼村的人说，等待本身也是节日的一部分。', fx: 'stars' },
  { t: '雪还没来', s: '雪还没来的季节，村民们在给窗框刷新的糖釉。', fx: 'cocoa' },
  { t: '记下来', s: '今天发生了什么？写在日历里吧，只有你自己看得到。', fx: 'lanterns' },
  { t: '远方的钟', s: '钟楼每天中午都会响一下，提醒大家：又近了一天。', fx: 'bells' },
  { t: '猫的地盘', s: '橘猫今天巡视了整个村子，最后在面包房门口睡着了。', fx: 'cat' },
  { t: '一年又一年', s: '圣诞过去了，但雪橇印还在。明年的冬天，我们还在这里。', fx: 'aurora' },
];
export function dailyEntry(date = new Date()) {
  const m = date.getMonth(), d = date.getDate();
  if (m === 11 && d <= 25) return { day: d, advent: true, ...ADVENT[d] };
  const idx = Math.abs(daysBetween(new Date(2000, 0, 1), date)) % OFF_SEASON.length;
  const e = OFF_SEASON[idx];
  return { day: d, advent: false, ...e };
}
