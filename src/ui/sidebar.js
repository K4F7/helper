import { getDataset } from '../data/loader.js';
import { blockTitle, generalBlock } from '../domain/classification.js';
import {
  blockCandidates,
  selectedGeneral,
  selectedOfferings,
  sumPickedCredits,
} from '../services/queries.js';
import { saveState, state } from '../state/store.js';
import { $, getSearchQuery } from '../utils/dom.js';
import { esc, fmt } from '../utils/format.js';

export function setupSideDrag() {
  const bar = $('sideDrag');
  if (!bar) return;

  const initial = Math.max(360, Math.min(760, state.sideWidth || 460));
  state.sideWidth = initial;
  document.documentElement.style.setProperty('--side-width', `${initial}px`);

  let active = false;
  let startX = 0;
  let startW = 0;

  bar.addEventListener('pointerdown', (e) => {
    active = true;
    startX = e.clientX;
    startW = state.sideWidth || 460;
    bar.classList.add('active');
    bar.setPointerCapture(e.pointerId);
  });

  bar.addEventListener('pointermove', (e) => {
    if (!active) return;
    const width = Math.max(360, Math.min(760, startW + e.clientX - startX));
    state.sideWidth = width;
    document.documentElement.style.setProperty('--side-width', `${width}px`);
  });

  bar.addEventListener('pointerup', (e) => {
    if (!active) return;
    active = false;
    bar.classList.remove('active');
    saveState();
    try {
      bar.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture release failures
    }
  });
}

