import { ArrowLeft, Search, X } from "lucide-react";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import type { SetupMajorGroup } from "./setupHelpers";

interface SetupClassTabProps {
  readonly grades: readonly string[];
  readonly effectiveGrade: string;
  readonly currentClass: string;
  readonly query: string;
  readonly activeMajorGroup: SetupMajorGroup | null;
  readonly directHits: readonly { name: string; count: number }[];
  readonly filteredMajors: readonly SetupMajorGroup[];
  readonly pendingClass: string | null;
  readonly onSelectGrade: (grade: string) => void;
  readonly onSelectMajor: (major: string) => void;
  readonly onClearPendingClass: () => void;
  readonly onQueryChange: (query: string) => void;
  readonly onPickClass: (name: string) => void;
  readonly onConfirmSwitchClass: (name: string) => void;
}

export const SetupClassTab = ({
  grades,
  effectiveGrade,
  currentClass,
  query,
  activeMajorGroup,
  directHits,
  filteredMajors,
  pendingClass,
  onSelectGrade,
  onSelectMajor,
  onClearPendingClass,
  onQueryChange,
  onPickClass,
  onConfirmSwitchClass,
}: SetupClassTabProps) => (
  <div className="flex max-h-[62vh] flex-col overflow-hidden">
    <div className="border-line space-y-2 border-b px-4 py-2.5">
      {grades.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {grades.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => {
                onSelectGrade(g);
                onSelectMajor("");
                onClearPendingClass();
                onQueryChange("");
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
            onClick={() => {
              onSelectMajor("");
            }}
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
            autoFocus
            value={query}
            onChange={(e) => {
              onQueryChange(e.target.value);
            }}
            placeholder="搜索专业或班级（如 会计241，可跨年级直搜）"
            className={query ? "pr-7 pl-8" : "pl-8"}
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                onQueryChange("");
              }}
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
              onClick={() => {
                onPickClass(cls.name);
              }}
              className={`cursor-pointer rounded-lg border px-3 py-2 text-left text-xs transition ${
                cls.name === currentClass
                  ? "border-brand bg-brand-soft text-brand font-semibold"
                  : "border-line bg-surface hover:border-brand hover:bg-subtle"
              }`}
            >
              <div className="truncate font-medium">{cls.name}</div>
              <div className="text-muted text-[11px] tabular-nums">{cls.count} 条</div>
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
                  onClick={() => {
                    onPickClass(cls.name);
                  }}
                  className="border-brand-border bg-brand-soft/70 text-brand hover:bg-brand cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium hover:text-white"
                >
                  {cls.name}
                </button>
              ))}
            </div>
          ) : null}

          {directHits.length === 0 && filteredMajors.length === 0 && query.trim() !== "" ? (
            <div className="text-muted py-6 text-center text-xs">未找到匹配的专业或班级</div>
          ) : (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {filteredMajors.map((group) => (
                <button
                  key={group.major}
                  type="button"
                  onClick={() => {
                    if (group.classes.length === 1) {
                      onPickClass(group.classes[0].name);
                    } else {
                      onSelectMajor(group.major);
                    }
                  }}
                  className="border-line bg-surface hover:border-brand hover:bg-subtle flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs"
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
    {pendingClass !== null && pendingClass !== "" ? (
      <div className="border-warn-border bg-warn-soft flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-xs">
        <span className="text-warn">
          切换至 <strong className="text-ink font-semibold">{pendingClass}</strong>{" "}
          将覆盖当前课表，确认？
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            onClick={() => {
              onClearPendingClass();
            }}
          >
            取消
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              onConfirmSwitchClass(pendingClass);
            }}
          >
            确认切换
          </Button>
        </div>
      </div>
    ) : null}
  </div>
);
