import { ArrowLeft, Check, CloudDownload, FileSpreadsheet, Search, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { classMajorToken } from '@/domain/classMatch';
import { classHits } from '@/domain/selector';
import type { IndexedDataset } from '@/domain/types';
import { Button } from './ui/button';
import { Input } from './ui/input';

interface OnboardingFlowProps {
  dataset: IndexedDataset;
  importing: boolean;
  importError: string | null;
  remoteUrl?: string;
  onImportFile: (file: File) => Promise<boolean>;
  onLoadRemote: () => Promise<boolean>;
  onSelectClass: (className: string) => void;
}

export function OnboardingFlow({
  dataset,
  importing,
  importError,
  remoteUrl,
  onImportFile,
  onLoadRemote,
  onSelectClass,
}: OnboardingFlowProps) {
  const hasDataset = dataset.schedule.length > 0;
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const [majorQuery, setMajorQuery] = useState('');
  const [selectedMajor, setSelectedMajor] = useState('');

  // Group classes by major token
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
        total: classes.length,
      }))
      .sort((a, b) => a.major.localeCompare(b.major, 'zh-Hans-CN'));
  }, [dataset.classes]);

  // Direct class matches if user types a class number (e.g. "软工241")
  const directClassMatches = useMemo(() => {
    if (!majorQuery.trim()) return [];
    return classHits(dataset, majorQuery).slice(0, 12);
  }, [dataset, majorQuery]);

  const filteredMajors = useMemo(() => {
    const q = majorQuery.trim().toLowerCase();
    if (!q) return majorGroups;
    return majorGroups.filter((g) => g.major.toLowerCase().includes(q));
  }, [majorGroups, majorQuery]);

  const activeMajorGroup = useMemo(
    () => majorGroups.find((g) => g.major === selectedMajor) ?? null,
    [majorGroups, selectedMajor],
  );

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    await onImportFile(file);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-[540px] space-y-5">
        {/* Step indicator */}
        <div className="flex items-center justify-center gap-3 text-xs">
          <div
            className={`inline-flex items-center gap-1.5 font-medium ${
              hasDataset ? 'text-brand' : 'text-ink'
            }`}
          >
            <span
              className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${
                hasDataset
                  ? 'bg-brand text-white'
                  : 'border border-brand bg-brand-soft text-brand'
              }`}
            >
              {hasDataset ? <Check className="h-3 w-3" /> : '1'}
            </span>
            导入课表
          </div>
          <span className="h-px w-8 bg-line-strong" />
          <div
            className={`inline-flex items-center gap-1.5 font-medium ${
              hasDataset ? 'text-ink' : 'text-muted'
            }`}
          >
            <span
              className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${
                hasDataset
                  ? 'border border-brand bg-brand-soft text-brand'
                  : 'border border-line bg-subtle text-muted'
              }`}
            >
              2
            </span>
            选择专业与班级
          </div>
        </div>

        {/* Main card */}
        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          {!hasDataset ? (
            <div className="space-y-4 p-6">
              <div className="text-center">
                <h1 className="text-base font-semibold text-ink">导入学期预排课表</h1>
              </div>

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
                className={`flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
                  dragging
                    ? 'border-brand bg-brand-soft'
                    : 'border-line-strong bg-subtle/50 hover:border-brand hover:bg-brand-soft/30'
                }`}
              >
                <div className="grid h-11 w-11 place-items-center rounded-full bg-surface text-brand shadow-2xs">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div className="text-sm font-semibold text-ink">
                  {importing ? '解析中...' : '拖拽或点击选择课表文件'}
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
                <Button variant="primary" size="sm" disabled={importing} className="mt-1">
                  <Upload className="h-3.5 w-3.5" />
                  选择文件
                </Button>
              </div>

              {remoteUrl ? (
                <Button
                  className="w-full"
                  disabled={importing}
                  onClick={() => {
                    void onLoadRemote();
                  }}
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  直接加载云端预置课表
                </Button>
              ) : null}

              {importError ? (
                <div className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
                  {importError}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col">
              <div className="border-b border-line bg-subtle/60 px-5 py-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {activeMajorGroup ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setSelectedMajor('')}
                        aria-label="返回专业列表"
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </Button>
                    ) : null}
                    <h1 className="text-base font-semibold text-ink">
                      {activeMajorGroup ? activeMajorGroup.major : '选择专业与班级'}
                    </h1>
                  </div>
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="text-xs text-muted hover:text-brand cursor-pointer"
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
                      e.target.value = '';
                      void handleFile(file);
                    }}
                  />
                </div>

                {!activeMajorGroup ? (
                  <div className="relative mt-3">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
                    <Input
                      autoFocus
                      value={majorQuery}
                      onChange={(e) => setMajorQuery(e.target.value)}
                      placeholder="搜索专业或班级，如：软件工程 / 会计241"
                      className="h-9 pl-8 text-xs"
                    />
                  </div>
                ) : null}
              </div>

              <div className="max-h-[420px] overflow-y-auto p-4">
                {activeMajorGroup ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {activeMajorGroup.classes.map((cls) => (
                      <button
                        key={cls.name}
                        type="button"
                        onClick={() => onSelectClass(cls.name)}
                        className="flex flex-col items-start rounded-xl border border-line bg-surface px-3 py-2.5 text-left transition hover:border-brand hover:bg-brand-soft/60 cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-ink">{cls.name}</span>
                        <span className="tabular-nums mt-0.5 text-[11px] text-muted">
                          {cls.count} 条排课
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {directClassMatches.length > 0 ? (
                      <div>
                        <div className="mb-2 text-[11px] font-medium text-muted">直接选择班级</div>
                        <div className="flex flex-wrap gap-1.5">
                          {directClassMatches.map((cls) => (
                            <button
                              key={cls.name}
                              type="button"
                              onClick={() => onSelectClass(cls.name)}
                              className="rounded-lg border border-brand-border bg-brand-soft/70 px-2.5 py-1.5 text-xs font-medium text-brand transition hover:bg-brand hover:text-white cursor-pointer"
                            >
                              {cls.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <div>
                      <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-muted">
                        <span>按专业浏览</span>
                        <span className="tabular-nums">{filteredMajors.length} 个专业</span>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {filteredMajors.map((group) => (
                          <button
                            key={group.major}
                            type="button"
                            onClick={() => {
                              if (group.classes.length === 1) {
                                onSelectClass(group.classes[0].name);
                              } else {
                                setSelectedMajor(group.major);
                              }
                            }}
                            className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-left text-xs transition hover:border-brand hover:bg-subtle cursor-pointer"
                          >
                            <span className="truncate font-medium text-ink">{group.major}</span>
                            <span className="tabular-nums shrink-0 text-[11px] text-muted">
                              {group.total} 班
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
