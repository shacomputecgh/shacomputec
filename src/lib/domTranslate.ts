/**
 * Changes the whole visible UI to the chosen language.
 * It translates text nodes and a few attributes (placeholder, title, aria-label, alt).
 * A phrase from UI_TRANSLATIONS wins. If there is no phrase, each word from
 * WORD_TRANSLATIONS is replaced. A word with no entry stays in English.
 * The original English is kept, so choosing English again gives the full English UI.
 */
import { loadLanguage, saveLanguage, LANGUAGE_EVENT, translate } from "./language";
import { WORD_TRANSLATIONS } from "./words";

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE", "NOSCRIPT"]);
const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const KEEP_WORDS = new Set([
  "shacomputec", "skulflow", "ai", "bece", "waec", "ges", "sba", "kg", "id", "ghs", "pdf", "a4", "sms",
  "api", "url", "csv", "excel", "gh", "momo", "paystack", "twilio", "whatsapp", "resend",
  "ewe", "twi", "ga", "fante", "dagbani", "hausa", "kasem", "gonja", "nzema", "dagaare",
  "bce", "ict", "jhs", "shs", "plc", "ntc", "cpd", "esp", "spip", "ghana", "email",
]);

type Lang = string;

function wordMap(lang: Lang): Record<string, string> {
  if (lang === "en") return {};
  return WORD_TRANSLATIONS[lang] ?? {};
}

function hitWord(words: Record<string, string>, key: string): string | undefined {
  if (words[key]) return words[key];
  // Common word forms share the base word: days -> day, saved -> save, saving -> save.
  const forms: string[] = [];
  if (key.length > 3 && key.endsWith("ies")) forms.push(key.slice(0, -3) + "y");
  if (key.length > 3 && key.endsWith("es")) forms.push(key.slice(0, -2));
  if (key.length > 3 && key.endsWith("s")) forms.push(key.slice(0, -1));
  if (key.length > 5 && key.endsWith("ing")) {
    const stem = key.slice(0, -3);
    forms.push(stem, stem + "e");
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) forms.push(stem.slice(0, -1));
  }
  if (key.length > 4 && key.endsWith("ed")) {
    const stem = key.slice(0, -2);
    forms.push(stem, stem + "e");
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) forms.push(stem.slice(0, -1));
  }
  for (const form of forms) {
    if (words[form]) return words[form];
  }
  return undefined;
}

/** Target-language words that look like English keys and must not be re-translated. */
const TARGET_WORDS: Record<string, Set<string>> = {
  tw: new Set(["so"]),
  ee: new Set(["be", "do", "la", "me"]),
  gaa: new Set(["he", "be", "too"]),
  dag: new Set(["di", "ka", "bo", "ma", "la"]),
  ha: new Set(["in", "share", "da", "ba", "a", "ta", "su", "ko", "ya", "na", "ma", "ce", "ka", "me"]),
};

function translateWords(lang: Lang, text: string, words: Record<string, string>): string {
  if (Object.keys(words).length === 0) return text;
  const allow = TARGET_WORDS[lang];
  let changed = false;
  const out = text.replace(/[A-Za-z]+(?:'[A-Za-z]+)?/g, (word, offset: number) => {
    const low = word.toLowerCase();
    if (KEEP_WORDS.has(low) || allow?.has(low)) return word;
    // Keep initials and key-like tokens (pk_live_, sk_test_) unchanged.
    if (/^[A-Z]$/.test(word)) return word;
    if (text[offset - 1] === "_" || text[offset + word.length] === "_") return word;
    // Twi keeps its own words: "no" (the, lowercase) and "to mu" (close).
    if (lang === "tw") {
      if (word === "no") return word;
      if (low === "to" && /^\s+mu\b/i.test(text.slice(offset + word.length))) return word;
    }
    const possessive = low.endsWith("'s");
    const hit = hitWord(words, possessive ? low.slice(0, -2) : low);
    if (!hit) return word;
    changed = true;
    if (/^[A-Z]/.test(word)) return hit.charAt(0).toUpperCase() + hit.slice(1);
    return hit;
  });
  return changed ? out : text;
}

function translatePhrase(lang: Lang, text: string, words: Record<string, string>): string {
  if (lang === "en") return text;
  const exact = translate(lang, text);
  if (exact !== text) return translateWords(lang, exact, words);
  const lowerExact = translate(lang, text.toLowerCase());
  if (lowerExact !== text.toLowerCase()) {
    const cased = /^[A-Z]/.test(text) ? lowerExact.charAt(0).toUpperCase() + lowerExact.slice(1) : lowerExact;
    return translateWords(lang, cased, words);
  }
  return translateWords(lang, text, words);
}

