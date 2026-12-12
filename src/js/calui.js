import { el, $ } from './util.js';
import { christmasInfo, monthGrid, dateKey, dailyEntry, doorState, offSeasonDoor, WEEKDAYS, FX_LABEL, parseKey } from './calendar.js';
import { loadNotes, writeNote } from './save.js';
import { ui } from './ui.js';

const MONTHS = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

// The calendar panel: countdown, month view, the daily story and private notes.
export function openCalendar(G, focusKey) {
  const today = G.now();
  const todayKey = dateKey(today);
  let view = { y: today.getFullYear(), m: today.getMonth() };
  let sel = focusKey || todayKey;
  let notes = loadNotes();
  const root = el('div', { class: 'cal' });
  const left = el('div'), right = el('div');
  root.append(left, right);
  const count = el('div', { class: 'cal-count' });
  const head = el('div', { class: 'cal-head' });
  const grid = el('div', { class: 'cal-grid' });
  left.append(count, head, grid, el('p', { class: 'muted', text: '★ 平安夜与圣诞 · 绿点表示那天写了便笺' }));

  const renderCount = () => {
    const c = christmasInfo(G.now());
    let big, sub;
    if (c.phase === 'christmas') { big = '圣诞快乐！'; sub = `今天是 ${c.year} 年 12 月 25 日`; }
    else if (c.phase === 'eve') { big = '今晚就是平安夜'; sub = `离圣诞零点还有 ${c.hours} 小时 ${c.minutes} 分 ${c.seconds} 秒`; }
    else if (c.phase === 'after') { big = `圣诞已过 ${c.daysSince} 天`; sub = `距离 ${c.targetYear} 年圣诞还有 ${c.daysLeft} 天`; }
    else { big = `距离圣诞还有 ${c.daysLeft} 天`; sub = `${c.daysLeft - 1} 天 ${c.hours} 小时 ${c.minutes} 分 ${c.seconds} 秒`; }
    const d = G.now();
    count.innerHTML = `<div class="sub">今天 · ${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 星期${WEEKDAYS[d.getDay()]}</div><div class="big">${big}</div><div class="sub">${sub}</div>`;
  };
  const renderGrid = () => {
    head.innerHTML = '';
    const prev = el('button', { class: 'cal-nav', 'aria-label': '上个月', text: '‹', onclick: () => { view.m--; if (view.m < 0) { view.m = 11; view.y--; } renderGrid(); } });
    const next = el('button', { class: 'cal-nav', 'aria-label': '下个月', text: '›', onclick: () => { view.m++; if (view.m > 11) { view.m = 0; view.y++; } renderGrid(); } });
    head.append(prev, el('b', { text: `${view.y} 年 ${MONTHS[view.m]}` }), next);
    grid.innerHTML = '';
    for (const w of WEEKDAYS) grid.append(el('div', { class: 'wd', text: w }));
    for (const c of monthGrid(view.y, view.m).cells) {
      const cls = ['cal-day'];
      if (!c.inMonth) cls.push('out');
      if (c.key === todayKey) cls.push('today');
      if (c.key === sel) cls.push('sel');
      if (c.date.getMonth() === 11 && (c.day === 24 || c.day === 25)) cls.push('xmas');
      if (notes[c.key]) cls.push('note');
      grid.append(el('button', { class: cls.join(' '), text: String(c.day), 'aria-label': c.key, onclick: () => { sel = c.key; if (!c.inMonth) { view = { y: c.date.getFullYear(), m: c.date.getMonth() }; } renderGrid(); renderDay(); } }));
    }
  };
  const renderDay = () => {
    right.innerHTML = '';
    const d = parseKey(sel);
    const e = dailyEntry(d);
    const isToday = sel === todayKey;
    right.append(el('h3', { text: `${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${WEEKDAYS[d.getDay()]}${isToday ? ' · 今天' : ''}` }));
    const story = el('div', { class: 'story' });
    const c = christmasInfo(G.now());
    const doorDay = e.advent ? e.day : 0;
    const year = c.seasonYear;
    const opened = G.save.advent[year] || [];
    // which door / surprise this day offers
    let action = null;
    if (e.advent && d.getFullYear() === today.getFullYear()) {
      const st = doorState(doorDay, G.now(), opened);
      if (st === 'opened') action = { label: `第 ${doorDay} 扇门已打开 · 再看一次`, fx: e.fx, again: true };
      else if (st === 'open') action = { label: doorDay === 25 ? '打开圣诞礼物' : `打开第 ${doorDay} 扇门`, fx: e.fx };
      else action = { label: `还要再等 ${doorDay - c.adventDay} 天`, disabled: true };
    } else if (!e.advent && isToday) {
      const done = G.save.hints.offDoor === todayKey;
      action = { label: done ? '今天的小惊喜已打开 · 再看一次' : '打开今天的小惊喜', fx: e.fx, again: done, off: true };
    }
    const locked = action && action.disabled;
    story.append(el('h4', { text: locked ? '还没到这一天' : e.t }), el('p', { text: locked ? '这扇门后的故事，要等那一天才能读到。' : e.s }));
    if (!locked && e.fx) story.append(el('span', { class: 'fx', text: '小惊喜：' + FX_LABEL[e.fx] }));
    right.append(story);
    if (action) {
      const b = el('button', { class: 'btn primary small', text: action.label, style: 'margin-top:10px', disabled: action.disabled || null, onclick: () => {
        if (action.off) G.save.hints.offDoor = todayKey;
        else if (!action.again) { G.save.advent[year] = [...opened, doorDay]; }
        if (doorDay >= 1 && doorDay <= 24) G.world.cabinet.doors[doorDay - 1].target = 1;
        if (action.off) G.world.cabinet.doors[offSeasonDoor(G.now()) - 1].target = 1;
        G.persist(true);
        G.audio.play('door');
        ui.closePanel();
        G.surprise(action.fx, true);
      } });
      right.append(b);
    }
    right.append(el('h3', { text: '便笺' }));
    const ta = el('textarea', { class: 'note-area', placeholder: '写点什么……比如今天想送给谁一份礼物。', maxlength: '2000' });
    ta.value = notes[sel] || '';
    ta.addEventListener('input', () => { writeNote(sel, ta.value); notes = loadNotes(); });
    ta.addEventListener('change', () => renderGrid());
    right.append(ta, el('p', { class: 'privacy', text: '便笺只保存在这台设备的浏览器里，不会出现在明信片、导出或任何上传内容中。' }));
  };
  renderCount(); renderGrid(); renderDay();
  const timer = setInterval(renderCount, 1000);
  const head2 = el('div', {}, [el('h2', { text: '降临日历' })]);
  const wrap = el('div', {}, [head2, root]);
  ui.openPanel(wrap, { onClose: () => { clearInterval(timer); G.onPanelClosed && G.onPanelClosed(); }, width: 'min(820px, 96vw)' });
}
