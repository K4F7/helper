import { useCallback, useEffect, useState } from 'react';

const DISMISSED_CARDS_KEY = 'course-helper-v4:dismissed-cards';
const STARRED_CARDS_KEY = 'course-helper-v4:starred-cards';
const CARD_NOTES_KEY = 'course-helper-v4:card-notes';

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

function loadNotesMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(CARD_NOTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

export function useCardMarks() {
  const [dismissedCards, setDismissedCards] = useState<Set<string>>(() =>
    loadStringSet(DISMISSED_CARDS_KEY),
  );
  const [starredCards, setStarredCards] = useState<Set<string>>(() =>
    loadStringSet(STARRED_CARDS_KEY),
  );
  const [notes, setNotes] = useState<Record<string, string>>(loadNotesMap);

  useEffect(() => {
    try {
      localStorage.setItem(DISMISSED_CARDS_KEY, JSON.stringify([...dismissedCards]));
    } catch {
      // Ignore storage quota errors
    }
  }, [dismissedCards]);

  useEffect(() => {
    try {
      localStorage.setItem(STARRED_CARDS_KEY, JSON.stringify([...starredCards]));
    } catch {
      // Ignore storage quota errors
    }
  }, [starredCards]);

  useEffect(() => {
    try {
      localStorage.setItem(CARD_NOTES_KEY, JSON.stringify(notes));
    } catch {
      // Ignore storage quota errors
    }
  }, [notes]);

  const setNote = useCallback((cardKey: string, text: string) => {
    const trimmed = text.trim();
    setNotes((prev) => {
      if (!trimmed) {
        if (!(cardKey in prev)) return prev;
        const next = { ...prev };
        delete next[cardKey];
        return next;
      }
      if (prev[cardKey] === trimmed) return prev;
      return { ...prev, [cardKey]: trimmed };
    });
  }, []);

  const getNote = useCallback((cardKey: string) => notes[cardKey] || '', [notes]);

  const toggleDismissCard = useCallback(
    (cardKey: string) => {
      const removing = dismissedCards.has(cardKey);
      setDismissedCards((prev) => {
        const next = new Set(prev);
        if (removing) next.delete(cardKey);
        else next.add(cardKey);
        return next;
      });
      if (!removing && starredCards.has(cardKey)) {
        setStarredCards((prev) => {
          if (!prev.has(cardKey)) return prev;
          const next = new Set(prev);
          next.delete(cardKey);
          return next;
        });
      }
    },
    [dismissedCards, starredCards],
  );

  const toggleStarCard = useCallback(
    (cardKey: string) => {
      const removing = starredCards.has(cardKey);
      setStarredCards((prev) => {
        const next = new Set(prev);
        if (removing) next.delete(cardKey);
        else next.add(cardKey);
        return next;
      });
      if (!removing && dismissedCards.has(cardKey)) {
        setDismissedCards((prev) => {
          if (!prev.has(cardKey)) return prev;
          const next = new Set(prev);
          next.delete(cardKey);
          return next;
        });
      }
    },
    [dismissedCards, starredCards],
  );

  const clearDismissCard = useCallback((cardKey: string) => {
    setDismissedCards((prev) => {
      if (!prev.has(cardKey)) return prev;
      const next = new Set(prev);
      next.delete(cardKey);
      return next;
    });
  }, []);

  const restoreAllDismissedInCourse = useCallback((coursePrefix: string) => {
    setDismissedCards((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const k of prev) {
        if (k.startsWith(coursePrefix)) {
          changed = true;
        } else {
          next.add(k);
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const cardRank = useCallback(
    (key: string, picked: boolean) => {
      if (starredCards.has(key)) return -1;
      if (!picked && dismissedCards.has(key)) return 1;
      return 0;
    },
    [dismissedCards, starredCards],
  );

  return {
    dismissedCards,
    starredCards,
    notes,
    getNote,
    setNote,
    toggleDismissCard,
    toggleStarCard,
    clearDismissCard,
    restoreAllDismissedInCourse,
    cardRank,
  };
}
