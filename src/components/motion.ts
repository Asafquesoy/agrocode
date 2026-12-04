import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

// Ayudantes de movimiento. Las entradas son solo CSS (al montarse algo corre su
// animación); las salidas necesitan esperar a que termine la animación antes de
// quitarlo de la pantalla, y eso es lo que resuelven estos ayudantes. Con
// "reducir movimiento" de Windows no se espera nada.

export function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// Cuánto esperar a una animación de `ms` (0 si el sistema pide no animar).
export function motionMs(ms: number): number {
  return reducedMotion() ? 0 : ms;
}

// Salidas por elemento: `exit(key, done)` marca `key` como "saliendo" (para
// ponerle su clase de salida) y llama a `done` cuando termina la animación.
export function useExit<K>(ms = 200): [ReadonlySet<K>, (key: K, done: () => void | Promise<void>) => void] {
  const [leaving, setLeaving] = useState<ReadonlySet<K>>(() => new Set());
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const exit = useCallback(
    (key: K, done: () => void | Promise<void>) => {
      setLeaving((prev) => new Set(prev).add(key));
      timers.current.push(
        window.setTimeout(async () => {
          await done();
          setLeaving((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        }, motionMs(ms))
      );
    },
    [ms]
  );

  return [leaving, exit];
}

// Algo que aparece y desaparece (una ventana, un panel): mientras `open` sea
// falso pero siga la animación de salida, `mounted` sigue en true y `leaving`
// también, para ponerle su clase de salida.
export function usePresence(open: boolean, ms = 200): { mounted: boolean; leaving: boolean } {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), motionMs(ms));
    return () => window.clearTimeout(timer);
  }, [open, ms]);
  return { mounted: open || mounted, leaving: !open && mounted };
}

// Reacomodo suave de una lista (técnica FLIP): cuando cambia `signature` (p. ej.
// se quitó o agregó una tarjeta), los hijos de `ref` marcados con `data-flip`
// que cambiaron de lugar se deslizan desde donde estaban en vez de brincar.
// Las posiciones se guardan relativas a la lista (el scroll no cuenta) y en px
// sin la escala de `--ui-zoom` (los translate van dentro de ella).
export function useFlip(ref: RefObject<HTMLElement | null>, signature: string) {
  const last = useRef<{ signature: string; spots: Map<string, { x: number; y: number }> } | null>(null);

  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) {
      last.current = null;
      return;
    }
    const zoom = (list as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
    const base = list.getBoundingClientRect();
    const items = Array.from(list.querySelectorAll<HTMLElement>(":scope > [data-flip]"));
    const spots = new Map<string, { x: number; y: number }>();
    for (const el of items) {
      const r = el.getBoundingClientRect();
      spots.set(el.dataset.flip!, { x: (r.left - base.left) / zoom, y: (r.top - base.top) / zoom });
    }
    const before = last.current;
    if (before && before.signature !== signature && !reducedMotion()) {
      for (const el of items) {
        const from = before.spots.get(el.dataset.flip!);
        const to = spots.get(el.dataset.flip!);
        if (!from || !to) continue;
        const dx = from.x - to.x;
        const dy = from.y - to.y;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: 340,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        });
      }
    }
    last.current = { signature, spots };
  });
}

// Cambio de tema u otro cambio de toda la pantalla: se funde con una View
// Transition si el WebView la tiene (Chromium sí); si no, cambia directo.
export function withViewTransition(change: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (doc.startViewTransition && !reducedMotion()) doc.startViewTransition(change);
  else change();
}
