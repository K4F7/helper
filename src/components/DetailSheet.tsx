import { blockTitle, rowBlock, rowOptionLabel } from '@/domain/classification';
import { formatPeriod, teachingClassKey, teachingClassRawKey } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import {
  rowAllowedForActiveClass,
  teachingClassLabel,
  teachingClassRows,
} from '@/domain/selector';
import type { IndexedDataset, IndexedScheduleRow, UserState } from '@/domain/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Sheet } from './ui/sheet';

export type DetailDrawerState =
  | { readonly kind: 'closed' }
  | { readonly kind: 'row'; readonly rowId: string | number }
  | { readonly kind: 'pending-group'; readonly ids: string };

interface DetailSheetProps {
  drawer: DetailDrawerState;
  dataset: IndexedDataset;
  state: UserState;
  onClose: () => void;
  onSelectKey: (offerKey: string, rowId: string | number) => void;
  onHidePendingRow: (rowId: string | number) => void;
  onRemoveSelectedRow: (rowId: string | number) => void;
}

export function DetailSheet({
  drawer,
  dataset,
  state,
  onClose,
  onSelectKey,
  onHidePendingRow,
  onRemoveSelectedRow,
}: DetailSheetProps) {
  if (drawer.kind === 'closed') {
    return null;
  }

  if (drawer.kind === 'row') {
    const row = dataset.schedule.find((x) => String(x.id) === String(drawer.rowId));
    if (!row) {
      return (
        <Sheet open onOpenChange={(o) => !o && onClose()} title="课程详情">
          <div className="text-xs text-muted">无记录</div>
        </Sheet>
      );
    }

    const pairs: Array<[string, string | undefined]> = [
      ['主讲教师', row.teacher],
      ['上课时间', `${formatPeriod(row)}${row.weeksRaw ? ` · ${row.weeksRaw}周` : ''}`],
      ['上课地点', [row.campus, row.place].filter(Boolean).join(' · ')],
      ['归属板块', blockTitle(rowBlock(row))],
      ['课程类别', row.category],
      ['考核方式', row.exam],
      ['授课方式', row.method],
      ['其他教师', row.otherTeachers],
      ['班号 / 班组', teachingClassRawKey(row)],
      ['项目 / 班名', row.className],
      ['合班信息', row.adminClass || row.classText],
      ['承担单位', row.unit],
      ['开课院系', row.college],
    ];

    const isSelected = state.selectedKeys.includes(row.offerKey);

    return (
      <Sheet
        open
        onOpenChange={(o) => !o && onClose()}
        title={row.name}
        subtitle={`${row.code} · ${row.teacher || '未列教师'} · ${fmtCredit(row.credit)}学分`}
      >
        <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
          {pairs
            .filter(([, val]) => Boolean(val))
            .map(([label, val]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="m-0 break-words text-ink">{val}</dd>
              </div>
            ))}
        </dl>

        {isSelected ? (
          <div className="mt-5 border-t border-line pt-4">
            <Button
              variant="danger"
              onClick={() => {
                onRemoveSelectedRow(row.id);
                onClose();
              }}
            >
              取消这个教学班全部时间
            </Button>
          </div>
        ) : null}
      </Sheet>
    );
  }

  // Pending group choice picker
  const idSet = new Set(
    drawer.ids
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

  const matchedRows = dataset.schedule
    .filter((r) => idSet.has(String(r.id)) && rowAllowedForActiveClass(r, state))
    .sort((a, b) =>
      String(rowOptionLabel(a) || a.teacher || a.classText).localeCompare(
        String(rowOptionLabel(b) || b.teacher || b.classText),
        'zh-Hans-CN',
      ),
    );

  const groupsMap = new Map<string, IndexedScheduleRow[]>();
  for (const r of matchedRows) {
    const key = teachingClassKey(r);
    if (!groupsMap.has(key)) {
      groupsMap.set(key, teachingClassRows(dataset, state, r));
    }
  }

  const choices = [...groupsMap.values()].sort((a, b) =>
    String(rowOptionLabel(a[0]) || a[0].teacher || a[0].classText).localeCompare(
      String(rowOptionLabel(b[0]) || b[0].teacher || b[0].classText),
      'zh-Hans-CN',
    ),
  );

  const first = matchedRows[0];

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={first ? first.name : '选择教学班'}
      subtitle={first ? `${first.code} · ${choices.length} 个教学班` : undefined}
    >
      <div className="space-y-2.5">
        {choices.map((group, idx) => {
          const r = group[0];
          const opt = rowOptionLabel(r);
          const badge = teachingClassLabel(dataset, state, r);
          const times = group
            .map((x) => `${formatPeriod(x)}${x.weeksRaw ? ` · ${x.weeksRaw}周` : ''}`)
            .join(' / ');
          const places = [...new Set(group.map((x) => [x.campus, x.place].filter(Boolean).join(' · ')).filter(Boolean))].join('；');

          return (
            <div
              key={`${r.offerKey}-${r.id}`}
              className="space-y-2 rounded-lg border border-pending-border bg-pending-soft/55 p-3 text-xs"
            >
              {/* Priority 1: Teacher (+ Sport option) */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold text-ink">{r.teacher || `候选 ${idx + 1}`}</span>
                  {opt ? <Badge variant="brand">{opt}</Badge> : null}
                  {badge ? <Badge variant="neutral">{badge}</Badge> : null}
                </div>
                <span className="tabular-nums text-[11px] font-semibold text-muted">
                  {fmtCredit(r.credit)}分
                </span>
              </div>

              {/* Priority 2: Time */}
              <div className="tabular-nums text-xs font-bold text-brand">
                {times || '时间待定'}
              </div>

              {/* Priority 3: Place & meta */}
              <div className="space-y-0.5 text-[11px] text-muted">
                {places ? <div>{places}</div> : null}
                <div>班号：{teachingClassRawKey(r) || '—'}</div>
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    onSelectKey(r.offerKey, r.id);
                    onClose();
                  }}
                >
                  选定
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    onHidePendingRow(r.id);
                    onClose();
                  }}
                >
                  隐藏
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
