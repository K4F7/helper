import { useEffect, useState } from 'react';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Input } from '../ui/input';

interface NoteDialogProps {
  target: { readonly cardKey: string; readonly title: string } | null;
  initialValue: string;
  onSave: (cardKey: string, text: string) => void;
  onClose: () => void;
}

export function NoteDialog({ target, initialValue, onSave, onClose }: NoteDialogProps) {
  const [draft, setDraft] = useState(initialValue);

  useEffect(() => {
    if (target) {
      setDraft(initialValue);
    }
  }, [target, initialValue]);

  const handleSubmit = () => {
    if (!target) return;
    onSave(target.cardKey, draft);
    onClose();
  };

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="课程备注"
      description={target?.title}
      className="w-[min(420px,calc(100vw-24px))]"
    >
      <div className="space-y-3 p-4">
        <Input
          autoFocus
          maxLength={60}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder="如：考勤不严 / 室友同行 / 期末论文"
        />
        <div className="flex items-center justify-between gap-2">
          {initialValue ? (
            <button
              type="button"
              onClick={() => {
                if (!target) return;
                onSave(target.cardKey, '');
                onClose();
              }}
              className="text-xs text-muted transition hover:text-danger cursor-pointer"
            >
              清除备注
            </button>
          ) : (
            <span className="text-[11px] text-muted">仅保存在当前浏览器</span>
          )}
          <div className="flex items-center gap-2">
            <Button variant="default" onClick={onClose}>
              取消
            </Button>
            <Button variant="primary" onClick={handleSubmit}>
              保存
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
