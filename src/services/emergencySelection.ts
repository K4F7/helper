import * as z from "zod/mini";

interface RawRecoveredState {
  readonly currentClass: string;
  readonly lockedKeys: readonly string[];
  readonly selectedKeys: readonly string[];
  readonly selectedMooc: readonly string[];
}

const RawLayerFieldsSchema = z.object({
  currentClass: z.optional(z.unknown()),
  lockedKeys: z.optional(z.unknown()),
  selectedKeys: z.optional(z.unknown()),
  selectedMooc: z.optional(z.unknown()),
});

const RawInnerSliceSchema = z.object({
  state: z.optional(RawLayerFieldsSchema),
  currentClass: z.optional(z.unknown()),
  lockedKeys: z.optional(z.unknown()),
  selectedKeys: z.optional(z.unknown()),
  selectedMooc: z.optional(z.unknown()),
});

const RawPersistedRootSchema = z.object({
  state: z.optional(RawInnerSliceSchema),
  currentClass: z.optional(z.unknown()),
  lockedKeys: z.optional(z.unknown()),
  selectedKeys: z.optional(z.unknown()),
  selectedMooc: z.optional(z.unknown()),
});

const UnknownArraySchema = z.array(z.unknown());
const StringSchema = z.string();

type RawPersistedRoot = z.infer<typeof RawPersistedRootSchema>;

const extractNonEmptyStrings = (field: RawPersistedRoot["lockedKeys"]) => {
  const list = UnknownArraySchema.safeParse(field);

  if (!list.success) {
    return [];
  }

  const out: string[] = [];

  for (const item of list.data) {
    const parsed = StringSchema.safeParse(item);

    if (parsed.success && parsed.data.trim().length > 0) {
      out.push(parsed.data);
    }
  }

  return out;
};

const unwrapPersistedUserState = (root: RawPersistedRoot) => {
  const slice = root.state ?? root;
  const userState = root.state?.state ?? slice;

  const parsedClass = StringSchema.safeParse(userState.currentClass);
  const currentClass = parsedClass.success ? parsedClass.data.trim() : "";
  const lockedKeys = extractNonEmptyStrings(userState.lockedKeys);
  const selectedKeys = extractNonEmptyStrings(userState.selectedKeys);
  const selectedMooc = extractNonEmptyStrings(userState.selectedMooc);

  if (
    !currentClass &&
    selectedKeys.length === 0 &&
    selectedMooc.length === 0 &&
    lockedKeys.length === 0
  ) {
    return null;
  }

  return {
    currentClass,
    lockedKeys,
    selectedKeys,
    selectedMooc,
  } satisfies RawRecoveredState;
};

const humanizeStoredKey = (rawKey: string) =>
  rawKey.replaceAll(/\|+/gu, " · ").trim();

export const extractEmergencySelectionText = (
  rawPersistedJson: string | null
) => {
  if (rawPersistedJson === null || rawPersistedJson.trim().length === 0) {
    return "本地暂未检测到已保存的选课记录。";
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawPersistedJson);
  } catch {
    return "本地缓存格式异常，无法解析出结构化清单（可尝试刷新或重置缓存）。";
  }

  const root = RawPersistedRootSchema.safeParse(parsed);

  if (!root.success) {
    return "本地暂未保存已选班级或自选课程。";
  }

  const recovered = unwrapPersistedUserState(root.data);

  if (!recovered) {
    return "本地暂未保存已选班级或自选课程。";
  }

  const lockedSet = new Set(recovered.lockedKeys);
  const selfPicked = recovered.selectedKeys.filter((k) => !lockedSet.has(k));
  const lines: string[] = ["【课表助手 · 本地选课应急兜底清单】"];

  if (recovered.currentClass) {
    lines.push(`班级：${recovered.currentClass}`);
  }

  if (selfPicked.length > 0) {
    lines.push(`自选/换班课程（${selfPicked.length} 门）：`);

    for (const key of selfPicked) {
      lines.push(`- ${humanizeStoredKey(key)}`);
    }
  }

  if (recovered.selectedMooc.length > 0) {
    lines.push(`网课/通识条目（${recovered.selectedMooc.length} 门）：`);

    for (const gid of recovered.selectedMooc) {
      lines.push(`- ${humanizeStoredKey(gid)}`);
    }
  }

  if (selfPicked.length === 0 && recovered.selectedMooc.length === 0) {
    lines.push(
      `当前仅包含行政预选课程（${recovered.lockedKeys.length} 门），暂无额外自选条目。`
    );
  }

  return lines.join("\n");
};
