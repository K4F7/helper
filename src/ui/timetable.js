import { DAYS } from '../constants.js';
import {
  blockTitle,
  generalBlock,
  hasTimedRows,
  isMinorTextRow,
  isOnlineRows,
  isUnavailableGeneral,
  rowOptionLabel,
} from '../domain/classification.js';
import {
  assignBlockStacks,
  assignCourseColors,
  compactRows,
  courseColor,
  dedupe,
  formatPeriod,
  groupPendingBlocks,
} from '../domain/courseMeta.js';
import {
  conflictWarnings,
  crossCampusWarnings,
  currentConflictKeys,
} from '../domain/risks.js';
import {
  ambiguousRequiredGroups,
  gridRows,
  pendingCourseGroups,
  pendingRows,
  rowsForCandidateOffering,
  selectedGeneral,
  selectedOfferings,
  selectedRows,
  teachingClassBadge,
  visibleRows,
  weekOK,
} from '../services/queries.js';
import { state } from '../state/store.js';
import { $ } from '../utils/dom.js';
import { esc, fmt, uniq } from '../utils/format.js';

export function renderTags() {
  const tags = [];
  const pending = pendingCourseGroups();
  if (state.currentClass) tags.push(`班级 ${state.currentClass}`);
  if (pending.length) tags.push(`待选 ${pending.length} 门`);
  if (state.activeBlock) tags.push(`候选板块 ${state.activeBlock}`);
  if ($('campus')?.value) tags.push(`候选校区 ${$('campus').value}`);
  if ($('exam')?.value) tags.push(`候选考核 ${$('exam').value}`);
  if ($('tags')) {
    $('tags').innerHTML = tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  }
}

export function renderPendingChoices() {
  const panel = $('pendingPanel');
  const list = $('pendingList');
  const count = $('pendingCount');
  if (!panel || !list || !count) return;

  const planned = pendingCourseGroups();
  const required = ambiguousRequiredGroups();
  const groups = [...planned, ...required];

  panel.classList.toggle('show', groups.length > 0);
  count.textContent = `${groups.length} 门`;
  list.innerHTML = groups
    .map((g) =>
      g.kind === 'planned'
        ? `<article class="pending-card"><h3>${esc(g.name)}</h3><p>${esc(g.code || '')} · ${esc(blockTitle(g.block))} · ${g.options} 个候选教学班${g.teachers.length ? ` · ${esc(g.teachers.join('、'))}` : ''}</p><p>已显示在课表中：${esc(g.periods.join('、') || '时间待确认')}</p><button class="btn danger" type="button" data-action="remove-pending-course" data-key="${esc(g.keys[0])}">取消待排</button></article>`
        : `<article class="pending-card"><h3>${esc(g.name)}</h3><p>${esc(g.code || '')} · ${esc(blockTitle(g.block))} · ${g.options} 个可选时间段${g.teachers.length ? ` · ${esc(g.teachers.join('、'))}` : ''}</p><p>${esc(g.periods.join('、') || '时间待确认')}</p><button class="btn primary" type="button" data-action="open-course-choice" data-block="${esc(g.block)}" data-name="${esc(g.name)}">选择课程</button></article>`,
    )
    .join('');
}

export function renderNotice() {
  const notes = [];
  const pending = pendingCourseGroups();
  const pendingSlots = pendingRows().filter((r) => r.weekday && r.start && r.end).length;
  if (pending.length) {
    notes.push(
      `待选提醒：还有 ${pending.length} 门课程没有确定具体时间段，当前显示 ${pendingSlots} 个橙色描边候选时间块；只有点成绿色“已定”才算选好。`,
    );
  }
  const cross = crossCampusWarnings(visibleRows());
  if (cross.length) notes.push(`跨校区提醒：${cross.slice(0, 3).join('；')}`);
  const noticeEl = $('notice');
  if (noticeEl) {
    noticeEl.className = notes.length ? 'notice show' : 'notice';
    noticeEl.textContent = notes.join(' ');
  }
}

