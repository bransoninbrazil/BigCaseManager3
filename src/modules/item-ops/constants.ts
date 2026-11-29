/** 叶子常量（item-ops 唯一定义处）。禁止 import。 */
/** 撤销完成时无原状态可查 → need_restore_status 给界面的可选状态（顺序即显示顺序）。 */
export const RESTORE_CHOICES = Object.freeze(["未开始", "进行中", "延期"] as const);
/** 二级标签、简称的保留名（不可新建）。 */
export const RESERVED_NAMES: readonly string[] = Object.freeze(["未分类", "新建"]);
/** 二级标签、简称名字最长字数。 */
export const NAME_MAX_LENGTH = 20;
/** 删除归档时写入的 旧状态。 */
export const ARCHIVED_OLD_STATUS = "已删除/归档";
/** 新状态 → 旧状态列（5.0.4 口径的写回值；紧急另见 URGENT_OLD_STATUS）。 */
export const LEGACY_OLD_STATUS: Readonly<Record<string, string>> = Object.freeze({
  未开始: "未启动", 进行中: "正常开展中", 延期: "延期未开始", 完成: "完结", 取消: "停止",
});
export const URGENT_OLD_STATUS = "紧急进行中";
/** 磁盘「任务属性」值。 */
export const KIND_DISK: Readonly<Record<string, string>> = Object.freeze({ 未完事项: "未完事项", 临时追加: "临时追加事项" });
