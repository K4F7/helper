import { blockTitle, examLabel, isOnlineRows, rowBlock, rowOptionLabel } from '@/domain/classification';
import { formatPeriod, teachingClassKey } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import { formatCourseCode } from '@/domain/selectionSummary';
import {
  findScheduleRowById,
  rowAllowedForActiveClass,
  teachingClassRows,
  unlockedAdminCourseIds,
} from '@/domain/selector';
import type { IndexedDataset, IndexedScheduleRow, UserState } from '@/domain/types';
import { CopyCodeChip } from './CopyCodeChip';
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
    const row = findScheduleRowById(dataset, drawer.rowId);
    if (!row) return null;

    const isSelected = state.selectedKeys.includes(row.offerKey);
    const isLocked = state.lockedKeys.includes(row.offerKey);
    const opt = rowOptionLabel(row);
    const exam = examLabel({ exam: row.exam || '', category: row.category, online: isOnlineRows([row]) });
    const codeStr = formatCourseCode(row.code, String(row.classCode || '').trim());

    return (
      <Sheet
        open
        onOpenChange={(o) => !o && onClose()}
        title={opt ? `${row.name} · ${opt}` : row.name}
        subtitle={`${row.teacher || '—'} · ${fmtCredit(row.credit)}学分`}
      >
        <dl className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 text-xs">
          <dt className="text-muted">编号</dt>
          <dd className="m-0">
            {codeStr ? (
              <CopyCodeChip code={codeStr} />
            ) : (
              <span className="text-muted">—</span>
            )}
          </dd>

          <dt className="text-muted">教师</dt>
          <dd className="m-0 font-semibold text-ink">{row.teacher || '—'}</dd>

          <dt className="text-muted">考核</dt>
          <dd className="m-0 font-semibold text-ink">{exam || '未标明'}</dd>

          <dt className="text-muted">时间</dt>
          <dd className="tabular-nums m-0 font-semibold text-brand">{formatPeriod(row)}</dd>

          <dt className="text-muted">周次</dt>
          <dd className="tabular-nums m-0 text-ink">{row.weeksRaw ? `${row.weeksRaw}周` : '未标明'}</dd>

          <dt className="text-muted">地点</dt>
          <dd className="m-0 text-ink">{[row.campus, row.place].filter(Boolean).join(' · ') || '—'}</dd>

          <dt className="text-muted">板块</dt>
          <dd className="m-0 text-ink">{blockTitle(rowBlock(row))}</dd>
        </dl>

        {isLocked ? (
          <div className="mt-5 border-t border-line pt-4 text-xs text-muted">
            行政预选课
          </div>
        ) : isSelected ? (
          <div className="mt-5 border-t border-line pt-4">
            <Button
              variant="danger"
              onClick={() => {
                onRemoveSelectedRow(row.id);
                onClose();
              }}
            >
              退选
            </Button>
          </div>
        ) : null}
      </Sheet>
    );
  }

  const idSet = new Set(
    drawer.ids
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

  const unlockedIds = unlockedAdminCourseIds(dataset, state);
  const matchedRows = dataset.schedule
    .filter((r) => idSet.has(String(r.id)) && rowAllowedForActiveClass(r, state, unlockedIds))
    .sort((a, b) =>
      String(rowOptionLabel(a) || a.teacher).localeCompare(
        String(rowOptionLabel(b) || b.teacher),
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

  const choices = [...groupsMap.values()];
  const first = matchedRows[0];

  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={first ? first.name : '选择教学班'}
      subtitle={first ? `${choices.length} 个班可选` : undefined}
    >
      <div className="space-y-2.5">
        {choices.map((group, idx) => {
          const r = group[0];
          const opt = rowOptionLabel(r);
          const times = [...new Set(group.map((x) => formatPeriod(x)))].join(' / ');
          const places = [
            ...new Set(
              group
                .map((x) => [x.campus, x.place].filter(Boolean).join(' · '))
                .filter(Boolean),
            ),
          ].join('；');

          return (
            <div
              key={`${r.offerKey}-${r.id}`}
              className="space-y-2 rounded-lg border border-pending-border bg-pending-soft/50 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-ink">{r.teacher || `班 ${idx + 1}`}</span>
                  {opt ? <Badge variant="brand">{opt}</Badge> : null}
                </div>
                <span className="tabular-nums text-[11px] font-semibold text-muted">
                  {fmtCredit(r.credit)}分
                </span>
              </div>

              <div className="tabular-nums text-xs font-bold text-brand">{times || '时间待定'}</div>
              {places ? <div className="text-[11px] text-muted">{places}</div> : null}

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
