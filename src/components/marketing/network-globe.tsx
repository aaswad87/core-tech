"use client";

import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

/**
 * Decorative 3D "network globe": points on a sphere joined to their nearest neighbours, rotating slowly and
 * leaning toward the pointer. Plain canvas 2D — no WebGL library, no network requests.
 * - Paused while off-screen or in a background tab.
 * - Draws one still frame when the visitor prefers reduced motion.
 * - Purely visual (aria-hidden); nothing on the page depends on it.
 */

const POINTS = 220;
const LINK_DISTANCE = 0.34; // on a unit sphere

type Vec = [number, number, number];

function fibonacciSphere(n: number): Vec[] {
  const pts: Vec[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const t = golden * i;
    pts.push([Math.cos(t) * r, y, Math.sin(t) * r]);
  }
  return pts;
}

function neighbourPairs(pts: Vec[]): [number, number][] {
  const pairs: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dx = pts[i][0] - pts[j][0];
      const dy = pts[i][1] - pts[j][1];
      const dz = pts[i][2] - pts[j][2];
      if (dx * dx + dy * dy + dz * dz < LINK_DISTANCE * LINK_DISTANCE) pairs.push([i, j]);
    }
  }
  return pairs;
}

export function NetworkGlobe({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const pts = fibonacciSphere(POINTS);
    const pairs = neighbourPairs(pts);
    const projected = pts.map(() => ({ x: 0, y: 0, z: 0 }));

    let width = 0;
    let height = 0;
    let angle = 0.6;
    let tiltX = 0.35;
    let targetTiltX = 0.35;
    let targetLean = 0;
    let lean = 0;
    let frame = 0;
    let visible = true;
    let last = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      const radius = Math.min(width, height) * 0.46;
      const cx = width / 2;
      const cy = height / 2;
      const cosA = Math.cos(angle + lean);
      const sinA = Math.sin(angle + lean);
      const cosT = Math.cos(tiltX);
      const sinT = Math.sin(tiltX);

      for (let i = 0; i < pts.length; i++) {
        const [x, y, z] = pts[i];
        // rotate around Y, then around X
        const x1 = x * cosA + z * sinA;
        const z1 = -x * sinA + z * cosA;
        const y2 = y * cosT - z1 * sinT;
        const z2 = y * sinT + z1 * cosT;
        const persp = 1 / (1.9 - z2 * 0.55);
        projected[i].x = cx + x1 * radius * persp * 1.35;
        projected[i].y = cy + y2 * radius * persp * 1.35;
        projected[i].z = z2;
      }

      ctx.clearRect(0, 0, width, height);

      // soft core glow
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.1);
      glow.addColorStop(0, "rgba(16,185,129,0.16)");
      glow.addColorStop(1, "rgba(16,185,129,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      ctx.lineWidth = 1;
      for (const [a, b] of pairs) {
        const pa = projected[a];
        const pb = projected[b];
        const depth = (pa.z + pb.z) / 2; // -1 (back) .. 1 (front)
        const alpha = 0.05 + ((depth + 1) / 2) * 0.32;
        ctx.strokeStyle = `rgba(52,211,153,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      for (let i = 0; i < projected.length; i++) {
        const p = projected[i];
        const front = (p.z + 1) / 2;
        const size = 0.8 + front * 1.9;
        ctx.fillStyle = i % 11 === 0 ? `rgba(163,230,53,${(0.35 + front * 0.65).toFixed(3)})` : `rgba(52,211,153,${(0.2 + front * 0.7).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      angle += dt * 0.12;
      tiltX += (targetTiltX - tiltX) * 0.04;
      lean += (targetLean - lean) * 0.04;
      draw();
      frame = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    };

    const start = () => {
      if (reduced || frame) return;
      last = performance.now();
      frame = requestAnimationFrame(loop);
    };

    resize();
    draw();

    const ro = new ResizeObserver(() => {
      resize();
      draw();
    });
    ro.observe(canvas);

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
    });
    io.observe(canvas);

    const onVisibility = () => {
      if (!document.hidden && visible) start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const host = canvas.parentElement;
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      targetLean = ((e.clientX - r.left) / r.width - 0.5) * 0.6;
      targetTiltX = 0.35 + ((e.clientY - r.top) / r.height - 0.5) * 0.4;
    };
    if (finePointer && !reduced) host?.addEventListener("pointermove", onMove);

    start();

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      host?.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={cn("pointer-events-none block", className)} />;
}
