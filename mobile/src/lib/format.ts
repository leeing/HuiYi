const COVER_PALETTE: ReadonlyArray<readonly [string, string]> = [
  ["#8B5E3C", "#C4956A"], // 暖棕
  ["#3D6B8A", "#6FA8C9"], // 水蓝
  ["#6B4A7A", "#A882B8"], // 紫韵
  ["#4A7A5A", "#82B896"], // 翠绿
  ["#8A3D3D", "#C97070"], // 朱红
  ["#5A5A8A", "#9090C0"], // 靛蓝
  ["#7A6B3D", "#B8A870"], // 金褐
  ["#3D7A6B", "#70B8A8"], // 青碧
];

export const AVATAR_OPTIONS = [
  { id: "default_avatar_1.svg", label: "竹", color: "#4E7A52", bg: "#E6F0E7" },
  { id: "default_avatar_2.svg", label: "墨", color: "#3A3A3D", bg: "#EAEAE6" },
  { id: "default_avatar_3.svg", label: "朱", color: "#A64D4D", bg: "#F6E7E7" },
  { id: "default_avatar_4.svg", label: "靛", color: "#4A618A", bg: "#E7ECF4" },
  { id: "default_avatar_5.svg", label: "茶", color: "#8B5E3C", bg: "#F3EBE3" },
] as const;

export function getAvatarMeta(avatarId: string) {
  return AVATAR_OPTIONS.find((item) => item.id === avatarId) ?? AVATAR_OPTIONS[0];
}

export function getBookCoverColor(title: string): readonly [string, string] {
  const input = title || " ";
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash = hash & hash;
  }
  const index = Math.abs(hash) % COVER_PALETTE.length;
  return COVER_PALETTE[index] ?? (["#8B5E3C", "#C4956A"] as const);
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatWordCount(count: number): string {
  if (count >= 10000) return `${(count / 10000).toFixed(1)} 万字`;
  return `${count} 字`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hours} 小时 ${rem} 分钟` : `${hours} 小时`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return "";
  const datePart = iso.split("T")[0] ?? iso;
  const parts = datePart.split("-");
  if (parts.length === 3) {
    return `${parts[1]}/${parts[2]}`;
  }
  return datePart;
}
