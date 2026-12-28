import {
  ArrowLeft,
  CloudDownload,
  Download,
  FileSpreadsheet,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { parseClassMeta } from "@/domain/classMatch";
import { classHits } from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { IndexedDataset } from "@/domain/types";

import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Input } from "./ui/input";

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

const SOURCE_LABEL: Record<string, string> = {
  empty: "未加载",
  "local-excel": "本地 Excel",
  "local-json": "本地 JSON",
  "remote-json": "内置 JSON",
};

export function SetupDialog({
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
}: SetupDialogProps) {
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
        classes: classes.sort((a, b) =>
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

  const activeMajorGroup =
    majorGroups.find((g) => g.major === selectedMajor) ?? null;

  const handlePickClass = (name: string) => {
    if (hasSelectedCourses && currentClass && name !== currentClass) {
      setPendingClass(name);

      return;
    }

    onSelectClass(name, false);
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
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadRemote = async () => {
    setBusyAction("remote");

    try {
      const ok = await onLoadRemote();

      if (ok) {
        onClose();
      }
    } finally {
      setBusyAction(null);
    }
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
              tab === "class"
                ? "bg-surface text-ink shadow-2xs"
                : "text-muted hover:text-ink"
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
              tab === "data"
                ? "bg-surface text-ink shadow-2xs"
                : "text-muted hover:text-ink"
            }`}
          >
            课表文件
          </button>
        </div>
      </div>

      {tab === "class" ? (
        <div className="flex max-h-[62vh] flex-col overflow-hidden">
          <div className="border-line space-y-2 border-b px-4 py-2.5">
            {grades.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {grades.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      setSelectedGrade(g);
                      setSelectedMajor("");
                      setPendingClass(null);
                      setQuery("");
                    }}
                    className={`cursor-pointer rounded-md border px-2.5 py-0.5 text-xs font-semibold transition ${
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

            {activeMajorGroup ? (
              <div className="flex items-center gap-2">
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setSelectedMajor("")}
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                <span className="text-ink text-xs font-semibold">
                  {effectiveGrade}级 · {activeMajorGroup.major}
                </span>
              </div>
            ) : (
              <div className="relative">
                <Search className="text-muted pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`在 ${effectiveGrade} 级中搜索专业或班级`}
                  className={query ? "pr-7 pl-8" : "pl-8"}
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="清空搜索"
                    className="text-muted hover:bg-subtle hover:text-ink absolute top-1.5 right-2 grid h-5 w-5 cursor-pointer place-items-center rounded"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {activeMajorGroup ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {activeMajorGroup.classes.map((cls) => (
                  <button
                    key={cls.name}
                    type="button"
                    onClick={() => handlePickClass(cls.name)}
                    className={`cursor-pointer rounded-lg border px-3 py-2 text-left text-xs transition ${
                      cls.name === currentClass
                        ? "border-brand bg-brand-soft text-brand font-semibold"
                        : "border-line bg-surface hover:border-brand hover:bg-subtle"
                    }`}
                  >
                    <div className="truncate font-medium">{cls.name}</div>
                    <div className="text-muted text-[11px] tabular-nums">
                      {cls.count} 条
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {directHits.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {directHits.map((cls) => (
                      <button
                        key={cls.name}
                        type="button"
                        onClick={() => handlePickClass(cls.name)}
                        className="border-brand-border bg-brand-soft/70 text-brand hover:bg-brand cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium hover:text-white"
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
                          handlePickClass(group.classes[0].name);
                        } else {
                          setSelectedMajor(group.major);
                        }
                      }}
                      className="border-line bg-surface hover:border-brand hover:bg-subtle flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs"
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
          {pendingClass ? (
            <div className="border-warn-border bg-warn-soft flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs">
              <span className="text-warn">
                切换至{" "}
                <strong className="text-ink font-semibold">
                  {pendingClass}
                </strong>{" "}
                将覆盖当前课表，确认？
              </span>
              <div className="flex items-center gap-1.5">
                <Button size="sm" onClick={() => setPendingClass(null)}>
                  取消
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    onSelectClass(pendingClass, false);
                    setPendingClass(null);
                    onClose();
                  }}
                >
                  确认切换
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4 p-4 text-xs">
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,.csv,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void handleFile(file);
            }}
          />
          <button
            type="button"
            disabled={importing}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDragging(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => inputRef.current?.click()}
            className={`flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-7 text-center transition disabled:cursor-not-allowed disabled:opacity-70 ${
              dragging
                ? "border-brand bg-brand-soft"
                : "border-line-strong bg-subtle/50 hover:border-brand"
            }`}
          >
            <FileSpreadsheet className="text-brand h-6 w-6" />
            <span className="text-ink block font-semibold">
              {busyAction === "file" ? "解析中..." : "拖拽或选择新的课表文件"}
            </span>
            <span className="text-muted block font-mono text-[11px]">
              .xls / .xlsx / .csv / .json
            </span>
            <span className="bg-brand inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium text-white shadow-2xs">
              <Upload className="h-3.5 w-3.5" />
              选择文件
            </span>
          </button>

          {error ? (
            <div className="border-danger-border bg-danger-soft text-danger rounded-lg border px-3 py-2 text-xs">
              {error}
            </div>
          ) : null}

          <div className="border-line bg-subtle/60 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5">
            <div className="flex items-center gap-2">
              <Badge variant="brand">
                {SOURCE_LABEL[dataset.meta.source] || dataset.meta.source}
              </Badge>
              <span className="text-muted tabular-nums">
                {dataset.schedule.length} 条排课 · {dataset.classes.length} 班
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {dataset.schedule.length > 0 ? (
                <Button size="sm" onClick={onExportJson}>
                  <Download className="h-3.5 w-3.5" />
                  导出 JSON
                </Button>
              ) : null}

              {remoteUrl ? (
                <Button
                  size="sm"
                  disabled={importing}
                  onClick={() => {
                    void handleLoadRemote();
                  }}
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  {busyAction === "remote"
                    ? "加载中..."
                    : `${SEMESTER_CONFIG.term}预排表`}
                </Button>
              ) : null}

              {confirmClear ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-danger font-medium">确认清空？</span>
                  <Button size="sm" onClick={() => setConfirmClear(false)}>
                    取消
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      void onClearDataset().then(() => {
                        setConfirmClear(false);
                        onClose();
                      });
                    }}
                  >
                    确认
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setConfirmClear(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  清空
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
