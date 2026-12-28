import { Check, Cloud, CloudOff, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { CloudSyncController } from "@/services/cloudSync";
import { trackFeatureUsed } from "@/services/telemetry";

import { QuickTip } from "./ui/tooltip";

interface CloudSyncButtonProps {
  sync: CloudSyncController;
}

const SAVE_LINK_HINT =
  "点击复制专属同步链接，存到微信或备忘录，以后点开即可接着看";

const resolveButtonView = (sync: CloudSyncController, copied: boolean) => {
  if (copied) {
    return {
      label: "已复制链接",
      tip: "已复制，存到微信或备忘录以后就能接着看",
      className: "border-emerald-300 bg-emerald-50 text-emerald-800",
      icon: <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />,
    };
  }

  if (!sync.linked) {
    return {
      label: sync.status === "syncing" ? "同步中" : "云同步",
      tip: SAVE_LINK_HINT,
      className:
        "border-line bg-surface text-muted hover:border-brand/60 hover:text-ink",
      icon:
        sync.status === "syncing" ? (
          <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
        ) : (
          <Cloud className="h-3.5 w-3.5 shrink-0" />
        ),
    };
  }

  if (sync.status === "syncing") {
    return {
      label: "同步中",
      tip: "正在同步到云端，点击复制专属链接",
      className: "border-brand/50 bg-brand-soft/70 text-brand",
      icon: <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />,
    };
  }

  if (sync.status === "error") {
    const errorText =
      sync.syncError !== null && sync.syncError !== ""
        ? sync.syncError
        : "网络离线";

    return {
      label: "离线",
      tip: `${errorText}，点击仍可复制同步链接`,
      className: "border-warn-border bg-warn-soft text-warn",
      icon: <CloudOff className="h-3.5 w-3.5 shrink-0" />,
    };
  }

  return {
    label: "已同步",
    tip: SAVE_LINK_HINT,
    className:
      "border-emerald-200 bg-emerald-50/80 text-emerald-800 hover:border-emerald-300",
    icon: <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-600" />,
  };
};

export const CloudSyncButton = ({ sync }: CloudSyncButtonProps) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    []
  );

  const handleClick = async () => {
    const wasLinked = sync.linked;
    const ok = await sync.copyOrEnableLink();

    if (!ok) {
      return;
    }

    trackFeatureUsed("cloud_sync_copy", { first_enable: !wasLinked });
    setCopied(true);

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 2000);
  };

  const view = resolveButtonView(sync, copied);

  return (
    <QuickTip content={view.tip}>
      <button
        type="button"
        disabled={!sync.linked && sync.status === "syncing"}
        onClick={() => {
          handleClick().catch(console.error);
        }}
        aria-label={view.label}
        className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition disabled:opacity-60 ${view.className}`}
      >
        {view.icon}
        <span>{view.label}</span>
      </button>
    </QuickTip>
  );
};
