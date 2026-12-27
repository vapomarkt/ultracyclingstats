"use client";

import React from "react";
import { formatDistance, formatElevation } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import type { ProfilePoint } from "@/lib/types";

interface RouteProfileSvgProps {
  profileType?: string | null;
  profilePoints?: ProfilePoint[];
  distanceKm?: number | null;
  elevationM?: number | null;
  labelOverride?: string;
  variant?: "icon" | "chart";
  className?: string;
}

function normalizeProfileType(raw: string | null | undefined): string {
  const s = (raw || "").trim().toLowerCase();
  if (s.includes("mountain") || s.includes("berg") || s.includes("climb")) {
    return "mountain";
  }
  if (s.includes("hill") || s.includes("punch") || s.includes("hügel")) {
    return "hilly";
  }
  if (s === "itt" || s.includes("individual") || s.includes("ezf")) {
    return "itt";
  }
  if (s === "ttt" || s.includes("team time") || s.includes("mzf")) {
    return "ttt";
  }
  if (s.includes("cobble") || s.includes("pav")) {
    return "cobbles";
  }
  if (s.includes("gravel") || s.includes("strade")) {
    return "gravel";
  }
  if (s === "cx" || s.includes("cross")) {
    return "cx";
  }
  if (s.includes("circuit") || s.includes("rund")) {
    return "circuit";
  }
  if (s.includes("flat") || s.includes("sprint") || s.includes("flach")) {
    return "flat";
  }
  return "unknown";
}

function getStylizedPoints(type: string): Array<[number, number]> {
  switch (type) {
    case "flat":
      return [
        [0, 14],
        [8, 13.5],
        [16, 13],
        [24, 13.5],
        [32, 13.2],
        [40, 14],
      ];
    case "hilly":
      return [
        [0, 15],
        [6, 11],
        [12, 13.5],
        [19, 8.5],
        [26, 12.5],
        [33, 7.5],
        [40, 13],
      ];
    case "mountain":
      return [
        [0, 15.5],
        [7, 13],
        [14, 4.5],
        [20, 11.5],
        [28, 3],
        [34, 9.5],
        [40, 5.5],
      ];
    case "itt":
    case "ttt":
      return [
        [0, 13.5],
        [10, 12],
        [20, 10.5],
        [30, 12],
        [40, 13],
      ];
    case "cobbles":
    case "gravel":
      return [
        [0, 14],
        [5, 11.5],
        [10, 13.5],
        [15, 10.5],
        [20, 13],
        [25, 10],
        [30, 13],
        [35, 10.5],
        [40, 13.5],
      ];
    case "cx":
      return [
        [0, 14],
        [5, 9],
        [9, 14],
        [15, 7.5],
        [21, 14],
        [27, 8.5],
        [33, 13.5],
        [40, 10],
      ];
    case "circuit":
      return [
        [0, 14],
        [10, 10],
        [20, 14],
        [30, 10],
        [40, 14],
      ];
    default:
      return [
        [0, 14],
        [8, 12],
        [16, 13],
        [24, 9.5],
        [32, 12],
        [40, 13.2],
      ];
  }
}

