"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  Moon,
  Radio,
  Search,
  Star,
  Sun,
  Tv,
  X,
} from "lucide-react";
import { COUNTRIES, formatDate } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import type { GlobalSearchResultDto } from "@/lib/types";

const HEADER_TV_COUNTRIES = [
  "DE",
  "AT",
  "CH",
  "BE",
  "NL",
  "FR",
  "GB",
  "IT",
  "ES",
  "US",
  "INT",
] as const;

interface NavItem {
  href: string;
  labelKey: string;
  matchExact?: boolean;
  isLive?: boolean;
  isWatchlist?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", labelKey: "nav.dashboard", matchExact: true },
  { href: "/calendar", labelKey: "nav.calendar" },
  { href: "/tv", labelKey: "nav.tv" },
  { href: "/results", labelKey: "nav.results" },
  { href: "/riders", labelKey: "nav.riders" },
  { href: "/teams", labelKey: "nav.teams" },
  { href: "/rankings", labelKey: "nav.rankings" },
  { href: "/live", labelKey: "nav.live", isLive: true },
  { href: "/watchlist", labelKey: "nav.watchlist", isWatchlist: true },
  { href: "/sync", labelKey: "nav.sync" },
];

function ChainringMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle
        cx="14"
        cy="14"
        r="11.5"
        stroke="currentColor"
        strokeWidth="2"
        className="text-ink"
      />
      <circle
        cx="14"
        cy="14"
        r="7.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeDasharray="2.5 2.5"
        className="text-accent"
      />
      <path
        d="M14 2.5V9.5M14 18.5V25.5M2.5 14H9.5M18.5 14H25.5M6 6L10.8 10.8M17.2 17.2L22 22M22 6L17.2 10.8M10.8 17.2L6 22"
        stroke="currentColor"
        strokeWidth="1.2"
        className="text-ink-muted"
      />
      <circle cx="14" cy="14" r="3.2" className="fill-accent" />
    </svg>
  );
}

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    lang,
    setLang,
    resolvedTheme,
    toggleTheme,
    defaultTvCountry,
    setDefaultTvCountry,
    watchlist,
    liveCount,
    t,
  } = useApp();

  const [mobileOpenPath, setMobileOpenPath] = useState<string | null>(null);
  const [dropdownOpenPath, setDropdownOpenPath] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] =
    useState<GlobalSearchResultDto | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  const mobileOpen = mobileOpenPath === pathname;
  const dropdownOpen = dropdownOpenPath === pathname;
  const setMobileOpen = (open: boolean | ((prev: boolean) => boolean)) => {
    setMobileOpenPath((prev) => {
      const next = typeof open === "function" ? open(prev === pathname) : open;
      return next ? pathname : null;
    });
  };
  const setDropdownOpen = (open: boolean) => {
    setDropdownOpenPath(open ? pathname : null);
  };

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  // Keyboard shortcuts: Ctrl/Cmd+K or "/" focuses global search, Escape closes dropdown
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "Escape") {
        setDropdownOpenPath(null);
        setMobileOpenPath(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setDropdownOpenPath(null);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Debounced live search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&limit=5`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = (await res.json()) as GlobalSearchResultDto;
          setSearchResults(data);
        }
      } catch {
        // Ignore abort / transient error
      } finally {
        setSearchLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const handleSearchInputChange = (val: string) => {
    setSearchQuery(val);
    setDropdownOpen(true);
    if (val.trim().length < 2) {
      setSearchResults(null);
      setSearchLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setDropdownOpen(false);
    if (q) {
      router.push(`/search?q=${encodeURIComponent(q)}`);
    } else {
      router.push("/search");
    }
  };

  const isActive = (item: NavItem) => {
    if (item.matchExact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-sm">
      {/* Top utility masthead */}
      <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-5">
        {/* Brand Wordmark */}
        <Link
          href="/"
          className="flex items-center gap-2 text-ink hover:opacity-90 shrink-0"
        >
          <ChainringMark />
          <div className="flex flex-col leading-none">
            <span className="text-[15px] font-bold tracking-tight">
              Ultra<span className="text-accent">Cycling</span>Stats
            </span>
            <span className="hidden sm:block text-[10px] font-medium tracking-wide text-ink-muted">
              {lang === "en"
                ? "ROAD · CYCLOCROSS · TV · LIVE"
                : "STRASSE · CYCLOCROSS · TV · LIVE"}
            </span>
          </div>
        </Link>

        {/* Global instant search */}
        <div
          ref={searchBoxRef}
          className="relative hidden md:block flex-1 max-w-md"
        >
          <form onSubmit={handleSearchSubmit} role="search">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              id="global-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => handleSearchInputChange(e.target.value)}
              onFocus={() => setDropdownOpen(true)}
              placeholder={t("nav.searchPlaceholder")}
              autoComplete="off"
              className="w-full rounded border border-line bg-surface-subtle py-1.5 pl-8 pr-12 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
            <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-line bg-surface px-1 py-px font-mono text-[10px] text-ink-muted">
              /
            </kbd>
          </form>

          {dropdownOpen && searchQuery.trim().length >= 2 ? (
            <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[420px] overflow-y-auto rounded-md border border-line bg-surface shadow-lg">
              {searchLoading ? (
                <div className="px-3 py-4 text-center text-xs text-ink-muted">
                  {t("common.loading")}
                </div>
              ) : searchResults && searchResults.totalCount > 0 ? (
                <div className="divide-y divide-line text-xs">
                  {searchResults.races.length > 0 ? (
                    <div className="p-2">
                      <div className="mb-1 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                        {t("search.races")}
                      </div>
                      {searchResults.races.map((r) => (
                        <Link
                          key={r.id}
                          href={`/races/${r.slug}`}
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-surface-hover"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <CountryBadge code={r.countryCode} compact />
                            <span className="truncate font-medium text-ink">
                              {r.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <UciClassBadge uciClass={r.uciClass} />
                            <span className="font-mono text-[11px] text-ink-muted tnum">
                              {formatDate(r.startDate, lang, { includeYear: false })}
                            </span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {searchResults.riders.length > 0 ? (
                    <div className="p-2">
                      <div className="mb-1 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                        {t("search.riders")}
                      </div>
                      {searchResults.riders.map((rd) => (
                        <Link
                          key={rd.id}
                          href={`/riders/${rd.slug}`}
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-surface-hover"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <CountryBadge code={rd.nationality} compact />
                            <span className="truncate font-medium text-ink">
                              {rd.fullName}
                            </span>
                          </div>
                          <span className="truncate max-w-[140px] text-[11px] text-ink-muted">
                            {rd.teamName || "—"}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {searchResults.teams.length > 0 ? (
                    <div className="p-2">
                      <div className="mb-1 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                        {t("search.teams")}
                      </div>
                      {searchResults.teams.map((tm) => (
                        <Link
                          key={tm.id}
                          href={`/teams/${tm.slug}`}
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-surface-hover"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <CountryBadge code={tm.countryCode} compact />
                            <span className="truncate font-medium text-ink">
                              {tm.name}
                            </span>
                          </div>
                          {tm.code ? (
                            <span className="font-mono text-[11px] text-ink-muted">
                              {tm.code}
                            </span>
                          ) : null}
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {searchResults.broadcasts.length > 0 ? (
                    <div className="p-2">
                      <div className="mb-1 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                        {t("search.broadcasters")}
                      </div>
                      {searchResults.broadcasts.map((b) => (
                        <Link
                          key={b.id}
                          href={b.raceSlug ? `/races/${b.raceSlug}` : "/tv"}
                          onClick={() => setDropdownOpen(false)}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-surface-hover"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <Tv className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            <span className="truncate font-medium text-ink">
                              {b.broadcaster}
                            </span>
                            <span className="truncate text-ink-muted">
                              · {b.raceName}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-ink-muted">
                            {b.countryCode}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  <div className="bg-surface-subtle p-1.5 text-center">
                    <Link
                      href={`/search?q=${encodeURIComponent(searchQuery.trim())}`}
                      onClick={() => setDropdownOpen(false)}
                      className="block rounded py-1 text-xs font-semibold text-accent hover:underline"
                    >
                      {t("search.viewAll")} ({searchResults.totalCount}) →
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="px-3 py-4 text-center text-xs text-ink-muted">
                  {t("search.noResults", { query: searchQuery.trim() })}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Right Controls: TV Country, DE|EN, Dark/Light, Mobile Drawer */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Quick TV Country picker */}
          <label
            htmlFor="header-tv-country"
            className="hidden sm:inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-1.5 py-1 text-[11px] text-ink-secondary"
            title={t("calendar.tvCountry")}
          >
            <Tv className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <select
              id="header-tv-country"
              value={defaultTvCountry}
              onChange={(e) => void setDefaultTvCountry(e.target.value)}
              aria-label={t("calendar.tvCountry")}
              className="bg-transparent font-mono text-[11px] font-semibold text-ink focus:outline-none cursor-pointer"
            >
              {HEADER_TV_COUNTRIES.map((code) => (
                <option
                  key={code}
                  value={code}
                  className="bg-surface text-ink"
                >
                  {code}
                  {COUNTRIES[code]
                    ? ` · ${lang === "en" ? COUNTRIES[code].nameEn : COUNTRIES[code].nameDe}`
                    : ""}
                </option>
              ))}
            </select>
          </label>

          {/* DE | EN instant language switch */}
          <button
            type="button"
            id="lang-toggle"
            onClick={() => void setLang(lang === "de" ? "en" : "de")}
            title={t("nav.language")}
            aria-label={`${t("nav.language")}: ${lang === "de" ? "Deutsch -> English" : "English -> Deutsch"}`}
            className="inline-flex h-7 items-center rounded border border-line bg-surface-subtle px-2 font-mono text-[11px] font-semibold text-ink hover:border-line-strong hover:bg-surface-hover cursor-pointer"
          >
            <span className={lang === "de" ? "text-accent" : "text-ink-muted"}>
              DE
            </span>
            <span className="mx-1 text-line-strong">|</span>
            <span className={lang === "en" ? "text-accent" : "text-ink-muted"}>
              EN
            </span>
          </button>

          {/* Dark / Light toggle */}
          <button
            type="button"
            id="theme-toggle"
            onClick={() => void toggleTheme()}
            title={
              resolvedTheme === "dark"
                ? t("nav.themeLight")
                : t("nav.themeDark")
            }
            aria-label={
              resolvedTheme === "dark"
                ? t("nav.themeLight")
                : t("nav.themeDark")
            }
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-line bg-surface-subtle text-ink hover:border-line-strong hover:bg-surface-hover cursor-pointer"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-slate-700" />
            )}
          </button>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            id="mobile-menu-toggle"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={t("nav.menu")}
            aria-expanded={mobileOpen}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-line bg-surface-subtle text-ink hover:bg-surface-hover lg:hidden cursor-pointer"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Primary Navigation Strip (Desktop) */}
      <nav
        aria-label="Primary Navigation"
        className="hidden border-t border-line bg-surface-subtle/70 lg:block"
      >
        <div className="mx-auto flex h-9 max-w-[1440px] items-center gap-1 overflow-x-auto px-3 sm:px-5">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative inline-flex h-9 items-center gap-1.5 px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "text-ink font-semibold after:absolute after:bottom-0 after:left-1.5 after:right-1.5 after:h-[2px] after:bg-accent"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {item.isLive ? (
                  <Radio
                    className={`h-3 w-3 ${
                      liveCount > 0
                        ? "text-red-600 dark:text-red-400"
                        : "text-ink-muted"
                    }`}
                  />
                ) : null}
                {item.isWatchlist ? (
                  <Star className="h-3 w-3 text-accent" />
                ) : null}
                <span>{t(item.labelKey)}</span>
                {item.isLive && liveCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1 py-px font-mono text-[10px] font-bold text-white tnum">
                    <span className="ucs-live-dot h-1 w-1 rounded-full bg-white" />
                    {liveCount}
                  </span>
                ) : null}
                {item.isWatchlist && watchlist.length > 0 ? (
                  <span className="rounded bg-accent-soft px-1.5 py-px font-mono text-[10px] font-semibold text-accent-ink dark:text-amber-300 tnum">
                    {watchlist.length}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Mobile Navigation Drawer */}
      {mobileOpen ? (
        <div className="border-t border-line bg-surface px-3 py-3 lg:hidden">
          <form onSubmit={handleSearchSubmit} className="mb-3" role="search">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("nav.searchPlaceholder")}
                className="w-full rounded border border-line bg-surface-subtle py-1.5 pl-8 pr-3 text-xs text-ink"
              />
            </div>
          </form>

          <div className="mb-3 flex items-center justify-between gap-2 border-b border-line pb-2.5 sm:hidden">
            <span className="text-xs font-medium text-ink-secondary">
              {t("calendar.tvCountry")}
            </span>
            <select
              value={defaultTvCountry}
              onChange={(e) => void setDefaultTvCountry(e.target.value)}
              className="rounded border border-line bg-surface-subtle px-2 py-1 font-mono text-xs font-semibold text-ink"
            >
              {HEADER_TV_COUNTRIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>

          <nav
            aria-label="Mobile Navigation"
            className="grid grid-cols-2 gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = isActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center justify-between rounded border px-2.5 py-2 text-xs font-medium ${
                    active
                      ? "border-accent/50 bg-accent-soft text-accent-ink dark:text-amber-300"
                      : "border-transparent bg-surface-subtle text-ink hover:border-line"
                  }`}
                >
                  <span>{t(item.labelKey)}</span>
                  {item.isLive && liveCount > 0 ? (
                    <span className="rounded bg-red-600 px-1.5 py-px font-mono text-[10px] font-bold text-white">
                      {liveCount}
                    </span>
                  ) : null}
                  {item.isWatchlist && watchlist.length > 0 ? (
                    <span className="rounded bg-surface px-1.5 py-px font-mono text-[10px] font-semibold text-ink">
                      {watchlist.length}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
