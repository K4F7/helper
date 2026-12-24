import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

interface CopyCodeChipProps {
  code: string;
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

export function CopyCodeChip({ code, className }: CopyCodeChipProps) {
  const [copied, setCopied] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);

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
    void writeTextToClipboard(code, dialogHost).then((ok) => {
      if (!ok) return;
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={handleCopy}
      title="点击复制课程编号"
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
