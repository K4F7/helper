import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { blockTitle } from '@/domain/classification';
import { fmtCredit, uniq } from '@/domain/format';
import {
  blockCandidates,
  directSelectCandidate,
  selectedOfferings,
  selectedStats,
} from '@/domain/selector';
import type {
  CandidateFilters,
  CandidateItem,
  IndexedDataset,
  SessionPart,
  UserState,
} from '@/domain/types';
import { Input } from './ui/input';

export interface TimetablePreview {
  readonly name: string;
  readonly teacher: string;
  readonly sessions: readonly SessionPart[];
}

interface SidebarProps {
  dataset: IndexedDataset;
  state: UserState;
  filters: CandidateFilters;
  searchQuery: string;
  activeBlock: string;
  activeBlockQuery: string;
  onSelectBlock: (block: string, query?: string) => void;
  onSetCreditLimit: (limit: number) => void;
  onAddKey: (offerKey: string) => void;
  onSelectKey: (offerKey: string, rowId?: string | number) => void;
  onRemoveKey: (offerKey: string) => void;
  onAddPendingCourse: (offerKey: string) => void;
  onRemovePendingCourse: (offerKey: string) => void;
  onAddMooc: (gid: string) => void;
  onRemoveMooc: (gid: string) => void;
  onHoverPreview: (preview: TimetablePreview | null) => void;
}

interface GroupedTeacherClass {
  readonly offerKey: string;
  readonly teacher: string;
  readonly option: string;
  readonly sessions: SessionPart[];
}

function groupSessionsByTeacher(sessions: readonly SessionPart[]): GroupedTeacherClass[] {
  const map = new Map<string, GroupedTeacherClass>();
  for (const s of sessions) {
    const key = s.offerKey || `${s.teacher}|${s.option}`;
    const existing = map.get(key);
    if (existing) {
      existing.sessions.push(s);
    } else {
      map.set(key, {
        offerKey: s.offerKey,
        teacher: s.teacher,
        option: s.option,
        sessions: [s],
      });
    }
  }
  return [...map.values()];
}

