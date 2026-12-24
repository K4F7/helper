import { Check, Copy, Download, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatPeriod } from '@/domain/courseMeta';
import { fmtCredit } from '@/domain/format';
import {
  adminPresetCourseIds,
  keysForClass,
  selectedGeneral,
  selectedOfferings,
  selectedStats,
} from '@/domain/selector';
import { courseIdentity } from '@/domain/courseMeta';
import type { IndexedDataset, UserState } from '@/domain/types';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

interface ShareCourseEntry {
  readonly code: string;
  readonly classCode: string;
  readonly name: string;
  readonly option: string;
  readonly teacher: string;
  readonly credit: number;
  readonly time: string;
  readonly place: string;
  readonly swapped?: boolean;
}

interface ShareDialogProps {
  open: boolean;
  dataset: IndexedDataset;
  state: UserState;
  onClose: () => void;
}

function buildShareEntries(dataset: IndexedDataset, state: UserState): {
  selfPicked: ShareCourseEntry[];
  swappedAdmin: ShareCourseEntry[];
} {
  const lockedSet = new Set(state.lockedKeys);
  const presetKeys = new Set(keysForClass(dataset, state.currentClass));
  const presetIds = adminPresetCourseIds(dataset, state);
  const off = selectedOfferings(dataset, state);
  const mo = selectedGeneral(dataset, state);

  const selfPicked: ShareCourseEntry[] = [];
  const swappedAdmin: ShareCourseEntry[] = [];
  const seen = new Set<string>();

  for (const o of off) {
    const id = courseIdentity(o);
    if (seen.has(id)) continue;
    seen.add(id);

    const firstRow = o.rows[0];
    const classCode = String(firstRow?.classCode || '').trim();
    const option = String(firstRow?.className || '').trim();
    const time = [...new Set(o.rows.map((r) => formatPeriod(r)))].filter(Boolean).join(' / ') || '线上';
    const place = [...new Set(o.rows.map((r) => r.place).filter(Boolean))].join('、');

    const entry: ShareCourseEntry = {
      code: o.code || '',
      classCode,
      name: o.name,
      option,
      teacher: o.teacher || '—',
      credit: o.credit,
      time,
      place,
    };

    if (presetIds.has(id)) {
      if (!presetKeys.has(o.offerKey)) {
        swappedAdmin.push({ ...entry, swapped: true });
      }
      continue;
    }

    if (!lockedSet.has(o.offerKey)) {
      selfPicked.push(entry);
    }
  }

  for (const g of mo) {
    selfPicked.push({
      code: g.code || '',
      classCode: '',
      name: g.name,
      option: '',
      teacher: g.owner || '网课',
      credit: g.credit,
      time: '线上',
      place: '',
    });
  }

  return { selfPicked, swappedAdmin };
}

