// Organic "glow wave" for theme switches, built on the View Transitions API.
// The hosting toggle computes the resolved appearance before/after and applies
// the theme synchronously; this module only orchestrates the animation.
//
// Dark -> Light (sunrise): the new Light snapshot expands outward from the
//   toggle button, led by a soft warm-white light curtain.
// Light -> Dark (dusk): the outgoing Light snapshot retreats inward from the
//   outer edges back into the toggle button, so Dark rises from the edges,
//   with a soft obsidian + brand-accent wave riding the retreating edge.

export type ThemeOrigin = { x: number; y: number };

const BASE_CLASS = "theme-transitioning";
const TO_LIGHT_CLASS = "theme-transition-to-light";
const TO_DARK_CLASS = "theme-transition-to-dark";
const DURATION_MS = 900;
const EASING = "cubic-bezier(0.16, 1, 0.3, 1)";
// Squash-and-stretch midpoint: the wavefront is more elongated early on, then
// relaxes, so it flows like liquid light instead of a rigid compass circle.
const MID_OFFSET = 0.45;
const MID_X = 0.6;
const MID_Y = 0.46;

let generation = 0;

function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Final ellipse radii (px) centred on the origin. Horizontally stretched so the
 * wavefront is asymmetric, and large enough that the farthest viewport corner
 * is safely inside the ellipse.
 */
function waveRadii(origin: ThemeOrigin) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dx = Math.max(origin.x, w - origin.x);
  const dy = Math.max(origin.y, h - origin.y);
  const ry = Math.max(dy * 1.3, h * 0.9, 1);
  const rx = Math.max(dx * 1.6, ry * 1.35, w * 1.1, 1);
  // Guarantee coverage of the farthest corner with margin.
  const need = Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
  const scale = need > 0.92 ? need / 0.92 : 1;
  return { rx: rx * scale, ry: ry * scale };
}

function ellipse(rx: number, ry: number, x: number, y: number) {
  return `ellipse(${Math.max(rx, 0).toFixed(1)}px ${Math.max(ry, 0).toFixed(1)}px at ${x}px ${y}px)`;
}

function spawnGlowWave(origin: ThemeOrigin, rx: number, ry: number, toDark: boolean) {
  const wave = document.createElement("div");
  wave.className = "theme-glow-wave " + (toDark ? "theme-glow-wave--to-dark" : "theme-glow-wave--to-light");
  wave.setAttribute("aria-hidden", "true");
  // Promote into the top layer so the wave paints above the view-transition snapshots.
  const canPopover = typeof wave.showPopover === "function";
  if (canPopover) wave.setAttribute("popover", "manual");
  wave.style.width = rx * 2 + "px";
  wave.style.height = ry * 2 + "px";
  wave.style.left = origin.x - rx + "px";
  wave.style.top = origin.y - ry + "px";
  document.body.appendChild(wave);
  if (canPopover) {
    try {
      wave.showPopover();
    } catch {
      wave.removeAttribute("popover");
    }
  }
  const small = { transform: "scale(0, 0)", opacity: 0 };
  const mid = { transform: `scale(${MID_X}, ${MID_Y})`, opacity: 1, offset: MID_OFFSET };
  const full = { transform: "scale(1, 1)", opacity: 0.85 };
  const frames = toDark
    ? [{ ...full, opacity: 0 }, { ...full, opacity: 0.9, offset: 0.12 }, { ...mid, offset: 1 - MID_OFFSET }, small]
    : [small, { ...small, opacity: 0.9, offset: 0.08 }, mid, full];
  const animation = wave.animate(frames, { duration: DURATION_MS, easing: EASING, fill: "forwards" });
  const remove = () => {
    if (canPopover) {
      try {
        wave.hidePopover();
      } catch {
        // already closed
      }
    }
    wave.remove();
  };
  animation.finished.then(remove, remove);
}

/**
 * Apply a theme change with an organic elliptical wave anchored at `origin`.
 * `apply` must update the document theme synchronously.
 * Falls back to applying immediately when the animation is unavailable or unwanted.
 */
export function revealThemeChange(apply: () => void, origin: ThemeOrigin | null, toDark: boolean) {
  if (typeof document === "undefined" || typeof window === "undefined") {
    apply();
    return;
  }
  const root = document.documentElement;
  const supported = typeof document.startViewTransition === "function";
  if (!supported || !origin || prefersReducedMotion()) {
    apply();
    return;
  }

  const x = origin.x;
  const y = origin.y;
  const { rx, ry } = waveRadii({ x, y });
  const id = ++generation;
  const directionClass = toDark ? TO_DARK_CLASS : TO_LIGHT_CLASS;
  root.classList.add(BASE_CLASS, directionClass);

  let applied = false;
  const applyOnce = () => {
    if (applied) return;
    applied = true;
    apply();
  };

  let transition: ViewTransition;
  try {
    transition = document.startViewTransition(applyOnce);
  } catch {
    root.classList.remove(BASE_CLASS, directionClass);
    applyOnce();
    return;
  }

  transition.ready
    .then(() => {
      if (id !== generation) return;
      const zero = ellipse(0, 0, x, y);
      const mid = ellipse(rx * MID_X, ry * MID_Y, x, y);
      const full = ellipse(rx, ry, x, y);
      const clipPath = toDark ? [full, mid, zero] : [zero, mid, full];
      root.animate(
        { clipPath },
        {
          duration: DURATION_MS,
          easing: EASING,
          fill: "both",
          // Light -> Dark shrinks the outgoing Light snapshot (kept on top) back into the button.
          pseudoElement: toDark ? "::view-transition-old(root)" : "::view-transition-new(root)",
        },
      );
      spawnGlowWave({ x, y }, rx, ry, toDark);
    })
    .catch(() => {
      // Transition was skipped (e.g. hidden document); the theme is still applied.
    });

  transition.finished
    .catch(() => undefined)
    .finally(() => {
      applyOnce();
      if (id === generation) root.classList.remove(BASE_CLASS, TO_LIGHT_CLASS, TO_DARK_CLASS);
    });
}
