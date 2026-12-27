"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { DEFAULT_TIMEZONE } from "@/lib/format";
import { t as translate, type TranslationKey } from "@/lib/i18n";
import type {
  AppPreferences,
  Language,
  ThemeMode,
  WatchlistEntityType,
  WatchlistItemDto,
} from "@/lib/types";

interface WatchlistToggleInput {
  entityType: WatchlistEntityType;
  entitySlug: string;
  entityName: string;
  meta?: Record<string, unknown>;
}

interface AppContextValue {
  preferences: AppPreferences;
  lang: Language;
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  defaultTvCountry: string;
  timezone: string;
  browserTimezone: string;
  watchlist: WatchlistItemDto[];
  liveCount: number;
  setLiveCount: (count: number) => void;
  setLang: (lang: Language) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
  setDefaultTvCountry: (countryCode: string) => Promise<void>;
  setTimezone: (tz: string) => Promise<void>;
  updatePreferences: (partial: Partial<AppPreferences>) => Promise<AppPreferences | null>;
  isWatchlisted: (entityType: WatchlistEntityType, entitySlug: string) => boolean;
  toggleWatchlist: (input: WatchlistToggleInput) => Promise<boolean>;
  removeWatchlist: (entityType: WatchlistEntityType, entitySlug: string) => Promise<void>;
  refreshWatchlist: () => Promise<void>;
  t: (
    key: TranslationKey | (string & {}),
    params?: Record<string, string | number | null | undefined>
  ) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_STORAGE_KEY = "ucs_theme";

function detectBrowserTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === "string") {
      return tz;
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_TIMEZONE;
}

function subscribeEmpty() {
  return () => {};
}

function subscribeSystemDark(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getSystemDarkSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getSystemDarkServerSnapshot(): boolean {
  return false;
}

function getTimezoneServerSnapshot(): string {
  return DEFAULT_TIMEZONE;
}

function applyThemeToDom(mode: ThemeMode, resolved: "light" | "dark"): void {
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", resolved === "dark");
    document.documentElement.dataset.theme = resolved;
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
  } catch {
    // Ignore storage restriction
  }
}

