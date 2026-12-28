import { Check, Copy, Download, Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { fmtCredit } from "@/domain/format";
import {
  buildSelectionSummary,
  formatCourseCode,
} from "@/domain/selectionSummary";
import type {
  SelfPickedEntry,
  SwappedAdminEntry,
} from "@/domain/selectionSummary";
import {
  isFreshmanRegularUndergradClass,
  selectedStats,
} from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";
import type { IndexedDataset, UserState } from "@/domain/types";

import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

interface ShareDialogProps {
  open: boolean;
  dataset: IndexedDataset;
  state: UserState;
  onClose: () => void;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }

  const chars: string[] = [];

  for (const ch of text) {
    chars.push(ch);
  }

  let lo = 0;
  let hi = chars.length;

  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);

    if (ctx.measureText(`${chars.slice(0, mid).join("")}…`).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  return `${chars.slice(0, lo).join("")}…`;
}

function drawRoundPill(
  ctx: CanvasRenderingContext2D,
  fontStack: string,
  x: number,
  y: number,
  labelText: string,
  bg: string,
  fg: string
): number {
  ctx.font = `700 10.5px ${fontStack}`;
  const pillW = Math.ceil(ctx.measureText(labelText).width) + 12;
  roundRect(ctx, x, y, pillW, 18, 4);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.fillText(labelText, x + 6, y + 13);

  return pillW + 6;
}

