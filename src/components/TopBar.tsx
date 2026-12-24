import { ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { blockTitle } from '@/domain/classification';
import { quickCourseHits } from '@/domain/selector';
import type { CandidateFilters, IndexedDataset, UserState } from '@/domain/types';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  filters: CandidateFilters;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenSetup: () => void;
  onOpenCourseChoice: (block: string, query: string) => void;
  onSetWeek: (week: number) => void;
}

export function TopBar({
  dataset,
  state,
  filters,
  searchQuery,
  onSearchChange,
  onOpenSetup,
  onOpenCourseChoice,
  onSetWeek,
}: TopBarProps) {
  const [showSuggest, setShowSuggest] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setShowSuggest(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const matchedCourses =
    showSuggest && searchQuery.trim()
      ? quickCourseHits(dataset, state, searchQuery, filters)
      : [];

  return (
    <header
      ref={headerRef}
      className="no-print sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 px-4 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSetup}
            className="inline-flex h-8 max-w-[240px] shrink-0 items-center gap-1.5 rounded-lg border border-line bg-subtle px-2.5 text-xs font-semibold text-ink transition hover:border-brand cursor-pointer"
          >
            <span className="truncate">{state.currentClass}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
          </button>

          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
            <Input
              value={searchQuery}
              onFocus={() => setShowSuggest(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setShowSuggest(true);
              }}
              placeholder="搜索课程 / 老师"
              className="pl-8"
            />

            {showSuggest && searchQuery.trim() ? (
              <div className="absolute left-0 right-0 top-[36px] z-40 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-lg">
                {matchedCourses.length > 0 ? (
                  matchedCourses.map((c) => (
                    <button
                      key={`${c.name}-${c.offerKey}`}
                      type="button"
                      onClick={() => {
                        setShowSuggest(false);
                        onOpenCourseChoice(c.block, c.name);
                      }}
                      className="block w-full rounded-md px-2.5 py-1.5 text-left hover:bg-brand-soft cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-ink">
                        {c.name}{' '}
                        <span className="font-normal text-muted">· {c.teacher}</span>
                      </div>
                      <div className="text-[11px] text-muted">{blockTitle(c.block)}</div>
                    </button>
                  ))
                ) : (
                  <div className="px-2.5 py-2 text-xs text-muted">无匹配课程</div>
                )}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-line bg-subtle px-1">
          <Button
            size="icon"
            variant="ghost"
            onClick={() => onSetWeek(state.week - 1)}
            aria-label="上一周"
            className="h-6 w-6"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span className="tabular-nums min-w-[44px] text-center text-xs font-semibold text-ink">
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
      </div>
    </header>
  );
}
