import { CloudDownload, Download, FileSpreadsheet, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { IndexedDataset } from '@/domain/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

interface ImportDialogProps {
  open: boolean;
  dataset: IndexedDataset;
  importing: boolean;
  error: string | null;
  remoteUrl?: string;
  onClose: () => void;
  onImportFile: (file: File) => Promise<boolean>;
  onLoadRemote: () => Promise<boolean>;
  onExportJson: () => void;
  onClearDataset: () => Promise<void>;
}

const SOURCE_LABEL: Record<string, string> = {
  empty: '未加载',
  'local-excel': '本地上传 Excel（已存浏览器 IndexedDB）',
  'local-json': '本地上传 JSON（已存浏览器 IndexedDB）',
  'remote-json': '云端预置 JSON',
};

export function ImportDialog({
  open,
  dataset,
  importing,
  error,
  remoteUrl,
  onClose,
  onImportFile,
  onLoadRemote,
  onExportJson,
  onClearDataset,
}: ImportDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const ok = await onImportFile(file);
    if (ok) onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="导入 / 管理课表数据"
      description="支持直接上传学校导出的 .xls / .xlsx 预排课表（纯浏览器本地解析），也支持导入标准 JSON 或导出为 JSON 供云端托管。"
      className="w-[min(600px,calc(100vw-24px))]"
    >
      <div className="space-y-4 p-4 text-xs">
        {/* Drop zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
            dragging
              ? 'border-brand bg-brand-soft'
              : 'border-line-strong bg-subtle/60 hover:border-brand hover:bg-brand-soft/40'
          }`}
        >
          <div className="grid h-10 w-10 place-items-center rounded-full bg-surface text-brand shadow-2xs">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div className="text-sm font-semibold text-ink">
            {importing ? '正在解析课表，请稍候...' : '拖拽 Excel 课表到这里，或点击选择文件'}
          </div>
          <div className="text-[11px] text-muted">
            已适配学校 `.xls` / `.xlsx` 预排课表（自动识别表头、合班信息、体育项目、辅修班与多段上课时间）及标准 `.json`
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,.csv,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void handleFile(file);
            }}
          />
          <Button variant="primary" size="sm" disabled={importing} className="mt-1">
            <Upload className="h-3.5 w-3.5" />
            选择文件
          </Button>
        </div>

        {error ? (
          <div className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </div>
        ) : null}

        {/* Current dataset status */}
        <div className="rounded-xl border border-line bg-subtle/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-ink">当前数据源</span>
            <Badge variant={dataset.schedule.length ? 'brand' : 'neutral'}>
              {SOURCE_LABEL[dataset.meta.source] || dataset.meta.source}
            </Badge>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-line bg-surface py-1.5">
              <div className="tabular-nums text-sm font-bold text-ink">
                {dataset.schedule.length}
              </div>
              <div className="text-[11px] text-muted">排课记录</div>
            </div>
            <div className="rounded-lg border border-line bg-surface py-1.5">
              <div className="tabular-nums text-sm font-bold text-ink">
                {dataset.classes.length}
              </div>
              <div className="text-[11px] text-muted">识别班级</div>
            </div>
            <div className="rounded-lg border border-line bg-surface py-1.5">
              <div className="tabular-nums text-sm font-bold text-ink">
                {dataset.campuses.length}
              </div>
              <div className="text-[11px] text-muted">校区数</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap gap-2">
              {dataset.schedule.length > 0 ? (
                <Button size="sm" onClick={onExportJson}>
                  <Download className="h-3.5 w-3.5" />
                  导出为标准 JSON（云端托管用）
                </Button>
              ) : null}

              {remoteUrl ? (
                <Button
                  size="sm"
                  disabled={importing}
                  onClick={() => {
                    void onLoadRemote().then((ok) => {
                      if (ok) onClose();
                    });
                  }}
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  切换为云端预置课表
                </Button>
              ) : null}
            </div>

            {dataset.meta.source !== 'empty' ? (
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  void onClearDataset();
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                清空缓存
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
