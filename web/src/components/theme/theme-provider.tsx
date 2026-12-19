"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export type AppTheme = "classic" | "dark" | "modern";

export const THEME_STORAGE_KEY = "supplytrack_theme";

interface ThemeContextValue {
  theme: AppTheme;
  setTheme: (next: AppTheme, options?: { persistRemote?: boolean }) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "classic",
  setTheme: async () => undefined,
});

export function normalizeAppTheme(value: unknown): AppTheme {
  if (value === "dark" || value === "modern" || value === "classic") {
    return value;
  }
  return "classic";
}

export function applyThemeToDocument(theme: AppTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  if (theme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>("classic");

  useEffect(() => {
    let initial: AppTheme = "classic";
    try {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (stored) {
        initial = normalizeAppTheme(stored);
      }
    } catch {
      // Ignore storage access errors
    }
    setThemeState(initial);
    applyThemeToDocument(initial);

    // Hydrate from DB profile if signed in
    let active = true;
    fetch("/api/account/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { profile?: { theme_preference?: string } } | null) => {
        if (!active || !data?.profile?.theme_preference) return;
        const dbTheme = normalizeAppTheme(data.profile.theme_preference);
        setThemeState(dbTheme);
        applyThemeToDocument(dbTheme);
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, dbTheme);
        } catch {
          // Ignore storage error
        }
      })
      .catch(() => {
        // Offline or signed out; keep localStorage value
      });

    function handleStorage(event: StorageEvent) {
      if (event.key === THEME_STORAGE_KEY && event.newValue) {
        const synced = normalizeAppTheme(event.newValue);
        setThemeState(synced);
        applyThemeToDocument(synced);
      }
    }

    window.addEventListener("storage", handleStorage);
    return () => {
      active = false;
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setTheme = useCallback(
    async (
      next: AppTheme,
      options: { persistRemote?: boolean } = { persistRemote: true }
    ) => {
      const normalized = normalizeAppTheme(next);
      setThemeState(normalized);
      applyThemeToDocument(normalized);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
      } catch {
        // Ignore storage error
      }

      if (options.persistRemote !== false) {
        const res = await fetch("/api/account/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ theme_preference: normalized }),
        });
        if (!res.ok) {
          throw new Error("Unable to save theme preference.");
        }
      }
    },
    []
  );

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
