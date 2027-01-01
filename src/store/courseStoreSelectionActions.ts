import { DEFAULT_CREDIT_LIMIT, MAX_PRIOR_CREDITS } from "@/domain/constants";
import {
  applyAddKeyWithPair,
  applyRestoreAdminPreset,
  applySelectAdminPartner,
  applySelectKeyWithPair,
} from "@/domain/pairing";
import {
  applyAddBackup,
  applyClearMajorOverflowSelections,
  applyLoadClass,
  applyRemoveBackup,
  applyRemoveKey,
  applyRemoveSelectedRow,
  applyUndo,
  backupPrimaryId,
  findScheduleRowById,
  getCohortPolicy,
  pruneOrphanBackups,
  pushUndo,
  resolveClassInput,
} from "@/domain/selector";
import { checkCourseQuickRevert, trackEvent, trackFeatureUsed } from "@/services/telemetry";

import {
  commitStateTransition,
  countBackupEntries,
  countSelfPickedCourses,
  emitCourseSelectedTelemetry,
  nextMutationStamp,
  notifyRemovedCourse,
  notifySelectionDelta,
  syncIncludeOverflow,
} from "./courseStoreHelpers";
import type { CourseStore, CourseStoreGet, CourseStoreSet } from "./courseStoreTypes";
import { applyCreditRecordPatch, clampCredits } from "./storePersistence";

