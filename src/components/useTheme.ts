import { useCallback, useState } from "react";

// Apariencia de la app (botones "Claro / Oscuro" de la barra lateral). Es solo
// de la interfaz: se recuerda en el almacenamiento local del navegador de la
// ventana, no en los archivos de los dispositivos.
export type Theme = "light" | "dark";

const STORAGE_KEY = "agrocode-theme";

function savedTheme(): Theme {
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

// Se llama antes del primer render para que la ventana no parpadee en claro.
export function applySavedTheme() {
  applyTheme(savedTheme());
}

export function useTheme(): [Theme, (theme: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(savedTheme);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    applyTheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Sin almacenamiento local el tema dura solo esta sesión.
    }
  }, []);

  return [theme, setTheme];
}
