import { createContext, useEffect, useState } from "react";

export type Quality = "full" | "balanced" | "lite";
export const QualityContext = createContext<Quality>("full");
const levels: Quality[] = ["lite", "balanced", "full"];

function initialLevel() {
  const { hardwareConcurrency: cores, deviceMemory: memory } =
    navigator as Navigator & { deviceMemory?: number };
  if ((cores && cores <= 2) || (memory && memory <= 2)) return 0;
  if ((cores && cores <= 4) || (memory && memory <= 4)) return 1;
  return 2;
}

// Measure the browser frame clock, independently of Aurora's render cap.
// Several consecutive healthy windows are needed before increasing the load.
export function useRenderQuality() {
  const [level, setLevel] = useState(initialLevel);
  useEffect(() => {
    let current = initialLevel();
    const ceiling = current;
    if (!ceiling) return;
    let last = 0,
      elapsed = 0,
      frames = 0,
      slow = 0,
      good = 0,
      bad = 0,
      raf = 0;
    function frame(now: number) {
      raf = requestAnimationFrame(frame);
      const delta = last ? now - last : 0;
      last = now;
      if (delta <= 0 || delta > 500) return;
      elapsed += delta;
      frames++;
      if (delta > 25) slow++;
      if (elapsed < 1800) return;
      const ratio = slow / frames;
      good = ratio < 0.05 ? good + 1 : 0;
      bad = ratio > 0.22 ? bad + 1 : 0;
      if (current > 0 && (bad >= 2 || ratio > 0.55)) {
        setLevel(--current);
        bad = 0;
      } else if (current < ceiling && good >= 6) {
        setLevel(++current);
        good = 0;
      }
      elapsed = frames = slow = 0;
    }
    function restart() {
      cancelAnimationFrame(raf);
      last = elapsed = frames = slow = bad = good = 0;
      if (!document.hidden) raf = requestAnimationFrame(frame);
    }
    restart();
    document.addEventListener("visibilitychange", restart);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", restart);
    };
  }, []);
  const quality = levels[level];
  useEffect(() => {
    document.documentElement.dataset.renderQuality = quality;
    return () => {
      delete document.documentElement.dataset.renderQuality;
    };
  }, [quality]);
  return quality;
}
