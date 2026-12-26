import { Check, Cloud, CloudOff, Link2, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CloudSyncController } from '@/services/cloudSync';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

interface CloudSyncPopoverProps {
  sync: CloudSyncController;
}

function formatSyncTime(ts: number | null): string {
  if (!ts) return '已就绪';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return '刚刚已同步';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} 已同步`;
}

function resolveTriggerView(sync: CloudSyncController) {
  if (!sync.linked) {
    return {
      label: sync.status === 'syncing' ? '开启中' : '云同步',
      title: '生成专属链接跨设备同步',
      className:
        'border-line bg-surface text-muted hover:text-ink data-[state=open]:border-brand data-[state=open]:bg-brand-soft data-[state=open]:text-brand',
      icon:
        sync.status === 'syncing' ? (
          <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
        ) : (
          <Cloud className="h-3.5 w-3.5 shrink-0" />
        ),
    };
  }
  if (sync.status === 'syncing') {
    return {
      label: '同步中',
      title: '正在同步到云端',
      className: 'border-brand/50 bg-brand-soft/70 text-brand',
      icon: <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />,
    };
  }
  if (sync.status === 'error') {
    return {
      label: '离线',
      title: sync.syncError || '云同步离线',
      className: 'border-warn-border bg-warn-soft text-warn',
      icon: <CloudOff className="h-3.5 w-3.5 shrink-0" />,
    };
  }
  return {
    label: '已同步',
    title: `云同步已开启（${formatSyncTime(sync.lastSyncedAt)}）`,
    className: 'border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:border-emerald-300',
    icon: <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-600" />,
  };
}

export function CloudSyncPopover({ sync }: CloudSyncPopoverProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const flashCopied = () => {
    setCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  };

  const handleEnable = async () => {
    const ok = await sync.enableAndCopyLink();
    if (ok) flashCopied();
  };

  const handleCopy = async () => {
    const ok = await sync.copyLink();
    if (ok) flashCopied();
  };

  const trigger = resolveTriggerView(sync);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={trigger.title}
          aria-label="云同步设置"
          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition cursor-pointer ${trigger.className}`}
        >
          {trigger.icon}
          <span>{trigger.label}</span>
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" aria-label="云同步" className="w-72 space-y-2.5 p-3">
        {!sync.linked ? (
          <>
            <div className="space-y-1">
              <div className="text-xs font-semibold text-ink">专属链接云同步</div>
              <p className="text-[11px] leading-relaxed text-muted">
                生成专属链接发到微信或存书签，换设备打开自动同步课表与已修进度。
              </p>
            </div>
            <button
              type="button"
              disabled={sync.status === 'syncing'}
              onClick={handleEnable}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60 cursor-pointer"
            >
              {sync.status === 'syncing' ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              <span>{sync.status === 'syncing' ? '正在开启...' : '开启并复制专属同步链接'}</span>
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink">云同步已开启</div>
                <div
                  className={`tabular-nums text-[10px] ${
                    sync.status === 'error' ? 'text-warn' : 'text-muted'
                  }`}
                >
                  {sync.status === 'syncing'
                    ? '正在同步...'
                    : sync.status === 'error'
                      ? sync.syncError || '离线，已保存本机'
                      : formatSyncTime(sync.lastSyncedAt)}
                </div>
              </div>
              <button
                type="button"
                disabled={sync.status === 'syncing'}
                onClick={() => void sync.syncNow()}
                title="立即同步"
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-line bg-subtle px-2 text-[11px] text-muted transition hover:border-line-strong hover:text-ink disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3 w-3 ${sync.status === 'syncing' ? 'animate-spin' : ''}`}
                />
                <span>同步</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-hover cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
              <span>{copied ? '已复制专属同步链接' : '复制专属同步链接'}</span>
            </button>

            <div className="flex justify-end border-t border-line/60 pt-1.5">
              <button
                type="button"
                onClick={() => {
                  sync.disconnect();
                  setOpen(false);
                }}
                className="text-[11px] text-muted transition hover:text-danger cursor-pointer"
              >
                断开同步
              </button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
