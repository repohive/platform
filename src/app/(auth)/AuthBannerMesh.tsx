"use client";

import { useEffect, useRef } from "react";

/**
 * Decorative banner backdrop for the shared auth stage, adapted from the
 * homepage hero (site HeroMeshBackground): quiet git-topology lanes routed
 * around the banner copy, commit/merge/PR/CI nodes, telemetry pulses travelling
 * the lanes, and small maintenance bots patrolling them.
 *
 *  - A static inline SVG paints the lanes and nodes on the server (zero CLS);
 *    the canvas fades in after hydration and animates pulses and bots.
 *  - prefers-reduced-motion keeps the static scene and never starts the loop.
 *  - Colors come from the --rh-* tokens and refresh when data-theme changes.
 *  - The loop pauses while the tab is hidden or the banner is offscreen.
 */

type Pt = { x: number; y: number };
type Lane = { pts: Pt[]; kind: "main" | "branch" };
type NodeKind = "commit" | "merge" | "pr" | "ci";

// Design space 720 x 860, the desktop half-panel.
const LANES: Lane[] = [
  { kind: "main", pts: [{ x: -20, y: 70 }, { x: 740, y: 70 }] },
  { kind: "main", pts: [{ x: -20, y: 800 }, { x: 740, y: 800 }] },
  { kind: "main", pts: [{ x: 660, y: -20 }, { x: 660, y: 880 }] },
  { kind: "main", pts: [{ x: 30, y: -20 }, { x: 30, y: 880 }] },
  { kind: "branch", pts: [{ x: 30, y: 150 }, { x: 70, y: 150 }, { x: 96, y: 176 }, { x: 96, y: 236 }, { x: 122, y: 262 }, { x: 210, y: 262 }] },
  { kind: "branch", pts: [{ x: 660, y: 560 }, { x: 600, y: 560 }, { x: 570, y: 590 }, { x: 570, y: 690 }, { x: 540, y: 720 }, { x: 420, y: 720 }] },
  { kind: "branch", pts: [{ x: 300, y: 800 }, { x: 300, y: 740 }, { x: 330, y: 710 }, { x: 420, y: 710 }] },
  { kind: "branch", pts: [{ x: 660, y: 200 }, { x: 700, y: 200 }, { x: 720, y: 220 }] },
];

const NODES: { x: number; y: number; kind: NodeKind }[] = [
  { x: 30, y: 70, kind: "merge" },
  { x: 660, y: 70, kind: "commit" },
  { x: 70, y: 150, kind: "commit" },
  { x: 96, y: 206, kind: "ci" },
  { x: 210, y: 262, kind: "pr" },
  { x: 660, y: 200, kind: "commit" },
  { x: 660, y: 560, kind: "commit" },
  { x: 570, y: 640, kind: "ci" },
  { x: 420, y: 720, kind: "pr" },
  { x: 300, y: 770, kind: "commit" },
  { x: 30, y: 800, kind: "commit" },
  { x: 660, y: 800, kind: "merge" },
];

type Tone = "accent" | "ok" | "muted";
const BOTS: { lane: number; offset: number; speed: number; tone: Tone; dir: 1 | -1 }[] = [
  { lane: 2, offset: 0.15, speed: 34, tone: "accent", dir: 1 },
  { lane: 1, offset: 0.3, speed: 38, tone: "muted", dir: 1 },
  { lane: 5, offset: 0.2, speed: 30, tone: "accent", dir: 1 },
];

function laneLength(pts: Pt[]) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return len;
}

function pointAt(pts: Pt[], d: number): Pt {
  let rem = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (rem <= seg || i === pts.length - 1) {
      const t = seg === 0 ? 0 : Math.max(0, Math.min(1, rem / seg));
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
    }
    rem -= seg;
  }
  return pts[pts.length - 1];
}

function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    const px = x + r * Math.cos(a);
    const py = y + r * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function StaticScene() {
  return (
    <svg
      viewBox="0 0 720 860"
      preserveAspectRatio="xMidYMid slice"
      className="auth-mesh-static absolute inset-0 h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {LANES.map((l, i) => (
          <polyline
            key={i}
            points={l.pts.map((p) => p.x + "," + p.y).join(" ")}
            stroke={l.kind === "main" ? "var(--rh-muted)" : "var(--rh-accent)"}
            strokeWidth={1.2}
            opacity={l.kind === "main" ? 0.32 : 0.38}
          />
        ))}
      </g>
      {NODES.map((n, i) => (
        <g key={i} opacity="0.85">
          {n.kind === "pr" ? (
            <rect x={n.x - 5} y={n.y - 5} width="10" height="10" rx="2.5" fill="var(--rh-stone)" stroke="var(--rh-accent)" strokeWidth="1.3" />
          ) : n.kind === "ci" ? (
            <rect x={n.x - 4.5} y={n.y - 4.5} width="9" height="9" rx="1.5" transform={"rotate(45 " + n.x + " " + n.y + ")"} fill="var(--rh-stone)" stroke="var(--rh-ok)" strokeWidth="1.3" />
          ) : (
            <circle cx={n.x} cy={n.y} r={n.kind === "merge" ? 5 : 3.8} fill="var(--rh-stone)" stroke={n.kind === "merge" ? "var(--rh-ok)" : "var(--rh-muted)"} strokeWidth="1.3" />
          )}
        </g>
      ))}
    </svg>
  );
}

