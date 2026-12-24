import { AlertCircle, AlertTriangle, CheckCircle2, Clock3, Upload, X } from 'lucide-react';
import { useMemo } from 'react';
import { isOnlineRows, isUnavailableGeneral } from '@/domain/classification';
import { conflictWarnings, crossCampusWarnings } from '@/domain/risks';
import {
  ambiguousRequiredGroups,
  pendingCourseGroups,
  selectedGeneral,
  selectedRows,
  visibleRows,
} from '@/domain/selector';
import type { IndexedDataset, UserState } from '@/domain/types';
import { Button } from './ui/button';

interface RiskStripProps {
  dataset: IndexedDataset;
  state: UserState;
  noticeMessage: string | null;
  onDismissNotice: () => void;
  onOpenImport: () => void;
  onRemovePendingCourse: (offerKey: string) => void;
  onOpenCourseChoice: (block: string, name: string) => void;
}

export function RiskStrip({
  dataset,
  state,
  noticeMessage,
  onDismissNotice,
  onOpenImport,
  onRemovePendingCourse,
  onOpenCourseChoice,
}: RiskStripProps) {
  const visible = useMemo(() => visibleRows(dataset, state), [dataset, state]);
  const conflicts = useMemo(() => conflictWarnings(visible), [visible]);
  const cross = useMemo(() => crossCampusWarnings(visible), [visible]);
  const plannedPending = useMemo(() => pendingCourseGroups(dataset, state), [dataset, state]);
  const ambiguousReq = useMemo(() => ambiguousRequiredGroups(dataset, state), [dataset, state]);
  const unavailable = useMemo(
    () => selectedGeneral(dataset, state).filter(isUnavailableGeneral),
    [dataset, state],
  );
  const untimedOffline = useMemo(
    () =>
      selectedRows(dataset, state).filter(
        (r) => (!r.weekday || !r.start || !r.end) && !isOnlineRows([r]),
      ),
    [dataset, state],
  );

  const hasDataset = dataset.schedule.length > 0 || dataset.general.length > 0;
  const allPending = [...plannedPending, ...ambiguousReq];

  return (
    <div className="no-print space-y-2">
      {noticeMessage ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-brand-border bg-brand-soft px-3 py-1.5 text-xs text-brand">
          <span>{noticeMessage}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            className="rounded p-0.5 hover:bg-brand/10 cursor-pointer"
            aria-label="关闭提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {!hasDataset ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border bg-brand-soft/70 px-3.5 py-2.5 text-xs">
          <div className="space-y-0.5">
            <div className="font-semibold text-brand">尚未导入排课表</div>
            <div className="text-muted">
              点击右侧按钮上传学校导出的 `.xls` / `.xlsx` 预排课表（如《262学期预排课表.xls》），数据仅保存在本地浏览器。
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={onOpenImport}>
            <Upload className="h-3.5 w-3.5" />
            立即导入 Excel
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {conflicts.length > 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1 text-xs text-danger">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <strong className="shrink-0">{conflicts.length} 处冲突</strong>
              <span className="max-w-[420px] truncate">{conflicts.slice(0, 2).join('；')}</span>
            </div>
          ) : null}

          {cross.length > 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-warn-border bg-warn-soft px-2.5 py-1 text-xs text-warn">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <strong className="shrink-0">{cross.length} 处跨校区</strong>
              <span className="max-w-[380px] truncate">{cross.slice(0, 2).join('；')}</span>
            </div>
          ) : null}

          {allPending.length > 0 ? (
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-pending-border bg-pending-soft px-2.5 py-1 text-xs text-pending">
              <Clock3 className="h-3.5 w-3.5 shrink-0" />
              <strong>{allPending.length} 门待定时间</strong>
              {allPending.slice(0, 4).map((g) => (
                <span
                  key={g.id}
                  className="inline-flex items-center gap-1 rounded-md border border-pending-border/80 bg-surface px-1.5 py-0.5 text-[11px] text-ink"
                >
                  {g.name}
                  {g.kind === 'planned' ? (
                    <button
                      type="button"
                      onClick={() => onRemovePendingCourse(g.keys[0])}
                      className="text-danger hover:underline cursor-pointer"
                      title="取消待排"
                    >
                      ×
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenCourseChoice(g.block, g.name)}
                      className="text-brand hover:underline cursor-pointer"
                    >
                      选班
                    </button>
                  )}
                </span>
              ))}
            </div>
          ) : null}

          {unavailable.length > 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1 text-xs text-danger">
              <strong>{unavailable.length} 门可能不可选</strong>
              <span>{unavailable.map((g) => g.name).join('、')}</span>
            </div>
          ) : null}

          {untimedOffline.length > 0 ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-subtle px-2.5 py-1 text-xs text-muted">
              <span>{untimedOffline.length} 条排课无固定节次（见下方核对卡片）</span>
            </div>
          ) : null}

          {!conflicts.length && !cross.length && !allPending.length && !unavailable.length ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-2.5 py-1 text-xs text-brand">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {state.currentClass
                ? `第 ${state.week} 周无时间冲突与跨校区风险`
                : '已加载课表，请在顶部选择班级生成固定课表'}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
