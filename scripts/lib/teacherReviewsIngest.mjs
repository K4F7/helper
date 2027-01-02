import fs from "node:fs/promises";
import path from "node:path";

import { createServer } from "vite";
import * as z from "zod/mini";

const QQ_POST_PREFIX = "https://pd.qq.com/";

const RawFactInputSchema = z.object({
  label: z.optional(z.string()),
  text: z.optional(z.string()),
  url: z.optional(z.string()),
  date: z.optional(z.string()),
});

const RawCoreEntryInputSchema = z.object({
  status: z.optional(z.string()),
  tags: z.optional(z.array(z.string())),
  summary: z.optional(z.string()),
  updatedAt: z.optional(z.string()),
  facts: z.optional(z.array(RawFactInputSchema)),
});

const RawEntryInputSchema = z.object({
  teacher: z.optional(z.string()),
  status: z.optional(z.string()),
  tags: z.optional(z.array(z.string())),
  summary: z.optional(z.string()),
  updatedAt: z.optional(z.string()),
  facts: z.optional(z.array(RawFactInputSchema)),
  generalFacts: z.optional(z.array(RawFactInputSchema)),
  excludeCourses: z.optional(z.array(z.string())),
  courseOverrides: z.optional(z.record(z.string(), RawCoreEntryInputSchema)),
});

const RawResultsBatchSchema = z.object({
  results: z.array(RawEntryInputSchema),
});

const RawEnvelopeInputSchema = z.object({
  version: z.literal(1),
  updatedAt: z.optional(z.string()),
  reviews: z.record(z.string(), RawEntryInputSchema),
});

const RawMapInputSchema = z.record(z.string(), RawEntryInputSchema);

export const pathExists = async (target) => {
  try {
    await fs.access(target);

    return true;
  } catch {
    return false;
  }
};

const normalizeFacts = (rawFacts) => {
  if (!rawFacts) {
    return [];
  }

  const seen = new Set();
  const facts = [];

  for (const item of rawFacts) {
    const label = (item.label ?? "").trim();
    const text = (item.text ?? "").trim();
    const url = (item.url ?? "").trim();
    const rawDate = (item.date ?? "").trim();

    if (!label || !text || !url.startsWith(QQ_POST_PREFIX)) {
      continue;
    }

    const dedupKey = `${label}|${text}|${url}`;

    if (seen.has(dedupKey)) {
      continue;
    }

    seen.add(dedupKey);
    facts.push(rawDate ? { label, text, url, date: rawDate } : { label, text, url });
  }

  return facts.slice(0, 30);
};

