import { STORAGE_KEY } from '@/domain/constants';

const DISMISSED_CARDS_KEY = `${STORAGE_KEY}:dismissed-cards`;
const STARRED_CARDS_KEY = `${STORAGE_KEY}:starred-cards`;

function loadStringSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveStringSet(storageKey: string, set: ReadonlySet<string>) {
  try {
    localStorage.setItem(storageKey, JSON.stringify([...set]));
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
  try {
    localStorage.removeItem(DISMISSED_CARDS_KEY);
    localStorage.removeItem(STARRED_CARDS_KEY);
  } catch {
    // Ignore storage errors
  }
}
