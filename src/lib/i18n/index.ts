import type { Language } from "../types";
import {
  translations,
  type TranslationDictionary,
} from "./translations";

export { translations, type TranslationDictionary } from "./translations";

export const DEFAULT_LANGUAGE: Language = "de";
export const SUPPORTED_LANGUAGES: readonly Language[] = ["de", "en"];

type NestedKeyOf<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : `${K}.${NestedKeyOf<T[K]>}`;
}[keyof T & string];

export type TranslationKey = NestedKeyOf<TranslationDictionary>;

export function isValidLanguage(value: unknown): value is Language {
  return value === "de" || value === "en";
}

export function normalizeLanguage(
  value: string | null | undefined
): Language {
  if (!value) return DEFAULT_LANGUAGE;
  const lower = value.trim().toLowerCase();
  if (lower.startsWith("en")) return "en";
  if (lower.startsWith("de")) return "de";
  return DEFAULT_LANGUAGE;
}

export function getTranslations(
  lang: Language = DEFAULT_LANGUAGE
): TranslationDictionary {
  return translations[lang] ?? translations[DEFAULT_LANGUAGE];
}

function resolveKey(dict: TranslationDictionary, key: string): string | null {
  const segments = key.split(".");
  let current: unknown = dict;
  for (const segment of segments) {
    if (
      current &&
      typeof current === "object" &&
      segment in (current as Record<string, unknown>)
    ) {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return null;
    }
  }
  return typeof current === "string" ? current : null;
}

export function interpolate(
  template: string,
  params?: Record<string, string | number | null | undefined>
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    const val = params[token];
    return val === null || val === undefined ? match : String(val);
  });
}

/**
 * Resolves a dot-path translation key for the given language with optional `{param}` interpolation.
 * Falls back to German (default language) and finally to the raw key.
 */
export function t(
  lang: Language,
  key: TranslationKey | (string & {}),
  params?: Record<string, string | number | null | undefined>
): string {
  const dict = getTranslations(lang);
  const resolved =
    resolveKey(dict, key) ??
    resolveKey(translations[DEFAULT_LANGUAGE], key) ??
    key;
  return interpolate(resolved, params);
}

export function createTranslator(lang: Language = DEFAULT_LANGUAGE) {
  return (
    key: TranslationKey | (string & {}),
    params?: Record<string, string | number | null | undefined>
  ): string => t(lang, key, params);
}