const CANONICAL_TAG_RULES = [
  [/避雷|有避雷|存在个别避雷/u, "避雷"],
  [/慎选|不推荐|劝退|负评|负面|偏负|差评|口碑差|别选|快跑|难评|极差|很差|脾气较?差/u, "慎选"],
  [/^(?:推荐|首选|力荐|强推)$/u, "推荐"],

  [
    /^(?:信息较少|信息有限|暂无评价|样本(?:较|极|偏)?少|评价(?:较|极|偏)?少|待观察|未知|样本单一)$/u,
    null,
  ],

  [/^(?:不挂人|不挂科|不易挂科|挂科少|挂科率低)$/u, "不挂人"],
  [/挂科率?高|会挂人|挂科争议|有挂科反馈|逃课挂科/u, "会挂人"],
  [/不捞人|一般不捞|捞人少|难捞/u, "不捞人"],
  [/捞|海底捞/u, "会捞人"],
  [/两极|分化|不一|有争议|褒贬不一/u, "评价两极"],

  [
    /^(?:给分不低|正常给分|给分一般|打分一般|给分公正|给分中规中矩|给分靠自己|给分看实力|给分看考试|给分看表现|按表现给分|按卷面给分|给分未知|给分还行|给分可以|给分还可以|给分尚可|不卡分|不压分|平时分公正)$/u,
    "正常给分",
  ],
  [
    /给分(?:偏?低|不高|不算高|不行|一般偏低|不理想|偏?严|严格|差)|分不高|传闻给分严|压分/u,
    "给分偏低",
  ],
  [
    /平时分高|给分90\+|90\+样本|给分高|给分挺高|给分较高|给分多偏高|高分|给分大方|给分友好|给分很好|给分超好|给分极高|给分超高|给分好|给分挺好|给分较好|给分不错|给分较松|认真学给分高/u,
    "给分高",
  ],

  [/^(?:无小组展示|无pre|无小组作业|无pre无作业)$/u, "无小组展示"],
  [
    /^(?:作业少|作业不算多|作业较少|作业简单|无作业|基本无作业|无大作业|无平时作业|事少|事不多|事情少|事情不多|平时事少|无考试作业)$/u,
    "任务少",
  ],
  [
    /^(?:不提问|不怎么提问|上课不提问|不点人|不点人回答|提问不多|较少提问|较少点人|少点人提问|偶尔提问|偶有提问|很少提问)$/u,
    "少提问",
  ],
  [
    /^(?:不点名|不点名提问|不咋点名|不签到|不抓考勤|不查考勤|不常点名|不太点名|基本不点名|几乎不点名|平时不点名|点名不多|较少点名|少点名|点名少|少签到|不卡考勤)$/u,
    "不点名",
  ],
  [
    /^(?:不严|不严格|不算严|不怎么严|抓得不严|温和不严|随堂考不严|课堂不严|管理宽松|管得宽松|管得松|管得不严|管得较松|管理不严|管理较松|要求不严|要求不多|平时不严|平时宽松|上课不严|上课宽松|上课很松|上课自由|课堂宽松|课堂较松|课堂松|监考不严|监考较松|监考松|考试不严|较宽松|佛系|佛系不管人|氛围松)$/u,
    "管理宽松",
  ],
  [/^(?:考勤松|考勤宽松|考勤较松|考勤不严|点名较松|偶尔点名|偶有点名|偶尔点名提问)$/u, "考勤松"],

  [
    /考勤(?:较?严|严格)|看重考勤|重视考勤|重考勤|考勤查书|签到签退|喜欢点名|随机点名|必点名|别缺勤|不喜请假|早读打卡|迟到扣分|请假扣分|不给补签/u,
    "考勤严",
  ],
  [
    /^(?:考勤一般|会点名|看人数点名|人少点名|普通签到|扫码签到|学习通签到|位置签到|纸质签到|有签到)$/u,
    "会点名",
  ],

  [
    /禁玩手机|禁用手机|忌玩手机|不给玩手机|不让玩手机|收手机|禁坐后排|严查AI|忌用AI|管得(?:较?严|严)|管理(?:较?严|严|严格)|要求(?:较?严|严|严格|高|多变|较多|繁多)|规矩较多|较严格|纪律严|学术严格|技术严格|认真严格|较严厉|较严肃|有点严|略严格|平时(?:略?严|严格)|课堂(?:偏?严|较?严|严|严格)|上课(?:略?严|较?严|严|严格|不松)|动作要求严|作业严/u,
    "要求严",
  ],
  [
    /考核(?:偏?严|较?严|严|严格)|考试(?:偏?严|较?严|严|严格|有难度)|期中严|监考严|改卷严|查重严|不让补考|题量大|考题偏难|难度大|难度高|难度偏高|背诵量大|复习较难/u,
    "考核严",
  ],
  [
    /高频提问|常提问|爱提问|上课常提问|上课提问|课堂爱提问|课堂提问|提问多|课上提问|课前提问|随机提问|按序提问|抽人提问|课堂抽问|课堂点人|课上点人|爱点名提问|常点人提问|后期点名提问|人少会点人|需回答问题|提问加扣分/u,
    "高频提问",
  ],
  [/互动|发言加分|提问加分|看发言|看参与度/u, "看重互动"],
  [
    /任务(?:多|较?多|偏多|重|较重|繁重)|事多|平时事多|事情较多|压力大|压力较大|强度大|强度高|上课较累|每次演讲|脱稿演讲|四次演讲|作业(?:多|较?多|偏多|繁琐|难|较难)|小组作业多|必修作业多|每次课有作业|每周作业|常查作业/u,
    "任务多",
  ],

  [/不划重点|不画重点|不给重点|重点范围广/u, "不划重点"],
  [/划重点|画重点|有重点|重点准|会划重点/u, "划重点"],
  [/^(?:无考试|不考试|无笔试|无考试作业)$/u, "无考试"],
  [/开卷|可带打印资料|可用手机|可用AI/u, "开卷"],
  [/闭卷|随堂闭卷/u, "闭卷"],
  [/随堂考|随堂机考/u, "随堂考"],
  [/大作业|期末大作业|写小作文/u, "大作业"],
  [/论文考核|期末论文|大论文|论文结课|现场论文|案例分析论文/u, "论文考核"],
  [
    /小组汇报|分组汇报|小组展示|课堂展示|小组PPT|有pre|需做PPT|需组队|小组作业|演讲pre|组队演讲|结课演讲/u,
    "小组展示",
  ],
  [/难度较低|期末简单|期中不难|考试不难|出题不难|好过|难度适中/u, "难度较低"],

  [/易拖堂|会拖堂|爱拖堂|经常拖堂|拖堂/u, "易拖堂"],
  [
    /讲课难懂|课堂(?:较?难懂)|有口音难懂|说话听不清|声音(?:较|偏)小|讲课偏枯燥|晦涩|需自学|靠自学|期末靠自学|靠网课自学|偏自学/u,
    "讲课难懂",
  ],
  [/较难联系/u, "难联系"],
  [
    /念PPT|每节课PPT|讲课较水|讲课偏水|讲课水|课堂较水|课程偏水|上课较水|课程较水|较水|讲课一般/u,
    "讲课偏水",
  ],
  [/语速较?快|节奏(?:偏?快)|讲课较快|讲课偏快/u, "节奏快"],
  [
    /讲课好|讲得好|讲课清晰|讲课清楚|讲课细致|讲得细致|讲得细|讲得仔细|讲得不错|讲课不错|讲课有趣|上课有趣|课堂有趣|课有意思|有趣实用|教学水平高|教学有水平|干货多|能学到?东西|内容实用|重实操|讲课较好|讲课还行|讲课专业|教得好|讲课精彩|课堂好|上课好|风趣好玩/u,
    "讲课好",
  ],
  [
    /认真负责|负责|讲课认真|上课认真|授课认真|教学负责|教学耐心|教学热情|有耐心|答疑耐心|回复快|回复及时/u,
    "认真负责",
  ],
  [
    /口碑较好|口碑好|口碑不错|口碑尚可|评价较好|评价尚可|评价正面|教学好评|多数好评|课堂不错|^(?:可选)$/u,
    "口碑好",
  ],
  [
    /老师人好|人很好|人好|人挺好|人不错|老师好|老师可爱|照顾学生|鼓励型|态度好|态度友好|态度温和|态度和蔼|和蔼|好说话|老师温柔|温柔|性格温柔|性格温和|性格好|随和|人随和|好相处|和蔼平易|人美心善|老师和善|老师温和|专业温柔|温柔耐心|温柔细致|人好温柔|人温柔|为学生着想|不刁难/u,
    "人好",
  ],
  [/氛围好|氛围轻松|上课轻松|课堂轻松|课程轻松|较轻松|轻松/u, "氛围轻松"],
  [/零基础友好/u, "零基础友好"],
  [/看基础/u, "看基础"],
  [/不用教材|无教材|无需教材|免教材/u, "无需教材"],
  [/好请假|请假宽松/u, "好请假"],
];

