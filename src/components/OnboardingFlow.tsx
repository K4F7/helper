import {
  ArrowLeft,
  Check,
  CloudDownload,
  FileSpreadsheet,
  Search,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { parseClassMeta } from "@/domain/classMatch";
import { classHits } from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { IndexedDataset } from "@/domain/types";
import { trackEvent } from "@/services/telemetry";

import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface OnboardingFlowProps {
  dataset: IndexedDataset;
  importing: boolean;
  importError: string | null;
  remoteUrl?: string;
  onImportFile: (file: File) => Promise<boolean>;
  onLoadRemote: () => Promise<boolean>;
  onSelectClass: (className: string) => void;
}

interface MajorGroup {
  readonly major: string;
  readonly classes: readonly { name: string; count: number }[];
}

interface OnboardingImportCardProps {
  readonly inputRef: React.RefObject<HTMLInputElement | null>;
  readonly importing: boolean;
  readonly dragging: boolean;
  readonly busyAction: "file" | "remote" | null;
  readonly remoteUrl?: string;
  readonly importError: string | null;
  readonly onSetDragging: (dragging: boolean) => void;
  readonly onFile: (file: File | undefined) => Promise<void>;
  readonly onLoadRemote: () => Promise<void>;
}

const OnboardingImportCard = ({
  inputRef,
  importing,
  dragging,
  busyAction,
  remoteUrl,
  importError,
  onSetDragging,
  onFile,
  onLoadRemote,
}: OnboardingImportCardProps) => (
  <div className="space-y-4 p-6">
    <h1 className="text-ink text-center text-base font-semibold">
      导入预排课表
    </h1>

    <input
      ref={inputRef}
      type="file"
      accept=".xls,.xlsx,.csv,.json"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        void onFile(file);
      }}
    />
    <button
      type="button"
      disabled={importing}
      onDragOver={(e) => {
        e.preventDefault();
        onSetDragging(true);
      }}
      onDragLeave={(e) => {
        if (
          !(e.relatedTarget instanceof Node) ||
          !e.currentTarget.contains(e.relatedTarget)
        ) {
          onSetDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        onSetDragging(false);
        void onFile(e.dataTransfer.files?.[0]);
      }}
      onClick={() => {
        inputRef.current?.click();
      }}
      className={`flex w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed px-6 py-10 text-center transition disabled:cursor-not-allowed disabled:opacity-70 ${
        dragging
          ? "border-brand bg-brand-soft"
          : "border-line-strong bg-subtle/50 hover:border-brand hover:bg-brand-soft/30"
      }`}
    >
      <span className="bg-surface text-brand grid h-11 w-11 place-items-center rounded-full shadow-2xs">
        <FileSpreadsheet className="h-5 w-5" />
      </span>
      <span className="text-ink block text-sm font-semibold">
        {busyAction === "file" ? "解析中..." : "拖拽或点击选择课表文件"}
      </span>
      <span className="text-muted block font-mono text-[11px]">
        .xls / .xlsx / .csv / .json
      </span>
      <span className="bg-brand mt-1 inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium text-white shadow-2xs">
        <Upload className="h-3.5 w-3.5" />
        选择文件
      </span>
    </button>

    {remoteUrl !== undefined && remoteUrl !== "" ? (
      <div className="space-y-2 pt-1">
        <div className="text-muted flex items-center gap-3 text-[11px]">
          <span className="bg-line h-px flex-1" />
          <span>或直接加载</span>
          <span className="bg-line h-px flex-1" />
        </div>
        <Button
          className="w-full"
          disabled={importing}
          onClick={() => {
            void onLoadRemote();
          }}
        >
          <CloudDownload className="h-3.5 w-3.5" />
          {busyAction === "remote"
            ? "加载中..."
            : `使用内置预排课表（${SEMESTER_CONFIG.termLabel} · ${SEMESTER_CONFIG.term}）`}
        </Button>
      </div>
    ) : null}

    {importError !== null && importError !== "" ? (
      <div className="border-danger-border bg-danger-soft text-danger rounded-lg border px-3 py-2 text-xs">
        {importError}
      </div>
    ) : null}
  </div>
);

interface OnboardingClassPickerProps {
  readonly inputRef: React.RefObject<HTMLInputElement | null>;
  readonly grades: readonly string[];
  readonly effectiveGrade: string;
  readonly query: string;
  readonly importError: string | null;
  readonly activeMajorGroup: MajorGroup | null;
  readonly directClassMatches: readonly { name: string; count: number }[];
  readonly filteredMajors: readonly MajorGroup[];
  readonly onSelectGrade: (grade: string) => void;
  readonly onSelectMajor: (major: string) => void;
  readonly onQueryChange: (query: string) => void;
  readonly onFile: (file: File | undefined) => Promise<void>;
  readonly onPickClass: (
    className: string,
    method: "direct_search" | "major_drilldown" | "single_class_major"
  ) => void;
}

