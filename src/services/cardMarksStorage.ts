import { STORAGE_KEY } from "@/domain/constants";

const DISMISSED_CARDS_KEY = `${STORAGE_KEY}:dismissed-cards`;
const STARRED_CARDS_KEY = `${STORAGE_KEY}:starred-cards`;

const loadStringSet = (storageKey: string) => {
  if (typeof window === "undefined") {
    return new Set<string>();
  }

  try {
    const raw = window.localStorage.getItem(storageKey);

    if (raw === null || raw.length === 0) {
      return new Set<string>();
    }

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed)
      ? new Set(parsed.map(String))
      : new Set<string>();
  } catch {
    return new Set<string>();
  }
};

const saveStringSet = (storageKey: string, set: ReadonlySet<string>) => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...set]));
  } catch {
    void 0;
  }
};

export const loadDismissedCards = () => loadStringSet(DISMISSED_CARDS_KEY);

export const loadStarredCards = () => loadStringSet(STARRED_CARDS_KEY);

export const saveDismissedCards = (cards: ReadonlySet<string>) => {
  saveStringSet(DISMISSED_CARDS_KEY, cards);
};

export const saveStarredCards = (cards: ReadonlySet<string>) => {
  saveStringSet(STARRED_CARDS_KEY, cards);
};

export const clearStoredCardMarks = () => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(DISMISSED_CARDS_KEY);
    window.localStorage.removeItem(STARRED_CARDS_KEY);
  } catch {
    void 0;
  }
};
