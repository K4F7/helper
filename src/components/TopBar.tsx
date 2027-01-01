import { ChevronDown, RefreshCw } from "lucide-react";
import { memo, useMemo, useState } from "react";

import type { WorkflowTab } from "@/domain/candidates";
import { parseClassMeta } from "@/domain/classMatch";
import { DEFAULT_CREDIT_LIMIT } from "@/domain/constants";
import { fmtCredit } from "@/domain/format";
import { isFreshmanRegularUndergradClass, selectedStats } from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";
import type { CloudSyncController } from "@/services/cloudSync";

import { CloudSyncButton } from "./CloudSyncButton";
import { FeedbackPopover } from "./FeedbackPopover";
import { TopBarGuidePopover } from "./TopBarGuidePopover";
import { QuickTip } from "./ui/tooltip";

const TOPBAR_ACTION_BTN =
  "inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-surface px-2 text-[11px] font-medium text-muted transition hover:border-brand/60 hover:text-ink data-[state=open]:border-brand data-[state=open]:bg-brand-soft data-[state=open]:text-brand cursor-pointer";

interface TopBarProps {
  dataset: IndexedDataset;
  state: UserState;
  cloudSync: CloudSyncController;
  activeTab?: WorkflowTab;
  includeOverflow?: boolean;
  hasUpdate?: boolean;
  onReloadForUpdate?: () => void;
  onOpenSetup: () => void;
  onSetCreditLimit: (limit: number) => void;
}

export const TopBar = memo(
  ({
    dataset,
    state,
    cloudSync,
    activeTab,
    includeOverflow = false,
    hasUpdate = false,
    onReloadForUpdate,
    onOpenSetup,
    onSetCreditLimit,
  }: TopBarProps) => {
    const classMeta = useMemo(() => parseClassMeta(state.currentClass), [state.currentClass]);

    const isFreshman = isFreshmanRegularUndergradClass(state.currentClass);

    const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);

    const limit = state.creditLimit || DEFAULT_CREDIT_LIMIT;
    const [prevLimit, setPrevLimit] = useState(limit);
    const [limitDraft, setLimitDraft] = useState(String(limit));

    if (prevLimit !== limit) {
      setPrevLimit(limit);
      setLimitDraft(String(limit));
    }

    const overLimit = limit > 0 && stats.credits > limit;
    const remaining = Math.max(0, limit - stats.credits);

    const lockedPct = limit > 0 ? Math.min(100, (stats.lockedCredits / limit) * 100) : 0;

    const electivePct =
      limit > 0 ? Math.min(100 - lockedPct, (stats.electiveCredits / limit) * 100) : 0;

    return (
      <header className="no-print border-line bg-surface/95 sticky top-0 z-30 border-b backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-x-2 gap-y-2 px-3 py-2 sm:gap-3 sm:px-4">
          <button
            type="button"
            onClick={onOpenSetup}
            className="border-line bg-subtle text-ink hover:border-brand inline-flex h-8 max-w-[180px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition sm:max-w-[260px] sm:px-2.5"
          >
            {classMeta.grade ? (
              <span className="bg-brand-soft text-brand shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold">
                {classMeta.grade}级
              </span>
            ) : null}
            <span className="truncate">{state.currentClass}</span>
            <ChevronDown className="text-muted h-3.5 w-3.5 shrink-0" />
          </button>

          <div className="border-line/60 order-3 flex w-full basis-full flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 border-t pt-1.5 text-xs lg:order-none lg:w-auto lg:min-w-0 lg:flex-1 lg:basis-auto lg:justify-center lg:border-t-0 lg:pt-0">
            <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 whitespace-nowrap tabular-nums">
              <span className="text-muted">
                预选 <strong className="text-ink">{fmtCredit(stats.lockedCredits)}</strong>
              </span>
              <span className="text-line-strong">+</span>
              <span className="text-muted">
                自选 <strong className="text-brand">{fmtCredit(stats.electiveCredits)}</strong>
              </span>
              <span className="text-line-strong">=</span>
              <span className={`font-bold ${overLimit ? "text-danger" : "text-ink"}`}>
                {fmtCredit(stats.credits)}
              </span>
              <span className="text-muted">/</span>
              <label className="text-muted inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                上限
                <input
                  type="number"
                  min="1"
                  max="60"
                  step="0.5"
                  value={limitDraft}
                  onChange={(e) => {
                    setLimitDraft(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.currentTarget.blur();
                    } else if (e.key === "Escape") {
                      setLimitDraft(String(limit));
                      e.currentTarget.blur();
                    }
                  }}
                  onBlur={() => {
                    const num = Number(limitDraft);

                    if (limitDraft.trim() === "" || !Number.isFinite(num) || num < 1) {
                      setLimitDraft(String(limit));
                    } else {
                      const clamped = Math.min(60, num);
                      onSetCreditLimit(clamped);
                      setLimitDraft(String(clamped));
                    }
                  }}
                  className="border-line bg-subtle text-ink focus:border-brand focus:bg-surface h-6 w-12 rounded border px-1 text-center text-xs font-bold tabular-nums outline-none"
                />
                分
              </label>
            </div>

            <div className="bg-line hidden h-2 w-24 overflow-hidden rounded-full sm:flex xl:w-32">
              <div
                className="h-full bg-stone-500 transition-[width]"
                style={{ width: `${lockedPct}%` }}
              />
              <div
                className={`h-full transition-[width,background-color] ${overLimit ? "bg-danger" : "bg-brand"}`}
                style={{ width: `${electivePct}%` }}
              />
            </div>

            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums ${
                overLimit ? "bg-danger-soft text-danger" : "bg-brand-soft text-brand"
              }`}
            >
              {overLimit
                ? `超 ${fmtCredit(stats.credits - limit)} 分`
                : `余 ${fmtCredit(remaining)} 分`}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {hasUpdate ? (
              <QuickTip content="发现新版本，点击刷新即可更新（已选课表会自动保留）">
                <button
                  type="button"
                  onClick={onReloadForUpdate}
                  aria-label="发现新版本，点击刷新"
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-amber-400 bg-amber-100 px-2.5 text-[11px] font-semibold text-amber-900 shadow-2xs transition hover:border-amber-500 hover:bg-amber-200/80"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>有新版 · 刷新</span>
                </button>
              </QuickTip>
            ) : null}

            <CloudSyncButton sync={cloudSync} />

            <TopBarGuidePopover isFreshman={isFreshman} triggerClassName={TOPBAR_ACTION_BTN} />

            <FeedbackPopover
              dataset={dataset}
              state={state}
              activeTab={activeTab}
              includeOverflow={includeOverflow}
              totalCredits={stats.credits}
              triggerClassName={TOPBAR_ACTION_BTN}
            />
          </div>
        </div>
      </header>
    );
  }
);

TopBar.displayName = "TopBar";
