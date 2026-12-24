import { ChevronLeft, ChevronRight, Printer, Search, Undo2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { blockTitle, generalBlock } from '@/domain/classification';
import { fmtCredit } from '@/domain/format';
import { classHits, quickCourseHits, quickGeneralHits } from '@/domain/selector';
import type { CandidateFilters, IndexedDataset, UserState } from '@/domain/types';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  filters: CandidateFilters;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onLoadClass: (input: string, append: boolean) => string | null;
  onOpenCourseChoice: (block: string, query: string) => void;
  onAddMooc: (gid: string) => void;
  onSetWeek: (week: number) => void;
  onUndo: () => void;
  onAddDone: (item: { name: string; credit: number; block: string; note: string }) => boolean;
  onOpenImport: () => void;
}

export function TopBar({
  dataset,
  state,
  filters,
  searchQuery,
  onSearchChange,
  onLoadClass,
  onOpenCourseChoice,
  onAddMooc,
  onSetWeek,
  onUndo,
  onAddDone,
  onOpenImport,
}: TopBarProps) {
  const [classInput, setClassInput] = useState(state.currentClass);
  const [showClassSuggest, setShowClassSuggest] = useState(false);
  const [showQuickSuggest, setShowQuickSuggest] = useState(false);
  const [showDonePop, setShowDonePop] = useState(false);

  const [doneName, setDoneName] = useState('');
  const [doneCredit, setDoneCredit] = useState('');
  const [doneBlock, setDoneBlock] = useState(dataset.blocks[0] || '其他课程');
  const [doneNote, setDoneNote] = useState('');

  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setClassInput(state.currentClass);
  }, [state.currentClass]);

  useEffect(() => {
    if (dataset.blocks.length && !dataset.blocks.includes(doneBlock)) {
      setDoneBlock(dataset.blocks[0]);
    }
  }, [dataset.blocks, doneBlock]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setShowClassSuggest(false);
        setShowQuickSuggest(false);
        setShowDonePop(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const matchedClasses = showClassSuggest && classInput.trim() ? classHits(dataset, classInput) : [];
  const matchedCourses =
    showQuickSuggest && searchQuery.trim()
      ? quickCourseHits(dataset, state, searchQuery, filters)
      : [];
  const matchedGenerals =
    showQuickSuggest && searchQuery.trim() ? quickGeneralHits(dataset, searchQuery) : [];

  const handleTriggerClass = (append: boolean, override?: string) => {
    const target = override ?? classInput;
    const resolved = onLoadClass(target, append);
    if (resolved) setClassInput(resolved);
    setShowClassSuggest(false);
  };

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
      <div className="mx-auto grid max-w-[1680px] grid-cols-1 items-center gap-2.5 px-4 py-2.5 lg:grid-cols-[164px_minmax(250px,1.15fr)_minmax(220px,1fr)_auto]">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand text-xs font-bold text-white shadow-xs">
            选
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight text-ink">课表助手</div>
            <div className="truncate text-[11px] text-muted">
              {dataset.schedule.length
                ? `${dataset.meta.label} · ${dataset.schedule.length} 条`
                : '请先导入学校排课表'}
            </div>
          </div>
        </div>

        {/* 1. Class selector */}
        <div className="relative min-w-0">
          <div className="flex items-center gap-1.5">
            <Input
              value={classInput}
              onFocus={() => setShowClassSuggest(true)}
              onChange={(e) => {
                setClassInput(e.target.value);
                setShowClassSuggest(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTriggerClass(false);
              }}
              placeholder="1. 输入班级，如：软件工程241 / 会计学241"
            />
            <Button variant="primary" size="sm" onClick={() => handleTriggerClass(false)}>
              生成
            </Button>
            <Button size="sm" onClick={() => handleTriggerClass(true)}>
              追加
            </Button>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted">
            {state.currentClass
              ? `当前班级：${state.currentClass}`
              : '选择具体班级后自动载入固定必修课'}
          </div>

          {showClassSuggest && classInput.trim() ? (
            <div className="absolute left-0 right-0 top-[36px] z-40 max-h-72 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-lg">
              {matchedClasses.length ? (
                matchedClasses.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => handleTriggerClass(false, item.name)}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-brand-soft cursor-pointer"
                  >
                    <span className="font-medium text-ink">{item.name}</span>
                    <span className="tabular-nums text-[11px] text-muted">{item.count} 条排课</span>
                  </button>
                ))
              ) : (
                <div className="px-2.5 py-2 text-xs text-muted">
                  {dataset.classes.length ? '没有匹配的班级' : '尚未导入课表文件'}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* 2. Quick search */}
        <div className="relative min-w-0">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
            <Input
              value={searchQuery}
              onFocus={() => setShowQuickSuggest(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setShowQuickSuggest(true);
              }}
              placeholder="2. 搜索课程 / 老师 / 地点..."
              className="pl-8"
            />
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted">
            搜索同时过滤左侧板块候选，点击建议直达选课弹窗
          </div>

          {showQuickSuggest && searchQuery.trim() ? (
            <div className="absolute left-0 right-0 top-[36px] z-40 max-h-80 overflow-y-auto rounded-lg border border-line bg-surface p-1.5 shadow-lg">
              {matchedCourses.length > 0 ? (
                <div>
                  <div className="px-2 py-1 text-[11px] font-medium text-muted">排课表候选</div>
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
                        {c.count > 1 ? `${c.count} 个教学班 · ` : ''}
                        {c.teacher} · {fmtCredit(c.credit)}学分 ·{' '}
                        {c.blockCount > 1 ? '多个板块' : blockTitle(c.block)}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}

              {matchedGenerals.length > 0 ? (
                <div className="mt-1 border-t border-line pt-1">
                  <div className="px-2 py-1 text-[11px] font-medium text-muted">通识 / 校外网课</div>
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
                        {g.owner} · {fmtCredit(g.credit)}学分 · {generalBlock(g)}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null}

              {!matchedCourses.length && !matchedGenerals.length ? (
                <div className="px-2 py-2 text-xs text-muted">没有匹配的课程</div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {/* Week control */}
          <div className="flex items-center gap-1 rounded-lg border border-line bg-subtle px-1.5 py-0.5">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => onSetWeek(state.week - 1)}
              aria-label="上一周"
              className="h-6 w-6"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="tabular-nums min-w-[48px] text-center text-xs font-semibold text-ink">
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
            <input
              type="range"
              min={1}
              max={20}
              value={state.week}
              onChange={(e) => onSetWeek(Number(e.target.value))}
              className="w-16 accent-brand cursor-pointer"
              aria-label="选择周次"
            />
          </div>

          <Button
            variant={dataset.schedule.length ? 'default' : 'primary'}
            size="sm"
            onClick={onOpenImport}
          >
            <Upload className="h-3.5 w-3.5" />
            导入课表
          </Button>

          <Button size="sm" onClick={onUndo} disabled={!state.history.length} title="撤回 (⌘Z)">
            <Undo2 className="h-3.5 w-3.5" />
            撤回
          </Button>

          {/* Done course popover */}
          <div className="relative">
            <Button size="sm" onClick={() => setShowDonePop((v) => !v)}>
              已修
            </Button>
            {showDonePop ? (
              <div className="absolute right-0 top-9 z-40 w-72 space-y-2 rounded-xl border border-line bg-surface p-3 shadow-xl">
                <div className="text-xs font-semibold text-ink">录入已修课程学分</div>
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
                  placeholder="老师/成绩/备注（可空）"
                />
                <Button variant="primary" className="w-full" onClick={handleSubmitDone}>
                  加入已修
                </Button>
              </div>
            ) : null}
          </div>

          <Button size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            打印
          </Button>
        </div>
      </div>
    </header>
  );
}
