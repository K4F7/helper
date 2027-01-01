import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { cn } from "@/lib/cn";
import { trackEvent } from "@/services/telemetry";

interface CopyCodeChipProps {
  code: string;
  copyValue?: string;
  telemetrySource?:
    | "detail_sheet"
    | "detail_slot_list"
    | "selection_primary"
    | "selection_backup"
    | "swapped_admin";
  className?: string;
}

const copyTextViaExecCommand = (text: string, container: HTMLElement | null) => {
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
};

const writeTextToClipboard = async (text: string, container: HTMLElement | null) => {
  const clipboard: Clipboard | undefined = navigator.clipboard;

  if (clipboard !== undefined) {
    try {
      await Promise.race([
        clipboard.writeText(text),
        new Promise<never>((_resolve, reject) => {
          window.setTimeout(() => {
            reject(new Error("clipboard timeout"));
          }, 300);
        }),
      ]);

      return true;
    } catch {
      return copyTextViaExecCommand(text, container);
    }
  }

  return copyTextViaExecCommand(text, container);
};

export const CopyCodeChip = ({
  code,
  copyValue,
  telemetrySource,
  className,
}: CopyCodeChipProps) => {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);
  const copied = copiedCode === code;

  const trimmedCode = code.trim();

  const fallbackCode = /^[^-]+-\d+$/u.test(trimmedCode) ? trimmedCode.split("-")[0] : code;

  const textToCopy = (
    copyValue !== undefined && copyValue !== "" ? copyValue : fallbackCode
  ).trim();

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    []
  );

  if (!code) {
    return null;
  }

  const runCopy = async () => {
    const rawHost = btnRef.current?.closest('[role="dialog"]');
    const dialogHost = rawHost instanceof HTMLElement ? rawHost : null;
    const ok = await writeTextToClipboard(textToCopy, dialogHost);

    if (!ok) {
      toast.error("复制失败，请手动复制课程代码");

      return;
    }

    setCopiedCode(code);
    trackEvent("course_code_copied", {
      has_section_suffix: textToCopy !== code,
      source: telemetrySource ?? "unknown",
    });
    toast.success(
      textToCopy === code
        ? `已复制 ${textToCopy}`
        : `已复制课程代码 ${textToCopy}（选课时核对 ${code}）`
    );

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      setCopiedCode((curr) => (curr === code ? null : curr));
    }, 1400);
  };

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    runCopy().catch(console.error);
  };

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={handleCopy}
      title={
        textToCopy === code
          ? "点击复制课程代码"
          : `点击复制课程代码 ${textToCopy}（选课时核对班号）`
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
};
