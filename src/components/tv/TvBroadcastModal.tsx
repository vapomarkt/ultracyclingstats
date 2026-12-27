"use client";

import React, { useState } from "react";
import { Trash2, X } from "lucide-react";
import { COUNTRIES, POPULAR_TV_COUNTRIES, getTodayIso } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import type { TvAccessType, TvBroadcastDto } from "@/lib/types";

export interface TvBroadcastModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialBroadcast?: TvBroadcastDto | null;
  presetRace?: {
    id: number;
    name: string;
    date?: string;
  } | null;
  raceOptions?: Array<{ id: number; name: string; startDate: string }>;
}

const COUNTRY_OPTIONS = [
  ...POPULAR_TV_COUNTRIES,
  ...Object.keys(COUNTRIES).filter((c) => !POPULAR_TV_COUNTRIES.includes(c)),
];

export function TvBroadcastModal(props: TvBroadcastModalProps) {
  if (!props.isOpen) return null;

  const formKey = props.initialBroadcast
    ? `edit-${props.initialBroadcast.id}`
    : `new-${props.presetRace?.id ?? "none"}-${props.presetRace?.date ?? ""}`;

  return <TvBroadcastModalInner key={formKey} {...props} />;
}

function TvBroadcastModalInner({
  onClose,
  onSaved,
  initialBroadcast,
  presetRace,
  raceOptions = [],
}: TvBroadcastModalProps) {
  const { lang, defaultTvCountry, timezone, t } = useApp();
  const isEdit = Boolean(initialBroadcast);

  const [raceId, setRaceId] = useState<string>(() =>
    initialBroadcast?.raceId
      ? String(initialBroadcast.raceId)
      : presetRace
        ? String(presetRace.id)
        : ""
  );
  const [raceNameFallback, setRaceNameFallback] = useState<string>(
    () => initialBroadcast?.raceNameFallback ?? ""
  );
  const [countryCode, setCountryCode] = useState<string>(
    () => initialBroadcast?.countryCode || defaultTvCountry || "DE"
  );
  const [broadcaster, setBroadcaster] = useState<string>(
    () => initialBroadcast?.broadcaster ?? ""
  );
  const [accessType, setAccessType] = useState<TvAccessType>(
    () => initialBroadcast?.accessType ?? "free"
  );
  const [date, setDate] = useState<string>(
    () =>
      initialBroadcast?.date ||
      presetRace?.date ||
      getTodayIso(timezone)
  );
  const [startTimeUtc, setStartTimeUtc] = useState<string>(
    () => initialBroadcast?.startTimeUtc ?? ""
  );
  const [endTimeUtc, setEndTimeUtc] = useState<string>(
    () => initialBroadcast?.endTimeUtc ?? ""
  );
  const [streamUrl, setStreamUrl] = useState<string>(
    () => initialBroadcast?.streamUrl ?? ""
  );
  const [guideUrl, setGuideUrl] = useState<string>(
    () => initialBroadcast?.guideUrl ?? ""
  );
  const [notes, setNotes] = useState<string>(
    () => initialBroadcast?.notes ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!broadcaster.trim()) {
      setError(t("errors.invalidInput"));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        raceId: raceId ? Number(raceId) : null,
        raceNameFallback: raceNameFallback.trim() || null,
        countryCode: countryCode.trim().toUpperCase(),
        broadcaster: broadcaster.trim(),
        accessType,
        date: date.trim(),
        startTimeUtc: startTimeUtc.trim() || null,
        endTimeUtc: endTimeUtc.trim() || null,
        streamUrl: streamUrl.trim() || null,
        guideUrl: guideUrl.trim() || null,
        notes: notes.trim() || null,
      };

      const url = isEdit
        ? `/api/tv/${initialBroadcast!.id}`
        : "/api/tv";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(errData?.error || t("errors.generic"));
        return;
      }

      onSaved();
      onClose();
    } catch {
      setError(t("errors.networkError"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialBroadcast) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/tv/${initialBroadcast.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError(t("errors.generic"));
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError(t("errors.networkError"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tv-modal-title"
    >
      <div className="w-full max-w-lg rounded-md border border-line bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <h2
              id="tv-modal-title"
              className="text-sm font-semibold text-ink"
            >
              {isEdit ? t("tv.editBroadcast") : t("tv.addManual")}
            </h2>
            <p className="text-[11px] text-ink-muted">
              {t("tv.preservedOnSync")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 p-4 text-xs">
          {error ? (
            <div className="rounded border border-red-600/35 bg-red-600/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : null}

          {presetRace ? (
            <div className="rounded border border-line bg-surface-subtle px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                {t("common.race")}:
              </span>{" "}
              <span className="font-semibold text-ink">{presetRace.name}</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {raceOptions.length > 0 ? (
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                    {t("tv.form.race")}
                  </span>
                  <select
                    id="tv-form-race-id"
                    value={raceId}
                    onChange={(e) => {
                      setRaceId(e.target.value);
                      const chosen = raceOptions.find(
                        (r) => String(r.id) === e.target.value
                      );
                      if (chosen?.startDate) {
                        setDate(chosen.startDate);
                      }
                    }}
                    className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  >
                    <option value="">— {t("common.none")} —</option>
                    {raceOptions.map((r) => (
                      <option key={r.id} value={String(r.id)}>
                        {r.startDate} · {r.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                  {t("tv.form.raceNameFallback")}
                </span>
                <input
                  id="tv-form-race-fallback"
                  type="text"
                  value={raceNameFallback}
                  onChange={(e) => setRaceNameFallback(e.target.value)}
                  placeholder="z.B. Tour de France – Etappe 1"
                  className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                {t("tv.form.country")} *
              </span>
              <select
                id="tv-form-country"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                required
                className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
              >
                {COUNTRY_OPTIONS.map((code) => {
                  const info = COUNTRIES[code];
                  return (
                    <option key={code} value={code}>
                      {code} —{" "}
                      {info
                        ? lang === "en"
                          ? info.nameEn
                          : info.nameDe
                        : code}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                {t("tv.form.broadcaster")} *
              </span>
              <input
                id="tv-form-broadcaster"
                type="text"
                required
                value={broadcaster}
                onChange={(e) => setBroadcaster(e.target.value)}
                placeholder="ARD, Eurosport 1, discovery+, Sporza …"
                className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                {t("tv.form.accessType")}
              </span>
              <select
                id="tv-form-access-type"
                value={accessType}
                onChange={(e) => setAccessType(e.target.value as TvAccessType)}
                className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
              >
                <option value="free">{t("tv.accessTypes.free")}</option>
                <option value="pay">{t("tv.accessTypes.pay")}</option>
                <option value="stream">{t("tv.accessTypes.stream")}</option>
                <option value="freemium">{t("tv.accessTypes.freemium")}</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                {t("tv.form.date")} *
              </span>
              <input
                id="tv-form-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded border border-line bg-surface px-2.5 py-1.5 font-mono text-xs text-ink tnum"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                  Start
                </span>
                <input
                  id="tv-form-start-time"
                  type="text"
                  value={startTimeUtc}
                  onChange={(e) => setStartTimeUtc(e.target.value)}
                  placeholder="13:30"
                  className="w-full rounded border border-line bg-surface px-2 py-1.5 font-mono text-xs text-ink tnum"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                  Ende
                </span>
                <input
                  id="tv-form-end-time"
                  type="text"
                  value={endTimeUtc}
                  onChange={(e) => setEndTimeUtc(e.target.value)}
                  placeholder="17:15"
                  className="w-full rounded border border-line bg-surface px-2 py-1.5 font-mono text-xs text-ink tnum"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                {t("tv.form.streamUrl")}
              </span>
              <input
                id="tv-form-stream-url"
                type="url"
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                {t("tv.form.guideUrl")}
              </span>
              <input
                id="tv-form-guide-url"
                type="url"
                value={guideUrl}
                onChange={(e) => setGuideUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
              {t("tv.form.notes")}
            </span>
            <input
              id="tv-form-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                lang === "en"
                  ? "Optional commentary, live window details…"
                  : "Optionaler Hinweis, Vorbericht, HD-Kanal …"
              }
              className="w-full rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
          </label>

          <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
            {isEdit ? (
              <button
                type="button"
                id="tv-form-delete-btn"
                onClick={handleDelete}
                disabled={deleting || saving}
                className="inline-flex items-center gap-1 rounded border border-red-600/35 bg-red-600/10 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-600/15 dark:text-red-300 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t("common.delete")}
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                id="tv-form-save-btn"
                disabled={saving || deleting}
                className="rounded bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright disabled:opacity-60 cursor-pointer"
              >
                {saving ? t("common.loading") : t("common.save")}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
