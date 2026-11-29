/** 非人名：去空白后以组织后缀结尾。测试用占位如「示例财务」，不写真名。 */
const ORG_SUFFIX = /(财务|公司|部门|工作室|集团|团队)$/;

export function isNonPersonName(name: string): boolean {
  const t = name.trim();
  if (t === "") return false;
  return ORG_SUFFIX.test(t);
}
