"use client";

import React from "react";
import Link from "next/link";
import { useApp } from "@/components/providers/AppContext";

export function Footer() {
  const { lang, timezone, defaultTvCountry, t } = useApp();

  return (
    <footer className="mt-auto border-t border-line bg-surface text-xs text-ink-secondary">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold text-ink">UltraCyclingStats</span>
          <span className="text-ink-muted">·</span>
          <span>
            {lang === "en"
              ? "100% ad-free & tracker-free cycling database"
              : "100 % werbefrei & trackerfrei · Radsport-Datenbank"}
          </span>
          <span className="text-ink-muted">·</span>
          <span className="font-mono text-[11px] text-ink-muted">
            TZ: {timezone} · TV: {defaultTvCountry}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <Link href="/calendar" className="hover:text-ink">
            {t("nav.calendar")}
          </Link>
          <Link href="/tv" className="hover:text-ink">
            {t("nav.tv")}
          </Link>
          <Link href="/rankings" className="hover:text-ink">
            {t("nav.rankings")}
          </Link>
          <Link href="/live" className="hover:text-ink">
            {t("nav.live")}
          </Link>
          <Link href="/sync" className="hover:text-ink">
            {t("nav.sync")}
          </Link>
        </div>
      </div>
    </footer>
  );
}
