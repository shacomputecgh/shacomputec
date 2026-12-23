import { useCallback, useEffect, useState } from "react";
import { UI_TRANSLATIONS } from "./translations";

export interface LanguageOption {
  code: string;
  name: string;
  native: string;
}

/** Languages a user can pick. English stays the default. */
export const GHANAIAN_LANGUAGES: LanguageOption[] = [
  { code: "en", name: "English", native: "English" },
  { code: "tw", name: "Twi (Akan)", native: "Twi" },
  { code: "fat", name: "Fante", native: "Mfantse" },
  { code: "ee", name: "Ewe", native: "Eʋegbe" },
  { code: "gaa", name: "Ga", native: "Ga" },
  { code: "dag", name: "Dagbani", native: "Dagbanli" },
  { code: "dga", name: "Dagaare", native: "Dagaare" },
  { code: "gon", name: "Gonja", native: "Gonja" },
  { code: "kas", name: "Kasem", native: "Kasem" },
  { code: "nzi", name: "Nzema", native: "Nzema" },
  { code: "ha", name: "Hausa", native: "Hausa" },
];

const LANG_KEY = "sunrise.language.v1";
export const LANGUAGE_EVENT = "sunrise:language";

export function loadLanguage(): string {
  const saved = typeof localStorage !== "undefined" ? localStorage.getItem(LANG_KEY) : null;
  return GHANAIAN_LANGUAGES.some((l) => l.code === saved) ? (saved as string) : "en";
}

export function saveLanguage(code: string): void {
  if (!GHANAIAN_LANGUAGES.some((l) => l.code === code)) return;
  localStorage.setItem(LANG_KEY, code);
  if (typeof document !== "undefined") document.documentElement.lang = code;
  window.dispatchEvent(new CustomEvent(LANGUAGE_EVENT, { detail: code }));
}

export function languageName(code: string): string {
  return GHANAIAN_LANGUAGES.find((l) => l.code === code)?.name ?? "English";
}

/** Translate one English UI string into the chosen language. Falls back to English. */
export function translate(lang: string, text: string): string {
  return UI_TRANSLATIONS[lang]?.[text] ?? text;
}

/** Re-renders the whole component tree when the language changes. */
export function useI18n() {
  const [lang, setLangState] = useState<string>(() => loadLanguage());

  useEffect(() => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      setLangState(typeof detail === "string" ? detail : loadLanguage());
    };
    window.addEventListener(LANGUAGE_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(LANGUAGE_EVENT, onChange);
      window.removeEventListener("storage", onChange);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const tr = useCallback((text: string) => translate(lang, text), [lang]);
  return { lang, tr, setLang: saveLanguage };
}
