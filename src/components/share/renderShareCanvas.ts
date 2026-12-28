import { fmtCredit } from "@/domain/format";
import { formatCourseCode } from "@/domain/selectionSummary";
import type { SelfPickedEntry, SwappedAdminEntry } from "@/domain/selectionSummary";
import type { selectedStats } from "@/domain/selector";
import type { UserState } from "@/domain/types";

import {
  drawRoundPill,
  FONT_STACK,
  MONO_STACK,
  resolveHeaderTitle,
  resolveRoundTagPalette,
  roundRect,
  selfCardHeight,
  SHARE_CANVAS_LAYOUT,
  truncateText,
} from "./shareCanvasPrimitives";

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

  const overText = overCap ? `（超上限 ${fmtCredit(stats.credits - state.creditLimit)} 分）` : "";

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

  const maxMetaW = width - padX * 2 - (cardPad - 4) * 2 - 26 - (codeW > 0 ? codeW + 14 : 0);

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

  const { width, padX, cardPad, swapItemHeight, sectionHeaderH } = SHARE_CANVAS_LAYOUT;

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
    ctx.fillText(truncateText(ctx, item.name, maxTitleW), padX + cardPad - 4, y + 22);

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

    const maxBackupW = width - padX * 2 - (cardPad - 4) * 2 - 34 - (bCodeW > 0 ? bCodeW + 14 : 0);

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
    const step = drawRoundPill(ctx, titleX, y + 10, "二轮捡漏", "#ffedd5", "#9a3412");

    titleX += step;
    prefixBadgesW += step;
  } else if (item.roundTag !== undefined) {
    const tagPalette = resolveRoundTagPalette(item.roundTag);

    const step = drawRoundPill(ctx, titleX, y + 10, item.roundTag, tagPalette.bg, tagPalette.fg);

    titleX += step;
    prefixBadgesW += step;
  }

  if (item.dupEquivalent !== undefined && item.dupEquivalent !== "") {
    const step = drawRoundPill(ctx, titleX, y + 10, "重复课", "#fff1f2", "#be123c");

    titleX += step;
    prefixBadgesW += step;
  }

  return { titleX, prefixBadgesW };
};

const drawSelfPickedItem = (ctx: CanvasRenderingContext2D, item: SelfPickedEntry, y: number) => {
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

  const { titleX, prefixBadgesW } = drawSelfPickedPrefixBadges(ctx, item, padX + cardPad - 4, y);

  const title = item.option ? `${item.name}（${item.option}）` : item.name;
  ctx.fillStyle = "#1c1917";
  ctx.font = `700 14px ${FONT_STACK}`;

  const maxTitleW = width - padX * 2 - (cardPad - 4) * 2 - creditW - 14 - prefixBadgesW;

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

  const maxMetaW = width - padX * 2 - (cardPad - 4) * 2 - (codeW > 0 ? codeW + 14 : 0);

  ctx.fillText(truncateText(ctx, meta, maxMetaW), padX + cardPad - 4, y + 44);

  if (item.backups.length > 0) {
    drawSelfPickedBackups(ctx, item.backups, y);
  }

  return cardTotalH;
};

export const renderShareCanvas = (
  state: UserState,
  stats: ReturnType<typeof selectedStats>,
  selfPicked: readonly SelfPickedEntry[],
  swappedAdmin: readonly SwappedAdminEntry[]
) => {
  const { scale, width, padX, swapItemHeight, sectionHeaderH, footerH, headerH } =
    SHARE_CANVAS_LAYOUT;

  const swapSectionH =
    swappedAdmin.length > 0 ? sectionHeaderH + swappedAdmin.length * swapItemHeight + 14 : 0;

  const selfSectionH =
    selfPicked.length > 0
      ? sectionHeaderH + selfPicked.reduce((sum, item) => sum + selfCardHeight(item), 0) + 14
      : 0;

  const height = Math.max(220, headerH + swapSectionH + selfSectionH + footerH + 24);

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
