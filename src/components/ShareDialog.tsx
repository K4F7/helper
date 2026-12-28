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

const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

const MONO_STACK =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

const SHARE_CANVAS_LAYOUT = {
  scale: 2,
  width: 680,
  padX: 28,
  cardPad: 18,
  itemHeight: 68,
  backupRowH: 24,
  backupExtraPad: 10,
  swapItemHeight: 90,
  sectionHeaderH: 30,
  footerH: 36,
  headerH: 82,
} as const;

const roundRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const truncateText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
) => {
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
};

const drawRoundPill = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  labelText: string,
  bg: string,
  fg: string
) => {
  ctx.font = `700 10.5px ${FONT_STACK}`;
  const pillW = Math.ceil(ctx.measureText(labelText).width) + 12;
  roundRect(ctx, x, y, pillW, 18, 4);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.fillText(labelText, x + 6, y + 13);

  return pillW + 6;
};

const resolveRoundTagPalette = (
  roundTag: NonNullable<SelfPickedEntry["roundTag"]>
) => {
  if (roundTag === "一轮" || roundTag === "大一") {
    return { bg: "#eff6ff", fg: "#1d4ed8" };
  }

  if (roundTag === "辅修") {
    return { bg: "#f5f3ff", fg: "#6d28d9" };
  }

  if (roundTag === "二轮") {
    return { bg: "#ffedd5", fg: "#9a3412" };
  }

  return { bg: "#e7e5e4", fg: "#44403c" };
};

const selfCardHeight = (item: SelfPickedEntry) =>
  SHARE_CANVAS_LAYOUT.itemHeight +
  (item.backups.length > 0
    ? SHARE_CANVAS_LAYOUT.backupExtraPad +
      item.backups.length * SHARE_CANVAS_LAYOUT.backupRowH
    : 0);

const resolveHeaderTitle = (currentClass: string) => {
  if (!currentClass) {
    return "选课清单";
  }

  if (isFreshmanRegularUndergradClass(currentClass)) {
    return `选课清单 · ${currentClass}（大一 ${SEMESTER_CONFIG.schedule.freshman}）`;
  }

  return `选课清单 · ${currentClass}`;
};

const drawHeaderSection = (
  ctx: CanvasRenderingContext2D,
  state: UserState,
  stats: ReturnType<typeof selectedStats>
) => {
  const { width, padX, headerH } = SHARE_CANVAS_LAYOUT;
  roundRect(ctx, padX, 28, 4, 40, 2);
  ctx.fillStyle = "#1d4ed8";
  ctx.fill();

  const maxHeaderTextW = width - padX * 2 - 14;
  ctx.fillStyle = "#1c1917";
  ctx.font = `700 19px ${FONT_STACK}`;
  const headerTitle = resolveHeaderTitle(state.currentClass);
  ctx.fillText(truncateText(ctx, headerTitle, maxHeaderTextW), padX + 14, 45);

  const overCap = state.creditLimit > 0 && stats.credits > state.creditLimit;
  ctx.fillStyle = overCap ? "#be123c" : "#57534e";
  ctx.font = `${overCap ? "700" : "500"} 12px ${FONT_STACK}`;

  const overText = overCap
    ? `（超上限 ${fmtCredit(stats.credits - state.creditLimit)} 分）`
    : "";

  const creditSummary = `总学分 ${fmtCredit(stats.credits)} / ${state.creditLimit} 分${overText}  ·  预选 ${fmtCredit(stats.lockedCredits)} 分 + 自选 ${fmtCredit(stats.electiveCredits)} 分`;
  ctx.fillText(truncateText(ctx, creditSummary, maxHeaderTextW), padX + 14, 66);

  ctx.strokeStyle = "#e7e5e4";
  ctx.beginPath();
  ctx.moveTo(padX, headerH);
  ctx.lineTo(width - padX, headerH);
  ctx.stroke();
};

const drawSwapActionRow = (
  ctx: CanvasRenderingContext2D,
  y: number,
  actionLabel: "退" | "选",
  codeStr: string,
  meta: string,
  isNew: boolean
) => {
  const { width, padX, cardPad } = SHARE_CANVAS_LAYOUT;
  let codeW = 0;

  if (codeStr) {
    ctx.fillStyle = isNew ? "#1d4ed8" : "#a8a29e";
    ctx.font = `${isNew ? "700 13.5px" : "500 12.5px"} ${MONO_STACK}`;
    codeW = ctx.measureText(codeStr).width;
    ctx.fillText(codeStr, width - padX - cardPad + 4 - codeW, y);
  }

  ctx.fillStyle = isNew ? "#1d4ed8" : "#be123c";
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.fillText(actionLabel, padX + cardPad - 4, y);
  ctx.fillStyle = isNew ? "#1c1917" : "#78716c";
  ctx.font = `${isNew ? "600" : "500"} 12px ${FONT_STACK}`;

  const maxMetaW =
    width - padX * 2 - (cardPad - 4) * 2 - 26 - (codeW > 0 ? codeW + 14 : 0);

  ctx.fillText(truncateText(ctx, meta, maxMetaW), padX + cardPad + 20, y);
};

