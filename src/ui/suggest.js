import { blockTitle, generalBlock } from '../domain/classification.js';
import { classHits, quickCourseHits, quickGeneralHits } from '../services/queries.js';
import { $ } from '../utils/dom.js';
import { esc, fmt } from '../utils/format.js';

export function hideSuggests() {
  ['quickSuggest', 'classSuggest'].forEach((id) => $(id)?.classList.remove('show'));
}

export function renderClassSuggest() {
  const box = $('classSuggest');
  const q = $('classInput')?.value.trim() || '';
  if (!box || !q) {
    box?.classList.remove('show');
    return;
  }

  const hits = classHits(q);
  box.innerHTML = hits.length
    ? hits
        .map(
          (c) =>
            `<button class="suggest-option" type="button" data-kind="class" data-value="${esc(c.name)}"><b>${esc(c.name)}</b><span>${c.count} 条排课记录</span></button>`,
        )
        .join('')
    : '<div class="meta">没有匹配班级</div>';
  box.classList.add('show');
}

export function renderQuickSuggest() {
  const box = $('quickSuggest');
  const q = $('q')?.value.trim() || '';
  if (!box || !q) {
    box?.classList.remove('show');
    return;
  }

  const courses = quickCourseHits(q);
  const generals = quickGeneralHits(q);
  let html = '';

  if (courses.length) {
    html +=
      '<div class="meta">相关课程名称</div>' +
      courses
        .map(
          (o) =>
            `<button class="suggest-option" type="button" data-kind="course" data-key="${esc(o.offerKey)}" data-block="${esc(o.block || '其他课程')}" data-value="${esc(o.name)}"><b>${esc(o.name)}</b><span>${o.count > 1 ? `${o.count} 个教学班 · ` : ''}${esc(o.teacher || '未列教师')} · ${fmt(o.credit)}学分 · ${esc(o.blockCount > 1 ? '多个板块' : blockTitle(o.block || '其他课程'))}</span></button>`,
        )
        .join('');
  }

  if (generals.length) {
    html +=
      '<div class="meta">通识 / 校外网课 / MOOC</div>' +
      generals
        .map(
          (g) =>
            `<button class="suggest-option" type="button" data-kind="general" data-key="${esc(g.gid)}" data-value="${esc(g.name)}"><b>${esc(g.name)}</b><span>${esc(g.owner)} · ${fmt(g.credit)}学分 · ${esc(generalBlock(g))}</span></button>`,
        )
        .join('');
  }

  box.innerHTML = html || '<div class="meta">没有匹配结果</div>';
  box.classList.add('show');
}