export const normalizeReviewTag = (rawTag) => {
  const trimmed = rawTag.trim();

  if (trimmed.length === 0) {
    return null;
  }

  for (const [pattern, canonical] of CANONICAL_TAG_RULES) {
    if (pattern.test(trimmed)) {
      return canonical;
    }
  }

  return null;
};

const normalizeTags = (rawTags) => {
  if (!rawTags) {
    return [];
  }

  const seen = new Set();

  for (const raw of rawTags) {
    const canonical = normalizeReviewTag(raw);

    if (canonical !== null) {
      seen.add(canonical);
    }

    if (seen.size >= 8) {
      break;
    }
  }

  return [...seen];
};

const normalizeCoreEntry = (rawEntry, fallbackDate) => {
  if (rawEntry.status !== undefined && rawEntry.status !== "found") {
    return { skipped: true };
  }

  const summary = (rawEntry.summary ?? "").trim();
  const facts = normalizeFacts(rawEntry.facts);

  if (!summary || facts.length === 0) {
    return { skipped: true };
  }

  const tags = normalizeTags(rawEntry.tags);
  const rawUpdated = (rawEntry.updatedAt ?? "").trim();
  const updatedAt = rawUpdated.length > 0 ? rawUpdated : fallbackDate;

  return {
    skipped: false,
    entry: tags.length > 0 ? { tags, summary, updatedAt, facts } : { summary, updatedAt, facts },
  };
};

const normalizeExcludeCourses = (rawExclude) => {
  if (!rawExclude) {
    return [];
  }

  const seen = new Set();

  for (const raw of rawExclude) {
    const trimmed = raw.trim();

    if (trimmed.length > 0) {
      seen.add(trimmed);
    }

    if (seen.size >= 40) {
      break;
    }
  }

  return [...seen];
};

