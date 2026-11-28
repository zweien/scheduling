import { headers } from 'next/headers';

type HeaderReader = {
  get(name: string): string | null;
};

export function extractIpAddress(headerReader: HeaderReader): string | null {
  // 长度截断：该值进入 logs.ip_address（无长度约束的 TEXT 列），并回流到
  // 日志视图与 CSV/JSON 导出；HTTP 头长度是唯一的既有边界。
  const forwardedFor = headerReader.get('x-forwarded-for');
  if (forwardedFor) {
    return forwardedFor.split(',')[0]?.trim().slice(0, 64) || null;
  }

  const realIp = headerReader.get('x-real-ip');
  if (realIp) {
    return realIp.trim().slice(0, 64);
  }

  return null;
}

export async function getCurrentRequestIp() {
  const headerStore = await headers();
  return extractIpAddress(headerStore);
}
