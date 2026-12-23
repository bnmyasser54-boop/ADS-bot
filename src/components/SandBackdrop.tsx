import { useLayoutEffect, useRef } from "react";

import { useTheme } from "@/hooks/use-theme";
import { dune } from "@/lib/map-scene";

const LINE_GAP = 15;
const SAMPLE_STEP = 16;

/**
 * Faint dunes behind the whole window, so the glass panes have something to
 * float over. Drawn once per window size and theme, never animated.
 */
export function SandBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();

  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const context = canvas.getContext("2d")!;

    const draw = () => {
      const { innerWidth: width, innerHeight: height } = window;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);

      context.beginPath();
      for (let flat = -LINE_GAP * 2; flat < height + LINE_GAP * 2; flat += LINE_GAP) {
        for (let x = 0; x <= width + SAMPLE_STEP; x += SAMPLE_STEP) {
          const y = flat + dune(x * 0.3, flat * 0.3, 0) * 2.1;
          if (x === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
      }
      context.lineWidth = 1.1;
      context.strokeStyle = getComputedStyle(canvas).color;
      context.stroke();
    };

    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 size-full max-md:hidden mask-t-from-20% mask-t-to-100% text-(--backdrop-line)"
    />
  );
}