const OnboardingClassPicker = ({
  inputRef,
  grades,
  effectiveGrade,
  query,
  importError,
  activeMajorGroup,
  directClassMatches,
  filteredMajors,
  onSelectGrade,
  onSelectMajor,
  onQueryChange,
  onFile,
  onPickClass,
}: OnboardingClassPickerProps) => (
  <div className="flex flex-col">
    <div className="border-line bg-subtle/60 space-y-3 border-b px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {activeMajorGroup ? (
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                onSelectMajor("");
              }}
              aria-label="返回专业"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          ) : null}
          <h1 className="text-ink text-base font-semibold">
            {activeMajorGroup
              ? `${effectiveGrade}级 · ${activeMajorGroup.major}`
              : "选择年级与专业"}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            inputRef.current?.click();
          }}
          className="text-muted hover:text-brand cursor-pointer text-xs"
        >
          更换课表
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".xls,.xlsx,.csv,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            void onFile(file);
          }}
        />
      </div>

      {grades.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {grades.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => {
                onSelectGrade(g);
                onSelectMajor("");
              }}
              className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                effectiveGrade === g
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-surface text-ink hover:border-brand/60"
              }`}
            >
              {g} 级
            </button>
          ))}
        </div>
      ) : null}

      {activeMajorGroup ? null : (
        <div className="relative">
          <Search className="text-muted pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => {
              onQueryChange(e.target.value);
            }}
            placeholder={`在 ${effectiveGrade} 级中搜索专业或班级`}
            className={query ? "h-9 pr-8 pl-8 text-xs" : "h-9 pl-8 text-xs"}
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                onQueryChange("");
              }}
              aria-label="清空搜索"
              className="text-muted hover:bg-subtle hover:text-ink absolute top-2 right-2 grid h-5 w-5 cursor-pointer place-items-center rounded"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      )}

      {importError !== null && importError !== "" ? (
        <div className="border-danger-border bg-danger-soft text-danger rounded-lg border px-3 py-2 text-xs">
          {importError}
        </div>
      ) : null}
    </div>

    <div className="max-h-[400px] overflow-y-auto p-4">
      {activeMajorGroup ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {activeMajorGroup.classes.map((cls) => (
            <button
              key={cls.name}
              type="button"
              onClick={() => {
                onPickClass(cls.name, "major_drilldown");
              }}
              className="border-line bg-surface hover:border-brand hover:bg-brand-soft/60 flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2.5 text-left transition"
            >
              <span className="text-ink text-xs font-semibold">{cls.name}</span>
              <span className="text-muted mt-0.5 text-[11px] tabular-nums">
                {cls.count} 条排课
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {directClassMatches.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {directClassMatches.map((cls) => (
                <button
                  key={cls.name}
                  type="button"
                  onClick={() => {
                    onPickClass(cls.name, "direct_search");
                  }}
                  className="border-brand-border bg-brand-soft/70 text-brand hover:bg-brand cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:text-white"
                >
                  {cls.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {filteredMajors.map((group) => (
              <button
                key={group.major}
                type="button"
                onClick={() => {
                  if (group.classes.length === 1) {
                    onPickClass(group.classes[0].name, "single_class_major");
                  } else {
                    onSelectMajor(group.major);
                  }
                }}
                className="border-line bg-surface hover:border-brand hover:bg-subtle flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition"
              >
                <span className="text-ink truncate font-medium">
                  {group.major}
                </span>
                <span className="text-muted shrink-0 text-[11px] tabular-nums">
                  {group.classes.length} 班
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  </div>
);

export const OnboardingFlow = ({
  dataset,
  importing,
  importError,
  remoteUrl,
  onImportFile,
  onLoadRemote,
  onSelectClass,
}: OnboardingFlowProps) => {
  const hasDataset = dataset.schedule.length > 0;
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedAtRef = useRef<number | null>(null);
  useEffect(() => {
    mountedAtRef.current = Date.now();
  }, []);
  const [dragging, setDragging] = useState(false);
  const [busyAction, setBusyAction] = useState<"file" | "remote" | null>(null);

  const [selectedGrade, setSelectedGrade] = useState("");
  const [selectedMajor, setSelectedMajor] = useState("");
  const [query, setQuery] = useState("");
  const [prevDataset, setPrevDataset] = useState(dataset);

  if (dataset !== prevDataset) {
    setPrevDataset(dataset);
    setSelectedGrade("");
    setSelectedMajor("");
    setQuery("");
  }

  const grades = useMemo(() => {
    const set = new Set<string>();

    for (const c of dataset.classes) {
      const { grade } = parseClassMeta(c.name);

      if (grade) {
        set.add(grade);
      }
    }

    return [...set].sort((a, b) => Number(b) - Number(a));
  }, [dataset.classes]);

  const effectiveGrade = selectedGrade || grades[0] || "";

  const majorGroups = useMemo(() => {
    const map = new Map<string, { name: string; count: number }[]>();

    for (const item of dataset.classes) {
      const meta = parseClassMeta(item.name);

      if (effectiveGrade && meta.grade && meta.grade !== effectiveGrade) {
        continue;
      }

      const major = meta.major || item.name;
      const list = map.get(major) ?? [];
      list.push(item);
      map.set(major, list);
    }

    return [...map.entries()]
      .map(([major, classes]) => ({
        major,
        classes: classes.sort((a, b) =>
          a.name.localeCompare(b.name, "zh-Hans-CN", { numeric: true })
        ),
      }))
      .sort((a, b) => a.major.localeCompare(b.major, "zh-Hans-CN"));
  }, [dataset.classes, effectiveGrade]);

  const directClassMatches = useMemo(() => {
    if (!query.trim()) {
      return [];
    }

    return classHits(dataset, query)
      .filter((c) => {
        if (!effectiveGrade) {
          return true;
        }

        const { grade } = parseClassMeta(c.name);

        return !grade || grade === effectiveGrade;
      })
      .slice(0, 10);
  }, [dataset, effectiveGrade, query]);

  const filteredMajors = useMemo(() => {
    const q = query.trim().toLowerCase();

    return q
      ? majorGroups.filter((g) => g.major.toLowerCase().includes(q))
      : majorGroups;
  }, [majorGroups, query]);

  const activeMajorGroup = useMemo(
    () => majorGroups.find((g) => g.major === selectedMajor) ?? null,
    [majorGroups, selectedMajor]
  );

  const handleFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }

    setBusyAction("file");

    try {
      const ok = await onImportFile(file);
      trackEvent("dataset_import_result", {
        source: "excel_upload",
        success: ok,
      });
      setBusyAction(null);
    } catch (error) {
      setBusyAction(null);
      throw error;
    }
  };

  const handleLoadRemote = async () => {
    setBusyAction("remote");

    try {
      const ok = await onLoadRemote();
      trackEvent("dataset_import_result", { source: "remote", success: ok });
      setBusyAction(null);
    } catch (error) {
      setBusyAction(null);
      throw error;
    }
  };

  const handlePickClass = (
    className: string,
    method: "direct_search" | "major_drilldown" | "single_class_major"
  ) => {
    const meta = parseClassMeta(className);
    trackEvent("onboarding_completed", {
      method,
      grade: meta.grade || "unknown",
      duration_ms:
        mountedAtRef.current === null
          ? 0
          : Math.max(0, Date.now() - mountedAtRef.current),
    });
    onSelectClass(className);
  };

  return (
    <div className="bg-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-[560px] space-y-5">
        <div className="flex items-center justify-center gap-3 text-xs">
          <div
            className={`inline-flex items-center gap-1.5 font-medium ${hasDataset ? "text-brand" : "text-ink"}`}
          >
            <span
              className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${
                hasDataset
                  ? "bg-brand text-white"
                  : "border-brand bg-brand-soft text-brand border"
              }`}
            >
              {hasDataset ? <Check className="h-3 w-3" /> : "1"}
            </span>
            导入课表
          </div>
          <span className="bg-line-strong h-px w-8" />
          <div
            className={`inline-flex items-center gap-1.5 font-medium ${hasDataset ? "text-ink" : "text-muted"}`}
          >
            <span
              className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${
                hasDataset
                  ? "border-brand bg-brand-soft text-brand border"
                  : "border-line bg-subtle text-muted border"
              }`}
            >
              2
            </span>
            确定年级 · 专业 · 班级
          </div>
        </div>

        <div className="border-line bg-surface overflow-hidden rounded-2xl border shadow-sm">
          {hasDataset ? (
            <OnboardingClassPicker
              inputRef={inputRef}
              grades={grades}
              effectiveGrade={effectiveGrade}
              query={query}
              importError={importError}
              activeMajorGroup={activeMajorGroup}
              directClassMatches={directClassMatches}
              filteredMajors={filteredMajors}
              onSelectGrade={setSelectedGrade}
              onSelectMajor={setSelectedMajor}
              onQueryChange={setQuery}
              onFile={handleFile}
              onPickClass={handlePickClass}
            />
          ) : (
            <OnboardingImportCard
              inputRef={inputRef}
              importing={importing}
              dragging={dragging}
              busyAction={busyAction}
              remoteUrl={remoteUrl}
              importError={importError}
              onSetDragging={setDragging}
              onFile={handleFile}
              onLoadRemote={handleLoadRemote}
            />
          )}
        </div>
      </div>
    </div>
  );
};
