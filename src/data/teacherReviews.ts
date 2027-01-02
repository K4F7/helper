import { useEffect, useSyncExternalStore } from "react";
import * as z from "zod/mini";

const envReviewsUrl = import.meta.env.VITE_TEACHER_REVIEWS_URL;

const TEACHER_REVIEWS_URL =
  envReviewsUrl !== undefined && envReviewsUrl.length > 0 ? envReviewsUrl : "/teacher-reviews.json";

const TEACHER_REVIEWS_STORAGE_KEY = "jufe_teacher_reviews_cache_v1";
const LOCAL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const LOCAL_CACHE_MAX_CHARS = 1_500_000;

const TeacherReviewFactSchema = z.object({
  label: z.string().check(z.minLength(1), z.maxLength(24)),
  text: z.string().check(z.minLength(1), z.maxLength(600)),
  url: z.string().check(z.regex(/^https:\/\/pd\.qq\.com\//u)),
  date: z.optional(z.string().check(z.minLength(1), z.maxLength(16))),
});

const TeacherReviewCoreSchema = z.object({
  tags: z.optional(
    z.array(z.string().check(z.minLength(1), z.maxLength(24))).check(z.maxLength(8))
  ),
  summary: z.string().check(z.minLength(1), z.maxLength(600)),
  updatedAt: z.string().check(z.minLength(1), z.maxLength(24)),
  facts: z.array(TeacherReviewFactSchema).check(z.minLength(1), z.maxLength(30)),
});

export const TeacherReviewEntrySchema = z.object({
  tags: z.optional(
    z.array(z.string().check(z.minLength(1), z.maxLength(24))).check(z.maxLength(8))
  ),
  summary: z.string().check(z.minLength(1), z.maxLength(600)),
  updatedAt: z.string().check(z.minLength(1), z.maxLength(24)),
  facts: z.array(TeacherReviewFactSchema).check(z.minLength(1), z.maxLength(30)),
  generalFacts: z.optional(z.array(TeacherReviewFactSchema).check(z.minLength(1), z.maxLength(20))),
  excludeCourses: z.optional(
    z.array(z.string().check(z.minLength(1), z.maxLength(120))).check(z.maxLength(40))
  ),
  courseOverrides: z.optional(
    z.record(z.string().check(z.minLength(1), z.maxLength(120)), TeacherReviewCoreSchema)
  ),
});

export const TeacherReviewsPayloadSchema = z.object({
  version: z.literal(1),
  updatedAt: z.string().check(z.minLength(1), z.maxLength(32)),
  reviews: z.record(z.string().check(z.minLength(1), z.maxLength(80)), TeacherReviewEntrySchema),
});

const StoredReviewsEnvelopeSchema = z.object({
  cachedAt: z.number(),
  payload: TeacherReviewsPayloadSchema,
});

type TeacherReview = z.infer<typeof TeacherReviewCoreSchema>;
export type TeacherReviewEntry = z.infer<typeof TeacherReviewEntrySchema>;
type TeacherReviewsPayload = z.infer<typeof TeacherReviewsPayloadSchema>;

interface TeacherReviewsSnapshot {
  readonly ready: boolean;
  readonly reviews: ReadonlyMap<string, TeacherReviewEntry>;
}

const EMPTY_REVIEWS: ReadonlyMap<string, TeacherReviewEntry> = new Map();

let snapshot: TeacherReviewsSnapshot = {
  ready: false,
  reviews: EMPTY_REVIEWS,
};

let networkValidated = false;
let inflightPromise: Promise<void> | null = null;
let generation = 0;
const listeners = new Set<() => void>();

const notifyListeners = () => {
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => snapshot;

const readCachedReviewsFromStorage = (
  now = Date.now()
): ReadonlyMap<string, TeacherReviewEntry> | null => {
  try {
    const raw = globalThis.localStorage.getItem(TEACHER_REVIEWS_STORAGE_KEY);

    if (raw === null || raw.length === 0 || raw.length > LOCAL_CACHE_MAX_CHARS) {
      return null;
    }

    const parsed = StoredReviewsEnvelopeSchema.safeParse(JSON.parse(raw));

    if (!parsed.success) {
      globalThis.localStorage.removeItem(TEACHER_REVIEWS_STORAGE_KEY);

      return null;
    }

    if (now - parsed.data.cachedAt > LOCAL_CACHE_TTL_MS) {
      globalThis.localStorage.removeItem(TEACHER_REVIEWS_STORAGE_KEY);

      return null;
    }

    return new Map<string, TeacherReviewEntry>(Object.entries(parsed.data.payload.reviews));
  } catch {
    return null;
  }
};

const writeCachedReviewsToStorage = (payload: TeacherReviewsPayload, now = Date.now()) => {
  try {
    const serialized = JSON.stringify({ cachedAt: now, payload });

    if (serialized.length <= LOCAL_CACHE_MAX_CHARS) {
      globalThis.localStorage.setItem(TEACHER_REVIEWS_STORAGE_KEY, serialized);
    }
  } catch {
    void 0;
  }
};

const clearCachedReviewsFromStorage = () => {
  try {
    globalThis.localStorage.removeItem(TEACHER_REVIEWS_STORAGE_KEY);
  } catch {
    void 0;
  }
};

const hydrateFromStorageIfIdle = () => {
  if (snapshot.ready || networkValidated) {
    return;
  }

  const cached = readCachedReviewsFromStorage();

  if (cached !== null) {
    snapshot = {
      ready: true,
      reviews: cached,
    };
  }
};

const fetchReviewsPayload = async (
  url: string
): Promise<
  { readonly ok: true; readonly payload: TeacherReviewsPayload } | { readonly ok: false }
> => {
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => {
    ctrl.abort();
  }, 8000);

  try {
    const response = await fetch(url, { signal: ctrl.signal });

    if (!response.ok) {
      return { ok: false };
    }

    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();

    if (contentType.includes("text/html")) {
      return { ok: false };
    }

    const raw: unknown = await response.json();
    const parsed = TeacherReviewsPayloadSchema.safeParse(raw);

    if (!parsed.success) {
      return { ok: false };
    }

    return { ok: true, payload: parsed.data };
  } catch {
    return { ok: false };
  } finally {
    globalThis.clearTimeout(timer);
  }
};

export const ensureTeacherReviewsLoaded = async (url = TEACHER_REVIEWS_URL): Promise<void> => {
  hydrateFromStorageIfIdle();

  if (networkValidated) {
    return;
  }

  if (inflightPromise !== null) {
    await inflightPromise;

    return;
  }

  const runGeneration = generation;

  const task = (async () => {
    const res = await fetchReviewsPayload(url);

    if (runGeneration !== generation) {
      return;
    }

    networkValidated = true;
    inflightPromise = null;

    if (res.ok) {
      writeCachedReviewsToStorage(res.payload);
      snapshot = {
        ready: true,
        reviews: new Map<string, TeacherReviewEntry>(Object.entries(res.payload.reviews)),
      };
      notifyListeners();

      return;
    }

    if (!snapshot.ready) {
      snapshot = {
        ready: true,
        reviews: EMPTY_REVIEWS,
      };
      notifyListeners();
    }
  })();

  inflightPromise = task;
  await task;
};

export const resetTeacherReviewsStore = () => {
  generation += 1;
  networkValidated = false;
  inflightPromise = null;
  clearCachedReviewsFromStorage();
  snapshot = {
    ready: false,
    reviews: EMPTY_REVIEWS,
  };
  notifyListeners();
};

const mergeFacts = (
  primary: TeacherReview["facts"],
  general: TeacherReviewEntry["generalFacts"]
): TeacherReview["facts"] => {
  if (general === undefined || general.length === 0) {
    return primary;
  }

  const seen = new Set(primary.map((f) => `${f.label}|${f.text}|${f.url}`));
  const merged = [...primary];

  for (const item of general) {
    const key = `${item.label}|${item.text}|${item.url}`;

    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }

  return merged.slice(0, 30);
};

export const resolveTeacherReview = (
  reviews: ReadonlyMap<string, TeacherReviewEntry>,
  teacher: string,
  courseName?: string
): TeacherReview | null => {
  const key = teacher.trim();

  if (key === "" || key === "—") {
    return null;
  }

  const entry = reviews.get(key);

  if (entry === undefined) {
    return null;
  }

  const cleanCourse = courseName?.trim() ?? "";

  if (cleanCourse !== "" && entry.excludeCourses?.includes(cleanCourse) === true) {
    return null;
  }

  const override =
    cleanCourse !== "" && entry.courseOverrides !== undefined
      ? entry.courseOverrides[cleanCourse]
      : undefined;

  if (override !== undefined) {
    return {
      ...override,
      facts: mergeFacts(override.facts, entry.generalFacts),
    };
  }

  return entry;
};

export const useTeacherReview = (teacher: string, courseName?: string) => {
  hydrateFromStorageIfIdle();
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (!networkValidated) {
      void ensureTeacherReviewsLoaded();
    }
  }, []);

  return {
    ready: current.ready,
    review: resolveTeacherReview(current.reviews, teacher, courseName),
  };
};
