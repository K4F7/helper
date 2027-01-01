import { Bug, ExternalLink, Loader2, Mail, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import type { WorkflowTab } from "@/domain/candidates";
import { parseClassMeta } from "@/domain/classMatch";
import { fmtCredit } from "@/domain/format";
import { primaryCampusForState } from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";
import { FEEDBACK_CATEGORY_OPTIONS } from "@/services/feedbackSchema";
import type {
  FeedbackCategory,
  FeedbackContext,
  FeedbackSubmission,
} from "@/services/feedbackSchema";
import { getTelemetrySessionMeta, trackEvent, trackFeatureUsed } from "@/services/telemetry";

import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const TAB_LABELS: Readonly<Record<WorkflowTab, string>> = {
  locked: "行政预选",
  round1: "培养方案课",
  round2: "通识选修",
  online: "网课",
  retake: "跨专业/重修/辅修",
};

interface FeedbackPayloadInput {
  readonly category: FeedbackCategory;
  readonly message: string;
  readonly contact: string;
  readonly attachContext: boolean;
  readonly activeTab?: WorkflowTab;
  readonly grade: string;
  readonly currentClass: string;
  readonly campus: string;
  readonly selectedCount: number;
  readonly totalCredits: number;
  readonly includeOverflow: boolean;
}

const buildFeedbackContext = (input: FeedbackPayloadInput) => {
  const context: FeedbackContext = {
    selectedCount: input.selectedCount,
    totalCredits: Number(input.totalCredits.toFixed(2)),
    includeOverflow: input.includeOverflow,
    appVersion: __APP_VERSION__,
  };

  if (input.activeTab !== undefined) {
    context.activeTab = input.activeTab;
  }

  if (input.grade !== "") {
    context.grade = input.grade;
  }

  if (input.currentClass !== "") {
    context.currentClass = input.currentClass;
  }

  if (input.campus !== "") {
    context.campus = input.campus;
  }

  if (typeof window !== "undefined") {
    context.viewport = `${window.innerWidth}x${window.innerHeight}`;
  }

  if (typeof navigator !== "undefined") {
    context.touch = navigator.maxTouchPoints > 0;
  }

  return context;
};

const buildFeedbackPayload = (input: FeedbackPayloadInput) => {
  const sessionMeta = getTelemetrySessionMeta();

  const payload: FeedbackSubmission = {
    category: input.category,
    message: input.message,
  };

  const trimmedContact = input.contact.trim();

  if (trimmedContact !== "") {
    payload.contact = trimmedContact;
  }

  if (sessionMeta.sessionId !== undefined && sessionMeta.sessionId !== "") {
    payload.posthogSessionId = sessionMeta.sessionId;
  }

  if (sessionMeta.distinctId !== undefined && sessionMeta.distinctId !== "") {
    payload.posthogDistinctId = sessionMeta.distinctId;
  }

  if (input.attachContext) {
    payload.context = buildFeedbackContext(input);
  }

  return payload;
};

interface FeedbackPopoverProps {
  readonly dataset: IndexedDataset;
  readonly state: UserState;
  readonly activeTab?: WorkflowTab;
  readonly includeOverflow?: boolean;
  readonly totalCredits: number;
  readonly triggerClassName: string;
}

export const FeedbackPopover = ({
  dataset,
  state,
  activeTab,
  includeOverflow = false,
  totalCredits,
  triggerClassName,
}: FeedbackPopoverProps) => {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>("ux");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [attachContext, setAttachContext] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const classMeta = useMemo(() => parseClassMeta(state.currentClass), [state.currentClass]);

  const campus = useMemo(() => primaryCampusForState(dataset, state), [dataset, state]);

  const activeCategoryMeta =
    FEEDBACK_CATEGORY_OPTIONS.find((item) => item.value === category) ??
    FEEDBACK_CATEGORY_OPTIONS[0];

  const contextSummary = useMemo(() => {
    const parts: string[] = [];

    if (state.currentClass) {
      parts.push(state.currentClass);
    }

    if (activeTab) {
      parts.push(TAB_LABELS[activeTab]);
    }

    parts.push(`${fmtCredit(totalCredits)}分`);

    return parts.join(" · ");
  }, [activeTab, state.currentClass, totalCredits]);

  const canSubmit = message.trim().length >= 2 && !submitting;

  const submitFeedback = async (trimmedMessage: string) => {
    try {
      const payload = buildFeedbackPayload({
        category,
        message: trimmedMessage,
        contact,
        attachContext,
        activeTab,
        grade: classMeta.grade,
        currentClass: state.currentClass,
        campus,
        selectedCount: state.selectedKeys.length + state.selectedMooc.length,
        totalCredits,
        includeOverflow,
      });

      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (response.status === 429) {
        toast.error("提交太频繁，请稍后再试");

        return;
      }

      if (!response.ok) {
        toast.error("发送失败，请稍后重试或通过下方邮件反馈");

        return;
      }

      trackEvent("feedback_submitted", {
        category,
        has_contact: Boolean(contact.trim()),
        include_context: attachContext,
        active_tab: activeTab ?? "unknown",
        grade: classMeta.grade || "unknown",
      });

      toast.success("感谢反馈！我们已收到你的建议");
      setMessage("");
      setOpen(false);
    } catch {
      toast.error("网络异常，也可通过下方邮件或 GitHub 反馈");
    }
  };

  const handleSubmit = async (e?: React.SyntheticEvent<HTMLFormElement>) => {
    e?.preventDefault();
    const trimmedMessage = message.trim();

    if (trimmedMessage.length < 2 || submitting) {
      return;
    }

    setSubmitting(true);

    try {
      await submitFeedback(trimmedMessage);
      setSubmitting(false);
    } catch (error) {
      console.error("Feedback submit failed:", error);
      setSubmitting(false);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen && !open) {
          trackFeatureUsed("feedback_open", { active_tab: activeTab ?? "unknown" });
        }

        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          title="问题反馈与体验建议"
          aria-label="问题反馈与体验建议"
          className={triggerClassName}
        >
          <Bug className="h-3.5 w-3.5" />
          <span>反馈</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[340px] max-w-[calc(100vw-24px)] p-3">
        <form
          onSubmit={(e) => {
            handleSubmit(e).catch(console.error);
          }}
          className="space-y-2.5"
        >
          <div>
            <div className="text-ink text-xs font-semibold">体验反馈与建议</div>
            <p className="text-muted mt-0.5 text-[11px]">
              哪里不好用或找不到课？直接发给我们，无需登录
            </p>
          </div>

          <div className="flex flex-wrap gap-1">
            {FEEDBACK_CATEGORY_OPTIONS.map((opt) => {
              const active = opt.value === category;

              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setCategory(opt.value);
                  }}
                  className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                    active
                      ? "border-brand bg-brand-soft text-brand font-semibold"
                      : "border-line bg-subtle/60 text-muted hover:border-brand/50 hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <textarea
            rows={3}
            maxLength={1000}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) {
                e.preventDefault();
                handleSubmit().catch(console.error);
              }
            }}
            placeholder={activeCategoryMeta.placeholder}
            className="border-line bg-surface text-ink placeholder:text-muted/80 focus:border-brand w-full resize-none rounded-lg border px-2.5 py-2 text-xs leading-relaxed transition outline-none"
          />

          <Input
            value={contact}
            maxLength={120}
            data-ph-mask="true"
            onChange={(e) => {
              setContact(e.target.value);
            }}
            placeholder="选填 QQ / 邮箱（希望收到回复时填写）"
            className="h-7 text-[11px]"
          />

          <label className="text-muted flex cursor-pointer items-start gap-1.5 text-[11px] leading-snug select-none">
            <input
              type="checkbox"
              checked={attachContext}
              onChange={(e) => {
                setAttachContext(e.target.checked);
              }}
              className="border-line accent-brand mt-0.5 rounded"
            />
            <span className="min-w-0 truncate" title={contextSummary}>
              附带当前状态（{contextSummary}）以便排查
            </span>
          </label>

          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!canSubmit}
            className="h-8 w-full text-xs font-semibold"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                发送中...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                发送反馈
              </>
            )}
          </Button>
        </form>

        <div className="border-line/70 text-muted mt-2.5 flex items-center justify-between border-t pt-2 text-[11px]">
          <a
            href="https://github.com/K4F7/helper/issues/new"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              trackFeatureUsed("feedback_external_link", { target: "github" });
            }}
            className="hover:text-brand inline-flex items-center gap-1 transition"
          >
            <ExternalLink className="h-3 w-3" />
            GitHub Issue
          </a>
          <a
            href="mailto:1901603866@qq.com?subject=课表助手问题反馈"
            onClick={() => {
              trackFeatureUsed("feedback_external_link", { target: "email" });
            }}
            className="hover:text-brand inline-flex items-center gap-1 transition"
          >
            <Mail className="h-3 w-3" />
            1901603866@qq.com
          </a>
        </div>
      </PopoverContent>
    </Popover>
  );
};
