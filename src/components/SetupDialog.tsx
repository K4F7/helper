import { ArrowLeft, CloudDownload, Download, FileSpreadsheet, Search, Trash2, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { classMajorToken } from '@/domain/classMatch';
import { classHits } from '@/domain/selector';
import type { IndexedDataset } from '@/domain/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { Input } from './ui/input';

interface SetupDialogProps {
  open: boolean;
  initialTab?: 'class' | 'data';
  currentClass: string;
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
  empty: '未加载',
  'local-excel': '本地 Excel',
  'local-json': '本地 JSON',
  'remote-json': '云端 JSON',
};

export function SetupDialog({
  open,
  initialTab = 'class',
  currentClass,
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
  const [tab, setTab] = useState<'class' | 'data'>(initialTab);
  const [appendMode, setAppendMode] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedMajor, setSelectedMajor] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setTab(initialTab);
      setAppendMode(false);
      setQuery('');
      setSelectedMajor('');
    }
  }

  const majorGroups = useMemo(() => {
    const map = new Map<string, Array<{ name: string; count: number }>>();
    for (const item of dataset.classes) {
      const major = classMajorToken(item.name) || item.name;
      const list = map.get(major) ?? [];
      list.push(item);
      map.set(major, list);
    }
    return [...map.entries()]
      .map(([major, classes]) => ({
        major,
        classes: classes.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN')),
      }))
      .sort((a, b) => a.major.localeCompare(b.major, 'zh-Hans-CN'));
  }, [dataset.classes]);

  const directHits = useMemo(() => (query.trim() ? classHits(dataset, query).slice(0, 10) : []), [dataset, query]);
  const filteredMajors = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? majorGroups.filter((g) => g.major.toLowerCase().includes(q)) : majorGroups;
  }, [majorGroups, query]);

  const activeMajorGroup = majorGroups.find((g) => g.major === selectedMajor) ?? null;

  const handlePickClass = (name: string) => {
    onSelectClass(name, appendMode);
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const ok = await onImportFile(file);
    if (ok) setTab('class');
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="班级与课表"
      className="w-[min(560px,calc(100vw-24px))]"
    >
      {/* Tab bar */}
      <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-2">
        <div className="inline-flex rounded-lg border border-line bg-subtle p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('class')}
            className={`rounded-md px-3 py-1 font-medium transition cursor-pointer ${
              tab === 'class' ? 'bg-surface text-ink shadow-2xs' : 'text-muted hover:text-ink'
            }`}
          >
            切换 / 追加班级
          </button>
          <button
            type="button"
            onClick={() => setTab('data')}
            className={`rounded-md px-3 py-1 font-medium transition cursor-pointer ${
              tab === 'data' ? 'bg-surface text-ink shadow-2xs' : 'text-muted hover:text-ink'
            }`}
          >
            课表文件
          </button>
        </div>

        {tab === 'class' ? (
          <label className="inline-flex items-center gap-1.5 text-xs text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={appendMode}
              onChange={(e) => setAppendMode(e.target.checked)}
              className="accent-brand"
            />
            追加到当前课表
          </label>
        ) : null}
      </div>

      {tab === 'class' ? (
        <div className="flex max-h-[62vh] flex-col overflow-hidden">
          <div className="border-b border-line px-4 py-2.5">
            {activeMajorGroup ? (
              <div className="flex items-center gap-2">
                <Button size="icon" variant="ghost" onClick={() => setSelectedMajor('')}>
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                <span className="text-xs font-semibold text-ink">{activeMajorGroup.major}</span>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜索专业或班级"
                  className="pl-8"
                />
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
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition cursor-pointer ${
                      cls.name === currentClass
                        ? 'border-brand bg-brand-soft font-semibold text-brand'
                        : 'border-line bg-surface hover:border-brand hover:bg-subtle'
                    }`}
                  >
                    <div className="truncate font-medium">{cls.name}</div>
                    <div className="tabular-nums text-[11px] text-muted">{cls.count} 条</div>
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
                        className="rounded-lg border border-brand-border bg-brand-soft/70 px-2.5 py-1 text-xs font-medium text-brand hover:bg-brand hover:text-white cursor-pointer"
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
                        if (group.classes.length === 1) handlePickClass(group.classes[0].name);
                        else setSelectedMajor(group.major);
                      }}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs hover:border-brand hover:bg-subtle cursor-pointer"
                    >
                      <span className="truncate font-medium text-ink">{group.major}</span>
                      <span className="tabular-nums shrink-0 text-[11px] text-muted">
                        {group.classes.length} 班
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4 p-4 text-xs">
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
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-7 text-center transition ${
              dragging
                ? 'border-brand bg-brand-soft'
                : 'border-line-strong bg-subtle/50 hover:border-brand'
            }`}
          >
            <FileSpreadsheet className="h-6 w-6 text-brand" />
            <div className="font-semibold text-ink">
              {importing ? '解析中...' : '拖拽或选择新的课表文件'}
            </div>
            <div className="font-mono text-[11px] text-muted">.xls / .xlsx / .csv / .json</div>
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
            <Button variant="primary" size="sm" disabled={importing}>
              <Upload className="h-3.5 w-3.5" />
              选择文件
            </Button>
          </div>

          {error ? (
            <div className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-subtle/60 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <Badge variant="brand">{SOURCE_LABEL[dataset.meta.source] || dataset.meta.source}</Badge>
              <span className="tabular-nums text-muted">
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
                    void onLoadRemote().then((ok) => {
                      if (ok) onClose();
                    });
                  }}
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  云端课表
                </Button>
              ) : null}

              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  void onClearDataset();
                  onClose();
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                清空
              </Button>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
}
