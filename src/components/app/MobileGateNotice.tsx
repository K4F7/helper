import { Monitor } from "lucide-react";

import { trackEvent } from "@/services/telemetry";

interface MobileGateNoticeProps {
  onBypass: () => void;
}

export const MobileGateNotice = ({ onBypass }: MobileGateNoticeProps) => (
  <div className="bg-canvas fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 px-6 text-center md:hidden">
    <div className="border-line bg-surface text-brand grid h-12 w-12 place-items-center rounded-2xl border shadow-2xs">
      <Monitor className="h-6 w-6" />
    </div>
    <div className="space-y-1.5">
      <h1 className="text-ink text-base font-semibold">本工具仅推荐在电脑打开</h1>
      <p className="text-muted text-xs">请使用电脑浏览器访问以获得完整排课体验</p>
    </div>
    <button
      type="button"
      onClick={() => {
        trackEvent("mobile_gate_bypassed", {
          viewport_w: window.innerWidth,
          viewport_h: window.innerHeight,
        });
        onBypass();
      }}
      className="text-muted hover:text-ink mt-1 cursor-pointer text-xs underline underline-offset-4 transition"
    >
      仍要继续
    </button>
  </div>
);
