import type { SelfPickedEntry } from "@/domain/selectionSummary";
import { isFreshmanRegularUndergradClass } from "@/domain/selector";
import { SEMESTER_CONFIG } from "@/domain/semesterConfig";

export const FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

export const MONO_STACK = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

export const SHARE_CANVAS_LAYOUT = {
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

export const roundRect = (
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

export const truncateText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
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

export const drawRoundPill = (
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

export const resolveRoundTagPalette = (roundTag: NonNullable<SelfPickedEntry["roundTag"]>) => {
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

export const selfCardHeight = (item: SelfPickedEntry) =>
  SHARE_CANVAS_LAYOUT.itemHeight +
  (item.backups.length > 0
    ? SHARE_CANVAS_LAYOUT.backupExtraPad + item.backups.length * SHARE_CANVAS_LAYOUT.backupRowH
    : 0);

export const resolveHeaderTitle = (currentClass: string) => {
  if (!currentClass) {
    return "选课清单";
  }

  if (isFreshmanRegularUndergradClass(currentClass)) {
    return `选课清单 · ${currentClass}（大一 ${SEMESTER_CONFIG.schedule.freshman}）`;
  }

  return `选课清单 · ${currentClass}`;
};
