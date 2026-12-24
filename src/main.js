import { getDataset, loadOptionalJsonDataset, setDataset } from './data/loader.js';
import {
  addDone,
  addKey,
  addMooc,
  addPendingCourse,
  delDone,
  hidePendingRow,
  loadClass,
  removeKey,
  removeMooc,
  removePendingCourse,
  removeSelectedRow,
  selectKey,
  setStateChangeListener,
  undo,
} from './services/actions.js';
import { saveState, state, uiState } from './state/store.js';
import { closeDrawer, openOffer, openPendingChoice, openRow } from './ui/drawer.js';
import { closePicker, openCourseChoice, openPicker, renderPicker } from './ui/picker.js';
import { render } from './ui/render.js';
import { setupSideDrag } from './ui/sidebar.js';
import { hideSuggests, renderClassSuggest, renderQuickSuggest } from './ui/suggest.js';
import { $, fillSelect } from './utils/dom.js';
import { esc, uniq } from './utils/format.js';

function populateDatasetSelects() {
  const { schedule, blocks } = getDataset();
  fillSelect('campus', uniq(schedule.map((r) => r.campus)));
  fillSelect('exam', uniq(schedule.map((r) => r.exam)));

  const doneBlock = $('doneBlock');
  if (doneBlock) {
    doneBlock.innerHTML = blocks.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
  }
}

function handleLoadClass(append) {
  const input = $('classInput')?.value.trim() || '';
  const resolved = loadClass(input, { append });
  if (resolved && $('classInput')) {
    $('classInput').value = resolved;
  }
}

function handleAddDone() {
  const ok = addDone({
    name: $('doneName')?.value || '',
    credit: $('doneCredit')?.value || 0,
    block: $('doneBlock')?.value || '',
    note: $('doneNote')?.value || '',
  });
  if (ok) {
    if ($('doneName')) $('doneName').value = '';
    if ($('doneCredit')) $('doneCredit').value = '';
    if ($('doneNote')) $('doneNote').value = '';
  }
}

function bindDelegatedClicks() {
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const suggestBtn = target.closest('[data-kind]');
    if (suggestBtn) {
      event.preventDefault();
      const { kind, value, key, block } = suggestBtn.dataset;
      if (kind === 'class') {
        if ($('classInput')) $('classInput').value = value || '';
        hideSuggests();
        handleLoadClass(false);
      } else if (kind === 'course' && block) {
        hideSuggests();
        openCourseChoice(block, value || '', render);
      } else if (kind === 'general' && key) {
        addMooc(key);
        hideSuggests();
        uiState.currentTab = 'table';
        render();
      } else {
        if ($('q')) $('q').value = value || '';
        hideSuggests();
        render();
      }
      return;
    }

    const actionEl = target.closest('[data-action]');
    if (actionEl) {
      const { action, key, block, name, id, rowId, closeDrawer: shouldClose } = actionEl.dataset;
      if (action === 'open-block') {
        event.preventDefault();
        event.stopPropagation();
      } else if (action === 'hide-pending-row') {
        event.stopPropagation();
      }

      switch (action) {
        case 'open-block':
          openPicker(block || '', render);
          break;
        case 'open-course-choice':
          openCourseChoice(block || '', name || '', render);
          break;
        case 'add-key':
          addKey(key || '');
          break;
        case 'remove-key':
          removeKey(key || '');
          break;
        case 'remove-selected-row':
          removeSelectedRow(rowId || '');
          break;
        case 'add-pending-course':
          addPendingCourse(key || '');
          break;
        case 'remove-pending-course':
          removePendingCourse(key || '');
          break;
        case 'hide-pending-row':
          hidePendingRow(rowId || '');
          break;
        case 'select-key':
          selectKey(key || '', rowId || '');
          break;
        case 'add-mooc':
          addMooc(key || '');
          break;
        case 'remove-mooc':
          removeMooc(key || '');
          break;
        case 'del-done':
          delDone(id || '');
          break;
        case 'open-offer':
          openOffer(key || '');
          break;
        default:
          break;
      }

      if (shouldClose === '1') closeDrawer();
      return;
    }

    const gridRowEl = target.closest('#grid [data-row], #minorGrid [data-row]');
    if (gridRowEl) {
      openRow(gridRowEl.dataset.row || '');
      return;
    }

    const gridPickEl = target.closest('#grid [data-pick], #minorGrid [data-pick]');
    if (gridPickEl) {
      selectKey(gridPickEl.dataset.pick || '', gridPickEl.dataset.pickRow || '');
      return;
    }

    const gridChoiceEl = target.closest('#grid [data-choice-rows], #minorGrid [data-choice-rows]');
    if (gridChoiceEl) {
      openPendingChoice(gridChoiceEl.dataset.choiceRows || '');
      return;
    }

    if (!target.closest('.search')) $('quickSuggest')?.classList.remove('show');
    if (!target.closest('#classInput') && !target.closest('#classSuggest')) {
      $('classSuggest')?.classList.remove('show');
    }
    if (!target.closest('.donebox')) $('donePanel')?.classList.remove('show');
  });
}

