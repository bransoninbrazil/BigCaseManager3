export function formatZoneHeader(tz: string, label: string): string {
  // 0.0.7：顶栏同例行行内，只显示地名（如「巴西时间」），不带 IANA 括号
  if (label !== tz) return `${label}时间`;
  return tz;
}
