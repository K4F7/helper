import { useMemo, useRef, useState } from "react";

import { parseClassMeta } from "@/domain/classMatch";
import { classHits } from "@/domain/selector";
import type { IndexedDataset } from "@/domain/types";
import { trackFeatureUsed } from "@/services/telemetry";

import { SetupClassTab } from "./setup/SetupClassTab";
import { SetupDataTab } from "./setup/SetupDataTab";
import { Dialog } from "./ui/dialog";

interface SetupDialogProps {
  open: boolean;
  initialTab?: "class" | "data";
  currentClass: string;
  hasSelectedCourses: boolean;
  dataset: IndexedDataset;
  importing: boolean;
  error: string | null;
  remoteUrl?: string;
  onClose: () => void;
  onSelectClass: (className: string, append: boolean) => void;
  onImportFile: (file: File) => Promise<boolean>;
  onLoadRemote: () => Promise<boolean>;
  onExportJson: () => void;
  onClearDataset: () => Promise<void>;
}

export const SetupDialog = ({
  open,
  initialTab = "class",
  currentClass,
  hasSelectedCourses,
  dataset,
  importing,
  error,
  remoteUrl,
  onClose,
  onSelectClass,
  onImportFile,
  onLoadRemote,
  onExportJson,
  onClearDataset,
}: SetupDialogProps) => {
  const [tab, setTab] = useState<"class" | "data">(initialTab);
  const [selectedGrade, setSelectedGrade] = useState("");
  const [selectedMajor, setSelectedMajor] = useState("");
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const [busyAction, setBusyAction] = useState<"file" | "remote" | null>(null);
  const [pendingClass, setPendingClass] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);

    if (open) {
      setTab(initialTab);
      setSelectedGrade(parseClassMeta(currentClass).grade);
      setSelectedMajor("");
      setQuery("");
      setPendingClass(null);
      setConfirmClear(false);
      setDragging(false);
    }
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

  const directHits = useMemo(() => {
    if (!query.trim()) {
      return [];
    }

    return classHits(dataset, query)
      .sort((a, b) => {
        const aCurrent =
          effectiveGrade !== "" && parseClassMeta(a.name).grade === effectiveGrade ? 0 : 1;
        const bCurrent =
          effectiveGrade !== "" && parseClassMeta(b.name).grade === effectiveGrade ? 0 : 1;

        return aCurrent - bCurrent;
      })
      .slice(0, 12);
  }, [dataset, effectiveGrade, query]);

  const filteredMajors = useMemo(() => {
    const q = query.trim().toLowerCase();

    return q ? majorGroups.filter((g) => g.major.toLowerCase().includes(q)) : majorGroups;
  }, [majorGroups, query]);

  const activeMajorGroup = majorGroups.find((g) => g.major === selectedMajor) ?? null;

  const trackClassSwitch = (name: string) => {
    if (name !== currentClass) {
      trackFeatureUsed("class_switch", {
        grade: parseClassMeta(name).grade || "unknown",
        had_selections: hasSelectedCourses && currentClass !== "",
      });
    }
  };

  const handlePickClass = (name: string) => {
    if (hasSelectedCourses && currentClass && name !== currentClass) {
      setPendingClass(name);

      return;
    }

    trackClassSwitch(name);
    onSelectClass(name, false);
    onClose();
  };

  const handleConfirmSwitchClass = (name: string) => {
    trackClassSwitch(name);
    onSelectClass(name, false);
    setPendingClass(null);
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }

    setBusyAction("file");

    try {
      const ok = await onImportFile(file);

      if (ok) {
        setTab("class");
      }

      setBusyAction(null);
    } catch (error_) {
      setBusyAction(null);
      throw error_;
    }
  };

  const handleLoadRemote = async () => {
    setBusyAction("remote");

    try {
      const ok = await onLoadRemote();

      if (ok) {
        onClose();
      }

      setBusyAction(null);
    } catch (error_) {
      setBusyAction(null);
      throw error_;
    }
  };

  const handleClearConfirm = async () => {
    await onClearDataset();
    setConfirmClear(false);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
      title="年级 · 专业 · 课表"
      className="w-[min(560px,calc(100vw-24px))]"
    >
      <div className="border-line bg-surface flex items-center border-b px-4 py-2">
        <div className="border-line bg-subtle inline-flex rounded-lg border p-0.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setTab("class");
              setPendingClass(null);
              setConfirmClear(false);
            }}
            className={`cursor-pointer rounded-md px-3 py-1 font-medium transition ${
              tab === "class" ? "bg-surface text-ink shadow-2xs" : "text-muted hover:text-ink"
            }`}
          >
            切换年级/班级
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("data");
              setPendingClass(null);
              setConfirmClear(false);
            }}
            className={`cursor-pointer rounded-md px-3 py-1 font-medium transition ${
              tab === "data" ? "bg-surface text-ink shadow-2xs" : "text-muted hover:text-ink"
            }`}
          >
            课表文件
          </button>
        </div>
      </div>

      {tab === "class" ? (
        <SetupClassTab
          grades={grades}
          effectiveGrade={effectiveGrade}
          currentClass={currentClass}
          query={query}
          activeMajorGroup={activeMajorGroup}
          directHits={directHits}
          filteredMajors={filteredMajors}
          pendingClass={pendingClass}
          onSelectGrade={setSelectedGrade}
          onSelectMajor={setSelectedMajor}
          onClearPendingClass={() => {
            setPendingClass(null);
          }}
          onQueryChange={setQuery}
          onPickClass={handlePickClass}
          onConfirmSwitchClass={handleConfirmSwitchClass}
        />
      ) : (
        <SetupDataTab
          inputRef={inputRef}
          dataset={dataset}
          importing={importing}
          dragging={dragging}
          busyAction={busyAction}
          error={error}
          remoteUrl={remoteUrl}
          confirmClear={confirmClear}
          onSetDragging={setDragging}
          onSetConfirmClear={setConfirmClear}
          onFile={handleFile}
          onLoadRemote={handleLoadRemote}
          onExportJson={onExportJson}
          onClearConfirm={handleClearConfirm}
        />
      )}
    </Dialog>
  );
};
