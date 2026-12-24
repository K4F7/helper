import { useMemo, useState } from 'react';
import { blockTitle, deliveryLabel, examLabel } from '@/domain/classification';
import { fmtCredit } from '@/domain/format';
import { blockCandidates, directSelectCandidate } from '@/domain/selector';
import type { CandidateFilters, CandidateItem, IndexedDataset, UserState } from '@/domain/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Input } from './ui/input';

interface PickerDialogProps {
  open: boolean;
  block: string;
  initialQuery: string;
  dataset: IndexedDataset;
  state: UserState;
  filters: CandidateFilters;
  onClose: () => void;
  onAddKey: (offerKey: string) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddPendingCourse: (offerKey: string) => void;
  onRemovePendingCourse: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
}

export function PickerDialog({
  open,
  block,
  initialQuery,
  dataset,
  state,
  filters,
  onClose,
  onAddKey,
  onRemoveKey,
  onAddPendingCourse,
  onRemovePendingCourse,
  onAddMooc,
  onRemoveMooc,
}: PickerDialogProps) {
  const [query, setQuery] = useState(initialQuery);
  const [day, setDay] = useState(0);
  const [period, setPeriod] = useState(0);

  // Sync initialQuery when opening for a new course/block
  const [prevKey, setPrevKey] = useState(`${block}|${initialQuery}|${open}`);
  const currentKey = `${block}|${initialQuery}|${open}`;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    if (open) {
      setQuery(initialQuery);
      setDay(0);
      setPeriod(0);
    }
  }

  const items = useMemo(() => {
    if (!open || !block) return [];
    const list = blockCandidates(dataset, state, block, query, filters);
    if (!day && !period) return list;
    return list.filter((item) =>
      item.sessions.some(
        (s) =>
          (!day || s.weekday === day) &&
          (!period || (s.start > 0 && s.end > 0 && period >= s.start && period <= s.end)),
      ),
    );
  }, [block, dataset, day, filters, open, period, query, state]);

  const offline = items.filter((x) => !x.online);
  const campusOnline = items.filter((x) => x.online && x.webType === '校内网课');
  const externalOnline = items.filter((x) => x.online && x.webType === '校外网课');

  const renderCard = (item: CandidateItem) => {
    const isDirect = directSelectCandidate(item);
    const exam = examLabel(item);
    let actionLabel = '加入待排';
    let actionVariant: 'primary' | 'danger' = 'primary';
    let onAction = () => onAddPendingCourse(item.key);

    if (item.kind === 'course') {
      if (isDirect) {
        if (item.selected) {
          actionLabel = '移除';
          actionVariant = 'danger';
          onAction = () => onRemoveKey(item.key);
        } else {
          actionLabel = item.pending ? '确认加入' : '加入课表';
          actionVariant = 'primary';
          onAction = () => onAddKey(item.key);
        }
      } else if (item.pending) {
        actionLabel = '取消待排';
        actionVariant = 'danger';
        onAction = () => onRemovePendingCourse(item.key);
      } else if (item.selected) {
        actionLabel = '重新选时间';
        actionVariant = 'primary';
        onAction = () => onAddPendingCourse(item.key);
      }
    } else if (item.added) {
      actionLabel = '移除';
      actionVariant = 'danger';
      onAction = () => onRemoveMooc(item.key);
    } else {
      actionLabel = '加入课表';
      actionVariant = 'primary';
      onAction = () => onAddMooc(item.key);
    }

    const activeState = item.added || item.pending || item.selected;

    return (
      <article
        key={`${item.kind}-${item.key}`}
        className={`flex flex-col justify-between gap-2 rounded-lg border border-l-4 p-3 text-xs ${
          activeState
            ? 'border-brand-border bg-brand-soft/40'
            : 'border-line bg-surface'
        } ${item.online ? 'border-l-indigo-500' : 'border-l-brand'}`}
      >
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-sm font-semibold text-ink">{item.name}</span>
                <Badge variant="neutral" className="tabular-nums">
                  {fmtCredit(item.credit)} 学分
                </Badge>
                {item.pending ? <Badge variant="pending">待排</Badge> : null}
                {item.selected || item.added ? <Badge variant="brand">已选</Badge> : null}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-muted">
                {item.code} · {deliveryLabel(item)}
                {item.option ? ` · ${item.option}` : ''}
                {exam ? ` · ${exam}` : ''}
              </div>
            </div>
            <Button size="sm" variant={actionVariant} onClick={onAction}>
              {actionLabel}
            </Button>
          </div>

          {!item.online ? (
            <div className="text-[11px] text-muted">
              教师：<span className="text-ink">{item.teacher}</span>
              {item.place ? (
                <>
                  {' '}
                  · 地点：<span className="text-ink">{item.place}</span>
                </>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-1 pt-0.5">
            {item.sessions.length ? (
              <>
                {item.sessions.slice(0, 12).map((s, idx) => (
                  <span
                    key={`${s.period}-${idx}`}
                    className="rounded border border-line bg-subtle px-1.5 py-0.5 text-[11px] text-ink"
                  >
                    <strong className="text-brand">{s.period}</strong> · {s.weeks} · {s.place}
                  </span>
                ))}
                {item.sessions.length > 12 ? (
                  <span className="rounded border border-dashed border-line px-1.5 py-0.5 text-[11px] text-muted">
                    还有 {item.sessions.length - 12} 个时间段（加入待排后在课表点选）
                  </span>
                ) : null}
              </>
            ) : (
              <span className="rounded border border-line bg-subtle px-1.5 py-0.5 text-[11px] text-muted">
                无固定节次 · 自主安排
              </span>
            )}
          </div>
        </div>
      </article>
    );
  };

  const renderGroup = (title: string, groupItems: CandidateItem[], defaultOpen: boolean) => {
    if (!groupItems.length) return null;
    const shown = groupItems.slice(0, 90);
    return (
      <details open={defaultOpen} className="mb-3 space-y-2">
        <summary className="flex cursor-pointer items-center justify-between rounded-lg border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink">
          <span>{title}</span>
          <Badge variant="neutral" className="tabular-nums">
            {groupItems.length} 门
          </Badge>
        </summary>
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          {shown.map(renderCard)}
        </div>
        {groupItems.length > shown.length ? (
          <div className="rounded-lg border border-dashed border-line bg-subtle px-3 py-2 text-xs text-muted">
            本组还有 {groupItems.length - shown.length} 门未展示，请输入课程名、教师、地点或项目缩小范围。
          </div>
        ) : null}
      </details>
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={`${blockTitle(block)} · 候选课程`}
      description="线下课先「加入待排」，再到主课表点具体虚线块确认时间；无固定时间的网课会直接加入已选。"
    >
      <div className="grid grid-cols-1 items-center gap-2 border-b border-line bg-surface px-4 py-2.5 sm:grid-cols-[minmax(220px,1fr)_120px_120px_auto]">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="在当前板块内搜索课程、老师、地点、体育项目..."
        />
        <select
          value={day}
          onChange={(e) => setDay(Number(e.target.value))}
          className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
        >
          <option value={0}>全部星期</option>
          <option value={1}>周一</option>
          <option value={2}>周二</option>
          <option value={3}>周三</option>
          <option value={4}>周四</option>
          <option value={5}>周五</option>
          <option value={6}>周六</option>
          <option value={7}>周日</option>
        </select>
        <select
          value={period}
          onChange={(e) => setPeriod(Number(e.target.value))}
          className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
        >
          <option value={0}>全部节次</option>
          {Array.from({ length: 13 }, (_, idx) => idx + 1).map((p) => (
            <option key={p} value={p}>
              第 {p} 节
            </option>
          ))}
        </select>
        <Badge variant="brand" className="tabular-nums justify-self-end">
          {items.length} 门
        </Badge>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {items.length ? (
          <>
            {renderGroup('线下课程', offline, true)}
            {renderGroup('校内网课', campusOnline, offline.length === 0)}
            {renderGroup('校外网课 / MOOC', externalOnline, offline.length === 0 && campusOnline.length === 0)}
          </>
        ) : (
          <div className="rounded-lg border border-dashed border-line bg-subtle p-8 text-center text-xs text-muted">
            没有匹配的候选课程；可以清空搜索词、调整星期/节次筛选，或检查左侧校区/考核筛选。
          </div>
        )}
      </div>
    </Dialog>
  );
}
