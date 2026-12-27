import { AlertTriangle, Check, Copy, RefreshCw, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type PropsWithChildren } from 'react';
import { STORAGE_KEY } from '@/domain/constants';
import { maskSensitiveInput, trackEvent } from '@/services/telemetry';

interface RawRecoveredState {
  readonly currentClass: string;
  readonly lockedKeys: readonly string[];
  readonly selectedKeys: readonly string[];
  readonly selectedMooc: readonly string[];
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
}

function unwrapPersistedUserState(parsed: unknown): RawRecoveredState | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const root = parsed as Record<string, unknown>;
  // Zustand persist envelope: { state: { state: UserState, includeOverflow }, version }
  const slice =
    root.state && typeof root.state === 'object' ? (root.state as Record<string, unknown>) : root;
  const userState =
    slice.state && typeof slice.state === 'object'
      ? (slice.state as Record<string, unknown>)
      : slice;

  const currentClass =
    typeof userState.currentClass === 'string' ? userState.currentClass.trim() : '';
  const lockedKeys = asStringArray(userState.lockedKeys);
  const selectedKeys = asStringArray(userState.selectedKeys);
  const selectedMooc = asStringArray(userState.selectedMooc);

  if (
    !currentClass &&
    selectedKeys.length === 0 &&
    selectedMooc.length === 0 &&
    lockedKeys.length === 0
  ) {
    return null;
  }

  return { currentClass, lockedKeys, selectedKeys, selectedMooc };
}

function humanizeStoredKey(rawKey: string): string {
  // Common offerKey / gid patterns often embed course code & teacher/section separated by `|` or `::`
  return rawKey.replace(/\|+/g, ' · ').trim();
}

/**
 * Pure extractor that turns raw `localStorage[STORAGE_KEY]` JSON into a readable
 * plain-text course code rescue list without depending on Zustand or IndexedDataset.
 */
export function extractEmergencySelectionText(rawPersistedJson: string | null): string {
  if (!rawPersistedJson?.trim()) {
    return '本地暂未检测到已保存的选课记录。';
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawPersistedJson);
  } catch {
    return '本地缓存格式异常，无法解析出结构化清单（可尝试刷新或重置缓存）。';
  }

  const recovered = unwrapPersistedUserState(parsed);
  if (!recovered) {
    return '本地暂未保存已选班级或自选课程。';
  }

  const lockedSet = new Set(recovered.lockedKeys);
  const selfPicked = recovered.selectedKeys.filter((k) => !lockedSet.has(k));
  const lines: string[] = ['【课表助手 · 本地选课应急兜底清单】'];
  if (recovered.currentClass) {
    lines.push(`班级：${recovered.currentClass}`);
  }
  if (selfPicked.length > 0) {
    lines.push(`自选/换班课程（${selfPicked.length} 门）：`);
    for (const key of selfPicked) {
      lines.push(`- ${humanizeStoredKey(key)}`);
    }
  }
  if (recovered.selectedMooc.length > 0) {
    lines.push(`网课/通识条目（${recovered.selectedMooc.length} 门）：`);
    for (const gid of recovered.selectedMooc) {
      lines.push(`- ${humanizeStoredKey(gid)}`);
    }
  }
  if (selfPicked.length === 0 && recovered.selectedMooc.length === 0) {
    lines.push(`当前仅包含行政预选课程（${recovered.lockedKeys.length} 门），暂无额外自选条目。`);
  }
  return lines.join('\n');
}

interface AppErrorBoundaryState {
  readonly hasError: boolean;
  readonly errorMessage: string;
  readonly copied: boolean;
  readonly confirmReset: boolean;
}

export class AppErrorBoundary extends Component<PropsWithChildren, AppErrorBoundaryState> {
  override state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    copied: false,
    confirmReset: false,
  };

  static getDerivedStateFromError(error: unknown): Partial<AppErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error),
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    const stackTop = (info.componentStack || '').trim().split('\n')[0] || '';
    trackEvent('app_render_error', {
      error_name: (error.name || 'Error').slice(0, 64),
      error_message: maskSensitiveInput(error.message || '').slice(0, 180),
      stack_top: maskSensitiveInput(stackTop).slice(0, 140),
    });
  }

  private readRescueText(): string {
    try {
      return extractEmergencySelectionText(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      return '无法读取浏览器本地存储。';
    }
  }

  private handleCopy = async () => {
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
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 2000);
    }
  };

  private handleResetAndReload = () => {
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
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-6 text-ink">
        <div className="w-full max-w-[540px] space-y-3.5 rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-warn-soft text-warn">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h1 className="text-base font-semibold text-ink">
                页面遇到临时异常，已选课表仍保存在本地
              </h1>
              <p className="text-xs leading-relaxed text-muted">
                如果开启了浏览器网页自动翻译或脚本插件，建议对该页面关闭翻译后点击「刷新重试」。下方已为你提取本地保存的选课记录。
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-muted">
              <span className="font-medium text-ink">本地已存选课兜底清单</span>
              <button
                type="button"
                onClick={() => void this.handleCopy()}
                className="inline-flex items-center gap-1 rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-medium text-ink transition hover:border-brand hover:text-brand cursor-pointer"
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
            <pre className="max-h-48 overflow-auto rounded-xl border border-line bg-subtle/70 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-all text-ink">
              {rescueText}
            </pre>
          </div>

          {this.state.errorMessage ? (
            <div className="rounded-lg border border-line bg-subtle/40 px-3 py-1.5 font-mono text-[11px] text-muted truncate">
              异常信息：{this.state.errorMessage}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand px-4 text-xs font-semibold text-white shadow-2xs transition hover:opacity-95 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              刷新页面重试
            </button>

            <button
              type="button"
              onClick={this.handleResetAndReload}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition cursor-pointer ${
                this.state.confirmReset
                  ? 'border-danger bg-danger text-white'
                  : 'border-line bg-surface text-muted hover:border-danger hover:text-danger'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {this.state.confirmReset ? '确认清空本地记录并重置？' : '重置缓存'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
