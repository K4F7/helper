import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { getReviewTagTone } from "@/components/detailSheetHelpers";
import {
  ensureTeacherReviewsLoaded,
  resetTeacherReviewsStore,
  resolveTeacherReview,
  TeacherReviewEntrySchema,
  TeacherReviewsPayloadSchema,
} from "@/data/teacherReviews";
import type { TeacherReviewEntry } from "@/data/teacherReviews";

import { normalizeReviewTag } from "../scripts/lib/teacherReviewsIngest.mjs";

const TEST_URL = "https://pick.sein.moe/teacher-reviews.json";

const SAMPLE_PAYLOAD = {
  version: 1 as const,
  updatedAt: "2027-01-02",
  reviews: {
    谢辉: {
      tags: ["推荐", "氛围好"],
      summary: "跆拳道课堂氛围好，期末给分较高。",
      updatedAt: "2027-01-02",
      facts: [
        {
          label: "课堂",
          text: "跆拳道课氛围很好",
          url: "https://pd.qq.com/g/94396271637902305/post/B_test1",
          date: "2026-09",
        },
      ],
    },
    李老师: {
      tags: ["正常给分"],
      summary: "默认跨课程共用风评。",
      updatedAt: "2027-01-02",
      facts: [
        {
          label: "课堂",
          text: "平时正常点名",
          url: "https://pd.qq.com/g/94396271637902305/post/B_test2",
          date: "2026-10",
        },
      ],
      generalFacts: [
        {
          label: "课堂",
          text: "平时正常点名",
          url: "https://pd.qq.com/g/94396271637902305/post/B_test2",
          date: "2026-10",
        },
        {
          label: "口碑",
          text: "回消息很快，人很负责",
          url: "https://pd.qq.com/g/94396271637902305/post/B_test4",
          date: "2026-11",
        },
      ],
      excludeCourses: ["跨院同名课"],
      courseOverrides: {
        高等数学A: {
          tags: ["慎选"],
          summary: "高数课作业与随堂测较严。",
          updatedAt: "2027-01-02",
          facts: [
            {
              label: "考核",
              text: "高数随堂小测较多",
              url: "https://pd.qq.com/g/94396271637902305/post/B_test3",
              date: "2026-12",
            },
          ],
        },
      },
    },
  },
};

const server = setupServer();

