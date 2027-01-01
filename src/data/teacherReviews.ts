interface TeacherReviewFact {
  readonly label: string;
  readonly text: string;
  readonly url: string;
  readonly date?: string;
}

interface TeacherReview {
  readonly tags?: readonly string[];
  readonly summary: string;
  readonly facts: readonly TeacherReviewFact[];
  readonly updatedAt: string;
}

export interface TeacherReviewBadge {
  readonly label: string;
  readonly tone: "positive" | "negative" | "neutral";
  readonly summary: string;
  readonly factCount: number;
}

const DING_XIAOHUI_POST_DAILY =
  "https://pd.qq.com/g/94396271637902305/post/B_2b0c326bbcc600001441152187046044680X60";

const DING_XIAOHUI_POST_DEFENSE =
  "https://pd.qq.com/g/94396271637902305/post/B_76501f68f6d00e001441152187754850290X60";

const XIE_HUI_POST_REC =
  "https://pd.qq.com/g/94396271637902305/post/B_87fa2c6be9f602001441152205192576930X60";

const XIE_HUI_POST_QA1 =
  "https://pd.qq.com/g/94396271637902305/post/B_b62ca66ab2aa03001441152196495468140X60";

const XIE_HUI_POST_QA2 =
  "https://pd.qq.com/g/94396271637902305/post/B_a031a66a846107001441152189893638460X60";

const GENG_XIAOXIAO_POST_SCORE =
  "https://pd.qq.com/g/94396271637902305/post/B_4638706967f301001441152186774727320X60";

const GENG_XIAOXIAO_POST_QA =
  "https://pd.qq.com/g/94396271637902305/post/B_1f4bf566e82d03001441152187069338810X60";

const HUANG_BANGMEI_POST_SCORE =
  "https://pd.qq.com/g/94396271637902305/post/B_3e55476a7b9408001441152190403776990X60";

const HUANG_BANGMEI_POST_GEAR =
  "https://pd.qq.com/g/94396271637902305/post/B_9f18a46a31530a001441152210550692620X60";

const TEACHER_REVIEWS = {
  丁小辉: {
    tags: ["推荐", "平时事少", "无需买书", "大作业"],
    summary: "平时事少、无需买书、课堂宽松；期末大作业要求不高，演示耐心不刁难。",
    updatedAt: "2027-01-01",
    facts: [
      {
        label: "课堂",
        text: "C# 程序设计课平时事少，上课不管你在干嘛，整体很轻松",
        url: DING_XIAOHUI_POST_DAILY,
        date: "2026-12",
      },
      {
        label: "教材",
        text: "不用买书，原帖反馈没买也没用上",
        url: DING_XIAOHUI_POST_DAILY,
        date: "2026-12",
      },
      {
        label: "期末",
        text: "考核为大作业（非笔试），要求不高，上去讲了就行",
        url: DING_XIAOHUI_POST_DAILY,
        date: "2026-12",
      },
      {
        label: "演示",
        text: "大作业演示非常有耐心，不会刁难人",
        url: DING_XIAOHUI_POST_DAILY,
        date: "2026-12",
      },
      {
        label: "答辩",
        text: "毕业答辩帖反馈「另外两个老师（含丁小辉）都挺好的」",
        url: DING_XIAOHUI_POST_DEFENSE,
        date: "2025-05",
      },
    ],
  },
  谢辉: {
    tags: ["推荐", "氛围好", "给分较高"],
    summary: "跆拳道课堂氛围好，老生口碑很稳，期末考试给分较高。",
    updatedAt: "2027-01-01",
    facts: [
      {
        label: "课堂",
        text: "跆拳道课上课氛围很好，管理员与多条评论反馈老师人挺好",
        url: XIE_HUI_POST_QA2,
        date: "2026-09",
      },
      {
        label: "口碑",
        text: "上过一年的同学评价「夯爆了，选到就是赚到」",
        url: XIE_HUI_POST_QA1,
        date: "2026-09",
      },
      {
        label: "给分",
        text: "期末考试给分比较高",
        url: XIE_HUI_POST_REC,
        date: "2026-12",
      },
    ],
  },
  耿啸虓: {
    tags: ["慎选", "给分偏严", "留意慕课堂"],
    summary: "乒乓球课多位同学反馈给分偏严偏低，需及时加慕课堂，请假要求较严。",
    updatedAt: "2027-01-01",
    facts: [
      {
        label: "给分",
        text: "评论区多位同班同学报分偏低（60、69、70 多），打球超标准也有给 60 分的反馈",
        url: GENG_XIAOXIAO_POST_SCORE,
        date: "2026-01",
      },
      {
        label: "考勤",
        text: "有同学因未及时加慕课堂影响分数，选上后需留意课堂加群与签到要求",
        url: GENG_XIAOXIAO_POST_SCORE,
        date: "2026-01",
      },
      {
        label: "请假",
        text: "早年评论提及给分偏严、请假手续要求严（曾要求找学院院长请假）",
        url: GENG_XIAOXIAO_POST_QA,
        date: "2025-09",
      },
    ],
  },
  黄邦美: {
    tags: ["看基础", "需买护具", "不挂人"],
    summary: "双排轮滑馆内供鞋、需自备护具；老师人好一般不挂人，但分数随滑行基础分化。",
    updatedAt: "2027-01-01",
    facts: [
      {
        label: "装备",
        text: "上双排轮滑，场馆提供轮滑鞋（每次穿鞋套），需自行购买护具",
        url: HUANG_BANGMEI_POST_GEAR,
        date: "2026-09",
      },
      {
        label: "给分",
        text: "看态度与期末表现：滑得好有报 92、95 分，也有同学反馈较累拿 80 多分",
        url: HUANG_BANGMEI_POST_SCORE,
        date: "2026-07",
      },
      {
        label: "考核",
        text: "动作不连贯可再考，评论反馈认识的同学均未挂科",
        url: HUANG_BANGMEI_POST_SCORE,
        date: "2026-12",
      },
    ],
  },
} satisfies Record<string, TeacherReview>;

const TEACHER_REVIEW_MAP = new Map<string, TeacherReview>(Object.entries(TEACHER_REVIEWS));

export const getTeacherReview = (teacher: string) => {
  const key = teacher.trim();

  if (key === "" || key === "—") {
    return null;
  }

  return TEACHER_REVIEW_MAP.get(key) ?? null;
};

export const getTeacherReviewBadge = (teacher: string): TeacherReviewBadge | null => {
  const review = getTeacherReview(teacher);

  if (review === null) {
    return null;
  }

  const tags = review.tags ?? [];
  const positiveTag = tags.find((t) => t === "首选" || t === "推荐");

  if (positiveTag !== undefined) {
    return {
      label: positiveTag,
      tone: "positive",
      summary: review.summary,
      factCount: review.facts.length,
    };
  }

  const negativeTag = tags.find((t) => t === "避雷" || t === "慎选");

  if (negativeTag !== undefined) {
    return {
      label: negativeTag,
      tone: "negative",
      summary: review.summary,
      factCount: review.facts.length,
    };
  }

  return {
    label: "风评",
    tone: "neutral",
    summary: review.summary,
    factCount: review.facts.length,
  };
};
