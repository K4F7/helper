import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { cn } from "@/lib/cn";
import { trackEvent } from "@/services/telemetry";

interface CopyCodeChipProps {
  code: string;
  /** 实际写入剪贴板的值（默认取纯课程代码，便于直接粘贴进教务搜索框；界面仍完整展示“代码-班号”） */
  copyValue?: string;
  className?: string;
}

async function writeTextToClipboard(
  text: string,
  container: HTMLElement | null
): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise<never>((_, reject) => {
          window.setTimeout(() => reject(new Error("clipboard timeout")), 300);
        }),
      ]);

      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    const host = container ?? document.body;
    host.append(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();

    return ok;
  } catch {
    return false;
  }
}

export function CopyCodeChip({
  code,
  copyValue,
  className,
}: CopyCodeChipProps) {
  const [prevCode, setPrevCode] = useState(code);
  const [copied, setCopied] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);

  const fallbackCode = /^[^-]+-\d+$/.test(code.trim())
    ? code.trim().split("-")[0]
    : code;

  const textToCopy = (copyValue || fallbackCode).trim();

  if (prevCode !== code) {
    setPrevCode(code);
    setCopied(false);
  }

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [code]);

  if (!code) {
    return null;
  }

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();

    const dialogHost = btnRef.current?.closest(
      '[role="dialog"]'
    ) as HTMLElement | null;

    void writeTextToClipboard(textToCopy, dialogHost).then((ok) => {
      if (!ok) {
        toast.error("复制失败，请手动复制课程代码");

        return;
      }

      setCopied(true);
      trackEvent("course_code_copied", {
        has_section_suffix: textToCopy !== code,
      });
      toast.success(
        textToCopy !== code
          ? `已复制课程代码 ${textToCopy}（选课时核对 ${code}）`
          : `已复制 ${textToCopy}`
      );

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }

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
          : "点击复制课程代码"
      }
      className={cn(
        "bg-brand-soft text-brand hover:bg-brand-border/50 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-1.5 py-px font-mono text-[12px] leading-tight font-semibold tracking-tight tabular-nums transition active:scale-[0.98]",
        copied && "bg-brand hover:bg-brand text-white",
        className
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