export function renderRisk() {
  const visible = visibleRows();
  const risks = [];
  const cross = crossCampusWarnings(visible);
  const conflicts = conflictWarnings(visible);
  const unavailable = selectedGeneral().filter(isUnavailableGeneral);
  const noTime = selectedRows().filter(
    (r) => (!r.weekday || !r.start || !r.end) && !isOnlineRows([r]),
  );

  if (conflicts.length) {
    risks.push({
      type: 'danger',
      title: `${conflicts.length} 个时间冲突`,
      text: conflicts.slice(0, 4).join('；'),
    });
  }
  if (cross.length) {
    risks.push({
      type: 'warn',
      title: `${cross.length} 个跨校区风险`,
      text: cross.slice(0, 4).join('；'),
    });
  }
  if (unavailable.length) {
    risks.push({
      type: 'danger',
      title: `${unavailable.length} 门课程可能不可选`,
      text: unavailable.slice(0, 4).map((g) => g.name).join('；'),
    });
  }
  if (noTime.length) {
    risks.push({
      type: 'info',
      title: `${noTime.length} 条排课缺少节次`,
      text: '这些记录不会出现在周课表格子里，需要打开详情核对原始信息。',
    });
  }
  if (!state.currentClass) {
    risks.push({
      type: 'info',
      title: '先选择班级',
      text: '从班级建议中点选具体班级，再生成固定课表；不要只输入模糊专业名。',
    });
  }

  if ($('riskCount')) $('riskCount').textContent = `${risks.length} 项`;
  if ($('riskList')) {
    $('riskList').innerHTML = risks.length
      ? risks
          .map(
            (r) =>
              `<div class="risk-item risk-${r.type}"><strong>${esc(r.title)}</strong>${esc(r.text)}</div>`,
          )
          .join('')
      : '<div class="risk-item risk-ok"><strong>当前周没有明显风险</strong>继续补齐选修和已修学分后，再检查全周次方案。</div>';
  }
}

export function courseBlock(row, conflict, compact = false) {
  const col = (Number(row.weekday) || 1) + 1;
  const rowStart = (Number(row.start) || 1) + 1;
  const rowEnd = (Number(row.end) || Number(row.start) || 1) + 2;
  const pending = Boolean(row._pending);
  const group = Boolean(row._pendingGroup);

  const attr = group
    ? `data-choice-rows="${esc(row.id)}"`
    : pending
      ? `data-pick="${esc(row.offerKey)}" data-pick-row="${esc(row.id)}"`
      : `data-row="${esc(row.id)}"`;

  const opt = rowOptionLabel(row);
  const title = group
    ? `${row.name} · 待选 ${row._groupCount} 个项目/教学班`
    : opt
      ? `${row.name} · ${opt}`
      : row.name;
  const badge = group ? '' : teachingClassBadge(row);
  const total = Math.min(Number(row._stackTotal) || 1, 5);
  const idx = Math.min(Number(row._stack) || 0, total - 1);
  const stackStyle =
    total > 1
      ? `width:calc(${100 / total}% - 4px);justify-self:start;margin:3px 0 3px calc(${(idx * 100) / total}% + 2px)`
      : 'margin:3px';

  const hideBtn =
    pending && !group
      ? `<button class="slot-remove" type="button" title="隐藏这个候选时间段" data-action="hide-pending-row" data-row-id="${esc(row.id)}">×</button>`
      : '';

  return `<article class="course ${row.type || 'other'} ${pending ? 'pending' : 'selected'} ${group ? 'pending-choice' : ''} ${conflict ? 'conflict' : ''} ${compact ? 'compact' : ''}" ${attr} title="${esc(title)}" style="grid-column:${col};grid-row:${rowStart}/${rowEnd};background:${row._courseColor || courseColor(row)};${stackStyle}"><b>${badge}${esc(title)}</b><span>${pending ? (group ? '点击选择具体老师/项目' : '未选时间 · 点击确认') : '已定时间'} · ${esc(row.teacher || '未列教师')} · ${fmt(row.credit)}学分</span><span>${esc(row.place || '地点待定')}</span>${hideBtn}</article>`;
}

