import { useCallback, useSyncExternalStore } from "react";

// "Ver cómo funciona por dentro" (interruptor de la barra lateral). Apagado, el
// panel del código solo trae la pestaña C++: el agricultor no necesita el
// lenguaje, el análisis de tipos, el código intermedio ni "Escribir". Prendido
// aparecen las cinco, para demostrar el compilador (docente, informes). Se
// recuerda en el almacenamiento local de la ventana, como el tema, y se comparte
// entre la barra lateral y el panel sin pasar props.
const STORAGE_KEY = "agrocode-ver-por-dentro";

const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

let current = read();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInsideView(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, () => current);
  const setOn = useCallback((next: boolean) => {
    current = next;
    try {
      localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
    } catch {
      // Sin almacenamiento local la elección dura solo esta sesión.
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [on, setOn];
}
