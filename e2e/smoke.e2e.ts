import { expect, test } from "@playwright/test";

const SMOKE_DATASET = {
  blocks: ["专业教育课"],
  classes: [{ name: "计科241", count: 1 }],
  schedule: [
    {
      id: 1,
      offerKey: "1001001-001",
      code: "1001001",
      name: "数据结构",
      credit: 3,
      teacher: "张老师",
      category: "必修",
      block: "专业教育课",
      type: "必修",
      classGroup: "计科241",
      mainClass: "计科241",
      adminClass: "计科241",
      classText: "计科241",
      weeksRaw: "1-16",
      weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
      periodRaw: "1-2",
      weekday: 1,
      start: 1,
      end: 2,
      place: "蛟桥N101",
      campus: "蛟桥",
    },
  ],
  generalCourses: [],
  meta: {
    label: "smoke-stub",
    source: "remote-json",
    updatedAt: "2026-12-29T00:00:00Z",
  },
};

const SMOKE_REVIEWS = {
  version: 1,
  updatedAt: "2027-01-02",
  reviews: {
    张老师: {
      tags: ["推荐", "平时事少"],
      summary: "讲解清晰，平时作业适中。",
      updatedAt: "2027-01-02",
      facts: [
        {
          label: "课堂",
          text: "板书与代码演示清晰",
          url: "https://pd.qq.com/g/94396271637902305/post/B_smoke",
          date: "2026-12",
        },
      ],
    },
  },
};

test("loads workspace and opens lazy SetupDialog without runtime errors", async ({ page }) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });

  await page.route("**/courses-*.json", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(SMOKE_DATASET),
    });
  });

  await page.route("**/teacher-reviews*.json", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify(SMOKE_REVIEWS),
    });
  });

  await page.route("**/ingest/**", async (route) => {
    await route.fulfill({ status: 204, body: "" });
  });

  await page.route("**/api/sync/**", async (route) => {
    await route.fulfill({
      status: 404,
      contentType: "application/json; charset=utf-8",
      body: JSON.stringify({ ok: false, error: "not_found" }),
    });
  });

  await page.goto("/");

  await expect(page.getByRole("heading", { name: "选择年级与专业" })).toBeVisible();
  await page.locator("input[placeholder*='搜索专业或班级']").fill("计科241");
  await page.getByRole("button", { name: "计科241" }).first().click();

  const classSwitchButton = page.getByRole("button", { name: /计科241/u }).first();
  await expect(classSwitchButton).toBeVisible();

  await page.getByRole("button", { name: /行政预选/u }).click();
  await page.getByRole("button", { name: /查看 数据结构 详情/u }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("1001001")).toBeVisible();
  await expect(page.getByRole("heading", { name: "老师风评" })).toBeVisible();
  await expect(page.getByText("讲解清晰，平时作业适中。")).toBeVisible();
  await page.keyboard.press("Escape");

  await classSwitchButton.click();

  await expect(page.getByRole("button", { name: "切换年级/班级" })).toBeVisible();
  await expect(page.getByRole("button", { name: "课表文件" })).toBeVisible();

  expect(pageErrors).toStrictEqual([]);
  expect(consoleErrors).toStrictEqual([]);
});
