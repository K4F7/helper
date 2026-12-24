import { blockTitle, deliveryLabel, examLabel } from '../domain/classification.js';
import { activeClassQuery, blockCandidates, directSelectCandidate } from '../services/queries.js';
import { saveState, state, uiState } from '../state/store.js';
import { $ } from '../utils/dom.js';
import { esc, fmt } from '../utils/format.js';

export function pickerIsOpen() {
  return Boolean($('pickerModal')?.classList.contains('show'));
}

export function resetPickerFilters() {
  if ($('pickerDay')) $('pickerDay').value = '';
  if ($('pickerPeriod')) $('pickerPeriod').value = '';
}

export function resetPickerGroups() {
  uiState.pickerOpenGroups = new Set();
}

export function setPickerGroupOpen(title, open) {
  if (open) uiState.pickerOpenGroups.add(title);
  else uiState.pickerOpenGroups.delete(title);
}

export function candidateMatchesPickerTime(item) {
  const day = Number($('pickerDay')?.value || 0);
  const period = Number($('pickerPeriod')?.value || 0);
  if (!day && !period) return true;
  return (item.sessions || []).some(
    (s) =>
      (!day || s.weekday === day) &&
      (!period || (s.start && s.end && period >= s.start && period <= s.end)),
  );
}

export function candidateAction(item) {
  if (item.kind === 'course') {
    if (directSelectCandidate(item)) {
      if (item.selected) return ['remove-key', '移除', 'danger'];
      return ['add-key', item.pending ? '确认加入' : '加入课表', 'primary'];
    }
    if (item.pending) return ['remove-pending-course', '取消待排', 'danger'];
    if (item.selected) return ['add-pending-course', '重新选时间', 'primary'];
    return ['add-pending-course', '加入待排', 'primary'];
  }
  return item.added ? ['remove-mooc', '移除', 'danger'] : ['add-mooc', '加入课表', 'primary'];
}

export function candidateNote(item) {
  if (item.online) return '';
  if (item.kind === 'course' && !item.classScoped) return '';
  const q = activeClassQuery();
  if (q && item.kind === 'course') return `适用当前班级：${q}`;
  return item.classText ? String(item.classText) : '';
}

export function showCandidateSessions(item) {
  if (!item.online) return true;
  return (item.sessions || []).some((s) => s.weekday || s.start);
}

export function mainCandidateHtml(item) {
  const [action, label, kind] = candidateAction(item);
  const sessions = item.sessions || [];
  const shownSessions = sessions.slice(0, 18);
  const note = candidateNote(item);
  const exam = examLabel(item);
  const showSessions = showCandidateSessions(item);
  const status = item.pending
    ? ' · 待排'
    : item.selected
      ? directSelectCandidate(item)
        ? ' · 已加入'
        : ' · 已定时间'
      : '';

  const sessionHtml = sessions.length
    ? shownSessions
        .map((s) => `<li><b>${esc(s.period)}</b><span>${esc(s.weeks)}</span><span>${esc(s.place)}</span></li>`)
        .join('') +
      (sessions.length > shownSessions.length
        ? `<li><b>还有 ${sessions.length - shownSessions.length} 个时间</b><span>可用星期/节次筛选</span><span>加入待排后在课表点选</span></li>`
        : '')
    : '<li><b>无固定</b><span>自主安排</span><span>加入后显示在课表下方网课备注</span></li>';

  const metaRows = [
    exam ? `<div><dt>考核方式</dt><dd>${esc(exam)}</dd></div>` : '',
    !item.online ? `<div><dt>教师</dt><dd>${esc(item.teacher || '未列教师')}</dd></div>` : '',
    !item.online && item.place ? `<div><dt>地点概览</dt><dd>${esc(item.place)}</dd></div>` : '',
  ]
    .filter(Boolean)
    .join('');

  const bottomAction = `<div class="selected-actions"><button class="btn ${kind}" type="button" data-action="${action}" data-key="${esc(item.key)}">${label}</button></div>`;

  return `<article class="candidate-main-card ${item.online ? 'online' : ''} ${item.added || item.pending || item.selected ? 'added' : ''}"><div><div class="option">${esc(deliveryLabel(item))}${item.option ? ` · ${esc(item.option)}` : ''}${status}</div><h3>${esc(item.name)} <span class="pill">${fmt(item.credit)}学分</span></h3><div class="meta">${esc(item.code || '')} · ${esc(blockTitle(item.block || ''))}</div></div>${metaRows ? `<dl class="candidate-main-meta">${metaRows}</dl>` : ''}${showSessions ? `<div class="subhead">可选开课时间</div><ul class="candidate-sessions">${sessionHtml}</ul>` : ''}${note ? `<div class="candidate-main-note">${esc(note)}</div>` : ''}${bottomAction}</article>`;
}