const drawSwappedAdminSection = (
  ctx: CanvasRenderingContext2D,
  swappedAdmin: readonly SwappedAdminEntry[],
  startY: number
) => {
  if (swappedAdmin.length === 0) {
    return startY;
  }

  const { width, padX, cardPad, swapItemHeight, sectionHeaderH } =
    SHARE_CANVAS_LAYOUT;

  let y = startY;
  ctx.fillStyle = "#57534e";
  ctx.font = `700 12px ${FONT_STACK}`;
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
    ctx.font = `600 12px ${FONT_STACK}`;
    const creditW = ctx.measureText(creditLabel).width;
    ctx.fillText(creditLabel, width - padX - cardPad + 4 - creditW, y + 22);

    ctx.fillStyle = "#1c1917";
    ctx.font = `700 14px ${FONT_STACK}`;
    const maxTitleW = width - padX * 2 - (cardPad - 4) * 2 - creditW - 14;
    ctx.fillText(
      truncateText(ctx, item.name, maxTitleW),
      padX + cardPad - 4,
      y + 22
    );

    drawSwapActionRow(
      ctx,
      y + 45,
      "退",
      formatCourseCode(item.oldCode, item.oldClassCode),
      [item.oldTeacher, item.oldTime].filter(Boolean).join("  ·  "),
      false
    );
    drawSwapActionRow(
      ctx,
      y + 68,
      "选",
      formatCourseCode(item.code, item.classCode),
      [item.teacher, item.time].filter(Boolean).join("  ·  "),
      true
    );

    y += swapItemHeight;
  }

  return y + 10;
};

const drawSelfPickedBackups = (
  ctx: CanvasRenderingContext2D,
  backups: SelfPickedEntry["backups"],
  y: number
) => {
  const { width, padX, cardPad, backupRowH } = SHARE_CANVAS_LAYOUT;
  ctx.strokeStyle = "#e7e5e4";
  ctx.beginPath();
  ctx.moveTo(padX + cardPad - 4, y + 56);
  ctx.lineTo(width - padX - cardPad + 4, y + 56);
  ctx.stroke();

  for (let i = 0; i < backups.length; i += 1) {
    const b = backups[i];
    const by = y + 75 + i * backupRowH;

    const badgeText = `备${i + 1}`;
    roundRect(ctx, padX + cardPad - 4, by - 12, 26, 16, 4);
    ctx.fillStyle = "#fef3c7";
    ctx.fill();
    ctx.fillStyle = "#b45309";
    ctx.font = `700 10.5px ${FONT_STACK}`;
    ctx.fillText(badgeText, padX + cardPad + 1, by - 1);

    const bCodeStr = formatCourseCode(b.code, b.classCode);
    let bCodeW = 0;

    if (bCodeStr) {
      ctx.fillStyle = "#2563eb";
      ctx.font = `600 12px ${MONO_STACK}`;
      bCodeW = ctx.measureText(bCodeStr).width;
      ctx.fillText(bCodeStr, width - padX - cardPad + 4 - bCodeW, by);
    }

    const bTitleBase = b.option ? `${b.name}（${b.option}）` : b.name;
    const bTitle = b.isOverflow === true ? `[捡漏] ${bTitleBase}` : bTitleBase;
    const bMeta = [bTitle, b.teacher, b.time].filter(Boolean).join(" · ");
    ctx.fillStyle = "#57534e";
    ctx.font = `500 11.5px ${FONT_STACK}`;

    const maxBackupW =
      width -
      padX * 2 -
      (cardPad - 4) * 2 -
      34 -
      (bCodeW > 0 ? bCodeW + 14 : 0);

    ctx.fillText(truncateText(ctx, bMeta, maxBackupW), padX + cardPad + 28, by);
  }
};

const drawSelfPickedPrefixBadges = (
  ctx: CanvasRenderingContext2D,
  item: SelfPickedEntry,
  startX: number,
  y: number
) => {
  let titleX = startX;
  let prefixBadgesW = 0;

  if (item.isOverflow === true) {
    const step = drawRoundPill(
      ctx,
      titleX,
      y + 10,
      "二轮捡漏",
      "#ffedd5",
      "#9a3412"
    );

    titleX += step;
    prefixBadgesW += step;
  } else if (item.roundTag !== undefined) {
    const tagPalette = resolveRoundTagPalette(item.roundTag);

    const step = drawRoundPill(
      ctx,
      titleX,
      y + 10,
      item.roundTag,
      tagPalette.bg,
      tagPalette.fg
    );

    titleX += step;
    prefixBadgesW += step;
  }

  if (item.dupEquivalent !== undefined && item.dupEquivalent !== "") {
    const step = drawRoundPill(
      ctx,
      titleX,
      y + 10,
      "重复课",
      "#fff1f2",
      "#be123c"
    );

    titleX += step;
    prefixBadgesW += step;
  }

  return { titleX, prefixBadgesW };
};

