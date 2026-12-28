export const SOURCE_LABEL = {
  empty: "未加载",
  "local-excel": "本地 Excel",
  "local-json": "本地 JSON",
  "remote-json": "内置 JSON",
} satisfies Record<string, string>;

export interface SetupMajorGroup {
  readonly major: string;
  readonly classes: readonly { name: string; count: number }[];
}