const normalizeFullEntry = (rawEntry, fallbackDate) => {
  const core = normalizeCoreEntry(rawEntry, fallbackDate);

  if (core.skipped) {
    return core;
  }

  const generalFacts = normalizeFacts(rawEntry.generalFacts).slice(0, 20);
  const excludeCourses = normalizeExcludeCourses(rawEntry.excludeCourses);
  const overrides = {};

  if (rawEntry.courseOverrides) {
    for (const [course, sub] of Object.entries(rawEntry.courseOverrides)) {
      const cleanCourse = course.trim();
      const subCore = normalizeCoreEntry(sub, core.entry.updatedAt);

      if (cleanCourse && !subCore.skipped) {
        overrides[cleanCourse] = subCore.entry;
      }
    }
  }

  const entry = { ...core.entry };

  if (generalFacts.length > 0) {
    entry.generalFacts = generalFacts;
  }

  if (excludeCourses.length > 0) {
    entry.excludeCourses = excludeCourses;
  }

  if (Object.keys(overrides).length > 0) {
    entry.courseOverrides = overrides;
  }

  return {
    skipped: false,
    entry,
  };
};

const putNormalizedEntry = (teacherRaw, rawEntry, targetMap, stats, fallbackDate) => {
  const teacher = teacherRaw.trim();

  if (!teacher) {
    return;
  }

  const res = normalizeFullEntry(rawEntry, fallbackDate);

  if (res.skipped) {
    stats.skipped += 1;

    return;
  }

  targetMap.set(teacher, res.entry);
  stats.ingested += 1;
};

const ingestUnknownJson = (rawJson, targetMap, stats, fallbackDate) => {
  const singleParsed = RawEntryInputSchema.safeParse(rawJson);

  if (singleParsed.success && singleParsed.data.teacher !== undefined) {
    putNormalizedEntry(
      singleParsed.data.teacher,
      singleParsed.data,
      targetMap,
      stats,
      fallbackDate
    );

    return;
  }

  const batchParsed = RawResultsBatchSchema.safeParse(rawJson);

  if (batchParsed.success) {
    for (const item of batchParsed.data.results) {
      if (item.teacher !== undefined) {
        putNormalizedEntry(item.teacher, item, targetMap, stats, fallbackDate);
      }
    }

    return;
  }

  const envelopeParsed = RawEnvelopeInputSchema.safeParse(rawJson);

  if (envelopeParsed.success) {
    for (const [teacherKey, entry] of Object.entries(envelopeParsed.data.reviews)) {
      putNormalizedEntry(teacherKey, entry, targetMap, stats, fallbackDate);
    }

    return;
  }

  const mapParsed = RawMapInputSchema.safeParse(rawJson);

  if (mapParsed.success) {
    for (const [teacherKey, entry] of Object.entries(mapParsed.data)) {
      putNormalizedEntry(teacherKey, entry, targetMap, stats, fallbackDate);
    }
  }
};

export const ingestInputPath = async (inputPath, targetMap, stats, fallbackDate) => {
  const stat = await fs.stat(inputPath);

  if (stat.isDirectory()) {
    const dirEntries = await fs.readdir(inputPath);
    const names = dirEntries.filter((n) => n.endsWith(".json")).sort();
    const contents = await Promise.all(
      names.map(async (name) => await fs.readFile(path.join(inputPath, name), "utf-8"))
    );

    for (const content of contents) {
      ingestUnknownJson(JSON.parse(content), targetMap, stats, fallbackDate);
    }

    return;
  }

  const content = await fs.readFile(inputPath, "utf-8");
  ingestUnknownJson(JSON.parse(content), targetMap, stats, fallbackDate);
};

export const loadExistingReviews = async (outPath, replace, fallbackDate) => {
  const map = new Map();

  if (replace || !(await pathExists(outPath))) {
    return map;
  }

  try {
    const content = await fs.readFile(outPath, "utf-8");
    ingestUnknownJson(JSON.parse(content), map, { ingested: 0, skipped: 0 }, fallbackDate);
  } catch {
    return map;
  }

  return map;
};

export const validateWithSchema = async (rootDir, payload) => {
  const vite = await createServer({
    configFile: false,
    root: rootDir,
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { "@": path.join(rootDir, "src") } },
  });

  try {
    const { TeacherReviewsPayloadSchema } = await vite.ssrLoadModule("/src/data/teacherReviews.ts");
    const checked = TeacherReviewsPayloadSchema.safeParse(payload);

    if (!checked.success) {
      throw new Error(`TeacherReviewsPayloadSchema 校验失败: ${JSON.stringify(checked.error)}`);
    }

    return checked.data;
  } finally {
    await vite.close();
  }
};