export function renderGridInto(targetId, rows, dayCount, compact) {
  const byCell = new Map();
  const seenBlocks = new Set();
  const rawBlocks = [];

  for (const row of rows) {
    if (!row.weekday || !row.start || !row.end || row.weekday > dayCount) continue;
    const blockKey = [
      row._pending ? 'pending' : 'selected',
      row.offerKey,
      row.weekday,
      row.start,
      row.end,
      row.place,
      row.periodRaw,
    ].join('|');

    if (!seenBlocks.has(blockKey)) {
      seenBlocks.add(blockKey);
      rawBlocks.push(row);
    }

    for (let period = row.start; period <= row.end; period += 1) {
      const key = `${row.weekday}-${period}`;
      if (!byCell.has(key)) byCell.set(key, []);
      byCell.get(key).push(row);
    }
  }

  const blocks = groupPendingBlocks(rawBlocks);
  assignBlockStacks(blocks);
  assignCourseColors(blocks);

  let html = '<div class="corner" style="grid-column:1;grid-row:1">节次</div>';
  for (let day = 1; day <= dayCount; day += 1) {
    html += `<div class="head" style="grid-column:${day + 1};grid-row:1">${DAYS[day]}</div>`;
  }

  let conflicts = 0;
  for (let period = 1; period <= 13; period += 1) {
    html += `<div class="period" style="grid-column:1;grid-row:${period + 1}">第${period}节</div>`;
    for (let day = 1; day <= dayCount; day += 1) {
      const list = dedupe(byCell.get(`${day}-${period}`) || []);
      const conflict = list.length && new Set(list.map((x) => x.offerKey)).size > 1;
      if (conflict) conflicts += 1;
      html += `<div class="slot ${conflict ? 'conflict-cell' : ''}" style="grid-column:${day + 1};grid-row:${period + 1}"></div>`;
    }
  }

  const conflictKeys = currentConflictKeys(visibleRows());
  html += blocks
    .map((r) => courseBlock(r, !r._pending && conflictKeys.has(r.offerKey), compact))
    .join('');

  const target = $(targetId);
  if (target) target.innerHTML = html;
  return conflicts;
}

function selectedRemoveButton(item) {
  const action = item.removeKind === 'general' ? 'remove-mooc' : 'remove-key';
  return `<button class="btn mini danger" type="button" data-action="${action}" data-key="${esc(item.key)}">取消选择</button>`;
}

export function detailCard(item) {
  const sessions = item.rows.length
    ? item.rows
        .map(
          (r) =>
            `<li><span class="session-time">${esc(formatPeriod(r))}</span><span>${esc(r.weeksRaw ? `${r.weeksRaw}周` : '周次待定')}</span><span>${esc([r.campus, r.place || '地点待定'].filter(Boolean).join(' · '))}</span></li>`,
        )
        .join('')
    : `<li><span class="session-time">${esc(item.online ? '网课/MOOC' : '无固定')}</span><span>${esc(item.online ? '自主安排' : item.module || '')}</span><span>${esc(item.online ? item.remark || '无需选择具体时间段' : item.remark || '无固定节次')}</span></li>`;

  return `<article class="selected-card ${item.conflict ? 'conflict' : ''}"><div class="selected-head"><div><p class="selected-code">${esc(item.code || '')}</p><h3>${esc(item.name)}</h3></div><div class="selected-actions"><span class="pill">${esc(blockTitle(item.block))} · ${fmt(item.credit)}学分</span>${selectedRemoveButton(item)}</div></div><dl class="selected-meta"><div><dt>${item.online ? '平台/教师' : '教师'}</dt><dd>${esc(item.teacher || '未列教师')}</dd></div><div><dt>类别</dt><dd>${esc(item.category || item.kind)}</dd></div><div><dt>校区</dt><dd>${esc(item.campus || '不限定')}</dd></div></dl><ul class="selected-sessions">${sessions}</ul><p class="source-line">${item.conflict ? '当前周存在冲突 · ' : ''}${esc(item.unit || item.remark || '')}</p></article>`;
}