export function RouteProfileSvg({
  profileType,
  profilePoints,
  distanceKm,
  elevationM,
  labelOverride,
  variant = "icon",
  className = "",
}: RouteProfileSvgProps) {
  const { lang, t } = useApp();
  const normalized = normalizeProfileType(profileType);
  const label = labelOverride || t(`raceDetail.profileTypes.${normalized}`);

  if (variant === "icon") {
    const pts = getStylizedPoints(normalized);
    const lineD = pts
      .map(([x, y], idx) => `${idx === 0 ? "M" : "L"}${x} ${y}`)
      .join(" ");
    const areaD = `${lineD} L40 17 L0 17 Z`;
    const isTT = normalized === "itt" || normalized === "ttt";

    return (
      <span
        title={label}
        className={`inline-flex items-center gap-1.5 text-[11px] text-ink-secondary whitespace-nowrap ${className}`}
      >
        <svg
          width="36"
          height="16"
          viewBox="0 0 40 18"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            d={areaD}
            className={
              normalized === "mountain"
                ? "fill-red-600/18 dark:fill-red-500/20"
                : normalized === "cx"
                  ? "fill-orange-600/18 dark:fill-orange-500/20"
                  : "fill-amber-500/18 dark:fill-amber-400/20"
            }
          />
          <path
            d={lineD}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={
              normalized === "mountain"
                ? "stroke-red-600 dark:stroke-red-400"
                : normalized === "cx"
                  ? "stroke-orange-600 dark:stroke-orange-400"
                  : "stroke-amber-600 dark:stroke-amber-400"
            }
          />
          {isTT ? (
            <circle
              cx="34"
              cy="5"
              r="3"
              className="stroke-ink-secondary"
              strokeWidth="1.2"
            />
          ) : null}
        </svg>
        {normalized !== "unknown" ? (
          <span className="hidden xl:inline">{label}</span>
        ) : null}
      </span>
    );
  }

  // Full responsive SVG elevation chart
  const width = 560;
  const height = 152;
  const padX = 24;
  const padTop = 26;
  const padBottom = 24;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const cleanedPoints = Array.isArray(profilePoints)
    ? profilePoints
        .filter(
          (p) =>
            Number.isFinite(p.km) && Number.isFinite(p.elevationM)
        )
        .sort((a, b) => a.km - b.km)
    : [];

  const minRawKm = cleanedPoints.length > 0 ? cleanedPoints[0].km : 0;
  const maxRawKm =
    cleanedPoints.length > 0 ? cleanedPoints[cleanedPoints.length - 1].km : 0;
  const kmSpan = maxRawKm - minRawKm;
  const hasRealSpanPoints = cleanedPoints.length >= 2 && kmSpan > 0;

  let coords: Array<{
    x: number;
    y: number;
    km: number;
    elev: number;
    label?: string;
  }> = [];
  let minElev = 0;
  let maxElev = 1000;
  const axisTotalKm = distanceKm && distanceKm > 0 ? distanceKm : maxRawKm || 0;

  if (hasRealSpanPoints) {
    const elevs = cleanedPoints.map((p) => p.elevationM);
    minElev = Math.min(...elevs);
    maxElev = Math.max(...elevs);
    const elevSpan = Math.max(maxElev - minElev, 50);

    // Always normalize X linearly across [minRawKm, maxRawKm] -> [padX, width - padX]
    coords = cleanedPoints.map((pt) => {
      const ratioX = (pt.km - minRawKm) / kmSpan;
      const ratioY =
        maxElev === minElev ? 0.35 : (pt.elevationM - minElev) / elevSpan;
      return {
        x: padX + ratioX * plotW,
        y: padTop + plotH - ratioY * (plotH * 0.88),
        km: pt.km,
        elev: pt.elevationM,
        label: pt.label,
      };
    });
  } else {
    const stylized = getStylizedPoints(normalized);
    maxElev =
      elevationM ??
      (normalized === "mountain" ? 3600 : normalized === "hilly" ? 2100 : 800);
    const refKm = axisTotalKm > 0 ? axisTotalKm : 160;
    coords = stylized.map(([sx, sy]) => {
      const ratioX = sx / 40;
      const ratioY = (16 - sy) / 14;
      return {
        x: padX + ratioX * plotW,
        y: padTop + plotH - ratioY * (plotH * 0.82),
        km: Math.round(ratioX * refKm),
        elev: Math.round(ratioY * maxElev),
      };
    });
  }

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const baselineY = padTop + plotH;
  const areaPath =
    coords.length > 0
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L${coords[0].x.toFixed(1)} ${baselineY} Z`
      : "";

  // Deduplicate labeled points so labels never collide horizontally
  const rawLabeled = coords.filter((c) => Boolean(c.label));
  const labeledPoints: typeof rawLabeled = [];
  for (let i = 0; i < rawLabeled.length; i++) {
    const pt = rawLabeled[i];
    const isLast = i === rawLabeled.length - 1;
    const prev = labeledPoints[labeledPoints.length - 1];
    if (!prev) {
      labeledPoints.push(pt);
    } else if (pt.x - prev.x >= 68) {
      labeledPoints.push(pt);
    } else if (isLast && labeledPoints.length === 1 && pt.x - prev.x >= 32) {
      labeledPoints.push(pt);
    }
    if (labeledPoints.length >= 5) break;
  }

  return (
    <div
      className={`rounded-md border border-line bg-surface p-3 ${className}`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-ink">
            {t("raceDetail.elevationProfile")}
          </span>
          <span className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary">
            {label}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-ink-secondary tnum">
          {distanceKm ? <span>{formatDistance(distanceKm, lang)}</span> : null}
          {elevationM ? (
            <span>↗ {formatElevation(elevationM, lang)}</span>
          ) : null}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-32 w-full"
        role="img"
        aria-label={`${t("raceDetail.elevationProfile")}: ${label}`}
      >
        {/* Horizontal reference hairlines */}
        {[0, 0.5, 1].map((frac) => {
          const y = padTop + plotH * frac;
          return (
            <line
              key={frac}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke="currentColor"
              className="text-line"
              strokeDasharray={frac === 1 ? undefined : "3 3"}
              strokeWidth="1"
            />
          );
        })}

        {/* Area silhouette */}
        {areaPath ? (
          <path
            d={areaPath}
            className={
              normalized === "mountain"
                ? "fill-red-600/12 dark:fill-red-500/16"
                : "fill-amber-500/14 dark:fill-amber-400/16"
            }
          />
        ) : null}

        {/* Elevation line */}
        {linePath ? (
          <path
            d={linePath}
            fill="none"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={
              normalized === "mountain"
                ? "stroke-red-600 dark:stroke-red-400"
                : "stroke-amber-600 dark:stroke-amber-400"
            }
          />
        ) : null}

        {/* Landmark markers with collision-safe edge anchoring */}
        {labeledPoints.map((pt, idx) => {
          const isLeftEdge = pt.x <= padX + 46;
          const isRightEdge = pt.x >= width - padX - 46;
          const anchor = isLeftEdge
            ? "start"
            : isRightEdge
              ? "end"
              : "middle";
          const textX = isLeftEdge
            ? 4
            : isRightEdge
              ? width - 4
              : pt.x;

          return (
            <g key={`${pt.label}-${idx}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r="3.2"
                className="fill-surface stroke-amber-600 dark:stroke-amber-400"
                strokeWidth="1.8"
              />
              <text
                x={textX}
                y={Math.max(12, pt.y - 8)}
                textAnchor={anchor}
                className="fill-ink-secondary text-[9.5px] font-medium"
              >
                {pt.label}
              </text>
            </g>
          );
        })}

        {/* Axis labels */}
        <text
          x={padX}
          y={height - 6}
          textAnchor="start"
          className="fill-ink-muted font-mono text-[10px]"
        >
          0 km
        </text>
        {axisTotalKm > 0 ? (
          <>
            <text
              x={padX + plotW / 2}
              y={height - 6}
              textAnchor="middle"
              className="fill-ink-muted font-mono text-[10px]"
            >
              {Math.round(axisTotalKm / 2)} km
            </text>
            <text
              x={width - padX}
              y={height - 6}
              textAnchor="end"
              className="fill-ink-muted font-mono text-[10px]"
            >
              {Math.round(axisTotalKm)} km
            </text>
          </>
        ) : null}

        {hasRealSpanPoints && maxElev > 0 ? (
          <text
            x={width - padX}
            y={12}
            textAnchor="end"
            className="fill-ink-muted font-mono text-[9.5px]"
          >
            max {Math.round(maxElev)} m
          </text>
        ) : null}
      </svg>
    </div>
  );
}