export function AppProvider({
  initialPreferences,
  initialWatchlist,
  initialLiveCount = 0,
  children,
}: {
  initialPreferences: AppPreferences;
  initialWatchlist: WatchlistItemDto[];
  initialLiveCount?: number;
  children: React.ReactNode;
}) {
  const [preferences, setPreferences] =
    useState<AppPreferences>(initialPreferences);
  const [watchlist, setWatchlist] =
    useState<WatchlistItemDto[]>(initialWatchlist);
  const [liveCount, setLiveCount] = useState<number>(initialLiveCount);

  const systemPrefersDark = useSyncExternalStore(
    subscribeSystemDark,
    getSystemDarkSnapshot,
    getSystemDarkServerSnapshot
  );

  const browserTimezone = useSyncExternalStore(
    subscribeEmpty,
    detectBrowserTimezone,
    getTimezoneServerSnapshot
  );

  const resolvedTheme: "light" | "dark" =
    preferences.theme === "dark"
      ? "dark"
      : preferences.theme === "light"
        ? "light"
        : systemPrefersDark
          ? "dark"
          : "light";

  // Synchronize external DOM attributes & storage cleanly
  useEffect(() => {
    applyThemeToDom(preferences.theme, resolvedTheme);
  }, [preferences.theme, resolvedTheme]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = preferences.language;
    }
  }, [preferences.language]);

  const effectiveTimezone = useMemo(() => {
    if (
      preferences.timezone &&
      preferences.timezone !== "auto" &&
      preferences.timezone !== DEFAULT_TIMEZONE
    ) {
      return preferences.timezone;
    }
    return browserTimezone || preferences.timezone || DEFAULT_TIMEZONE;
  }, [preferences.timezone, browserTimezone]);

  const updatePreferences = useCallback(
    async (partial: Partial<AppPreferences>): Promise<AppPreferences | null> => {
      setPreferences((prev) => ({ ...prev, ...partial }));

      try {
        const res = await fetch("/api/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(partial),
        });
        if (res.ok) {
          const data = (await res.json()) as
            | AppPreferences
            | { preferences?: AppPreferences };
          const updated = "language" in data ? data : data.preferences ?? null;
          if (updated) {
            setPreferences(updated);
            return updated;
          }
        }
      } catch {
        // Keep optimistic UI state cleanly
      }
      return null;
    },
    []
  );

  const setLang = useCallback(
    async (language: Language) => {
      await updatePreferences({ language });
    },
    [updatePreferences]
  );

  const setTheme = useCallback(
    async (theme: ThemeMode) => {
      await updatePreferences({ theme });
    },
    [updatePreferences]
  );

  const toggleTheme = useCallback(async () => {
    const next: ThemeMode = resolvedTheme === "dark" ? "light" : "dark";
    await updatePreferences({ theme: next });
  }, [resolvedTheme, updatePreferences]);

  const setDefaultTvCountry = useCallback(
    async (defaultTvCountry: string) => {
      await updatePreferences({ defaultTvCountry });
    },
    [updatePreferences]
  );

  const setTimezone = useCallback(
    async (timezone: string) => {
      await updatePreferences({ timezone });
    },
    [updatePreferences]
  );

  const watchlistKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of watchlist) {
      set.add(`${item.entityType}:${item.entitySlug}`);
    }
    return set;
  }, [watchlist]);

  const isWatchlisted = useCallback(
    (entityType: WatchlistEntityType, entitySlug: string) =>
      watchlistKeySet.has(`${entityType}:${entitySlug}`),
    [watchlistKeySet]
  );

  const refreshWatchlist = useCallback(async () => {
    try {
      const res = await fetch("/api/watchlist", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as
          | WatchlistItemDto[]
          | { items?: WatchlistItemDto[] };
        const items = Array.isArray(data) ? data : data.items ?? [];
        setWatchlist(items);
      }
    } catch {
      // Ignore refresh error
    }
  }, []);

  const removeWatchlist = useCallback(
    async (entityType: WatchlistEntityType, entitySlug: string) => {
      const previous = watchlist;
      setWatchlist((prev) =>
        prev.filter(
          (item) =>
            !(
              item.entityType === entityType &&
              item.entitySlug === entitySlug
            )
        )
      );

      try {
        const params = new URLSearchParams({
          entityType,
          entitySlug,
        });
        const res = await fetch(`/api/watchlist?${params.toString()}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entityType, entitySlug }),
        });
        if (!res.ok) {
          setWatchlist(previous);
        }
      } catch {
        setWatchlist(previous);
      }
    },
    [watchlist]
  );

  const toggleWatchlist = useCallback(
    async (input: WatchlistToggleInput): Promise<boolean> => {
      const exists = watchlistKeySet.has(
        `${input.entityType}:${input.entitySlug}`
      );
      if (exists) {
        await removeWatchlist(input.entityType, input.entitySlug);
        return false;
      }

      const optimistic: WatchlistItemDto = {
        id: -Date.now(),
        entityType: input.entityType,
        entitySlug: input.entitySlug,
        entityName: input.entityName,
        meta: input.meta ?? {},
        createdAt: new Date().toISOString(),
      };
      setWatchlist((prev) => [optimistic, ...prev]);

      try {
        const res = await fetch("/api/watchlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        if (res.ok) {
          const saved = (await res.json()) as
            | WatchlistItemDto
            | { item?: WatchlistItemDto };
          const item = "entitySlug" in saved ? saved : saved.item;
          if (item) {
            setWatchlist((prev) =>
              prev.map((entry) =>
                entry.entityType === input.entityType &&
                entry.entitySlug === input.entitySlug
                  ? item
                  : entry
              )
            );
          }
          return true;
        }
        setWatchlist((prev) =>
          prev.filter(
            (entry) =>
              !(
                entry.entityType === input.entityType &&
                entry.entitySlug === input.entitySlug
              )
          )
        );
        return false;
      } catch {
        setWatchlist((prev) =>
          prev.filter(
            (entry) =>
              !(
                entry.entityType === input.entityType &&
                entry.entitySlug === input.entitySlug
              )
          )
        );
        return false;
      }
    },
    [removeWatchlist, watchlistKeySet]
  );

  const t = useCallback(
    (
      key: TranslationKey | (string & {}),
      params?: Record<string, string | number | null | undefined>
    ) => translate(preferences.language, key, params),
    [preferences.language]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      preferences,
      lang: preferences.language,
      theme: preferences.theme,
      resolvedTheme,
      defaultTvCountry: preferences.defaultTvCountry,
      timezone: effectiveTimezone,
      browserTimezone,
      watchlist,
      liveCount,
      setLiveCount,
      setLang,
      setTheme,
      toggleTheme,
      setDefaultTvCountry,
      setTimezone,
      updatePreferences,
      isWatchlisted,
      toggleWatchlist,
      removeWatchlist,
      refreshWatchlist,
      t,
    }),
    [
      preferences,
      resolvedTheme,
      effectiveTimezone,
      browserTimezone,
      watchlist,
      liveCount,
      setLang,
      setTheme,
      toggleTheme,
      setDefaultTvCountry,
      setTimezone,
      updatePreferences,
      isWatchlisted,
      toggleWatchlist,
      removeWatchlist,
      refreshWatchlist,
      t,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside <AppProvider>");
  }
  return ctx;
}
