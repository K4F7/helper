import { getDataset } from '../data/loader.js';
import { blockTitle, rowBlock, rowOptionLabel } from '../domain/classification.js';
import { formatPeriod, teachingClassKey, teachingClassRawKey } from '../domain/courseMeta.js';
import {
  rowAllowedForActiveClass,
  teachingClassBadge,
  teachingClassRows,
} from '../services/queries.js';
import { state } from '../state/store.js';
import { $ } from '../utils/dom.js';
import { esc, fmt } from '../utils/format.js';

export function openOffer(offerKey) {
  const { offerMap } = getDataset();
  const row = offerMap.get(offerKey)?.rows?.[0];
  if (row) openRow(row.id);
}

export function openPendingChoice(ids) {
  const { schedule } = getDataset();
  const idSet = new Set(
    String(ids || '')
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  );

  const rows = schedule
    .filter((r) => idSet.has(String(r.id)) && rowAllowedForActiveClass(r))
    .sort((a, b) =>
      String(rowOptionLabel(a) || a.teacher || a.classText).localeCompare(
        String(rowOptionLabel(b) || b.teacher || b.classText),
        'zh-Hans-CN',
      ),
    );
  if (!rows.length) return;

  const first = rows[0];
  const groups = new Map();
  for (const row of rows) {
    const key = teachingClassKey(row);
    if (!groups.has(key)) groups.set(key, teachingClassRows(row));
  }

  const choices = [...groups.values()].sort((a, b) =>
    String(rowOptionLabel(a[0]) || a[0].teacher || a[0].classText).localeCompare(
      String(rowOptionLabel(b[0]) || b[0].teacher || b[0].classText),
      'zh-Hans-CN',
    ),
  );

  $('dTitle').textContent = `${first.name} · 选择具体教学班`;
  $('dSub').textContent = `${first.code} · ${choices.length} 个候选教学班`;

  const header =
    '<dt>说明</dt><dd>这里优先按 O 列“上课班组”选择教学班；O 列为空时再按上课班级代码。若一周有多次课，选中/取消都会同步处理这一组全部时间。</dd>';

  const cards = choices
    .map((group, index) => {
      const row = group[0];
      const label = rowOptionLabel(row) || row.teacher || row.classText || `候选 ${index + 1}`;
      const times = group
        .map(
          (x) =>
            `${formatPeriod(x)}${x.weeksRaw ? ` · ${x.weeksRaw}周` : ''}${x.place ? ` · ${x.place}` : ''}`,
        )
        .join('；');

      return `<dt>候选 ${index + 1}</dt><dd><div class="choice-detail"><b>${teachingClassBadge(row)}${esc(label)}</b><span>上课班组/班级代码：${esc(teachingClassRawKey(row) || '未列明')}</span><span>教师：${esc(row.teacher || '未列教师')}</span><span>时间：${esc(times || '时间待定')}</span><span>班级/项目：${esc(row.classText || '未列明')}</span><span>考核：${esc(row.exam || '未列明')} · ${fmt(row.credit)}学分</span><div class="choice-actions"><button class="btn primary" type="button" data-action="select-key" data-key="${esc(row.offerKey)}" data-row-id="${esc(row.id)}" data-close-drawer="1">选这个教学班</button><button class="btn danger" type="button" data-action="hide-pending-row" data-row-id="${esc(row.id)}" data-close-drawer="1">隐藏这个候选</button></div></div></dd>`;
    })
    .join('');

  $('dInfo').innerHTML = header + cards;
  $('drawer')?.classList.add('show');
}

export function openRow(id) {
  const { schedule } = getDataset();
  const row = schedule.find((x) => x.id === id || String(x.id) === String(id));
  if (!row) return;

  $('dTitle').textContent = row.name;
  $('dSub').textContent = `${row.code} · ${row.teacher || '未列教师'} · ${fmt(row.credit)}学分`;

  const pairs = [
    ['板块', blockTitle(rowBlock(row))],
    ['课程类别', row.category],
    ['考核方式', row.exam],
    ['授课方式', row.method],
    ['周次', row.weeksRaw],
    ['节次', row.periodRaw],
    ['校区', row.campus],
    ['地点', row.place],
    ['老师', row.teacher],
    ['其他老师', row.otherTeachers],
    ['班级', row.classText],
    ['承担单位', row.unit],
    ['院系', row.college],
  ];

  let html = pairs
    .filter((pair) => pair[1])
    .map((pair) => `<dt>${esc(pair[0])}</dt><dd>${esc(pair[1])}</dd>`)
    .join('');

  if (state.selectedKeys.includes(row.offerKey)) {
    html += `<dt>操作</dt><dd><button class="btn danger" type="button" data-action="remove-selected-row" data-row-id="${esc(row.id)}" data-close-drawer="1">取消这个教学班全部时间</button></dd>`;
  }

  $('dInfo').innerHTML = html;
  $('drawer')?.classList.add('show');
}

export function closeDrawer() {
  $('drawer')?.classList.remove('show');
}