export function AuthBannerMesh() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    let raf = 0;
    let running = false;
    let visible = true;
    let disposed = false;
    let width = 0;
    let height = 0;
    let last = 0;
    let clock = 0;

    let C = { muted: "#52514c", accent: "#c23e1b", ok: "#0f766e", stone: "#efece4", contrast: "#181816", dark: false };
    const readColors = () => {
      const cs = getComputedStyle(document.documentElement);
      const v = (n: string, fb: string) => cs.getPropertyValue(n).trim() || fb;
      C = {
        muted: v("--rh-muted", "#52514c"),
        accent: v("--rh-accent", "#c23e1b"),
        ok: v("--rh-ok", "#0f766e"),
        stone: v("--rh-stone", "#efece4"),
        contrast: v("--rh-contrast", "#181816"),
        dark: document.documentElement.getAttribute("data-theme") === "dark",
      };
    };
    readColors();
    const toneColor = (t: Tone) => (t === "accent" ? C.accent : t === "ok" ? C.ok : C.muted);

    let lanes: Lane[] = [];
    let nodes: { x: number; y: number; kind: NodeKind }[] = [];
    let unit = 1;
    const buildLayout = () => {
      // Cover-scale the design space like preserveAspectRatio="xMidYMid slice".
      const k = Math.max(width / 720, height / 860);
      unit = Math.max(0.8, Math.min(1.15, k));
      const ox = (width - 720 * k) / 2;
      const oy = (height - 860 * k) / 2;
      const map = (p: Pt) => ({ x: ox + p.x * k, y: oy + p.y * k });
      lanes = LANES.map((l) => ({ kind: l.kind, pts: l.pts.map(map) }));
      nodes = NODES.map((n) => ({ ...map(n), kind: n.kind }));
    };

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildLayout();
      if (!running) draw();
    };

    type Packet = { lane: number; d: number; speed: number; tone: Tone };
    let packets: Packet[] = [];
    const seedPackets = () => {
      packets = lanes.map((_, i) => ({
        lane: i,
        d: laneLength(lanes[i].pts) * ((i * 0.37) % 1),
        speed: 42 + (i % 3) * 14,
        tone: i % 3 === 0 ? "accent" : i % 3 === 1 ? "ok" : "muted",
      }));
    };
    const bots = BOTS.map((b) => ({ ...b, d: 0 }));
    const seedBots = () => bots.forEach((b) => { b.d = laneLength(lanes[b.lane].pts) * b.offset; });

    const update = (dt: number) => {
      clock += dt;
      for (const p of packets) {
        const len = laneLength(lanes[p.lane].pts);
        p.d += p.speed * dt;
        if (p.d > len + 60) p.d = -20;
      }
      for (const b of bots) {
        const len = laneLength(lanes[b.lane].pts);
        b.d += b.dir * b.speed * dt;
        if (b.d > len + 30) b.d = -30;
        if (b.d < -30) b.d = len + 30;
      }
    };

    const traceLane = (pts: Pt[]) => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i];
        const prev = pts[i - 1], next = pts[i + 1];
        const r = 14;
        const d1 = Math.hypot(p.x - prev.x, p.y - prev.y) || 1;
        const d2 = Math.hypot(next.x - p.x, next.y - p.y) || 1;
        const a = { x: p.x - ((p.x - prev.x) / d1) * Math.min(r, d1 / 2), y: p.y - ((p.y - prev.y) / d1) * Math.min(r, d1 / 2) };
        const b = { x: p.x + ((next.x - p.x) / d2) * Math.min(r, d2 / 2), y: p.y + ((next.y - p.y) / d2) * Math.min(r, d2 / 2) };
        ctx.lineTo(a.x, a.y);
        ctx.quadraticCurveTo(p.x, p.y, b.x, b.y);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    };

    const drawLanes = () => {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const l of lanes) {
        ctx.strokeStyle = l.kind === "main" ? C.muted : C.accent;
        ctx.globalAlpha = l.kind === "main" ? 0.32 : 0.38;
        ctx.lineWidth = 1.2;
        traceLane(l.pts);
        ctx.stroke();
      }
    };

    const drawPackets = () => {
      for (const p of packets) {
        const lane = lanes[p.lane];
        const col = toneColor(p.tone);
        for (let k = 0; k < 8; k++) {
          const a = pointAt(lane.pts, p.d - k * 4);
          const b = pointAt(lane.pts, p.d - (k + 1) * 4);
          ctx.globalAlpha = 0.5 * (1 - k / 8);
          ctx.strokeStyle = col;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        const head = pointAt(lane.pts, p.d);
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(head.x, head.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawNodes = () => {
      for (const n of nodes) {
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = C.stone;
        ctx.lineWidth = 1.3;
        if (n.kind === "pr") {
          ctx.strokeStyle = C.accent;
          ctx.beginPath();
          ctx.roundRect(n.x - 5, n.y - 5, 10, 10, 2.5);
          ctx.fill();
          ctx.stroke();
        } else if (n.kind === "ci") {
          ctx.save();
          ctx.translate(n.x, n.y);
          ctx.rotate(Math.PI / 4);
          ctx.strokeStyle = C.ok;
          ctx.beginPath();
          ctx.roundRect(-4.5, -4.5, 9, 9, 1.5);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.strokeStyle = n.kind === "merge" ? C.ok : C.muted;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.kind === "merge" ? 5 : 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (n.kind === "merge") {
            ctx.fillStyle = C.ok;
            ctx.beginPath();
            ctx.arc(n.x, n.y, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    };

    const drawBots = () => {
      const s = unit;
      for (const b of bots) {
        const lane = lanes[b.lane];
        const p = pointAt(lane.pts, b.d);
        const col = toneColor(b.tone);
        const bob = Math.sin(clock * 3 + b.offset * 10) * 1.2 * s;
        const x = p.x;
        const y = p.y + bob;
        const r = 11 * s;
        // soft halo
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
        g.addColorStop(0, col);
        g.addColorStop(1, "transparent");
        ctx.globalAlpha = C.dark ? 0.16 : 0.1;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
        ctx.fill();
        // antenna
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x, y - r * 0.9);
        ctx.lineTo(x, y - r * 1.45);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, y - r * 1.6, 1.6 * s, 0, Math.PI * 2);
        ctx.fill();
        // hex body
        ctx.globalAlpha = 0.92;
        hexPath(ctx, x, y, r);
        ctx.fillStyle = C.stone;
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        // visor
        ctx.fillStyle = C.contrast;
        ctx.beginPath();
        ctx.roundRect(x - r * 0.62, y - r * 0.3, r * 1.24, r * 0.5, r * 0.25);
        ctx.fill();
        const blink = Math.sin(clock * 1.7 + b.offset * 7) > 0.96 ? 0.3 : 1;
        ctx.fillStyle = col;
        for (const dx of [-r * 0.28, r * 0.28]) {
          ctx.beginPath();
          ctx.ellipse(x + dx, y - r * 0.05, 1.5 * s, 1.5 * s * blink, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      drawLanes();
      drawPackets();
      drawNodes();
      drawBots();
      ctx.globalAlpha = 1;
    };

    const loop = (t: number) => {
      if (!running) return;
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
      last = t;
      update(dt);
      draw();
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (running || disposed || reduced.matches || !visible || document.hidden) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    resize();
    seedPackets();
    seedBots();
    draw();

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const io = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      if (visible) start(); else stop();
    });
    io.observe(wrap);
    const mo = new MutationObserver(() => { readColors(); if (!running) draw(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const onVisibility = () => { if (document.hidden) stop(); else start(); };
    const onReduced = () => {
      if (reduced.matches) {
        stop();
        wrap.dataset.animated = "false";
        draw();
      } else {
        wrap.dataset.animated = "true";
        start();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    reduced.addEventListener("change", onReduced);

    if (!reduced.matches) {
      wrap.dataset.animated = "true";
      start();
    }

    return () => {
      disposed = true;
      stop();
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.removeEventListener("change", onReduced);
    };
  }, []);

  return (
    <div ref={wrapRef} className="auth-mesh pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true" data-animated="false">
      <div className="auth-mesh-layer absolute inset-0">
        <StaticScene />
      </div>
      <canvas ref={canvasRef} className="auth-mesh-canvas absolute inset-0 h-full w-full" aria-hidden="true" />
    </div>
  );
}
