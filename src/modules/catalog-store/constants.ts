/** 叶子常量：默认一级顺序与一级码。禁止 import。 */
export const DEFAULT_PRIMARIES: readonly string[] = Object.freeze(["行程", "个人", "工作", "课程", "其他"]);
export const PRIMARY_CODES: Readonly<Record<string, string>> = Object.freeze({
  行程: "R",
  个人: "P",
  工作: "W",
  课程: "C",
  其他: "O",
});
