import {
  useCallback,
  useEffect,
  useState,
  type RefObject,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { CanvasDocument } from "@onesource/shared";
import { elementBounds } from "./canvas-elements";

/**
 * 3.6.4 (extracted): pan/zoom viewport for the structured diagram —
 * ResizeObserver sizing, client→world mapping, wheel zoom-to-cursor
 * (0.1–4×), and fit-to-content over the current document elements.
 */
export interface DiagramView {
  x: number;
  y: number;
  k: number;
}

export function useDiagramViewport(args: {
  containerRef: RefObject<HTMLDivElement | null>;
  getDoc: () => CanvasDocument;
}) {
  const { containerRef, getDoc } = args;
  const [view, setView] = useState<DiagramView>({ x: 40, y: 30, k: 1 });
  const [size, setSize] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef]);

  const toWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - view.x) / view.k,
        y: (clientY - rect.top - view.y) / view.k,
      };
    },
    [containerRef, view],
  );

  const onWheel = (event: ReactWheelEvent<SVGSVGElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const wx = (mx - view.x) / view.k;
    const wy = (my - view.y) / view.k;
    const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
    const k = Math.min(4, Math.max(0.1, view.k * factor));
    setView({ k, x: mx - wx * k, y: my - wy * k });
  };

  const fitToContent = useCallback(() => {
    const els = getDoc().elements;
    if (els.length === 0) {
      setView({ x: 40, y: 30, k: 1 });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of els) {
      const b = elementBounds(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    const pad = 60;
    const bw = Math.max(1, maxX - minX + pad * 2);
    const bh = Math.max(1, maxY - minY + pad * 2);
    const k = Math.min(size.width / bw, size.height / bh, 1.5);
    setView({
      k,
      x: (size.width - bw * k) / 2 - (minX - pad) * k,
      y: (size.height - bh * k) / 2 - (minY - pad) * k,
    });
  }, [getDoc, size]);

  return { view, setView, size, toWorld, onWheel, fitToContent };
}
