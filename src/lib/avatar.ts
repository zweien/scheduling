// src/lib/avatar.ts

/**
 * 基于用户名生成稳定的 HSL 色相
 * 使用 DJB2 哈希变体算法
 */
export function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 65%, 50%)`;
}

/**
 * 获取头像显示字符：优先使用后台自定义的缩写，留空时回退姓名首字
 */
export function getAvatarInitial(name: string, customInitial?: string | null): string {
  const initial = customInitial?.trim();
  return initial || name.charAt(0);
}