function renderShareCanvas(
  state: UserState,
  stats: ReturnType<typeof selectedStats>,
  selfPicked: readonly SelfPickedEntry[],
  swappedAdmin: readonly SwappedAdminEntry[]
): HTMLCanvasElement | null {
  const scale = 2;
  const width = 680;
  const padX = 28;
  const cardPad = 18;
  const itemHeight = 68;
  const backupRowH = 24;
  const backupExtraPad = 10;
  const swapItemHeight = 90;
  const sectionHeaderH = 30;
  const footerH = 36;
  const headerH = 82;

  const selfCardHeight = (item: SelfPickedEntry): number =>
    itemHeight +
    (item.backups.length > 0
      ? backupExtraPad + item.backups.length * backupRowH
      : 0);

  const swapSectionH =
    swappedAdmin.length > 0
      ? sectionHeaderH + swappedAdmin.length * swapItemHeight + 14
      : 0;

  const selfSectionH =
    selfPicked.length > 0
      ? sectionHeaderH +
        selfPicked.reduce((sum, item) => sum + selfCardHeight(item), 0) +
        14
      : 0;

  const height = Math.max(
    220,
    headerH + swapSectionH + selfSectionH + footerH + 24
  );

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return null;
  }

  ctx.scale(scale, scale);

  // Warm paper background (Stone)
  ctx.fillStyle = "#faf9f6";
  ctx.fillRect(0, 0, width, height);

  // Outer card
  roundRect(ctx, 14, 14, width - 28, height - 28, 16);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#e7e5e4";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header accent bar (Cobalt)
  roundRect(ctx, padX, 28, 4, 40, 2);
  ctx.fillStyle = "#1d4ed8";
  ctx.fill();

  const fontStack =
    '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

  const monoStack =
    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

  // Title
  const maxHeaderTextW = width - padX * 2 - 14;
  ctx.fillStyle = "#1c1917";
  ctx.font = `700 19px ${fontStack}`;
  const isFreshman = isFreshmanRegularUndergradClass(state.currentClass);

  const headerTitle = state.currentClass
    ? isFreshman
      ? `选课清单 · ${state.currentClass}（大一 ${SEMESTER_CONFIG.schedule.freshman}）`
      : `选课清单 · ${state.currentClass}`
    : "选课清单";

  ctx.fillText(truncateText(ctx, headerTitle, maxHeaderTextW), padX + 14, 45);

  // Credit summary (red highlight when exceeding cap)
  const overCap = state.creditLimit > 0 && stats.credits > state.creditLimit;
  ctx.fillStyle = overCap ? "#be123c" : "#57534e";
  ctx.font = `${overCap ? "700" : "500"} 12px ${fontStack}`;

  const overText = overCap
    ? `（超上限 ${fmtCredit(stats.credits - state.creditLimit)} 分）`
    : "";

  const creditSummary = `总学分 ${fmtCredit(stats.credits)} / ${state.creditLimit} 分${overText}  ·  预选 ${fmtCredit(stats.lockedCredits)} 分 + 自选 ${fmtCredit(stats.electiveCredits)} 分`;
  ctx.fillText(truncateText(ctx, creditSummary, maxHeaderTextW), padX + 14, 66);

  // Divider
  ctx.strokeStyle = "#e7e5e4";
  ctx.beginPath();
  ctx.moveTo(padX, headerH);
  ctx.lineTo(width - padX, headerH);
  ctx.stroke();

  let y = headerH + 14;

  if (swappedAdmin.length > 0) {
    ctx.fillStyle = "#57534e";
    ctx.font = `700 12px ${fontStack}`;
    ctx.fillText(`行政换班（${swappedAdmin.length} 门）`, padX, y + 14);
    const tipText = "先退原班 → 再选新班";
    ctx.fillStyle = "#b45309";
    const tipW = ctx.measureText(tipText).width;
    ctx.fillText(tipText, width - padX - tipW, y + 14);
    y += sectionHeaderH;

    for (const item of swappedAdmin) {
      roundRect(ctx, padX, y, width - padX * 2, swapItemHeight - 8, 10);
      ctx.fillStyle = "#f5f4f0";
      ctx.fill();

      const creditLabel = `${fmtCredit(item.credit)} 分`;
      ctx.fillStyle = "#78716c";
      ctx.font = `600 12px ${fontStack}`;
      const creditW = ctx.measureText(creditLabel).width;
      ctx.fillText(creditLabel, width - padX - cardPad + 4 - creditW, y + 22);

      ctx.fillStyle = "#1c1917";
      ctx.font = `700 14px ${fontStack}`;
      const maxTitleW = width - padX * 2 - (cardPad - 4) * 2 - creditW - 14;
      ctx.fillText(
        truncateText(ctx, item.name, maxTitleW),
        padX + cardPad - 4,
        y + 22
      );

      // Drop old row
      const oldCodeStr = formatCourseCode(item.oldCode, item.oldClassCode);
      let oldCodeW = 0;

      if (oldCodeStr) {
        ctx.fillStyle = "#a8a29e";
        ctx.font = `500 12.5px ${monoStack}`;
        oldCodeW = ctx.measureText(oldCodeStr).width;
        ctx.fillText(oldCodeStr, width - padX - cardPad + 4 - oldCodeW, y + 45);
      }

      ctx.fillStyle = "#be123c";
      ctx.font = `700 12px ${fontStack}`;
      ctx.fillText("退", padX + cardPad - 4, y + 45);
      ctx.fillStyle = "#78716c";
      ctx.font = `500 12px ${fontStack}`;

      const oldMeta = [item.oldTeacher, item.oldTime]
        .filter(Boolean)
        .join("  ·  ");

      const maxOldW =
        width -
        padX * 2 -
        (cardPad - 4) * 2 -
        26 -
        (oldCodeW > 0 ? oldCodeW + 14 : 0);

      ctx.fillText(
        truncateText(ctx, oldMeta, maxOldW),
        padX + cardPad + 20,
        y + 45
      );

      // Pick new row
      const newCodeStr = formatCourseCode(item.code, item.classCode);
      let newCodeW = 0;

      if (newCodeStr) {
        ctx.fillStyle = "#1d4ed8";
        ctx.font = `700 13.5px ${monoStack}`;
        newCodeW = ctx.measureText(newCodeStr).width;
        ctx.fillText(newCodeStr, width - padX - cardPad + 4 - newCodeW, y + 68);
      }

      ctx.fillStyle = "#1d4ed8";
      ctx.font = `700 12px ${fontStack}`;
      ctx.fillText("选", padX + cardPad - 4, y + 68);
      ctx.fillStyle = "#1c1917";
      ctx.font = `600 12px ${fontStack}`;
      const newMeta = [item.teacher, item.time].filter(Boolean).join("  ·  ");

      const maxNewW =
        width -
        padX * 2 -
        (cardPad - 4) * 2 -
        26 -
        (newCodeW > 0 ? newCodeW + 14 : 0);

      ctx.fillText(
        truncateText(ctx, newMeta, maxNewW),
        padX + cardPad + 20,
        y + 68
      );

      y += swapItemHeight;
    }

    y += 10;
  }

  if (selfPicked.length > 0) {
    ctx.fillStyle = "#57534e";
    ctx.font = `700 12px ${fontStack}`;
    ctx.fillText(`本次自选（${selfPicked.length} 门）`, padX, y + 14);
    y += sectionHeaderH;

    for (const item of selfPicked) {
      const cardTotalH = selfCardHeight(item);
      const isRound2Card = Boolean(item.isOverflow || item.roundTag === "二轮");
      roundRect(ctx, padX, y, width - padX * 2, cardTotalH - 8, 10);
      ctx.fillStyle = isRound2Card ? "#fff7ed" : "#f5f4f0";
      ctx.fill();

      if (isRound2Card) {
        ctx.strokeStyle = "#fdba74";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const creditLabel = `${fmtCredit(item.credit)} 分`;
      ctx.fillStyle = "#78716c";
      ctx.font = `600 12px ${fontStack}`;
      const creditW = ctx.measureText(creditLabel).width;
      ctx.fillText(creditLabel, width - padX - cardPad + 4 - creditW, y + 23);

      let titleX = padX + cardPad - 4;
      let prefixBadgesW = 0;

      if (item.isOverflow) {
        const step = drawRoundPill(
          ctx,
          fontStack,
          titleX,
          y + 10,
          "二轮捡漏",
          "#ffedd5",
          "#9a3412"
        );

        titleX += step;
        prefixBadgesW += step;
      } else if (item.roundTag) {
        const tagPalette =
          item.roundTag === "一轮" || item.roundTag === "大一"
            ? { bg: "#eff6ff", fg: "#1d4ed8" }
            : item.roundTag === "辅修"
              ? { bg: "#f5f3ff", fg: "#6d28d9" }
              : item.roundTag === "二轮"
                ? { bg: "#ffedd5", fg: "#9a3412" }
                : { bg: "#e7e5e4", fg: "#44403c" };

        const step = drawRoundPill(
          ctx,
          fontStack,
          titleX,
          y + 10,
          item.roundTag,
          tagPalette.bg,
          tagPalette.fg
        );

        titleX += step;
        prefixBadgesW += step;
      }

      if (item.dupEquivalent) {
        const step = drawRoundPill(
          ctx,
          fontStack,
          titleX,
          y + 10,
          "重复课",
          "#fff1f2",
          "#be123c"
        );

        titleX += step;
        prefixBadgesW += step;
      }

      const title = item.option ? `${item.name}（${item.option}）` : item.name;
      ctx.fillStyle = "#1c1917";
      ctx.font = `700 14px ${fontStack}`;

      const maxTitleW =
        width - padX * 2 - (cardPad - 4) * 2 - creditW - 14 - prefixBadgesW;

      ctx.fillText(truncateText(ctx, title, maxTitleW), titleX, y + 23);

      const codeStr = formatCourseCode(item.code, item.classCode);
      let codeW = 0;

      if (codeStr) {
        ctx.fillStyle = "#1d4ed8";
        ctx.font = `700 13px ${monoStack}`;
        codeW = ctx.measureText(codeStr).width;
        ctx.fillText(codeStr, width - padX - cardPad + 4 - codeW, y + 44);
      }

      ctx.fillStyle = "#57534e";
      ctx.font = `500 12px ${fontStack}`;
      const meta = [item.teacher, item.time].filter(Boolean).join("  ·  ");

      const maxMetaW =
        width - padX * 2 - (cardPad - 4) * 2 - (codeW > 0 ? codeW + 14 : 0);

      ctx.fillText(
        truncateText(ctx, meta, maxMetaW),
        padX + cardPad - 4,
        y + 44
      );

      if (item.backups.length > 0) {
        ctx.strokeStyle = "#e7e5e4";
        ctx.beginPath();
        ctx.moveTo(padX + cardPad - 4, y + 56);
        ctx.lineTo(width - padX - cardPad + 4, y + 56);
        ctx.stroke();

        for (let i = 0; i < item.backups.length; i++) {
          const b = item.backups[i];
          const by = y + 75 + i * backupRowH;

          // Backup index badge
          const badgeText = `备${i + 1}`;
          roundRect(ctx, padX + cardPad - 4, by - 12, 26, 16, 4);
          ctx.fillStyle = "#fef3c7";
          ctx.fill();
          ctx.fillStyle = "#b45309";
          ctx.font = `700 10.5px ${fontStack}`;
          ctx.fillText(badgeText, padX + cardPad + 1, by - 1);

          const bCodeStr = formatCourseCode(b.code, b.classCode);
          let bCodeW = 0;

          if (bCodeStr) {
            ctx.fillStyle = "#2563eb";
            ctx.font = `600 12px ${monoStack}`;
            bCodeW = ctx.measureText(bCodeStr).width;
            ctx.fillText(bCodeStr, width - padX - cardPad + 4 - bCodeW, by);
          }

          const bTitleBase = b.option ? `${b.name}（${b.option}）` : b.name;
          const bTitle = b.isOverflow ? `[捡漏] ${bTitleBase}` : bTitleBase;
          const bMeta = [bTitle, b.teacher, b.time].filter(Boolean).join(" · ");
          ctx.fillStyle = "#57534e";
          ctx.font = `500 11.5px ${fontStack}`;

          const maxBackupW =
            width -
            padX * 2 -
            (cardPad - 4) * 2 -
            34 -
            (bCodeW > 0 ? bCodeW + 14 : 0);

          ctx.fillText(
            truncateText(ctx, bMeta, maxBackupW),
            padX + cardPad + 28,
            by
          );
        }
      }

      y += cardTotalH;
    }

    y += 10;
  }

  // Footer
  ctx.fillStyle = "#a8a29e";
  ctx.font = `400 11px ${fontStack}`;
  const stamp = new Date().toLocaleDateString("zh-CN");
  ctx.fillText(`生成于 ${stamp} · pick.sein.moe`, padX, height - 26);

  return canvas;
}

