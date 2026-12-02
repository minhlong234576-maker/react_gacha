import { useEffect, useState } from "react";
import { INTRO_TIPS } from "../data/jellyvale";

const KEY = "jv:intro";

export function IntroOverlay() {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
      return sessionStorage.getItem(KEY) !== "1";
    } catch {
      return false;
    }
  });
  const [progress, setProgress] = useState(0);
  const [tipIndex, setTipIndex] = useState(0);

  const dismiss = () => {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    const start = performance.now();
    const duration = 1600;
    let raf = 0;
    const tick = (now: number) => {
      const pct = Math.min(100, Math.round(((now - start) / duration) * 100));
      setProgress(pct);
      if (pct < 100) {
        raf = requestAnimationFrame(tick);
      } else {
        setTimeout(dismiss, 220);
      }
    };
    raf = requestAnimationFrame(tick);
    const tipTimer = setInterval(() => {
      setTipIndex((i) => (i + 1) % INTRO_TIPS.length);
    }, 2400);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(tipTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      id="intro"
      className="intro"
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-title"
    >
      <div className="intro-veil" aria-hidden="true" />
      <div className="intro-panel">
        <div className="intro-badge" aria-hidden="true">
          JV
        </div>
        <p id="intro-title" className="intro-title" role="heading" aria-level={2}>
          JellyVale
        </p>
        <p className="intro-sub">Đang kết nối tới server Minecraft…</p>
        <div
          className="intro-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label="Tiến trình tải trang"
        >
          <span className="intro-progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <span className="intro-pct">{progress}%</span>
        <p className="intro-tip" aria-live="polite">
          {INTRO_TIPS[tipIndex]}
        </p>
        <button type="button" className="intro-skip" onClick={dismiss}>
          Bỏ qua
        </button>
      </div>
    </div>
  );
}

