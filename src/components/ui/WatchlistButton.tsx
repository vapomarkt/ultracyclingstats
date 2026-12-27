"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";
import { useApp } from "@/components/providers/AppContext";
import type { WatchlistEntityType } from "@/lib/types";

interface WatchlistButtonProps {
  entityType: WatchlistEntityType;
  entitySlug: string;
  entityName: string;
  meta?: Record<string, unknown>;
  variant?: "icon" | "button";
  id?: string;
  className?: string;
}

export function WatchlistButton({
  entityType,
  entitySlug,
  entityName,
  meta,
  variant = "icon",
  id,
  className = "",
}: WatchlistButtonProps) {
  const { isWatchlisted, toggleWatchlist, t } = useApp();
  const [pending, setPending] = useState(false);

  const pinned = isWatchlisted(entityType, entitySlug);
  const label = pinned
    ? t("raceDetail.removeFromWatchlist")
    : t("raceDetail.addToWatchlist");

  const handleClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (pending) return;
    setPending(true);
    try {
      await toggleWatchlist({ entityType, entitySlug, entityName, meta });
    } finally {
      setPending(false);
    }
  };

  if (variant === "button") {
    return (
      <button
        type="button"
        id={id}
        onClick={handleClick}
        disabled={pending}
        aria-pressed={pinned}
        title={label}
        className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
          pinned
            ? "border-amber-500/50 bg-accent-soft text-accent-ink dark:border-amber-400/40 dark:text-amber-300"
            : "border-line bg-surface text-ink-secondary hover:border-line-strong hover:text-ink"
        } ${className}`}
      >
        <Star
          className={`h-3.5 w-3.5 ${
            pinned
              ? "fill-amber-500 text-amber-500 dark:fill-amber-400 dark:text-amber-400"
              : ""
          }`}
        />
        <span>{pinned ? t("watchlist.pinned") : t("watchlist.pin")}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      id={id}
      onClick={handleClick}
      disabled={pending}
      aria-label={label}
      aria-pressed={pinned}
      title={label}
      className={`inline-flex h-6 w-6 items-center justify-center rounded transition-colors cursor-pointer ${
        pinned
          ? "text-amber-500 hover:bg-accent-soft dark:text-amber-400"
          : "text-ink-muted hover:bg-surface-hover hover:text-ink"
      } ${className}`}
    >
      <Star
        className={`h-3.5 w-3.5 ${
          pinned ? "fill-amber-500 dark:fill-amber-400" : ""
        }`}
      />
    </button>
  );
}
