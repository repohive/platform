// Animorio-style "light retreats into the toggle" theme switch, built on the
// View Transitions API with a soft feathered mask-image (no hard clip edge).
// The hosting toggle computes the resolved appearance before/after and applies
// the theme synchronously; this module only orchestrates the animation.
//
// Light -> Dark: the outgoing Light snapshot (kept on top) retreats from the
//   far corners back into the toggle, with a 26% feathered soft edge.
// Dark -> Light: the incoming Light snapshot pours out of the toggle across
//   the page, with the same feathered soft edge.

export type ThemeOrigin = { x: number; y: number };

const BASE_CLASS = "theme-transitioning";
const TO_LIGHT_CLASS = "theme-transition-to-light";
const TO_DARK_CLASS = "theme-transition-to-dark";
const LIGHT_TIME = 850;
const FEATHER = 0.26;
const VAR_NAMES = ["--theme-mx", "--theme-my", "--theme-r", "--theme-r0"];

let generation = 0;

function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Symmetric power3.inOut. */
function power3InOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function clearVars(root: HTMLElement) {
  for (const name of VAR_NAMES) root.style.removeProperty(name);
}

function setRadius(root: HTMLElement, r: number) {
  root.style.setProperty("--theme-r", r.toFixed(2) + "px");
  root.style.setProperty("--theme-r0", (r * (1 - FEATHER)).toFixed(2) + "px");
}

function spawnLampFlare(origin: ThemeOrigin, toDark: boolean) {
  const flare = document.createElement("div");
  flare.className = "theme-lamp-flare " + (toDark ? "theme-lamp-flare--to-dark" : "theme-lamp-flare--to-light");
  flare.setAttribute("aria-hidden", "true");
  const canPopover = typeof flare.showPopover === "function";
  if (canPopover) flare.setAttribute("popover", "manual");
  flare.style.left = origin.x + "px";
  flare.style.top = origin.y + "px";
  document.body.appendChild(flare);
  if (canPopover) {
    try {
      flare.showPopover();
    } catch {
      flare.removeAttribute("popover");
    }
  }
  // Light -> Dark: blooms late (~70%) as the last light gathers into the switch.
  // Dark -> Light: brief flare as the light starts pouring out of the switch.
  const frames = toDark
    ? [
        { opacity: 0, transform: "translate(-50%, -50%) scale(0.6)" },
        { opacity: 0, transform: "translate(-50%, -50%) scale(0.6)", offset: 0.62 },
        { opacity: 0.9, transform: "translate(-50%, -50%) scale(1)", offset: 0.78 },
        { opacity: 0.35, transform: "translate(-50%, -50%) scale(1.08)", offset: 0.9 },
        { opacity: 0, transform: "translate(-50%, -50%) scale(1.15)" },
      ]
    : [
        { opacity: 0, transform: "translate(-50%, -50%) scale(0.5)" },
        { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: 0.18 },
        { opacity: 0, transform: "translate(-50%, -50%) scale(1.35)" },
      ];
  const animation = flare.animate(frames, {
    duration: toDark ? LIGHT_TIME : Math.round(LIGHT_TIME * 0.55),
    easing: "ease-in-out",
    fill: "forwards",
  });
  const remove = () => {
    if (canPopover) {
      try {
        flare.hidePopover();
      } catch {
        // already closed
      }
    }
    flare.remove();
  };
  animation.finished.then(remove, remove);
  return remove;
}

/**
 * Apply a theme change with a soft feathered light mask anchored at `origin`.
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

  const cx = origin.x;
  const cy = origin.y;
  const far = Math.hypot(Math.max(cx, window.innerWidth - cx), Math.max(cy, window.innerHeight - cy));
  // The solid core is r * (1 - FEATHER); make sure it covers the farthest corner.
  const maxR = far / (1 - FEATHER) + 40;
  const id = ++generation;
  const directionClass = toDark ? TO_DARK_CLASS : TO_LIGHT_CLASS;

  root.style.setProperty("--theme-mx", cx + "px");
  root.style.setProperty("--theme-my", cy + "px");
  setRadius(root, toDark ? maxR : 0);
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
    clearVars(root);
    applyOnce();
    return;
  }

  let raf = 0;
  let removeFlare: (() => void) | null = null;

  transition.ready
    .then(() => {
      if (id !== generation) return;
      const pseudo = toDark ? "::view-transition-old(root)" : "::view-transition-new(root)";
      // Hold the view transition open for the full duration while rAF drives the mask radii.
      root.animate({ opacity: [1, 1] }, { duration: LIGHT_TIME, pseudoElement: pseudo });
      removeFlare = spawnLampFlare({ x: cx, y: cy }, toDark);
      const start = performance.now();
      const tick = (now: number) => {
        if (id !== generation) return;
        const t = Math.min(1, (now - start) / LIGHT_TIME);
        const eased = power3InOut(t);
        setRadius(root, toDark ? maxR * (1 - eased) : maxR * eased);
        if (t < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    })
    .catch(() => {
      // Transition was skipped (e.g. hidden document); the theme is still applied.
    });

  transition.finished
    .catch(() => undefined)
    .finally(() => {
      applyOnce();
      if (id === generation) {
        if (raf) cancelAnimationFrame(raf);
        root.classList.remove(BASE_CLASS, TO_LIGHT_CLASS, TO_DARK_CLASS);
        clearVars(root);
      }
      // Flare removes itself when its own animation ends; nothing else to do.
      void removeFlare;
    });
}
