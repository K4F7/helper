import { CloudDownload, FileSpreadsheet, Upload } from "lucide-react";

import { SEMESTER_CONFIG } from "@/domain/semesterConfig";

import { Button } from "../ui/button";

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

export const OnboardingImportCard = ({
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
    <h1 className="text-ink text-center text-base font-semibold">导入预排课表</h1>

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
      <span className="text-muted block font-mono text-[11px]">.xls / .xlsx / .csv / .json</span>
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
