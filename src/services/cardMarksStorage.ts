import { STORAGE_KEY } from "@/domain/constants";

const DISMISSED_CARDS_KEY = `${STORAGE_KEY}:dismissed-cards`;
const STARRED_CARDS_KEY = `${STORAGE_KEY}:starred-cards`;

function loadStringSet(storageKey: string): Set<string> {
  if (typeof window === "undefined") {
    return new Set();
  }

  try {
    const raw = window.localStorage.getItem(storageKey);

    if (!raw) {
      return new Set();
    }

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveStringSet(storageKey: string, set: ReadonlySet<string>) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...set]));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDismissedCards(): Set<string> {
  return loadStringSet(DISMISSED_CARDS_KEY);
}

export function loadStarredCards(): Set<string> {
  return loadStringSet(STARRED_CARDS_KEY);
}

export function saveDismissedCards(cards: ReadonlySet<string>) {
  saveStringSet(DISMISSED_CARDS_KEY, cards);
}

export function saveStarredCards(cards: ReadonlySet<string>) {
  saveStringSet(STARRED_CARDS_KEY, cards);
}

export function clearStoredCardMarks() {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(DISMISSED_CARDS_KEY);
    window.localStorage.removeItem(STARRED_CARDS_KEY);
  } catch {
    // Ignore storage errors
  }
}
