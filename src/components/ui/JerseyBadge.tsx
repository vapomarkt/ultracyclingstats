"use client";

import React from "react";
import type { ClassificationType } from "@/lib/types";

interface JerseyBadgeProps {
  classification: ClassificationType;
  size?: number;
  className?: string;
}

/**
 * Tiny inline SVG cycling jersey icons for GC (Maillot Jaune), Points (Green),
 * KOM (Polka-dot/Red), Youth (White), Team, and Stage/Result classifications.
 */
export function JerseyBadge({
  classification,
  size = 16,
  className = "",
}: JerseyBadgeProps) {
  const palette: Record<
    ClassificationType,
    { fill: string; stroke: string; collar: string; polka?: boolean }
  > = {
    gc: { fill: "#EAB308", stroke: "#A16207", collar: "#CA8A04" },
    points: { fill: "#16A34A", stroke: "#15803D", collar: "#14532D" },
    kom: { fill: "#FFFFFF", stroke: "#DC2626", collar: "#DC2626", polka: true },
    youth: { fill: "#F8FAFC", stroke: "#64748B", collar: "#94A3B8" },
    team: { fill: "#334155", stroke: "#D97706", collar: "#F59E0B" },
    stage: { fill: "#0F172A", stroke: "#475569", collar: "#D97706" },
    result: { fill: "#D97706", stroke: "#92400E", collar: "#FEF3C7" },
  };

  const p = palette[classification] ?? palette.result;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
    >
      <path
        d="M8 4L4 7L6 11L8 10V20H16V10L18 11L20 7L16 4L14 6H10L8 4Z"
        fill={p.fill}
        stroke={p.stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M10 5.5L12 8L14 5.5" stroke={p.collar} strokeWidth="1.4" />
      {p.polka ? (
        <>
          <circle cx="10.2" cy="11.5" r="1.15" fill="#DC2626" />
          <circle cx="14" cy="12" r="1.15" fill="#DC2626" />
          <circle cx="12" cy="15.2" r="1.15" fill="#DC2626" />
          <circle cx="9.8" cy="17.8" r="1.05" fill="#DC2626" />
          <circle cx="14.3" cy="17.6" r="1.05" fill="#DC2626" />
        </>
      ) : null}
    </svg>
  );
}