function buildShareText(
  state: UserState,
  stats: ReturnType<typeof selectedStats>,
  selfPicked: readonly ShareCourseEntry[],
  swappedAdmin: readonly ShareCourseEntry[],
): string {
  const lines: string[] = [];
  const header = state.currentClass ? `选课清单 · ${state.currentClass}` : '选课清单';
  lines.push(`【${header}】`);
  lines.push(
    `总学分：${fmtCredit(stats.credits)} / ${state.creditLimit} 分（预选 ${fmtCredit(stats.lockedCredits)} + 自选 ${fmtCredit(stats.electiveCredits)}）`,
  );

  if (selfPicked.length > 0) {
    lines.push('');
    lines.push('── 本次自选 ──');
    selfPicked.forEach((item, i) => {
      const codeStr = item.code ? `${item.code}${item.classCode ? `-${item.classCode}` : ''}` : '—';
      const title = item.option ? `${item.name}（${item.option}）` : item.name;
      lines.push(`${i + 1}. ${title} · ${item.teacher}（${fmtCredit(item.credit)}分）`);
      lines.push(`   编号：${codeStr}  |  ${item.time}`);
      if (item.place) lines.push(`   地点：${item.place}`);
    });
  }

  if (swappedAdmin.length > 0) {
    lines.push('');
    lines.push('── 行政换班 ──');
    swappedAdmin.forEach((item, i) => {
      const codeStr = item.code ? `${item.code}${item.classCode ? `-${item.classCode}` : ''}` : '—';
      lines.push(`${i + 1}. ${item.name} → ${item.teacher}（${fmtCredit(item.credit)}分）`);
      lines.push(`   编号：${codeStr}  |  ${item.time}`);
      if (item.place) lines.push(`   地点：${item.place}`);
    });
  }

  return lines.join('\n');
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 0 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function renderShareImageDataUrl(
  state: UserState,
  stats: ReturnType<typeof selectedStats>,
  selfPicked: readonly ShareCourseEntry[],
  swappedAdmin: readonly ShareCourseEntry[],
): string {
  const scale = 2;
  const width = 680;
  const padX = 28;
  const cardPad = 18;
  const itemHeight = 68;
  const sectionHeaderH = 30;
  const footerH = 36;
  const headerH = 82;

  const sections: Array<{ title: string; items: readonly ShareCourseEntry[] }> = [];
  if (selfPicked.length > 0) sections.push({ title: `本次自选（${selfPicked.length} 门）`, items: selfPicked });
  if (swappedAdmin.length > 0) sections.push({ title: `行政换班（${swappedAdmin.length} 门）`, items: swappedAdmin });

  const bodyH = sections.reduce(
    (sum, s) => sum + sectionHeaderH + s.items.length * itemHeight + 14,
    0,
  );
  const height = Math.max(220, headerH + bodyH + footerH + 24);

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.scale(scale, scale);

  // Warm paper background (Scheme B)
  ctx.fillStyle = '#faf9f6';
  ctx.fillRect(0, 0, width, height);

  // Outer card
  roundRect(ctx, 14, 14, width - 28, height - 28, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#e7e5e4';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header accent bar
  roundRect(ctx, padX, 28, 4, 40, 2);
  ctx.fillStyle = '#0f766e';
  ctx.fill();

  const fontStack = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  const monoStack = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  // Title
  ctx.fillStyle = '#1c1917';
  ctx.font = `700 19px ${fontStack}`;
  ctx.fillText(state.currentClass ? `选课清单 · ${state.currentClass}` : '选课清单', padX + 14, 45);

  // Credit summary
  ctx.fillStyle = '#57534e';
  ctx.font = `500 12px ${fontStack}`;
  ctx.fillText(
    `总学分 ${fmtCredit(stats.credits)} / ${state.creditLimit} 分  ·  预选 ${fmtCredit(stats.lockedCredits)} 分 + 自选 ${fmtCredit(stats.electiveCredits)} 分`,
    padX + 14,
    66,
  );

  // Divider
  ctx.strokeStyle = '#e7e5e4';
  ctx.beginPath();
  ctx.moveTo(padX, headerH);
  ctx.lineTo(width - padX, headerH);
  ctx.stroke();

  let y = headerH + 14;

  for (const section of sections) {
    ctx.fillStyle = '#0f766e';
    ctx.font = `700 12px ${fontStack}`;
    ctx.fillText(section.title, padX, y + 14);
    y += sectionHeaderH;

    for (const item of section.items) {
      roundRect(ctx, padX, y, width - padX * 2, itemHeight - 8, 10);
      ctx.fillStyle = '#f5f4f0';
      ctx.fill();

      // Right-aligned credit pill
      const creditLabel = `${fmtCredit(item.credit)} 分`;
      ctx.fillStyle = '#0f766e';
      ctx.font = `700 12px ${fontStack}`;
      const creditW = ctx.measureText(creditLabel).width;
      ctx.fillText(creditLabel, width - padX - cardPad + 4 - creditW, y + 23);

      const title = item.option ? `${item.name}（${item.option}）` : item.name;
      ctx.fillStyle = '#1c1917';
      ctx.font = `700 14px ${fontStack}`;
      const maxTitleW = width - padX * 2 - (cardPad - 4) * 2 - creditW - 14;
      ctx.fillText(truncateText(ctx, title, maxTitleW), padX + cardPad - 4, y + 23);

      // Teacher + time
      const codeStr = item.code ? `${item.code}${item.classCode ? `-${item.classCode}` : ''}` : '';
      let codeW = 0;
      if (codeStr) {
        ctx.fillStyle = '#78716c';
        ctx.font = `500 11px ${monoStack}`;
        codeW = ctx.measureText(codeStr).width;
        ctx.fillText(codeStr, width - padX - cardPad + 4 - codeW, y + 43);
      }

      ctx.fillStyle = '#57534e';
      ctx.font = `500 12px ${fontStack}`;
      const meta = [item.teacher, item.time].filter(Boolean).join('  ·  ');
      const maxMetaW = width - padX * 2 - (cardPad - 4) * 2 - (codeW > 0 ? codeW + 14 : 0);
      ctx.fillText(truncateText(ctx, meta, maxMetaW), padX + cardPad - 4, y + 43);

      y += itemHeight;
    }

    y += 10;
  }

  // Footer
  ctx.fillStyle = '#a8a29e';
  ctx.font = `400 11px ${fontStack}`;
  const stamp = new Date().toLocaleDateString('zh-CN');
  ctx.fillText(`生成于 ${stamp} · cshelper.sein.moe`, padX, height - 26);

  return canvas.toDataURL('image/png');
}

export function ShareDialog({ open, dataset, state, onClose }: ShareDialogProps) {
  const [copied, setCopied] = useState(false);
  const [savedImage, setSavedImage] = useState(false);

  const stats = useMemo(() => selectedStats(dataset, state), [dataset, state]);
  const { selfPicked, swappedAdmin } = useMemo(
    () => buildShareEntries(dataset, state),
    [dataset, state],
  );
  const shareText = useMemo(
    () => buildShareText(state, stats, selfPicked, swappedAdmin),
    [selfPicked, state, stats, swappedAdmin],
  );

  const hasItems = selfPicked.length > 0 || swappedAdmin.length > 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadImage = () => {
    const url = renderShareImageDataUrl(state, stats, selfPicked, swappedAdmin);
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    const safeClass = (state.currentClass || '课表').replace(/[\\/:*?"<>|\s]+/g, '_');
    link.download = `选课清单-${safeClass}.png`;
    link.click();
    setSavedImage(true);
    window.setTimeout(() => setSavedImage(false), 2000);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="导出选课清单"
      description="可保存为文字或图片，供之后正式选课时对照编号与时间"
    >
      {hasItems ? (
        <div className="space-y-4">
          <pre className="max-h-72 overflow-auto rounded-xl border border-line bg-subtle/60 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink">
            {shareText}
          </pre>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="default" onClick={handleCopy}>
              {copied ? <Check className="h-3.5 w-3.5 text-brand" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '已复制文字' : '复制文字'}
            </Button>
            <Button variant="primary" onClick={handleDownloadImage}>
              {savedImage ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
              {savedImage ? '已保存图片' : '保存为图片'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="py-6 text-center text-xs text-muted">
          <Share2 className="mx-auto mb-2 h-5 w-5 opacity-40" />
          还没有自选或换班课程，先挑选课程后再保存清单
        </div>
      )}
    </Dialog>
  );
}
