import { useEffect, useEffectEvent, useRef } from "react";

import type { WorkflowTab } from "@/domain/candidates";
import { sanitizeSearchQueryForEvent, trackEvent } from "@/services/telemetry";

export const useSlashSearchShortcut = (
  activeTab: WorkflowTab,
  searchInputRef: React.RefObject<HTMLInputElement | null>
) => {
  const slashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (document.querySelector('[role="dialog"]')) {
        return;
      }

      const el = document.activeElement;
      const tag = (el?.tagName ?? "").toUpperCase();
      const isEditable = el instanceof HTMLElement && el.isContentEditable;

      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || isEditable) {
        return;
      }

      if (activeTab === "locked" || !searchInputRef.current) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      const input = searchInputRef.current;

      if (slashTimerRef.current !== null) {
        window.clearTimeout(slashTimerRef.current);
      }

      slashTimerRef.current = window.setTimeout(() => {
        input.focus();
        input.select();
      }, 0);
    };

    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);

      if (slashTimerRef.current !== null) {
        window.clearTimeout(slashTimerRef.current);
      }
    };
  }, [activeTab, searchInputRef]);
};

export const useBackupEscShortcut = (
  backupTargetPrimary: string | null,
  onCancelPickBackup: () => void
) => {
  const handleCancelEvent = useEffectEvent(() => {
    onCancelPickBackup();
  });

  useEffect(() => {
    const shouldListen = backupTargetPrimary !== null && backupTargetPrimary !== "";

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) {
        handleCancelEvent();
      }
    };

    if (shouldListen) {
      window.addEventListener("keydown", onEsc);
    }

    return () => {
      if (shouldListen) {
        window.removeEventListener("keydown", onEsc);
      }
    };
  }, [backupTargetPrimary]);
};

interface ZeroResultTrackingOptions {
  readonly activeTab: WorkflowTab;
  readonly includeOverflow: boolean;
  readonly searchQuery: string;
  readonly visibleCount: number;
  readonly hasSlotFilter: boolean;
  readonly hasSubFilters: boolean;
  readonly crossTabHintCount: number;
  readonly hasOverflowHint: boolean;
}

export const useZeroResultTracking = ({
  activeTab,
  includeOverflow,
  searchQuery,
  visibleCount,
  hasSlotFilter,
  hasSubFilters,
  crossTabHintCount,
  hasOverflowHint,
}: ZeroResultTrackingOptions) => {
  const lastZeroQuerySigRef = useRef<string>("");

  useEffect(() => {
    const trimmed = searchQuery.trim();
    const sig = `${activeTab}::${includeOverflow ? "1" : "0"}::${trimmed.toLowerCase()}`;
    let timer: number | undefined;

    if (
      activeTab !== "locked" &&
      trimmed.length >= 2 &&
      visibleCount === 0 &&
      lastZeroQuerySigRef.current !== sig
    ) {
      timer = window.setTimeout(() => {
        lastZeroQuerySigRef.current = sig;
        trackEvent("catalog_search_zero_results", {
          active_tab: activeTab,
          include_overflow: includeOverflow,
          query_length: trimmed.length,
          query_redacted: sanitizeSearchQueryForEvent(trimmed),
          has_slot_filter: hasSlotFilter,
          has_sub_filters: hasSubFilters,
          hint_tab_count: crossTabHintCount,
          has_overflow_hint: hasOverflowHint,
        });
      }, 750);
    }

    return () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [
    activeTab,
    crossTabHintCount,
    hasOverflowHint,
    hasSlotFilter,
    hasSubFilters,
    includeOverflow,
    searchQuery,
    visibleCount,
  ]);
};