export function ShareDialog({
  open,
  dataset,
  state,
  onClose,
}: ShareDialogProps) {
  const [copiedImage, setCopiedImage] = useState(false);
  const [savedImage, setSavedImage] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    },
    []
  );

  const stats = useMemo(
    () => (open ? selectedStats(dataset, state) : null),
    [dataset, open, state]
  );

  const { selfPicked, swappedAdmin } = useMemo(
    () =>
      open
        ? buildSelectionSummary(dataset, state)
        : { selfPicked: [], swappedAdmin: [] },
    [dataset, open, state]
  );

  const hasItems = selfPicked.length > 0 || swappedAdmin.length > 0;

  const previewUrl = useMemo(() => {
    if (!open || !hasItems || !stats) {
      return "";
    }

    const canvas = renderShareCanvas(state, stats, selfPicked, swappedAdmin);

    return canvas ? canvas.toDataURL("image/png") : "";
  }, [hasItems, open, selfPicked, state, stats, swappedAdmin]);

  const handleCopyImage = async () => {
    if (!stats) {
      return;
    }

    setCopyError(null);
    const canvas = renderShareCanvas(state, stats, selfPicked, swappedAdmin);

    if (!canvas) {
      return;
    }

    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
      setCopyError("当前浏览器不支持直接复制图片，请点击「下载图片」");

      return;
    }

    try {
      const blobPromise = new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => {
          if (b) {
            resolve(b);
          } else {
            reject(new Error("no blob"));
          }
        }, "image/png");
      });

      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": blobPromise }),
      ]);
      setCopiedImage(true);
      toast.success("已复制选课清单图片");

      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }

      copyTimerRef.current = window.setTimeout(
        () => setCopiedImage(false),
        2000
      );
    } catch {
      setCopyError("复制图片失败，请点击「下载图片」保存");
      toast.error("复制图片失败，请点击「下载图片」保存");
    }
  };

  const handleDownloadImage = () => {
    if (!stats) {
      return;
    }

    const url =
      previewUrl ||
      renderShareCanvas(state, stats, selfPicked, swappedAdmin)?.toDataURL(
        "image/png"
      );

    if (!url) {
      return;
    }

    const link = document.createElement("a");
    link.href = url;

    const safeClass = (state.currentClass || "课表").replaceAll(
      /[\\/:*?"<>|\s]+/g,
      "_"
    );

    link.download = `选课清单-${safeClass}.png`;
    link.click();
    setSavedImage(true);
    toast.success("已下载选课清单图片");

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => setSavedImage(false), 2000);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setCopyError(null);
          setCopiedImage(false);
          setSavedImage(false);
          onClose();
        }
      }}
      title="导出选课清单"
      className="w-[min(560px,calc(100vw-24px))]"
    >
      {hasItems ? (
        <div className="space-y-3 p-4">
          {previewUrl ? (
            <div className="border-line bg-canvas max-h-[62vh] overflow-auto rounded-lg border p-1.5">
              <img
                src={previewUrl}
                alt="选课清单图片预览"
                className="block w-full rounded-md"
              />
            </div>
          ) : null}

          {copyError ? (
            <div className="border-warn-border bg-warn-soft text-warn rounded-lg border px-3 py-1.5 text-[11px]">
              {copyError}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <Button variant="default" onClick={() => void handleCopyImage()}>
              {copiedImage ? (
                <Check className="text-brand h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedImage ? "已复制图片" : "复制图片"}
            </Button>
            <Button variant="primary" onClick={handleDownloadImage}>
              {savedImage ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {savedImage ? "已下载图片" : "下载图片"}
            </Button>
          </div>
        </div>
      ) : (
        <div className="text-muted px-4 py-8 text-center text-xs">
          <Share2 className="mx-auto mb-2 h-5 w-5 opacity-40" />
          还没有自选或换班课程，先挑选课程后再导出图片
        </div>
      )}
    </Dialog>
  );
}
