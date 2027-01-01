import { Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { parseClassMeta } from "@/domain/classMatch";
import { classHits } from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { IndexedDataset } from "@/domain/types";
import { trackEvent } from "@/services/telemetry";

import { OnboardingClassPicker } from "./onboarding/OnboardingClassPicker";
import { OnboardingImportCard } from "./onboarding/OnboardingImportCard";

interface OnboardingFlowProps {
  dataset: IndexedDataset;
  importing: boolean;
  importError: string | null;
  remoteUrl?: string;
  onImportFile: (file: File) => Promise<boolean>;
  onLoadRemote: () => Promise<boolean>;
  onSelectClass: (className: string) => void;
}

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
        classes: [...classes].sort((a, b) =>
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

    return q ? majorGroups.filter((g) => g.major.toLowerCase().includes(q)) : majorGroups;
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
        mountedAtRef.current === null ? 0 : Math.max(0, Date.now() - mountedAtRef.current),
    });
    onSelectClass(className);
  };

  return (
    <main className="bg-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-[560px] space-y-5">
        <header className="space-y-1 text-center">
          <h1 className="text-ink text-xl font-bold tracking-tight">江西财经大学选课排表助手</h1>
          <p className="text-muted text-xs leading-relaxed">
            {SEMESTER_CONFIG.termLabel}（{SEMESTER_CONFIG.term}） · 自动匹配本班开放范围 ·
            冲突检测与一键复制抢课代码
          </p>
        </header>

        <div className="flex items-center justify-center gap-3 text-xs">
          <div
            className={`inline-flex items-center gap-1.5 font-medium ${hasDataset ? "text-brand" : "text-ink"}`}
          >
            <span
              className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${
                hasDataset ? "bg-brand text-white" : "border-brand bg-brand-soft text-brand border"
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

        <footer className="text-muted text-center text-[11px] leading-relaxed">
          非学校官方工具 · 排课仅供参考，最终选课以教务系统{" "}
          <span className="font-mono">{SEMESTER_CONFIG.portalUrl}</span> 为准
        </footer>
      </div>
    </main>
  );
};