export function candidateGroupHtml(title, items) {
  if (!items.length) return '';
  const shown = items.slice(0, 90);
  const open = uiState.pickerOpenGroups.has(title) ? ' open' : '';
  return `<details class="candidate-group"${open} data-group-title="${esc(title)}"><summary class="candidate-group-head"><b>${esc(title)}</b><span class="pill">${items.length} 门 · ${open ? '已展开' : '点击展开'}</span></summary><div class="candidate-grid">${shown.map(mainCandidateHtml).join('')}</div>${items.length > shown.length ? `<div class="candidate-more">本组还有 ${items.length - shown.length} 门未显示，请输入课程名、老师、地点或项目继续缩小范围。</div>` : ''}</details>`;
}

export function renderPicker() {
  const modal = $('pickerModal');
  if (!modal || !pickerIsOpen()) return;

  const q = $('pickerQ').value.trim();
  const items = (uiState.pickerBlock ? blockCandidates(uiState.pickerBlock, q) : []).filter(
    candidateMatchesPickerTime,
  );
  const offline = items.filter((x) => !x.online);
  const campusOnline = items.filter((x) => x.online && x.webType === '校内网课');
  const externalOnline = items.filter((x) => x.online && x.webType === '校外网课');

  $('pickerTitle').textContent = `${blockTitle(uiState.pickerBlock)}候选课程`;
  $('pickerSub').textContent =
    '线下课先加入待排，再到课表里点具体时间块；无固定时间的网课会直接加入已选。';
  $('pickerCount').textContent = `${items.length} 门`;

  const listEl = $('pickerList');
  listEl.innerHTML = items.length
    ? candidateGroupHtml('线下课程', offline) +
      candidateGroupHtml('校内网课', campusOnline) +
      candidateGroupHtml('校外网课', externalOnline)
    : '<div class="candidate-empty">没有匹配候选课；可以清空搜索词、星期/节次筛选，或调整左侧校区/考核筛选。</div>';

  listEl.querySelectorAll('details[data-group-title]').forEach((details) => {
    details.addEventListener('toggle', () => {
      setPickerGroupOpen(details.dataset.groupTitle, details.open);
    });
  });
}

export function openPicker(block, onRender) {
  uiState.pickerBlock = block;
  state.activeBlock = block;
  saveState();
  if ($('pickerQ')) $('pickerQ').value = '';
  resetPickerFilters();
  resetPickerGroups();
  $('pickerModal')?.classList.add('show');
  onRender?.();
  renderPicker();
}

export function openCourseChoice(block, query, onRender) {
  uiState.pickerBlock = block;
  state.activeBlock = block;
  saveState();
  if ($('pickerQ')) $('pickerQ').value = query || '';
  resetPickerFilters();
  resetPickerGroups();
  $('pickerModal')?.classList.add('show');
  onRender?.();
  if ($('pickerQ')) $('pickerQ').value = query || '';
  renderPicker();
}

export function closePicker(onRender) {
  const modal = $('pickerModal');
  if (!modal || !modal.classList.contains('show')) return;
  modal.classList.remove('show');
  uiState.pickerBlock = '';
  state.activeBlock = '';
  saveState();
  onRender?.();
}
