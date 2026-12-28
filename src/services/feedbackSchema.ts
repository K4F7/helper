import * as z from "zod/mini";

export const FEEDBACK_MAX_BYTES = 8192;
export const FEEDBACK_TTL_SECONDS = 60 * 60 * 24 * 400; // 400 days (~2+ semesters)

export const FEEDBACK_CATEGORY_VALUES = [
  "ux",
  "missing_course",
  "rule_confusion",
  "data_issue",
  "suggestion",
] as const;

export const FeedbackCategorySchema = z.enum(FEEDBACK_CATEGORY_VALUES);

export type FeedbackCategory = z.infer<typeof FeedbackCategorySchema>;

export interface FeedbackCategoryOption {
  readonly value: FeedbackCategory;
  readonly label: string;
  readonly placeholder: string;
}

export const FEEDBACK_CATEGORY_OPTIONS: readonly FeedbackCategoryOption[] = [
  {
    value: "ux",
    label: "操作不顺手",
    placeholder: "哪里点起来别扭、信息看不清，或者不符合你的直觉？",
  },
  {
    value: "missing_course",
    label: "找不到课",
    placeholder: "例如：想找《博弈论》或某门体育/网课，不知道在哪个分类...",
  },
  {
    value: "rule_confusion",
    label: "规则没看懂",
    placeholder: "哪条选课规则、学分上限或轮次说明让你觉得困惑？",
  },
  {
    value: "data_issue",
    label: "数据有误",
    placeholder: "哪门课的时间、学分、校区或开课班级和教务系统不一致？",
  },
  {
    value: "suggestion",
    label: "功能建议",
    placeholder: "希望增加什么辅助功能，能让排课或抢课更省心？",
  },
] as const;

export const FeedbackWorkflowTabSchema = z.enum([
  "locked",
  "round1",
  "round2",
  "online",
  "retake",
]);

export const FeedbackContextSchema = z.object({
  activeTab: z.optional(FeedbackWorkflowTabSchema),
  grade: z.optional(z.string().check(z.maxLength(16))),
  currentClass: z.optional(z.string().check(z.maxLength(80))),
  campus: z.optional(z.string().check(z.maxLength(32))),
  selectedCount: z.optional(z.int().check(z.minimum(0), z.maximum(200))),
  totalCredits: z.optional(z.number().check(z.minimum(0), z.maximum(120))),
  includeOverflow: z.optional(z.boolean()),
  viewport: z.optional(z.string().check(z.maxLength(32))),
  touch: z.optional(z.boolean()),
  appVersion: z.optional(z.string().check(z.maxLength(64))),
});

export const FeedbackSubmissionSchema = z.object({
  category: FeedbackCategorySchema,
  message: z.string().check(z.minLength(2), z.maxLength(1000)),
  contact: z.optional(z.string().check(z.maxLength(120))),
  posthogSessionId: z.optional(z.string().check(z.maxLength(128))),
  posthogDistinctId: z.optional(z.string().check(z.maxLength(128))),
  context: z.optional(FeedbackContextSchema),
});

export type FeedbackContext = z.infer<typeof FeedbackContextSchema>;

export type FeedbackSubmission = z.infer<typeof FeedbackSubmissionSchema>;

export interface StoredFeedbackRecord {
  readonly version: 1;
  readonly id: string;
  readonly createdAt: string;
  readonly category: FeedbackCategory;
  readonly message: string;
  readonly contact?: string;
  readonly posthogSessionId?: string;
  readonly posthogDistinctId?: string;
  readonly context?: FeedbackContext;
}
