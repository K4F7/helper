import { Check, Copy, Download, Share2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { buildSelectionSummary } from "@/domain/selectionSummary";
import { selectedStats } from "@/domain/selector";
import type { IndexedDataset, UserState } from "@/domain/types";
import { trackFeatureUsed } from "@/services/telemetry";

import { renderShareCanvas } from "./share/renderShareCanvas";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

interface ShareDialogProps {
  open: boolean;
  dataset: IndexedDataset;
  state: UserState;
  onClose: () => void;
}

export const ShareDialog = ({ open, dataset, state, onClose }: ShareDialogProps) => {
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
    () => (open ? buildSelectionSummary(dataset, state) : { selfPicked: [], swappedAdmin: [] }),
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
      trackFeatureUsed("share_export", {
        method: "copy",
        self_count: selfPicked.length,
        swap_count: swappedAdmin.length,
      });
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
      renderShareCanvas(state, stats, selfPicked, swappedAdmin)?.toDataURL("image/png");

    if (url === undefined || url === "") {
      return;
    }

    const link = document.createElement("a");
    link.href = url;

    const safeClass = (state.currentClass === "" ? "课表" : state.currentClass).replaceAll(
      /[\\/:*?"<>|\s]+/gu,
      "_"
    );

    link.download = `选课清单-${safeClass}.png`;
    link.click();
    trackFeatureUsed("share_export", {
      method: "download",
      self_count: selfPicked.length,
      swap_count: swappedAdmin.length,
    });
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
              <img src={previewUrl} alt="选课清单图片预览" className="block w-full rounded-md" />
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