export const createSelectionActions = (set: CourseStoreSet, get: CourseStoreGet) =>
  ({
    setWeek: (week) => {
      const clamped = Math.max(1, Math.min(20, week));
      const store = get();

      if (clamped === store.state.week) {
        return;
      }

      set({
        state: { ...store.state, week: clamped },
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      });
      trackFeatureUsed("timetable_week_change", { week: clamped });
    },

    setCreditLimit: (limit) => {
      const clamped = Math.max(
        0,
        Math.min(60, Number.isFinite(limit) ? limit : DEFAULT_CREDIT_LIMIT)
      );

      set((store) => ({
        state: { ...store.state, creditLimit: clamped },
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      }));
    },

    setPriorProgress: (patch) => {
      set((store) => ({
        state: {
          ...store.state,
          priorExternalOnlineCredits:
            patch.priorExternalOnlineCredits === undefined
              ? store.state.priorExternalOnlineCredits
              : clampCredits(patch.priorExternalOnlineCredits, MAX_PRIOR_CREDITS),
          priorSchoolMoocCredits:
            patch.priorSchoolMoocCredits === undefined
              ? store.state.priorSchoolMoocCredits
              : clampCredits(patch.priorSchoolMoocCredits, MAX_PRIOR_CREDITS),
          completedModules:
            patch.completedModules === undefined
              ? store.state.completedModules
              : [...new Set(patch.completedModules)],
          priorModuleCredits:
            patch.priorModuleCredits === undefined
              ? store.state.priorModuleCredits
              : applyCreditRecordPatch(store.state.priorModuleCredits, patch.priorModuleCredits),
          req:
            patch.req === undefined
              ? store.state.req
              : applyCreditRecordPatch(store.state.req, patch.req),
        },
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      }));
    },

    loadClassByInput: (input, append) => {
      const trimmed = input.trim();

      if (!trimmed) {
        return null;
      }

      const { dataset } = get();
      const { resolved, ambiguous } = resolveClassInput(dataset, trimmed);

      if ((ambiguous?.length ?? 0) > 0 || !resolved) {
        return null;
      }

      set((store) => {
        const nextState = applyLoadClass(dataset, store.state, resolved, append);

        return {
          state: nextState,
          searchQuery: append ? store.searchQuery : "",
          includeOverflow: append
            ? syncIncludeOverflow(store.includeOverflow, dataset, nextState)
            : false,
          ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
        };
      });

      return resolved;
    },

    selectKey: (offerKey, rowId, allowCrossScope = false) => {
      const store = get();

      const next = applySelectKeyWithPair(
        store.dataset,
        store.state,
        offerKey,
        rowId,
        allowCrossScope
      );

      if (next === store.state) {
        return;
      }

      const targetOffer = store.dataset.offerMap.get(offerKey);
      const isSwitchOffer =
        targetOffer !== undefined &&
        store.state.selectedKeys.some(
          (k) => store.dataset.offerMap.get(k)?.code === targetOffer.code
        );

      set(commitStateTransition(store, next));
      emitCourseSelectedTelemetry(
        store.dataset,
        store.state,
        next,
        offerKey,
        isSwitchOffer ? "switch_offer" : "select"
      );
      notifySelectionDelta(
        store.dataset,
        store.state,
        next,
        offerKey,
        () => {
          get().undo();
        },
        "pick"
      );
    },

    selectAdminPartner: (offerKey, rowId) => {
      const store = get();

      const next = applySelectAdminPartner(store.dataset, store.state, offerKey, rowId);

      if (next === store.state) {
        return;
      }

      set(commitStateTransition(store, next));
      emitCourseSelectedTelemetry(store.dataset, store.state, next, offerKey, "admin_swap");
      notifySelectionDelta(
        store.dataset,
        store.state,
        next,
        offerKey,
        () => {
          get().undo();
        },
        "partner"
      );
    },

    restoreAdminPreset: (presetOfferKey) => {
      const store = get();
      const next = applyRestoreAdminPreset(store.dataset, store.state, presetOfferKey);

      if (next === store.state) {
        return;
      }

      set(commitStateTransition(store, next));
      trackFeatureUsed("admin_preset_restore");
    },

    clearMajorOverflow: () => {
      const store = get();
      const { dataset, state } = store;
      const next = applyClearMajorOverflowSelections(dataset, state);

      if (next === state) {
        if (store.includeOverflow) {
          set({
            includeOverflow: false,
            ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
          });
        }

        return { primary: 0, backups: 0 };
      }

      const primary = Math.max(0, state.selectedKeys.length - next.selectedKeys.length);

      const backups = Math.max(
        0,
        countBackupEntries(state.backups) - countBackupEntries(next.backups)
      );

      set({
        state: next,
        includeOverflow: false,
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      });

      if (primary > 0 || backups > 0) {
        trackFeatureUsed("overflow_cleared", {
          primary_removed: primary,
          backups_removed: backups,
        });
      }

      return { primary, backups };
    },

    addKey: (offerKey, allowCrossScope = false) => {
      const store = get();

      const next = applyAddKeyWithPair(store.dataset, store.state, offerKey, allowCrossScope);

      if (next === store.state) {
        return;
      }

      set(commitStateTransition(store, next));
      emitCourseSelectedTelemetry(store.dataset, store.state, next, offerKey, "direct");
      notifySelectionDelta(
        store.dataset,
        store.state,
        next,
        offerKey,
        () => {
          get().undo();
        },
        "pick"
      );
    },

    removeKey: (offerKey) => {
      const store = get();
      const { dataset, state: prev } = store;
      const next = applyRemoveKey(dataset, prev, offerKey);

      if (next === prev) {
        return;
      }

      const offer = dataset.offerMap.get(offerKey);

      const backupCount = prev.backups[backupPrimaryId("course", offerKey)]?.length ?? 0;

      set({
        state: next,
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      });
      trackEvent("course_removed", {
        kind: "course",
        source: "catalog_or_list",
        course_code: offer?.code ?? "",
        backup_count: backupCount,
      });

      if (offer) {
        notifyRemovedCourse(offer.name, backupCount, () => {
          get().undo();
        });
      }
    },

    removeSelectedRow: (rowId) => {
      const store = get();
      const { dataset, state: prev } = store;
      const row = findScheduleRowById(dataset, rowId);
      const next = applyRemoveSelectedRow(dataset, prev, rowId);

      if (next === prev) {
        return;
      }

      const offer = row ? dataset.offerMap.get(row.offerKey) : undefined;

      const backupCount = offer
        ? (prev.backups[backupPrimaryId("course", offer.offerKey)]?.length ?? 0)
        : 0;

      set({
        state: next,
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      });

      if (offer) {
        checkCourseQuickRevert("remove", { targetKey: offer.offerKey });
      }

      trackEvent("course_removed", {
        kind: "course",
        source: "timetable_block",
        course_code: offer?.code ?? "",
        backup_count: backupCount,
      });

      if (offer) {
        notifyRemovedCourse(offer.name, backupCount, () => {
          get().undo();
        });
      }
    },

    addMooc: (gid) => {
      const store = get();

      if (!getCohortPolicy(store.state.currentClass).allowOnline) {
        return;
      }

      if (store.state.selectedMooc.includes(gid)) {
        return;
      }

      const nextMooc = [...store.state.selectedMooc, gid];

      const nextState = {
        ...store.state,
        history: pushUndo(store.state),
        selectedMooc: nextMooc,
        backups: pruneOrphanBackups(store.state.backups, store.state.selectedKeys, nextMooc),
      };

      set({
        state: nextState,
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      });

      const general = store.dataset.general.find((g) => g.gid === gid);
      trackEvent("course_selected", {
        kind: "general",
        mode: "general_mooc",
        course_code: general?.code ?? "",
        credit: general?.credit ?? 0,
        is_overflow: false,
        paired_auto_synced: false,
        selected_total: countSelfPickedCourses(nextState),
      });
    },

    removeMooc: (gid) => {
      const store = get();
      const { dataset, state: prev } = store;

      if (!prev.selectedMooc.includes(gid)) {
        return;
      }

      const general = dataset.general.find((g) => g.gid === gid);

      const backupCount = prev.backups[backupPrimaryId("general", gid)]?.length ?? 0;

      const nextMooc = prev.selectedMooc.filter((x) => x !== gid);
      set({
        state: {
          ...prev,
          history: pushUndo(prev),
          selectedMooc: nextMooc,
          backups: pruneOrphanBackups(prev.backups, prev.selectedKeys, nextMooc),
        },
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      });
      trackEvent("course_removed", {
        kind: "general",
        source: "catalog_or_list",
        course_code: general?.code ?? "",
        backup_count: backupCount,
      });

      if (general) {
        notifyRemovedCourse(general.name, backupCount, () => {
          get().undo();
        });
      }
    },

    addBackup: (primaryId, target) => {
      const store = get();
      const next = applyAddBackup(store.state, primaryId, target);

      if (next === store.state) {
        return;
      }

      set(commitStateTransition(store, next));
      trackEvent("backup_changed", {
        action: "add",
        target_kind: target.kind,
        backup_count: next.backups[primaryId]?.length ?? 0,
      });
    },

    removeBackup: (primaryId, target) => {
      const store = get();
      const next = applyRemoveBackup(store.state, primaryId, target);

      if (next === store.state) {
        return;
      }

      set({
        state: next,
        ...nextMutationStamp(store.localUpdatedAt, store._localMutationSeq),
      });
      trackEvent("backup_changed", {
        action: "remove",
        target_kind: target.kind,
        backup_count: next.backups[primaryId]?.length ?? 0,
      });
    },

    undo: () => {
      set((store) => commitStateTransition(store, applyUndo(store.state)));
    },
  }) satisfies Pick<
    CourseStore,
    | "setWeek"
    | "setCreditLimit"
    | "setPriorProgress"
    | "loadClassByInput"
    | "selectKey"
    | "selectAdminPartner"
    | "restoreAdminPreset"
    | "clearMajorOverflow"
    | "addKey"
    | "removeKey"
    | "removeSelectedRow"
    | "addMooc"
    | "removeMooc"
    | "addBackup"
    | "removeBackup"
    | "undo"
  >;
