import type { ErrorCode, StoreError } from "../../modules/store/contract";
import type { ErrorTextCode } from "../../views/shared/services";

const TEXT: Record<ErrorCode, string> = {
  read_only_source: "当前数据未开放写入；请检查正式数据状态和写入设备锁",
  sandbox_missing: "沙盒不存在，请先创建沙盒",
  sandbox_exists: "沙盒已存在",
  not_writer: "当前设备不是写入方",
  lease_conflict: "写入租约冲突，请稍后重试",
  old_plugin_active: "旧插件还在启用，请先在 Obsidian「第三方插件」里停用它，再设为写入设备",
  seq_conflict: "数据刚被改过，请刷新再做",
  validation_failed: "数据校验未通过",
  case_required: "请选择所属事项",
  owner_required: "请填写负责人",
  due_required: "请填写截止日期",
  invalid_secondary: "二级分类无效",
  invalid_primary: "一级分类无效",
  name_taken: "名称已被占用",
  not_found: "未找到对应数据",
  need_restore_status: "请选择恢复后的状态",
  io_failed: "读写失败",
  parse_failed: "解析失败",
  safe_write_unavailable: "安全写入不可用",
  follow_case: "已跟随事项",
  unsupported_op: "不支持的操作",
  unchanged: "没有变化",
  in_use: "还有未完成的事项，不能删除",
  overdue_drop: "不能拖进「已逾期」，只能改到今天、明天或后天",
  routine_regroup: "例行不能靠拖动改分组",
  invalid_abbr: "简称不能包含连接符",
  invalid_time: "时间格式不正确",
  case_labels_locked: "请到大事项修改",
  xlsx_too_large: "文件超过 5MB，请拆分后再上传",
  xlsx_invalid: "不是有效的 Excel 文件，或表头不完整",
  import_has_errors: "预览里还有错误行，请改文件后再上传",
  people_missing: "找不到该人员记录",
  not_a_person: "这不是人名，不能当作负责人或做成人员",
  xlsx_unavailable: "表格功能尚未加载，请稍后重试",
  ops_unavailable: "后台模块尚未加载，请稍后重试",
  needs_repair: "数据检查有待修项，已强制只读，请先在设置页修复",
  undo_unavailable: "没有可撤销的写入，或不是最近一次修改",
};

const EXTRA: Record<Exclude<ErrorTextCode, ErrorCode>, string> = {
  journal_failed: "已保存，日志未记上",
};

export function errorText(e: { code: ErrorTextCode }): string {
  if (e.code === "journal_failed") return EXTRA.journal_failed;
  return TEXT[e.code];
}

export function errorKind(code: ErrorCode): "error" | "notice" | "silent" {
  if (code === "follow_case") return "notice";
  if (code === "unchanged") return "silent";
  return "error";
}

export type { StoreError, ErrorTextCode };
