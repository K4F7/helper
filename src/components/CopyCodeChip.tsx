import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { trackEvent } from '@/services/telemetry';

interface CopyCodeChipProps {
  code: string;
  /** 实际写入剪贴板的值（默认取纯课程代码，便于直接粘贴进教务搜索框；界面仍完整展示“代码-班号”） */
  copyValue?: string;
  className?: string;
}

async function writeTextToClipboard(text: string, container: HTMLElement | null): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('clipboard timeout')), 300),
        ),
      ]);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    const host = container ?? document.body;
    host.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    host.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function CopyCodeChip({ code, copyValue, className }: CopyCodeChipProps) {
  const [copied, setCopied] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);
  const fallbackCode = /^[^-]+-\d+$/.test(code.trim()) ? code.trim().split('-')[0] : code;
  const textToCopy = (copyValue || fallbackCode).trim();

  useEffect(() => {
    setCopied(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [code]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!code) return null;

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const dialogHost = btnRef.current?.closest('[role="dialog"]') as HTMLElement | null;
    void writeTextToClipboard(textToCopy, dialogHost).then((ok) => {
      if (!ok) {
        toast.error('复制失败，请手动复制课程代码');
        return;
      }
      setCopied(true);
      trackEvent('course_code_copied', {
        has_section_suffix: textToCopy !== code,
      });
      toast.success(
        textToCopy !== code
          ? `已复制课程代码 ${textToCopy}（选课时核对 ${code}）`
          : `已复制 ${textToCopy}`,
      );
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={handleCopy}
      title={
        textToCopy !== code
          ? `点击复制课程代码 ${textToCopy}（选课时核对班号）`
          : '点击复制课程代码'
      }
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded bg-brand-soft px-1.5 py-px font-mono text-[12px] font-semibold leading-tight tracking-tight tabular-nums text-brand transition hover:bg-brand-border/50 active:scale-[0.98] cursor-pointer',
        copied && 'bg-brand text-white hover:bg-brand',
        className,
      )}
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 shrink-0" />
          <span>已复制</span>
        </>
      ) : (
        <span>{code}</span>
      )}
    </button>
  );
}