export function renderSelectedMooc() {
  const conflictKeys = currentConflictKeys(visibleRows());
  const items = [];
  const pickedRows = selectedRows();
  const onlineNote = [];

  for (const o of selectedOfferings()) {
    const allRows = rowsForCandidateOffering(o);
    const timed = hasTimedRows(allRows);
    const rows = timed ? compactRows(pickedRows.filter((r) => r.offerKey === o.offerKey)) : [];
    const online = isOnlineRows(allRows);

    items.push({
      kind: online ? '网课/MOOC' : '排课',
      removeKind: 'course',
      key: o.offerKey,
      code: o.code,
      name: o.name,
      credit: o.credit,
      teacher: o.teacher,
      block: o.block,
      category: o.category,
      campus: online ? '线上' : uniq(rows.map((r) => r.campus)).join('/'),
      unit: online ? '' : uniq(rows.map((r) => r.unit)).join('、'),
      rows,
      online,
      remark: online && !timed ? '无需选择具体时间段' : '',
      conflict: conflictKeys.has(o.offerKey),
    });

    if (online && !timed) {
      onlineNote.push({
        name: o.name,
        block: o.block,
        credit: o.credit,
        teacher: o.teacher,
      });
    }
  }

  for (const g of selectedGeneral()) {
    items.push({
      kind: g.online ? '网课/MOOC' : '通识',
      removeKind: 'general',
      key: g.gid,
      code: g.code,
      name: g.name,
      credit: g.credit,
      teacher: g.owner,
      block: generalBlock(g),
      category: g.online ? '校外网课/MOOC' : '校内通识',
      campus: g.online ? '线上' : '不限定',
      module: g.module,
      remark: g.remark,
      online: g.online,
      rows: [],
      conflict: false,
    });

    if (g.online) {
      onlineNote.push({
        name: g.name,
        block: generalBlock(g),
        credit: g.credit,
        teacher: g.owner,
      });
    }
  }

  if ($('selectedDetailCount')) $('selectedDetailCount').textContent = `${items.length} 门`;
  if ($('selectedMooc')) {
    $('selectedMooc').innerHTML = items.length
      ? items.map(detailCard).join('')
      : '<div class="meta">还没有已选课程；从左侧板块候选加入后会显示名称、老师、学分和上课信息。</div>';
  }

  const note = $('onlineNote');
  if (note) {
    note.style.display = onlineNote.length ? 'block' : 'none';
    note.innerHTML = onlineNote.length
      ? `<b>已选网课</b><div class="mooclist">${onlineNote.map((x) => `<div class="moocitem">${esc(blockTitle(x.block))} · ${fmt(x.credit)}学分<br><b>${esc(x.name)}</b><br>${esc(x.teacher || '未列教师')}</div>`).join('')}</div>`
      : '';
  }
}

export function renderGrid() {
  const rows = gridRows().filter((r) => weekOK(r) && !isMinorTextRow(r));
  const mainRows = rows.filter((r) => Number(r.weekday) <= 5);
  state.tableMode = 'main';

  const mainConflicts = renderGridInto('grid', mainRows, 5, false);
  if ($('view-table')) $('view-table').style.display = '';
  $('view-minor-table')?.classList.remove('show');
  $('mainTableBtn')?.classList.add('active');
  if ($('minorTableBtn')) {
    $('minorTableBtn').textContent = '';
    $('minorTableBtn').disabled = true;
  }

  renderSelectedMooc();
  return mainConflicts;
}
