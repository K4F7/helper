import {
  ensureRequiredSeeded,
  normalizeDirectOnlinePending,
  normalizeRequiredSameGroupPending,
} from '../services/actions.js';
import {
  selectedCreditStats,
  selectedDeliveryStats,
  selectedGeneral,
  selectedOfferings,
} from '../services/queries.js';
import { state } from '../state/store.js';
import { $ } from '../utils/dom.js';
import { arr, fmt } from '../utils/format.js';
import { renderPicker } from './picker.js';
import { renderBlocks, renderSelectedBlockSummary } from './sidebar.js';
import { renderGrid, renderPendingChoices, renderRisk, renderTags } from './timetable.js';

export function render() {
  ensureRequiredSeeded();
  normalizeDirectOnlinePending();
  normalizeRequiredSameGroupPending();

  const table = $('view-table');
  if (table) table.style.display = '';

  const undoBtn = $('undoBtn');
  if (undoBtn) {
    undoBtn.disabled = !arr(state.history).length;
    undoBtn.textContent = '撤回';
  }

  if ($('weekText')) $('weekText').textContent = String(state.week);
  if ($('week')) $('week').value = String(state.week);
  if ($('tableWeek')) $('tableWeek').textContent = String(state.week);
  if ($('classInfo')) {
    $('classInfo').textContent = state.currentClass
      ? `当前班级：${state.currentClass}；已按精确班级匹配固定课`
      : '尚未设置班级';
  }

  const off = selectedOfferings();
  const mo = selectedGeneral();
  const creditStats = selectedCreditStats(off, mo);
  const deliveryStats = selectedDeliveryStats(off, mo);

  if ($('selCredits')) $('selCredits').textContent = fmt(creditStats.credits);
  if ($('selCount')) $('selCount').textContent = String(creditStats.count);
  if ($('offlineCount')) $('offlineCount').textContent = String(deliveryStats.offline);
  if ($('onlineCount')) $('onlineCount').textContent = String(deliveryStats.online);

  renderTags();
  renderSelectedBlockSummary(off, mo);
  renderPendingChoices();
  const conflict = renderGrid();
  renderRisk(conflict);
  renderBlocks();
  renderPicker();
}
