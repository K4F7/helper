import { ArrowLeft, Search, X } from "lucide-react";

import { Button } from "../ui/button";
import { Input } from "../ui/input";

interface MajorGroup {
  readonly major: string;
  readonly classes: readonly { name: string; count: number }[];
}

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

export const OnboardingClassPicker = ({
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
          <h2 className="text-ink text-base font-semibold">
            {activeMajorGroup
              ? `${effectiveGrade}级 · ${activeMajorGroup.major}`
              : "选择年级与专业"}
          </h2>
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
            placeholder="搜索专业或班级（如 会计241，可跨年级直搜）"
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
              <span className="text-muted mt-0.5 text-[11px] tabular-nums">{cls.count} 条排课</span>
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

          {directClassMatches.length === 0 && filteredMajors.length === 0 && query.trim() !== "" ? (
            <div className="text-muted py-6 text-center text-xs">未找到匹配的专业或班级</div>
          ) : (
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
                  <span className="text-ink truncate font-medium">{group.major}</span>
                  <span className="text-muted shrink-0 text-[11px] tabular-nums">
                    {group.classes.length} 班
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  </div>
);
