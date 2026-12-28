// Radial "glow reveal" for theme switches, built on the View Transitions API.
// The hosting toggle computes the resolved appearance before/after and applies
// the theme synchronously; this module only orchestrates the animation.

export type ThemeOrigin = { x: number; y: number };

const TRANSITION_CLASS = "theme-transitioning";
const DURATION_MS = 550;
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

let generation = 0;

function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function spawnGlowRing(origin: ThemeOrigin, endRadius: number, toDark: boolean) {
  const ring = document.createElement("div");
  ring.className = "theme-glow-ring " + (toDark ? "theme-glow-ring--to-dark" : "theme-glow-ring--to-light");
  ring.setAttribute("aria-hidden", "true");
  // Promote into the top layer so the ring paints above the view-transition snapshots.
  const canPopover = typeof ring.showPopover === "function";
  if (canPopover) ring.setAttribute("popover", "manual");
  const size = Math.max(endRadius * 2, 1);
  ring.style.width = size + "px";
  ring.style.height = size + "px";
  ring.style.left = origin.x - endRadius + "px";
  ring.style.top = origin.y - endRadius + "px";
  document.body.appendChild(ring);
  if (canPopover) {
    try {
      ring.showPopover();
    } catch {
      ring.removeAttribute("popover");
    }
  }
  const animation = ring.animate(
    [
      { transform: "scale(0)", opacity: 0.9 },
      { transform: "scale(0.55)", opacity: 1, offset: 0.45 },
      { transform: "scale(1)", opacity: 0 },
    ],
    { duration: DURATION_MS, easing: EASING, fill: "forwards" },
  );
  const remove = () => {
    if (canPopover) {
      try {
        ring.hidePopover();
      } catch {
        // already closed
      }
    }
    ring.remove();
  };
  animation.finished.then(remove, remove);
}

/**
 * Apply a theme change with a circular reveal expanding from `origin`.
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
  const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const id = ++generation;
  root.classList.add(TRANSITION_CLASS);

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
    root.classList.remove(TRANSITION_CLASS);
    applyOnce();
    return;
  }

  transition.ready
    .then(() => {
      if (id !== generation) return;
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
        { duration: DURATION_MS, easing: EASING, pseudoElement: "::view-transition-new(root)" },
      );
      spawnGlowRing({ x, y }, endRadius, toDark);
    })
    .catch(() => {
      // Transition was skipped (e.g. hidden document); the theme is still applied.
    });

  transition.finished
    .catch(() => undefined)
    .finally(() => {
      applyOnce();
      if (id === generation) root.classList.remove(TRANSITION_CLASS);
    });
}
