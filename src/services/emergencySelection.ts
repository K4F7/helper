interface RawRecoveredState {
  readonly currentClass: string;
  readonly lockedKeys: readonly string[];
  readonly selectedKeys: readonly string[];
  readonly selectedMooc: readonly string[];
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0
      )
    : [];
}

function unwrapPersistedUserState(parsed: unknown): RawRecoveredState | null {
  if (!parsed || typeof parsed !== "object") {
    return null;
  }

  const root = parsed as Record<string, unknown>;

  const slice =
    root.state && typeof root.state === "object"
      ? (root.state as Record<string, unknown>)
      : root;

  const userState =
    slice.state && typeof slice.state === "object"
      ? (slice.state as Record<string, unknown>)
      : slice;

  const currentClass =
    typeof userState.currentClass === "string"
      ? userState.currentClass.trim()
      : "";

  const lockedKeys = asStringArray(userState.lockedKeys);
  const selectedKeys = asStringArray(userState.selectedKeys);
  const selectedMooc = asStringArray(userState.selectedMooc);

  if (
    !currentClass &&
    selectedKeys.length === 0 &&
    selectedMooc.length === 0 &&
    lockedKeys.length === 0
  ) {
    return null;
  }

  return { currentClass, lockedKeys, selectedKeys, selectedMooc };
}

function humanizeStoredKey(rawKey: string): string {
  return rawKey.replaceAll(/\|+/g, " · ").trim();
}

export function extractEmergencySelectionText(
  rawPersistedJson: string | null
): string {
  if (!rawPersistedJson?.trim()) {
    return "本地暂未检测到已保存的选课记录。";
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawPersistedJson);
  } catch {
    return "本地缓存格式异常，无法解析出结构化清单（可尝试刷新或重置缓存）。";
  }

  const recovered = unwrapPersistedUserState(parsed);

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
}
