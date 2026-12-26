import { z } from 'zod';
import { MAX_BACKUPS_PER_COURSE, MAX_MODULE_CREDITS, MAX_PRIOR_CREDITS } from '@/domain/constants';

export const SYNC_MAX_BYTES = 32_768;
export const SYNC_HASH_RE = /^[0-9a-f]{64}$/;
export const SYNC_TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
export const SYNC_TTL_SECONDS = 60 * 60 * 24 * 400; // 400 days (~2+ semesters), refreshed on each write

const SyncBackupTargetSchema = z.object({
  kind: z.enum(['course', 'general']),
  key: z.string().min(1).max(160),
});

const SyncCreditRecordSchema = z
  .record(z.string().min(1).max(64), z.number().finite().min(0).max(MAX_MODULE_CREDITS))
  .refine((obj) => Object.keys(obj).length <= 32, 'Too many credit entries');

export const SyncStateSnapshotSchema = z.object({
  week: z.number().int().min(1).max(20),
  creditLimit: z.number().finite().min(0).max(60),
  currentClass: z.string().max(80),
  requiredSeededClass: z.string().max(80),
  lockedKeys: z.array(z.string().max(160)).max(200),
  selectedKeys: z.array(z.string().max(160)).max(200),
  selectedRowIds: z.array(z.string().max(80)).max(400),
  hiddenPendingRowIds: z.array(z.string().max(80)).max(200),
  pendingKeys: z.array(z.string().max(160)).max(200),
  selectedMooc: z.array(z.string().max(160)).max(200),
  backups: z
    .record(z.string().min(1).max(180), z.array(SyncBackupTargetSchema).max(MAX_BACKUPS_PER_COURSE))
    .refine((obj) => Object.keys(obj).length <= 200, 'Too many backup entries'),
  req: SyncCreditRecordSchema,
  priorModuleCredits: SyncCreditRecordSchema,
  priorExternalOnlineCredits: z.number().finite().min(0).max(MAX_PRIOR_CREDITS),
  priorSchoolMoocCredits: z.number().finite().min(0).max(MAX_PRIOR_CREDITS),
  completedModules: z.array(z.string().min(1).max(64)).max(32),
});

export const SyncEnvelopeSchema = z.object({
  version: z.literal(1),
  updatedAt: z.number().int().min(1),
  includeOverflow: z.boolean(),
  state: SyncStateSnapshotSchema,
});

export type SyncStateSnapshot = z.infer<typeof SyncStateSnapshotSchema>;
export type SyncEnvelope = z.infer<typeof SyncEnvelopeSchema>;
