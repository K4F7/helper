import { useCallback, useEffect, useState } from "react";

import {
  loadDismissedCards,
  loadStarredCards,
  saveDismissedCards,
  saveStarredCards,
} from "@/services/cardMarksStorage";
import { trackFeatureUsed } from "@/services/telemetry";

export const useCardMarks = () => {
  const [dismissedCards, setDismissedCards] = useState<Set<string>>(loadDismissedCards);

  const [starredCards, setStarredCards] = useState<Set<string>>(loadStarredCards);

  useEffect(() => {
    saveDismissedCards(dismissedCards);
  }, [dismissedCards]);

  useEffect(() => {
    saveStarredCards(starredCards);
  }, [starredCards]);

  const toggleDismissCard = useCallback(
    (cardKey: string) => {
      const removing = dismissedCards.has(cardKey);

      if (!removing) {
        trackFeatureUsed("card_mark", { action: "dismiss" });
      }

      setDismissedCards((prev) => {
        const next = new Set(prev);

        if (removing) {
          next.delete(cardKey);
        } else {
          next.add(cardKey);
        }

        return next;
      });

      if (!removing && starredCards.has(cardKey)) {
        setStarredCards((prev) => {
          if (!prev.has(cardKey)) {
            return prev;
          }

          const next = new Set(prev);
          next.delete(cardKey);

          return next;
        });
      }
    },
    [dismissedCards, starredCards]
  );

  const toggleStarCard = useCallback(
    (cardKey: string) => {
      const removing = starredCards.has(cardKey);

      if (!removing) {
        trackFeatureUsed("card_mark", { action: "star" });
      }

      setStarredCards((prev) => {
        const next = new Set(prev);

        if (removing) {
          next.delete(cardKey);
        } else {
          next.add(cardKey);
        }

        return next;
      });

      if (!removing && dismissedCards.has(cardKey)) {
        setDismissedCards((prev) => {
          if (!prev.has(cardKey)) {
            return prev;
          }

          const next = new Set(prev);
          next.delete(cardKey);

          return next;
        });
      }
    },
    [dismissedCards, starredCards]
  );

  const clearDismissCard = useCallback((cardKey: string) => {
    setDismissedCards((prev) => {
      if (!prev.has(cardKey)) {
        return prev;
      }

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
      if (starredCards.has(key)) {
        return -1;
      }

      if (!picked && dismissedCards.has(key)) {
        return 1;
      }

      return 0;
    },
    [dismissedCards, starredCards]
  );

  return {
    dismissedCards,
    starredCards,
    toggleDismissCard,
    toggleStarCard,
    clearDismissCard,
    restoreAllDismissedInCourse,
    cardRank,
  };
};