function translateText(lang: Lang, raw: string, words: Record<string, string>): string {
  if (lang === "en") return raw;
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
  if (!match) return raw;
  const [, lead, core, tail] = match;
  if (!core) return raw;
  // Keep strings with no letters, or long paragraphs without any known phrase, as they are.
  if (!/[A-Za-z]/.test(core)) return raw;
  return lead + translatePhrase(lang, core, words) + tail;
}

interface NodeState {
  src: string;
  out: string;
  lang: string;
}

const textState = new WeakMap<Text, NodeState>();
const attrState = new WeakMap<Element, Map<string, NodeState>>();

let writing = false;

function visitText(node: Text, lang: Lang, words: Record<string, string>) {
  const parent = node.parentElement;
  if (!parent || parent.closest(".no-translate")) return;
  if (SKIP_TAGS.has(parent.tagName)) return;
  if (parent.isContentEditable) return;
  const cur = node.nodeValue ?? "";
  let state = textState.get(node);
  if (!state) {
    state = { src: cur, out: cur, lang: "en" };
    textState.set(node, state);
  } else if (cur !== state.out) {
    // React or the page changed this text. Use it as the new English source.
    state.src = cur;
    state.lang = "en";
  }
  const out = translateText(lang, state.src, words);
  state.out = out;
  state.lang = lang;
  if (out !== cur) {
    writing = true;
    node.nodeValue = out;
    writing = false;
  }
}

function visitAttr(el: Element, lang: Lang, words: Record<string, string>) {
  if (SKIP_TAGS.has(el.tagName)) return;
  if (el.closest(".no-translate")) return;
  let map = attrState.get(el);
  for (const attr of ATTRS) {
    const cur = el.getAttribute(attr);
    if (cur === null) continue;
    if (!map) {
      map = new Map();
      attrState.set(el, map);
    }
    let state = map.get(attr);
    if (!state) {
      state = { src: cur, out: cur, lang: "en" };
      map.set(attr, state);
    } else if (cur !== state.out) {
      state.src = cur;
      state.lang = "en";
    }
    const out = translateText(lang, state.src, words);
    state.out = out;
    state.lang = lang;
    if (out !== cur) {
      writing = true;
      el.setAttribute(attr, out);
      writing = false;
    }
  }
}

function visitNode(node: Node, lang: Lang, words: Record<string, string>) {
  if (node.nodeType === Node.TEXT_NODE) {
    visitText(node as Text, lang, words);
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  if (SKIP_TAGS.has(el.tagName) || el.closest(".no-translate")) return;
  visitAttr(el, lang, words);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let next = walker.nextNode();
  while (next) {
    if (next.nodeType === Node.TEXT_NODE) visitText(next as Text, lang, words);
    else visitAttr(next as Element, lang, words);
    next = walker.nextNode();
  }
}

export function applyDomTranslation(lang: Lang) {
  const root = document.getElementById("root") ?? document.body;
  if (!root) return;
  const words = wordMap(lang);
  writing = true;
  visitNode(root, lang, words);
  writing = false;
}

let observer: MutationObserver | null = null;
let currentLang: Lang = "en";
let started = false;

function start() {
  if (started) return;
  started = true;
  currentLang = loadLanguage();
  applyDomTranslation(currentLang);

  window.addEventListener(LANGUAGE_EVENT, (event) => {
    const detail = (event as CustomEvent).detail;
    currentLang = typeof detail === "string" ? detail : loadLanguage();
    applyDomTranslation(currentLang);
  });

  if (observer) observer.disconnect();
  observer = new MutationObserver((mutations) => {
    if (writing || currentLang === "en") return;
    const words = wordMap(currentLang);
    writing = true;
    for (const m of mutations) {
      if (m.type === "characterData") {
        visitText(m.target as Text, currentLang, words);
      } else if (m.type === "attributes") {
        visitAttr(m.target as Element, currentLang, words);
      } else {
        m.addedNodes.forEach((n) => visitNode(n, currentLang, words));
      }
    }
    writing = false;
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRS],
  });
}

/** Start watching the page. Safe to call more than once. */
export function initDomTranslation() {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}

export function currentLanguage() {
  return currentLang;
}

/** Used by the top bar to switch the whole system language. */
export function setSystemLanguage(code: string) {
  saveLanguage(code);
}
