import { CloudDownload, Download, FileSpreadsheet, Trash2, Upload } from "lucide-react";

import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { IndexedDataset } from "@/domain/types";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { SOURCE_LABEL } from "./setupHelpers";

interface SetupDataTabProps {
  readonly inputRef: React.RefObject<HTMLInputElement | null>;
  readonly dataset: IndexedDataset;
  readonly importing: boolean;
  readonly dragging: boolean;
  readonly busyAction: "file" | "remote" | null;
  readonly error: string | null;
  readonly remoteUrl?: string;
  readonly confirmClear: boolean;
  readonly onSetDragging: (dragging: boolean) => void;
  readonly onSetConfirmClear: (confirm: boolean) => void;
  readonly onFile: (file: File | undefined) => Promise<void>;
  readonly onLoadRemote: () => Promise<void>;
  readonly onExportJson: () => void;
  readonly onClearConfirm: () => Promise<void>;
}

export const SetupDataTab = ({
  inputRef,
  dataset,
  importing,
  dragging,
  busyAction,
  error,
  remoteUrl,
  confirmClear,
  onSetDragging,
  onSetConfirmClear,
  onFile,
  onLoadRemote,
  onExportJson,
  onClearConfirm,
}: SetupDataTabProps) => (
  <div className="space-y-4 p-4 text-xs">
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
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) {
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
      <span className="text-muted block font-mono text-[11px]">.xls / .xlsx / .csv / .json</span>
      <span className="bg-brand inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium text-white shadow-2xs">
        <Upload className="h-3.5 w-3.5" />
        选择文件
      </span>
    </button>

    {error !== null && error !== "" ? (
      <div className="border-danger-border bg-danger-soft text-danger rounded-lg border px-3 py-2 text-xs">
        {error}
      </div>
    ) : null}

    <div className="border-line bg-subtle/60 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5">
      <div className="flex items-center gap-2">
        <Badge variant="brand">{SOURCE_LABEL[dataset.meta.source] || dataset.meta.source}</Badge>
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

        {remoteUrl !== undefined && remoteUrl !== "" ? (
          <Button
            size="sm"
            disabled={importing}
            onClick={() => {
              void onLoadRemote();
            }}
          >
            <CloudDownload className="h-3.5 w-3.5" />
            {busyAction === "remote" ? "加载中..." : `${SEMESTER_CONFIG.term}预排表`}
          </Button>
        ) : null}

        {confirmClear ? (
          <div className="flex items-center gap-1.5">
            <span className="text-danger font-medium">确认清空？</span>
            <Button
              size="sm"
              onClick={() => {
                onSetConfirmClear(false);
              }}
            >
              取消
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                void onClearConfirm();
              }}
            >
              确认
            </Button>
          </div>
        ) : (
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              onSetConfirmClear(true);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            清空
          </Button>
        )}
      </div>
    </div>
  </div>
);
