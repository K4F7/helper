import * as z from "zod/mini";

import {
  MAX_BACKUPS_PER_COURSE,
  MAX_MODULE_CREDITS,
  MAX_PRIOR_CREDITS,
} from "@/domain/constants";

export const SYNC_MAX_BYTES = 32_768;
export const SYNC_HASH_RE = /^[0-9a-f]{64}$/;
export const SYNC_TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
export const SYNC_TTL_SECONDS = 60 * 60 * 24 * 400; // 400 days (~2+ semesters), refreshed on each write

const SyncBackupTargetSchema = z.object({
  kind: z.enum(["course", "general"]),
  key: z.string().check(z.minLength(1), z.maxLength(160)),
});

const SyncCreditRecordSchema = z
  .record(
    z.string().check(z.minLength(1), z.maxLength(64)),
    z.number().check(z.minimum(0), z.maximum(MAX_MODULE_CREDITS))
  )
  .check(
    z.refine((obj) => Object.keys(obj).length <= 32, "Too many credit entries")
  );

export const SyncStateSnapshotSchema = z.object({
  week: z.int().check(z.minimum(1), z.maximum(20)),
  creditLimit: z.number().check(z.minimum(0), z.maximum(60)),
  currentClass: z.string().check(z.maxLength(80)),
  requiredSeededClass: z.string().check(z.maxLength(80)),
  lockedKeys: z
    .array(z.string().check(z.maxLength(160)))
    .check(z.maxLength(200)),
  selectedKeys: z
    .array(z.string().check(z.maxLength(160)))
    .check(z.maxLength(200)),
  selectedRowIds: z
    .array(z.string().check(z.maxLength(80)))
    .check(z.maxLength(400)),
  hiddenPendingRowIds: z
    .array(z.string().check(z.maxLength(80)))
    .check(z.maxLength(200)),
  pendingKeys: z
    .array(z.string().check(z.maxLength(160)))
    .check(z.maxLength(200)),
  selectedMooc: z
    .array(z.string().check(z.maxLength(160)))
    .check(z.maxLength(200)),
  backups: z
    .record(
      z.string().check(z.minLength(1), z.maxLength(180)),
      z.array(SyncBackupTargetSchema).check(z.maxLength(MAX_BACKUPS_PER_COURSE))
    )
    .check(
      z.refine(
        (obj) => Object.keys(obj).length <= 200,
        "Too many backup entries"
      )
    ),
  req: SyncCreditRecordSchema,
  priorModuleCredits: SyncCreditRecordSchema,
  priorExternalOnlineCredits: z
    .number()
    .check(z.minimum(0), z.maximum(MAX_PRIOR_CREDITS)),
  priorSchoolMoocCredits: z
    .number()
    .check(z.minimum(0), z.maximum(MAX_PRIOR_CREDITS)),
  completedModules: z
    .array(z.string().check(z.minLength(1), z.maxLength(64)))
    .check(z.maxLength(32)),
});

export const SyncEnvelopeSchema = z.object({
  version: z.literal(1),
  updatedAt: z.int().check(z.minimum(1)),
  includeOverflow: z.boolean(),
  state: SyncStateSnapshotSchema,
});

export type SyncStateSnapshot = z.infer<typeof SyncStateSnapshotSchema>;

export type SyncEnvelope = z.infer<typeof SyncEnvelopeSchema>;