export function renderSelectedBlockSummary(off, mo) {
  const { blocks } = getDataset();
  const by = new Map();

  function bucket(block) {
    if (!by.has(block)) by.set(block, { selected: 0, done: 0, count: 0, names: [] });
    return by.get(block);
  }

  const seen = new Set();
  for (const o of off) {
    const key = `${o.code || ''}|${o.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const b = bucket(o.block || '其他课程');
    b.selected += Number(o.credit) || 0;
    b.count += 1;
    b.names.push(o.name);
  }

  for (const g of mo) {
    const key = `mooc|${g.code || g.gid || ''}|${g.name || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const b = bucket(generalBlock(g));
    b.selected += Number(g.credit) || 0;
    b.count += 1;
    b.names.push(g.name);
  }

  for (const item of state.done) {
    const b = bucket(item.block === '其他' ? '其他课程' : item.block || '其他课程');
    b.done += Number(item.credit) || 0;
  }

  const total = [...by.values()].reduce((sum, x) => sum + x.selected, 0);
  if ($('sideTotalCredit')) $('sideTotalCredit').textContent = `${fmt(total)} 学分`;

  const rows = [...by.entries()]
    .filter(([, x]) => x.selected || x.done)
    .sort(
      (a, b) =>
        (blocks.indexOf(a[0]) < 0 ? 99 : blocks.indexOf(a[0])) -
        (blocks.indexOf(b[0]) < 0 ? 99 : blocks.indexOf(b[0])),
    );

  const summaryEl = $('selectedBlockSummary');
  if (!summaryEl) return;

  summaryEl.innerHTML = rows.length
    ? rows
        .map(
          ([b, x]) =>
            `<article class="block-credit"><div><b>${esc(blockTitle(b))}</b><span>已选 ${x.count} 门 · 已修 ${fmt(x.done)} 学分</span><span>${esc(x.names.slice(0, 3).join('、') || '暂无本次已选课程')}</span></div><strong>${fmt(x.selected)}</strong></article>`,
        )
        .join('')
    : '<div class="meta">还没有本次已选板块；从下方板块候选加入课程后会在这里统计。</div>';
}

export function renderBlocks() {
  const { blocks } = getDataset();
  const off = selectedOfferings();
  const mo = selectedGeneral();
  const focus = state.activeBlock || '';
  const q = getSearchQuery();

  let html = '';
  for (const b of blocks) {
    const candidates = blockCandidates(b);
    const done = state.done.filter((x) => x.block === b);
    const doneCredit = done.reduce((sum, x) => sum + Number(x.credit || 0), 0);
    const picked = [
      ...off
        .filter((o) => o.block === b)
        .map((o) => ({
          kind: 'course',
          key: o.offerKey,
          code: o.code,
          name: o.name,
          credit: o.credit,
          teacher: o.teacher || '未列教师',
          time: o.times.join('；'),
          place: o.campus.join('/'),
        })),
      ...mo
        .filter((g) => generalBlock(g) === b)
        .map((g) => ({
          kind: 'general',
          key: g.gid,
          code: g.code,
          name: g.name,
          credit: g.credit,
          teacher: g.owner || '校外网课/MOOC',
          time: g.online ? '校外网课/MOOC' : '校内通识',
          place: g.module,
        })),
    ];

    const pickedCredit = sumPickedCredits(picked);
    const req = Number(state.req[b] || 0);
    const total = doneCredit + pickedCredit;
    const miss = Math.max(0, req - total);
    const pct = req ? Math.min(100, (total / req) * 100) : 0;
    const open = q || focus === b || picked.length || done.length || req ? ' open' : '';
    const campusOnlineCount = candidates.filter((x) => x.webType === '校内网课').length;
    const externalOnlineCount = candidates.filter((x) => x.webType === '校外网课').length;
    const offlineCount = candidates.length - campusOnlineCount - externalOnlineCount;
    const candidateText = q
      ? `匹配 ${candidates.length} 门 · 线下 ${offlineCount} · 校内网课 ${campusOnlineCount} · 校外网课 ${externalOnlineCount}`
      : `${candidates.length} 门候选 · 线下 ${offlineCount} · 校内网课 ${campusOnlineCount} · 校外网课 ${externalOnlineCount}`;
    const actionLabel = focus === b ? '已打开' : '打开候选';
    const actionClass = focus === b ? 'block-action active' : 'block-action';
    const candidateArea =
      '<div class="candidate-empty">点击“打开候选”后，在大弹窗里按线下/线上查看本板块课程；每门课会竖向显示名称学分、考核方式、教师和开课时间段。</div>';

    if (!candidates.length && !done.length && !picked.length && !req) continue;

    html += `<details class="block"${open}><summary class="blocktop"><div class="block-title"><h3>${esc(blockTitle(b))}</h3><button type="button" class="${actionClass}" data-action="open-block" data-block="${esc(b)}">${actionLabel}</button></div><div class="meta">已修 ${fmt(doneCredit)} · 已选 ${fmt(pickedCredit)} · 合计 ${fmt(total)}${req ? ` / 要求 ${fmt(req)} · 还差 ${fmt(miss)}` : ''}</div><div class="meta">${candidateText}</div><div class="progress"><div class="bar" style="width:${pct}%"></div></div></summary><div class="blockbody"><div class="reqrow"><label class="meta">该板块要求学分</label><input type="number" min="0" step="0.5" value="${req || ''}" data-req="${esc(b)}" placeholder="可空"></div><div class="subhead">已修课程</div>${done.length ? done.map((x) => `<div class="item">${esc(x.name)} · ${fmt(x.credit)}学分${x.note ? ` · ${esc(x.note)}` : ''} <button class="btn mini danger" type="button" data-action="del-done" data-id="${esc(x.id)}">删除</button></div>`).join('') : '<div class="meta">暂无手动录入</div>'}<div class="subhead">当前已选</div>${picked.length ? picked.map((x) => `<div class="item pickitem"><span>${esc(x.name)} · ${esc(x.teacher)} · ${fmt(x.credit)}学分 · ${esc(x.time || '无固定节次')} · ${esc(x.place || '')}</span><button class="btn mini danger" type="button" data-action="${x.kind === 'general' ? 'remove-mooc' : 'remove-key'}" data-key="${esc(x.key)}">取消</button></div>`).join('') : '<div class="meta">本板块还没有加入课表的课程</div>'}<div class="subhead">候选课程</div><div class="candidate-list">${candidateArea}</div></div></details>`;
  }

  const target = $('sideBlockList');
  if (!target) return;
  target.innerHTML = html || '<div class="empty">没有可显示的板块</div>';
  target.querySelectorAll('[data-req]').forEach((input) => {
    input.onchange = () => {
      state.req[input.dataset.req] = Number(input.value || 0);
      saveState();
      renderBlocks();
    };
  });
}
