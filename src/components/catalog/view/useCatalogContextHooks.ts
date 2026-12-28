import { useMemo } from "react";
import { toast } from "sonner";

import { isCrossScopeSelectedOffering, workflowCandidates } from "@/domain/candidates";
import { externalPlatformOf, isSchoolMoocCode } from "@/domain/classification";
import { MAX_BACKUPS_PER_COURSE } from "@/domain/constants";
import { courseIdentity } from "@/domain/courseMeta";
import { backupPrimaryId, EMPTY_FILTERS, parseBackupPrimaryId } from "@/domain/selector";
import type { BackupTarget, IndexedDataset, UserState } from "@/domain/types";

import type { BackupPickingContext, SlotFilter } from "../catalogHelpers";
import type { BackupContextState } from "./catalogTypes";

export const useCatalogBackupContext = (
  dataset: IndexedDataset,
  state: UserState,
  backupTargetPrimary: string | null,
  onAddBackup: (primaryId: string, target: BackupTarget) => void,
  onRemoveBackup: (primaryId: string, target: BackupTarget) => void,
  onCancelPickBackup: () => void
) =>
  useMemo<BackupContextState | null>(() => {
    if (backupTargetPrimary === null || backupTargetPrimary === "") {
      return null;
    }

    const parsed = parseBackupPrimaryId(backupTargetPrimary);

    if (!parsed) {
      return null;
    }

    const offer = parsed.kind === "course" ? dataset.offerMap.get(parsed.key) : undefined;

    const general =
      parsed.kind === "general" ? dataset.general.find((g) => g.gid === parsed.key) : undefined;

    if (!offer && !general) {
      return null;
    }

    const existingList = state.backups[backupTargetPrimary] ?? [];

    const existingBackupKeys = new Set(existingList.map((b) => backupPrimaryId(b.kind, b.key)));

    const firstTimedRow = offer?.rows.find((r) => r.weekday > 0 && r.start > 0 && r.end > 0);

    const primarySlot: SlotFilter | null = firstTimedRow
      ? {
          weekday: firstTimedRow.weekday,
          start: firstTimedRow.start,
          end: firstTimedRow.end,
        }
      : null;

    const ctx: BackupPickingContext = {
      primaryId: backupTargetPrimary,
      primaryOfferKey: offer ? offer.offerKey : null,
      primaryName: offer ? offer.name : (general?.name ?? ""),
      primaryCredit: offer ? offer.credit : (general?.credit ?? 0),
      existingBackupKeys,
      isFull: existingList.length >= MAX_BACKUPS_PER_COURSE,
      onToggleBackup: (target) => {
        const targetId = backupPrimaryId(target.kind, target.key);

        if (existingBackupKeys.has(targetId)) {
          onRemoveBackup(backupTargetPrimary, target);
        } else {
          onAddBackup(backupTargetPrimary, target);

          if (existingList.length + 1 >= MAX_BACKUPS_PER_COURSE) {
            const pName = offer ? offer.name : (general?.name ?? "");
            toast(`《${pName}》已选满 ${MAX_BACKUPS_PER_COURSE} 个备选`, {
              action: {
                label: "完成退出",
                onClick: () => {
                  onCancelPickBackup();
                },
              },
            });
          }
        }
      },
    };

    return { ctx, count: existingList.length, primarySlot };
  }, [
    backupTargetPrimary,
    dataset,
    onAddBackup,
    onCancelPickBackup,
    onRemoveBackup,
    state.backups,
  ]);

export const useCatalogTabStats = (dataset: IndexedDataset, state: UserState) => {
  const staticTabCounts = useMemo(() => {
    const r1 = workflowCandidates(dataset, state, "round1", "", EMPTY_FILTERS);
    const r2 = workflowCandidates(dataset, state, "round2", "", EMPTY_FILTERS);
    const on = workflowCandidates(dataset, state, "online", "", EMPTY_FILTERS);

    return {
      round1: r1.length,
      round2: r2.length,
      online: on.length,
      online15: on.filter((item) => isSchoolMoocCode(item.code)).length,
      onlineErya: on.filter((item) => externalPlatformOf(item.code, item.name) === "erya").length,
      onlineZhs: on.filter((item) => externalPlatformOf(item.code, item.name) === "zhihuishu")
        .length,
    };
  }, [dataset, state]);

  const retakeCount = useMemo(() => {
    const ids = new Set<string>();

    for (const k of state.selectedKeys) {
      const o = dataset.offerMap.get(k);

      if (o && isCrossScopeSelectedOffering(dataset, state, o)) {
        ids.add(courseIdentity(o));
      }
    }

    return ids.size;
  }, [dataset, state]);

  return { ...staticTabCounts, retake: retakeCount };
};
