import { describe, expect, it } from "vitest";

import { computeCreditDimensionLedger } from "@/domain/creditDimensions";
import { resolveCurriculumPlan } from "@/domain/curriculumPlans";
import {
  applySelectKey,
  applyUndo,
  buildIndexedDataset,
  createDefaultState,
} from "@/domain/selector";
import type { UserState } from "@/domain/types";

import { makeRow } from "./domainTestHelpers";

const buildCurriculumPlanFixture = () => {
  const planDataset = buildIndexedDataset({
    blocks: ["学科开放选修课", "专业方向选修课"],
    classes: [
      { name: "软件工程257", count: 2 },
      { name: "会计学251", count: 1 },
    ],
    generalCourses: [],
    schedule: [
      makeRow({
        id: 1,
        offerKey: "open-3cr-se",
        code: "1005401643",
        name: "互联网+创新创业方法",
        credit: 3,
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
      }),
      makeRow({
        id: 2,
        offerKey: "major-3cr-se",
        code: "1005400203",
        name: "C++程序设计语言",
        credit: 3,
        category: "2024专业教育课/专业方向课/选修课",
        block: "专业方向选修课",
        type: "elective",
        adminClass: "软件工程257",
        classText: "软件工程257",
      }),
      makeRow({
        id: 3,
        offerKey: "open-3cr-acc",
        code: "1004009993",
        name: "智能会计开放课",
        credit: 3,
        category: "2024专业教育课/学科开放课/选修课",
        block: "学科开放选修课",
        type: "elective",
        adminClass: "会计学251",
        classText: "会计学251",
      }),
    ],
  });

  let seState: UserState = {
    ...createDefaultState(),
    currentClass: "软件工程257",
    priorModuleCredits: { 专业方向选修课: 3 },
  };

  seState = applySelectKey(planDataset, seState, "open-3cr-se", 1, false);
  seState = applySelectKey(planDataset, seState, "major-3cr-se", 2, false);

  return { planDataset, seState };
};

describe("curriculum plan presets and custom targets", () => {
  it("resolves built-in 25级软件工程 curriculum plan strictly for regular classes", () => {
    expect(resolveCurriculumPlan("软件工程257")?.label).toBe("25级软件工程");
    expect(resolveCurriculumPlan("软件工程251")?.targets).toStrictEqual({
      专业方向选修课: 21,
      学科开放选修课: 2,
    });
    expect(resolveCurriculumPlan("会计学251")).toBeNull();
    expect(resolveCurriculumPlan("软件工程241")).toBeNull();
  });

  it("does not apply plain 25级软件工程 preset to specializations or non-regular cohorts", () => {
    expect(resolveCurriculumPlan("软件工程(VR软件开发)251")).toBeNull();
    expect(resolveCurriculumPlan("软件工程(中外合作办学)251")).toBeNull();
    expect(resolveCurriculumPlan("25软件工程(VR)UC1班")).toBeNull();
  });

  it("applies 25级软件工程 preset targets to 专业方向选修课 ledger row", () => {
    const { planDataset, seState } = buildCurriculumPlanFixture();
    const seLedger = computeCreditDimensionLedger(planDataset, seState);
    const seMajor = seLedger.rows.find((r) => r.block === "专业方向选修课");

    expect(seLedger.planLabel).toBe("25级软件工程");
    expect(seLedger.rows.reduce((sum, r) => sum + (r.required ?? 0), 0)).toBe(33);
    expect(seMajor?.prior).toBe(3);
    expect(seMajor?.current).toBe(3);
    expect(seMajor?.earned).toBe(6);
  });

  it("computes remaining and auto-satisfaction under 25级软件工程 preset", () => {
    const { planDataset, seState } = buildCurriculumPlanFixture();
    const seLedger = computeCreditDimensionLedger(planDataset, seState);
    const seMajor = seLedger.rows.find((r) => r.block === "专业方向选修课");
    const seOpen = seLedger.rows.find((r) => r.block === "学科开放选修课");

    expect(seMajor?.required).toBe(21);
    expect(seMajor?.remaining).toBe(15);
    expect(seMajor?.satisfied).toBeFalsy();
    expect(seOpen?.required).toBe(2);
    expect(seOpen?.autoSatisfied).toBeTruthy();
  });

  it("marks 学科开放选修课 satisfied at 2 credits and preserves custom req on undo", () => {
    const { planDataset, seState } = buildCurriculumPlanFixture();
    const seLedger = computeCreditDimensionLedger(planDataset, seState);
    const seOpen = seLedger.rows.find((r) => r.block === "学科开放选修课");

    const undoneSe = applyUndo({
      ...seState,
      req: { 专业方向选修课: 24 },
      priorModuleCredits: { 专业方向选修课: 5 },
    });

    expect(seOpen?.satisfied).toBeTruthy();
    expect(seOpen?.remaining).toBe(0);
    expect(undoneSe.req).toStrictEqual({ 专业方向选修课: 24 });
    expect(undoneSe.priorModuleCredits).toStrictEqual({ 专业方向选修课: 5 });
  });

  it("keeps non-preset 学科开放选修课 unset by default until user configures req", () => {
    const { planDataset } = buildCurriculumPlanFixture();

    const accPicked = applySelectKey(
      planDataset,
      { ...createDefaultState(), currentClass: "会计学251" },
      "open-3cr-acc",
      3,
      false
    );

    const accDefaultLedger = computeCreditDimensionLedger(planDataset, accPicked);

    const accOpenDefault = accDefaultLedger.rows.find((r) => r.block === "学科开放选修课");

    expect(accDefaultLedger.planLabel).toBeNull();
    expect(accOpenDefault?.current).toBe(3);
    expect(accOpenDefault?.required).toBeNull();
    expect(accOpenDefault?.autoSatisfied).toBeFalsy();
    expect(accOpenDefault?.satisfied).toBeFalsy();
  });

  it("applies custom req and priorModuleCredits on non-preset majors", () => {
    const { planDataset } = buildCurriculumPlanFixture();

    const accPicked = applySelectKey(
      planDataset,
      { ...createDefaultState(), currentClass: "会计学251" },
      "open-3cr-acc",
      3,
      false
    );

    const accCustomLedger = computeCreditDimensionLedger(planDataset, {
      ...accPicked,
      req: { 专业方向选修课: 18, 学科开放选修课: 4 },
      priorModuleCredits: { 专业方向选修课: 6 },
    });

    const accOpenCustom = accCustomLedger.rows.find((r) => r.block === "学科开放选修课");

    expect(accCustomLedger.rows.find((r) => r.block === "专业方向选修课")?.remaining).toBe(12);
    expect(accOpenCustom?.required).toBe(4);
    expect(accOpenCustom?.remaining).toBe(1);
    expect(accOpenCustom?.autoSatisfied).toBeFalsy();
  });
});
