"use client";

import React from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useApp } from "@/components/providers/AppContext";

interface EmptyStateProps {
  title: string;
  description?: string;
  showSyncCta?: boolean;
  onResetFilters?: () => void;
  compact?: boolean;
}

export function EmptyState({
  title,
  description,
  showSyncCta = true,
  onResetFilters,
  compact = false,
}: EmptyStateProps) {
  const { t } = useApp();

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-md border border-dashed border-line-strong bg-surface text-center ${
        compact ? "px-4 py-6" : "px-6 py-10"
      }`}
    >
      <p className="text-sm font-medium text-ink">{title}</p>
      {description ? (
        <p className="mt-1 max-w-md text-xs text-ink-secondary">{description}</p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {onResetFilters ? (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1.5 rounded border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
          >
            {t("common.resetFilters")}
          </button>
        ) : null}
        {showSyncCta ? (
          <Link
            href="/sync"
            className="inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t("dashboard.syncNow")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