describe("teacherReviews store and schema", () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: "error" });
  });

  afterEach(() => {
    server.resetHandlers();
    resetTeacherReviewsStore();
  });

  afterAll(() => {
    server.close();
  });

  it("validates payload schema and rejects non-QQ-channel URLs", () => {
    expect(TeacherReviewsPayloadSchema.safeParse(SAMPLE_PAYLOAD).success).toBeTruthy();

    const invalidUrlEntry = {
      summary: "测试",
      updatedAt: "2027-01-02",
      facts: [
        {
          label: "课堂",
          text: "第三方链接应被拒绝",
          url: "https://example.com/post/1",
        },
      ],
    };

    expect(TeacherReviewEntrySchema.safeParse(invalidUrlEntry).success).toBeFalsy();
  });

  it("resolves teacher-level reviews across PE 1/2/3/4 and applies courseOverrides when matched", () => {
    const parsed = TeacherReviewsPayloadSchema.parse(SAMPLE_PAYLOAD);
    const map = new Map<string, TeacherReviewEntry>(Object.entries(parsed.reviews));

    expect(resolveTeacherReview(map, "", "体育2")).toBeNull();
    expect(resolveTeacherReview(map, "—", "体育2")).toBeNull();
    expect(resolveTeacherReview(map, "未知老师", "体育2")).toBeNull();

    const pe2 = resolveTeacherReview(map, " 谢辉 ", "体育2");
    const pe4 = resolveTeacherReview(map, "谢辉", "体育4");
    expect(pe2?.summary).toBe("跆拳道课堂氛围好，期末给分较高。");
    expect(pe4?.summary).toBe("跆拳道课堂氛围好，期末给分较高。");

    expect(resolveTeacherReview(map, "李老师", "跨院同名课")).toBeNull();

    const fallbackCourse = resolveTeacherReview(map, "李老师", "线性代数");
    expect(fallbackCourse?.summary).toBe("默认跨课程共用风评。");
    expect(fallbackCourse?.facts.map((f) => f.text)).toStrictEqual(["平时正常点名"]);

    const overriddenCourse = resolveTeacherReview(map, "李老师", "高等数学A");
    expect(overriddenCourse?.summary).toBe("高数课作业与随堂测较严。");
    expect(overriddenCourse?.tags).toStrictEqual(["慎选"]);
    expect(overriddenCourse?.facts.map((f) => f.text)).toStrictEqual([
      "高数随堂小测较多",
      "平时正常点名",
      "回消息很快，人很负责",
    ]);
  });

  it("deduplicates concurrent loads and degrades cleanly on 404 or SPA HTML", async () => {
    let hits = 0;

    server.use(
      http.get(TEST_URL, () => {
        hits += 1;

        return HttpResponse.json(SAMPLE_PAYLOAD);
      })
    );

    await Promise.all([ensureTeacherReviewsLoaded(TEST_URL), ensureTeacherReviewsLoaded(TEST_URL)]);
    await ensureTeacherReviewsLoaded(TEST_URL);
    expect(hits).toBe(1);

    resetTeacherReviewsStore();
    server.use(
      http.get(TEST_URL, () =>
        HttpResponse.json({ ok: false, error: "not_found" }, { status: 404 })
      )
    );
    await expect(ensureTeacherReviewsLoaded(TEST_URL)).resolves.toBeUndefined();

    resetTeacherReviewsStore();
    server.use(
      http.get(
        TEST_URL,
        () =>
          new HttpResponse("<!doctype html><title>SPA</title>", {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          })
      )
    );
    await expect(ensureTeacherReviewsLoaded(TEST_URL)).resolves.toBeUndefined();
  });

  it("consolidates synonym tags into canonical vocabulary and maps tones cleanly", () => {
    const canonicalCases: readonly (readonly [string, string | null])[] = [
      ["给分挺高", "给分高"],
      ["给分90+", "给分高"],
      ["给分不算高", "给分偏低"],
      ["选修慎选", "慎选"],
      ["有避雷反馈", "避雷"],
      ["老师人好", "人好"],
      ["人很好", "人好"],
      ["考勤较严", "考勤严"],
      ["偶尔点名", "考勤松"],
      ["不咋点名", "不点名"],
      ["无小组展示", "无小组展示"],
      ["分组汇报", "小组展示"],
      ["任务较多", "任务多"],
      ["作业少", "任务少"],
      ["课堂提问", "高频提问"],
      ["随机提问", "高频提问"],
      ["提问不多", "少提问"],
      ["禁玩手机", "要求严"],
      ["管得宽松", "管理宽松"],
      ["不严格", "管理宽松"],
      ["样本较少", null],
      ["信息有限", null],
    ];

    expect(
      canonicalCases.filter(([raw, expected]) => normalizeReviewTag(raw) !== expected)
    ).toStrictEqual([]);

    const brandTags = ["推荐", "首选"];
    const dangerTags = [
      "避雷",
      "慎选",
      "给分偏低",
      "会挂人",
      "不捞人",
      "考勤严",
      "要求严",
      "考核严",
      "任务多",
      "高频提问",
      "不划重点",
      "讲课难懂",
      "易拖堂",
      "难联系",
    ];
    const neutralTags = [
      "给分高",
      "正常给分",
      "会捞人",
      "不挂人",
      "不点名",
      "考勤松",
      "管理宽松",
      "少提问",
      "任务少",
      "评价两极",
      "开卷",
      "大作业",
    ];

    expect(brandTags.filter((tag) => getReviewTagTone(tag) !== "brand")).toStrictEqual([]);
    expect(dangerTags.filter((tag) => getReviewTagTone(tag) !== "danger")).toStrictEqual([]);
    expect(neutralTags.filter((tag) => getReviewTagTone(tag) !== "neutral")).toStrictEqual([]);
  });
});