export function Sidebar({
  dataset,
  state,
  filters,
  searchQuery,
  activeBlock,
  activeBlockQuery,
  onSelectBlock,
  onSetCreditLimit,
  onAddKey,
  onSelectKey,
  onRemoveKey,
  onAddPendingCourse,
  onRemovePendingCourse,
  onAddMooc,
  onRemoveMooc,
  onHoverPreview,
}: SidebarProps) {
  const [localQuery, setLocalQuery] = useState(activeBlockQuery);

  const [prevKey, setPrevKey] = useState(`${activeBlock}|${activeBlockQuery}`);
  const currentKey = `${activeBlock}|${activeBlockQuery}`;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    setLocalQuery(activeBlockQuery);
  }

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);
  const off = useMemo(() => selectedOfferings(dataset, state), [dataset, state]);

  const blockSummaries = useMemo(() => {
    return dataset.blocks
      .map((block) => {
        const candidates = blockCandidates(dataset, state, block, searchQuery, filters);
        const picked = off
          .filter((o) => o.block === block)
          .map((o) => ({
            key: o.offerKey,
            code: o.code,
            name: o.name,
            credit: o.credit,
            teacher: o.teacher || '—',
            times: uniq(o.times).slice(0, 2).join(' / '),
          }));

        const seen = new Set<string>();
        let pickedCredit = 0;
        for (const p of picked) {
          const id = `${p.code || p.key}|${p.name}`;
          if (seen.has(id)) continue;
          seen.add(id);
          pickedCredit += Number(p.credit) || 0;
        }

        return {
          block,
          candidatesCount: candidates.length,
          picked,
          pickedCredit,
        };
      })
      .filter((b) => b.candidatesCount > 0 || b.picked.length > 0);
  }, [dataset, filters, off, searchQuery, state]);

  const activeCandidates = useMemo(() => {
    if (!activeBlock) return [];
    return blockCandidates(dataset, state, activeBlock, localQuery || searchQuery, filters);
  }, [activeBlock, dataset, filters, localQuery, searchQuery, state]);

  const limit = state.creditLimit || 30;
  const overLimit = limit > 0 && stats.credits > limit;
  const remaining = Math.max(0, limit - stats.credits);
  const limitPct = limit > 0 ? Math.min(100, Math.round((stats.credits / limit) * 100)) : 0;

  const renderCandidateCard = (item: CandidateItem) => {
    const isDirect = directSelectCandidate(item);
    const teacherGroups = groupSessionsByTeacher(item.sessions);

    return (
      <article
        key={`${item.kind}-${item.key}`}
        onMouseEnter={() => {
          if (item.kind === 'course') {
            onHoverPreview({
              name: item.name,
              teacher: item.teacher,
              sessions: item.sessions,
            });
          }
        }}
        onMouseLeave={() => onHoverPreview(null)}
        className="rounded-lg border border-line bg-surface p-2.5 text-xs transition hover:border-line-strong"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <span className="truncate text-[13px] font-bold text-ink">{item.name}</span>
            <span className="tabular-nums shrink-0 text-[11px] font-medium text-muted">
              {fmtCredit(item.credit)}分
            </span>
          </div>

          {item.kind === 'course' && !isDirect ? (
            <button
              type="button"
              onClick={() =>
                item.pending ? onRemovePendingCourse(item.key) : onAddPendingCourse(item.key)
              }
              className={`shrink-0 text-[11px] font-medium cursor-pointer ${
                item.pending ? 'text-danger hover:underline' : 'text-muted hover:text-brand'
              }`}
            >
              {item.pending ? '取消待排' : '铺到课表'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (item.kind === 'general') {
                  if (item.added) onRemoveMooc(item.key);
                  else onAddMooc(item.key);
                } else if (item.selected) {
                  onRemoveKey(item.key);
                } else {
                  onAddKey(item.key);
                }
              }}
              className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                item.selected || item.added
                  ? 'border-danger-border text-danger hover:bg-danger-soft'
                  : 'border-brand bg-brand text-white hover:bg-brand-hover'
              }`}
            >
              {item.selected || item.added ? '移除' : '选定'}
            </button>
          )}
        </div>

        {teacherGroups.length > 0 ? (
          <div className="mt-2 space-y-1">
            {teacherGroups.slice(0, 6).map((tg) => {
              const isPicked = state.selectedKeys.includes(tg.offerKey);
              return (
                <div
                  key={tg.offerKey}
                  onMouseEnter={(e) => {
                    e.stopPropagation();
                    onHoverPreview({
                      name: tg.option ? `${item.name} · ${tg.option}` : item.name,
                      teacher: tg.teacher,
                      sessions: tg.sessions,
                    });
                  }}
                  className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 transition ${
                    isPicked
                      ? 'border-brand bg-brand-soft/75'
                      : 'border-line/70 bg-subtle/50 hover:border-brand/50 hover:bg-brand-soft/30'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <span className="truncate">{tg.teacher}</span>
                      {tg.option ? (
                        <span className="shrink-0 text-[11px] font-medium text-brand">
                          {tg.option}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] font-medium text-brand">
                      {tg.sessions.map((s, idx) => (
                        <span key={`${s.period}-${idx}`} className="tabular-nums">
                          {s.period}
                          <span className="ml-1 font-normal text-muted">{s.weeks}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  {item.kind === 'course' && !isDirect ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isPicked) onRemoveKey(tg.offerKey);
                        else onSelectKey(tg.offerKey, tg.sessions[0]?.rowId);
                      }}
                      className={`shrink-0 rounded-md border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                        isPicked
                          ? 'border-brand bg-brand text-white'
                          : 'border-line-strong bg-surface text-ink hover:border-brand hover:text-brand'
                      }`}
                    >
                      {isPicked ? '已选' : '选定'}
                    </button>
                  ) : null}
                </div>
              );
            })}
            {teacherGroups.length > 6 ? (
              <div className="pt-0.5 text-center text-[11px] text-muted">
                +{teacherGroups.length - 6} 个班
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mt-1 text-[11px] font-medium text-muted">{item.teacher}</div>
        )}
      </article>
    );
  };

  return (
    <aside className="no-print flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xs lg:h-[calc(100vh-64px)]">
      {/* Minimal Semester Credit Budget */}
      <div className="space-y-1.5 border-b border-line bg-subtle/70 px-3 py-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <span className="tabular-nums text-base font-bold text-ink">
              {fmtCredit(stats.credits)}
            </span>
            <span className="text-muted">/</span>
            <input
              type="number"
              min="1"
              max="60"
              step="0.5"
              value={limit}
              onChange={(e) => onSetCreditLimit(Number(e.target.value || 0))}
              aria-label="本学期学分上限"
              className="tabular-nums h-5 w-11 rounded border border-line bg-surface px-1 text-center text-xs font-semibold text-ink outline-none focus:border-brand"
            />
            <span className="text-[11px] text-muted">分</span>
          </div>

          <span
            className={`tabular-nums text-[11px] font-semibold ${
              overLimit ? 'text-danger' : 'text-brand'
            }`}
          >
            {overLimit
              ? `超 ${fmtCredit(stats.credits - limit)} 分`
              : `余 ${fmtCredit(remaining)} 分`}
          </span>
        </div>

        <div className="h-1.5 overflow-hidden rounded-full bg-line">
          <div
            className={`h-full rounded-full transition-all ${overLimit ? 'bg-danger' : 'bg-brand'}`}
            style={{ width: `${limitPct}%` }}
          />
        </div>
      </div>

      {activeBlock ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-2 border-b border-line px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onHoverPreview(null);
                  onSelectBlock('');
                }}
                className="inline-flex min-w-0 items-center gap-1 text-xs font-bold text-ink hover:text-brand cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{blockTitle(activeBlock)}</span>
              </button>
              <span className="tabular-nums shrink-0 text-[11px] text-muted">
                {activeCandidates.length} 门
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
              <Input
                value={localQuery}
                onChange={(e) => setLocalQuery(e.target.value)}
                placeholder="搜课程 / 老师"
                className="pl-8"
              />
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {activeCandidates.length ? (
              activeCandidates.slice(0, 80).map(renderCandidateCard)
            ) : (
              <div className="py-8 text-center text-xs text-muted">无匹配课程</div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {blockSummaries.map((b) => (
            <div
              key={b.block}
              className="overflow-hidden rounded-lg border border-line bg-surface transition hover:border-line-strong"
            >
              <button
                type="button"
                onClick={() => onSelectBlock(b.block, '')}
                className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-subtle/60 cursor-pointer"
              >
                <span className="truncate text-xs font-bold text-ink">
                  {blockTitle(b.block)}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="tabular-nums text-xs font-semibold text-brand">
                    {fmtCredit(b.pickedCredit)} 分
                  </span>
                  <ChevronRight className="h-3.5 w-3.5 text-muted" />
                </div>
              </button>

              {b.picked.length > 0 ? (
                <div className="space-y-1 border-t border-line/70 bg-subtle/30 px-3 py-1.5">
                  {b.picked.map((p) => (
                    <div
                      key={p.key}
                      className="flex items-start justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-ink">
                          {p.name}{' '}
                          <span className="font-normal text-muted">· {p.teacher}</span>
                        </div>
                        {p.times ? (
                          <div className="tabular-nums truncate text-[10px] text-brand">
                            {p.times}
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveKey(p.key)}
                        className="shrink-0 px-1 text-muted hover:text-danger cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