const drawSelfPickedItem = (
  ctx: CanvasRenderingContext2D,
  item: SelfPickedEntry,
  y: number
) => {
  const { width, padX, cardPad } = SHARE_CANVAS_LAYOUT;
  const cardTotalH = selfCardHeight(item);
  const isRound2Card = item.isOverflow === true || item.roundTag === "二轮";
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
  ctx.font = `600 12px ${FONT_STACK}`;
  const creditW = ctx.measureText(creditLabel).width;
  ctx.fillText(creditLabel, width - padX - cardPad + 4 - creditW, y + 23);

  const { titleX, prefixBadgesW } = drawSelfPickedPrefixBadges(
    ctx,
    item,
    padX + cardPad - 4,
    y
  );

  const title = item.option ? `${item.name}（${item.option}）` : item.name;
  ctx.fillStyle = "#1c1917";
  ctx.font = `700 14px ${FONT_STACK}`;

  const maxTitleW =
    width - padX * 2 - (cardPad - 4) * 2 - creditW - 14 - prefixBadgesW;

  ctx.fillText(truncateText(ctx, title, maxTitleW), titleX, y + 23);

  const codeStr = formatCourseCode(item.code, item.classCode);
  let codeW = 0;

  if (codeStr) {
    ctx.fillStyle = "#1d4ed8";
    ctx.font = `700 13px ${MONO_STACK}`;
    codeW = ctx.measureText(codeStr).width;
    ctx.fillText(codeStr, width - padX - cardPad + 4 - codeW, y + 44);
  }

  ctx.fillStyle = "#57534e";
  ctx.font = `500 12px ${FONT_STACK}`;
  const meta = [item.teacher, item.time].filter(Boolean).join("  ·  ");

  const maxMetaW =
    width - padX * 2 - (cardPad - 4) * 2 - (codeW > 0 ? codeW + 14 : 0);

  ctx.fillText(truncateText(ctx, meta, maxMetaW), padX + cardPad - 4, y + 44);

  if (item.backups.length > 0) {
    drawSelfPickedBackups(ctx, item.backups, y);
  }

  return cardTotalH;
};

const renderShareCanvas = (
  state: UserState,
  stats: ReturnType<typeof selectedStats>,
  selfPicked: readonly SelfPickedEntry[],
  swappedAdmin: readonly SwappedAdminEntry[]
) => {
  const {
    scale,
    width,
    padX,
    swapItemHeight,
    sectionHeaderH,
    footerH,
    headerH,
  } = SHARE_CANVAS_LAYOUT;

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
  ctx.fillStyle = "#faf9f6";
  ctx.fillRect(0, 0, width, height);

  roundRect(ctx, 14, 14, width - 28, height - 28, 16);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#e7e5e4";
  ctx.lineWidth = 1;
  ctx.stroke();

  drawHeaderSection(ctx, state, stats);

  let y = drawSwappedAdminSection(ctx, swappedAdmin, headerH + 14);

  if (selfPicked.length > 0) {
    ctx.fillStyle = "#57534e";
    ctx.font = `700 12px ${FONT_STACK}`;
    ctx.fillText(`本次自选（${selfPicked.length} 门）`, padX, y + 14);
    y += sectionHeaderH;

    for (const item of selfPicked) {
      y += drawSelfPickedItem(ctx, item, y);
    }
  }

  ctx.fillStyle = "#a8a29e";
  ctx.font = `400 11px ${FONT_STACK}`;
  const stamp = new Date().toLocaleDateString("zh-CN");
  ctx.fillText(`生成于 ${stamp} · pick.sein.moe`, padX, height - 26);

  return canvas;
};

export const ShareDialog = ({
  open,
  dataset,
  state,
  onClose,
}: ShareDialogProps) => {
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

    const clipboard: Clipboard | undefined = navigator.clipboard;

    if (typeof ClipboardItem === "undefined" || clipboard === undefined) {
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

      await clipboard.write([new ClipboardItem({ "image/png": blobPromise })]);
      setCopiedImage(true);
      toast.success("已复制选课清单图片");

      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }

      copyTimerRef.current = window.setTimeout(() => {
        setCopiedImage(false);
      }, 2000);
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

    if (url === undefined || url === "") {
      return;
    }

    const link = document.createElement("a");
    link.href = url;

    const safeClass = (
      state.currentClass === "" ? "课表" : state.currentClass
    ).replaceAll(/[\\/:*?"<>|\s]+/gu, "_");

    link.download = `选课清单-${safeClass}.png`;
    link.click();
    setSavedImage(true);
    toast.success("已下载选课清单图片");

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      setSavedImage(false);
    }, 2000);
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

          {copyError !== null && copyError !== "" ? (
            <div className="border-warn-border bg-warn-soft text-warn rounded-lg border px-3 py-1.5 text-[11px]">
              {copyError}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <Button
              variant="default"
              onClick={() => {
                handleCopyImage().catch(console.error);
              }}
            >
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
};