function setupControls() {
  populateDatasetSelects();

  if ($('week')) $('week').value = String(state.week);
  if ($('classInput')) $('classInput').value = state.currentClass || '';
  setupSideDrag();

  $('q')?.addEventListener('input', () => {
    renderQuickSuggest();
    render();
  });
  $('q')?.addEventListener('focus', renderQuickSuggest);

  $('classInput')?.addEventListener('input', renderClassSuggest);
  $('classInput')?.addEventListener('focus', renderClassSuggest);

  $('week')?.addEventListener('input', (e) => {
    state.week = Number(e.target.value);
    saveState();
    render();
  });

  $('prev')?.addEventListener('click', () => {
    state.week = Math.max(1, state.week - 1);
    if ($('week')) $('week').value = String(state.week);
    saveState();
    render();
  });

  $('next')?.addEventListener('click', () => {
    state.week = Math.min(20, state.week + 1);
    if ($('week')) $('week').value = String(state.week);
    saveState();
    render();
  });

  $('print')?.addEventListener('click', () => window.print());
  $('undoBtn')?.addEventListener('click', undo);

  $('mainTableBtn')?.addEventListener('click', () => {
    state.tableMode = 'main';
    saveState();
    render();
  });

  $('minorTableBtn')?.addEventListener('click', () => {
    state.tableMode = 'minor';
    saveState();
    render();
  });

  $('campus')?.addEventListener('change', render);
  $('exam')?.addEventListener('change', render);

  $('pickerClose')?.addEventListener('click', () => closePicker(render));
  $('pickerBack')?.addEventListener('click', () => closePicker(render));
  $('pickerQ')?.addEventListener('input', renderPicker);
  $('pickerDay')?.addEventListener('change', renderPicker);
  $('pickerPeriod')?.addEventListener('change', renderPicker);

  document.addEventListener('keydown', (e) => {
    const tag = String(document.activeElement?.tagName || '').toUpperCase();
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag);
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && String(e.key).toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      undo();
      return;
    }
    if (e.key === 'Escape') closePicker(render);
  });

  $('loadClass')?.addEventListener('click', () => handleLoadClass(false));
  $('appendClass')?.addEventListener('click', () => handleLoadClass(true));

  $('toggleDone')?.addEventListener('click', (e) => {
    e.stopPropagation();
    $('donePanel')?.classList.toggle('show');
  });
  $('addDone')?.addEventListener('click', handleAddDone);

  $('back')?.addEventListener('click', closeDrawer);
  $('close')?.addEventListener('click', closeDrawer);

  bindDelegatedClicks();
}

export function loadCoursesData(rawData) {
  setDataset(rawData);
  populateDatasetSelects();
  render();
}

async function bootstrap() {
  setStateChangeListener(render);
  await loadOptionalJsonDataset('./data/courses.json');
  setupControls();
  render();
}

bootstrap();
