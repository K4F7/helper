import { AlertTriangle, Check, Copy, RefreshCw, RotateCcw } from "lucide-react";
import { Component } from "react";
import type { ErrorInfo, PropsWithChildren } from "react";

import { STORAGE_KEY } from "@/domain/constants";
import { extractEmergencySelectionText } from "@/services/emergencySelection";
import { maskSensitiveInput, trackEvent } from "@/services/telemetry";

interface AppErrorBoundaryState {
  readonly hasError: boolean;
  readonly errorMessage: string;
  readonly copied: boolean;
  readonly confirmReset: boolean;
}

export class AppErrorBoundary extends Component<
  PropsWithChildren,
  AppErrorBoundaryState
> {
  override state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: "",
    copied: false,
    confirmReset: false,
  };

  static getDerivedStateFromError(
    error: unknown
  ): Partial<AppErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error),
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    const stackTop = (info.componentStack || "").trim().split("\n")[0] || "";
    trackEvent("app_render_error", {
      error_name: (error.name || "Error").slice(0, 64),
      error_message: maskSensitiveInput(error.message || "").slice(0, 180),
      stack_top: maskSensitiveInput(stackTop).slice(0, 140),
    });
  }

  private readRescueText(): string {
    try {
      return extractEmergencySelectionText(
        window.localStorage.getItem(STORAGE_KEY)
      );
    } catch {
      return "无法读取浏览器本地存储。";
    }
  }

  private readonly handleCopy = async () => {
    const text = this.readRescueText();
    let ok = false;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        // Fallback below
      }
    }

    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.append(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      } catch {
        ok = false;
      }
    }

    if (ok) {
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 2000);
    }
  };

  private readonly handleResetAndReload = () => {
    if (!this.state.confirmReset) {
      this.setState({ confirmReset: true });

      return;
    }

    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }

    window.location.reload();
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const rescueText = this.readRescueText();

    return (
      <div className="bg-canvas text-ink flex min-h-screen items-center justify-center px-4 py-6">
        <div className="border-line bg-surface w-full max-w-[540px] space-y-3.5 rounded-2xl border p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="bg-warn-soft text-warn grid h-10 w-10 shrink-0 place-items-center rounded-xl">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h1 className="text-ink text-base font-semibold">
                页面遇到临时异常，已选课表仍保存在本地
              </h1>
              <p className="text-muted text-xs leading-relaxed">
                如果开启了浏览器网页自动翻译或脚本插件，建议对该页面关闭翻译后点击「刷新重试」。下方已为你提取本地保存的选课记录。
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-muted flex items-center justify-between text-[11px]">
              <span className="text-ink font-medium">本地已存选课兜底清单</span>
              <button
                type="button"
                onClick={() => void this.handleCopy()}
                className="border-line bg-subtle text-ink hover:border-brand hover:text-brand inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition"
              >
                {this.state.copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    一键复制清单
                  </>
                )}
              </button>
            </div>
            <pre className="border-line bg-subtle/70 text-ink max-h-48 overflow-auto rounded-xl border p-3 font-mono text-[11px] leading-relaxed break-all whitespace-pre-wrap">
              {rescueText}
            </pre>
          </div>

          {this.state.errorMessage ? (
            <div className="border-line bg-subtle/40 text-muted truncate rounded-lg border px-3 py-1.5 font-mono text-[11px]">
              异常信息：{this.state.errorMessage}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bg-brand inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white shadow-2xs transition hover:opacity-95"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新页面重试
            </button>

            <button
              type="button"
              onClick={this.handleResetAndReload}
              className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition ${
                this.state.confirmReset
                  ? "border-danger bg-danger text-white"
                  : "border-line bg-surface text-muted hover:border-danger hover:text-danger"
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {this.state.confirmReset
                ? "确认清空本地记录并重置？"
                : "重置缓存"}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
