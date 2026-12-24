import { ChevronDown, ChevronLeft, ChevronRight, Printer, Search, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { blockTitle, generalBlock } from '@/domain/classification';
import { fmtCredit } from '@/domain/format';
import { quickCourseHits, quickGeneralHits, selectedStats } from '@/domain/selector';
import type { CandidateFilters, IndexedDataset, UserState } from '@/domain/types';
import { Button } from './ui/button';
import { Input } from './ui/input';

export type MainViewMode = 'timetable' | 'list';

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  filters: CandidateFilters;
  searchQuery: string;
  viewMode: MainViewMode;
  onViewModeChange: (mode: MainViewMode) => void;
  onSearchChange: (q: string) => void;
  onOpenSetup: (tab?: 'class' | 'data') => void;
  onOpenCourseChoice: (block: string, query: string) => void;
  onAddMooc: (gid: string) => void;
  onSetWeek: (week: number) => void;
  onUndo: () => void;
  onAddDone: (item: { name: string; credit: number; block: string; note: string }) => boolean;
}

export function TopBar({
  dataset,
  state,
  filters,
  searchQuery,
  viewMode,
  onViewModeChange,
  onSearchChange,
  onOpenSetup,
  onOpenCourseChoice,
  onAddMooc,
  onSetWeek,
  onUndo,
  onAddDone,
}: TopBarProps) {
  const [showQuickSuggest, setShowQuickSuggest] = useState(false);
  const [showDonePop, setShowDonePop] = useState(false);

  const [doneName, setDoneName] = useState('');
  const [doneCredit, setDoneCredit] = useState('');
  const [doneBlock, setDoneBlock] = useState(dataset.blocks[0] || '其他课程');
  const [doneNote, setDoneNote] = useState('');

  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (dataset.blocks.length && !dataset.blocks.includes(doneBlock)) {
      setDoneBlock(dataset.blocks[0]);
    }
  }, [dataset.blocks, doneBlock]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setShowQuickSuggest(false);
        setShowDonePop(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const stats = selectedStats(dataset, state);
  const matchedCourses =
    showQuickSuggest && searchQuery.trim()
      ? quickCourseHits(dataset, state, searchQuery, filters)
      : [];
  const matchedGenerals =
    showQuickSuggest && searchQuery.trim() ? quickGeneralHits(dataset, searchQuery) : [];

  const handleSubmitDone = () => {
    const ok = onAddDone({
      name: doneName,
      credit: Number(doneCredit || 0),
      block: doneBlock,
      note: doneNote,
    });
    if (ok) {
      setDoneName('');
      setDoneCredit('');
      setDoneNote('');
      setShowDonePop(false);
    }
  };

  return (
    <header
      ref={headerRef}
      className="no-print sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2.5 px-4 py-2">
        {/* Left: compact class switcher + quick search */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenSetup('class')}
            className="inline-flex h-8 max-w-[240px] shrink-0 items-center gap-1.5 rounded-lg border border-line bg-subtle px-2.5 text-xs font-semibold text-ink transition hover:border-brand hover:bg-brand-soft/50 cursor-pointer"
          >
            <span className="truncate">{state.currentClass}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
          </button>

          <div className="relative w-full max-w-sm min-w-[180px]">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
            <Input
              value={searchQuery}
              onFocus={() => setShowQuickSuggest(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setShowQuickSuggest(true);
              }}
              placeholder="搜索课程 / 老师 / 地点"
              className="pl-8"
            />

            {showQuickSuggest && searchQuery.trim() ? (
              <div className="absolute left-0 right-0 top-[36px] z-40 max-h-80 overflow-y-auto rounded-lg border border-line bg-surface p-1.5 shadow-lg">
                {matchedCourses.length > 0 ? (
                  <div>
                    {matchedCourses.map((c) => (
                      <button
                        key={`${c.name}-${c.offerKey}`}
                        type="button"
                        onClick={() => {
                          setShowQuickSuggest(false);
                          onOpenCourseChoice(c.block, c.name);
                        }}
                        className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-brand-soft cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-ink">{c.name}</div>
                        <div className="text-[11px] text-muted">
                          {c.count > 1 ? `${c.count} 班 · ` : ''}
                          {c.teacher} · {fmtCredit(c.credit)}分 ·{' '}
                          {c.blockCount > 1 ? '多板块' : blockTitle(c.block)}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : null}

                {matchedGenerals.length > 0 ? (
                  <div className="mt-1 border-t border-line pt-1">
                    {matchedGenerals.map((g) => (
                      <button
                        key={g.gid}
                        type="button"
                        onClick={() => {
                          onAddMooc(g.gid);
                          setShowQuickSuggest(false);
                        }}
                        className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-brand-soft cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-ink">{g.name}</div>
                        <div className="text-[11px] text-muted">
                          {g.owner} · {fmtCredit(g.credit)}分 · {generalBlock(g)}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : null}

                {!matchedCourses.length && !matchedGenerals.length ? (
                  <div className="px-2 py-2 text-xs text-muted">无匹配课程</div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* Right: view switch + week + minimal actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Timetable / Selected List toggle */}
          <div className="inline-flex h-8 items-center rounded-lg border border-line bg-subtle p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onViewModeChange('timetable')}
              className={`h-full rounded-md px-2.5 font-medium transition cursor-pointer ${
                viewMode === 'timetable' ? 'bg-surface text-ink shadow-2xs' : 'text-muted hover:text-ink'
              }`}
            >
              课表
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              className={`tabular-nums h-full rounded-md px-2.5 font-medium transition cursor-pointer ${
                viewMode === 'list' ? 'bg-surface text-ink shadow-2xs' : 'text-muted hover:text-ink'
              }`}
            >
              已选 {stats.count}
            </button>
          </div>

          {/* Week stepper */}
          <div className="flex h-8 items-center gap-0.5 rounded-lg border border-line bg-subtle px-1">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => onSetWeek(state.week - 1)}
              aria-label="上一周"
              className="h-6 w-6"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="tabular-nums min-w-[46px] text-center text-xs font-semibold text-ink">
              第 {state.week} 周
            </span>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => onSetWeek(state.week + 1)}
              aria-label="下一周"
              className="h-6 w-6"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          <Button size="sm" onClick={onUndo} disabled={!state.history.length} title="撤回 (⌘Z)">
            <Undo2 className="h-3.5 w-3.5" />
            撤回
          </Button>

          <div className="relative">
            <Button size="sm" onClick={() => setShowDonePop((v) => !v)}>
              已修
            </Button>
            {showDonePop ? (
              <div className="absolute right-0 top-9 z-40 w-68 space-y-2 rounded-xl border border-line bg-surface p-3 shadow-xl">
                <div className="text-xs font-semibold text-ink">已修课程</div>
                <Input
                  value={doneName}
                  onChange={(e) => setDoneName(e.target.value)}
                  placeholder="课程名"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    value={doneCredit}
                    onChange={(e) => setDoneCredit(e.target.value)}
                    placeholder="学分"
                  />
                  <select
                    value={doneBlock}
                    onChange={(e) => setDoneBlock(e.target.value)}
                    className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-brand"
                  >
                    {dataset.blocks.map((b) => (
                      <option key={b} value={b}>
                        {blockTitle(b)}
                      </option>
                    ))}
                  </select>
                </div>
                <Input
                  value={doneNote}
                  onChange={(e) => setDoneNote(e.target.value)}
                  placeholder="备注"
                />
                <Button variant="primary" className="w-full" onClick={handleSubmitDone}>
                  添加
                </Button>
              </div>
            ) : null}
          </div>

          <Button size="icon" onClick={() => window.print()} title="打印">
            <Printer className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </header>
  );
}
