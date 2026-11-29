# store（L2）— 页面唯一数据接口 `store/contract.ts`

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用（FileKey） |
|---|---|---|---|---|
| `createStore(deps)` | StoreDeps（FilePort、vaultName、deviceId、clock、mine） | `Promise<Store>` | 读失败记在 `source().reason` | 只读：全部 FILES |
| `query(spec)` | FlowSpec / TrashSpec / OptionsSpec | 同一次返回 `rows + groups + counts + options + revision` | 不抛错；未知筛选返回空 | 无（内存投影，不读文件） |
| `apply(op)` | 封闭 Op 联合，均带 `expectRevision` | `ApplyResult`：`{ok:true, revision, changed, created?, trashId?, restored?, notices?}` 或 `{ok:false, error}` | 见 ErrorCode | 写：pending/trash/dayMarks/categories/catalog + actions，同一批 |
| `item.uncomplete` | `restoreTo?` | 无原状态时 `need_restore_status` + `choices:["未开始","进行中","延期"]` | need_restore_status | pending、dayMarks、actions |
| `source()` | — | `{kind, root, writable, reason?, sandboxExists}` | — | 无 |
| `setSource(kind)` | readonly / sandbox | `Result<{revision}>` | sandbox_missing | 只读重载 |
| `createSandbox({rebuild?})` | 默认不覆盖 | `{ok, root, copied, archivedRoot?}` | sandbox_exists、io_failed、safe_write_unavailable | 只新增 sandbox/；rebuild 时旧沙盒挪 `_trash/`，不删 |
| `reload()` | — | `Result<{revision}>` | parse_failed/io_failed | 只读 |
| `subscribe(fn)` | listener | 取消函数 | — | 事件 `{revision, seq, changed, reason}` |
| v2 追加 | `StoreDeps.safeWrite?`、`StoreDeps.recover?`；testing `wrapSafeWrite?`、`recover?` | `ApplyResult.ok` 加可选 `warnings: [{code:"journal_failed"}]` | 所有方法不 reject；v2 抛 `{code}` 转码，未知 → io_failed | 沙盒源启动/切换前 `recoverBatches(files, "_sw")`；正式源不调 |
| 颜色键（追加） | — | `ItemRow.colorKey`、`FlowGroup.colorKey`、`Options.primaryColors`、`Options.priorityColorKey` | — | 无（不写文件） |
| `store/testing.createMemoryStore(files, opts)` | 内存 BC/ | `{store, files}`（真实实现，不是 mock） | — | 内存 |

## 和 B 需求单（/workspace/bcm2/b/data-001-needs.md）的差异
- `counts.visible` 新增：= rows.length = groups 内行合计；机器人行**已经排除**，`botsHidden` 只作提示，界面不要再减。
- StoreError **不带 message**：中文只在 L4 `codes-zh.ts`。`need_restore_status` 带 `choices`。
- ErrorCode 另加：`sandbox_exists`、`lease_conflict`、`safe_write_unavailable`、`follow_case`（notice）、`unsupported_op`、`unchanged`。
- 时间：只存/返回 +08:00 ISO 原值，不给显示串；界面用 `timezone/contract.ts` 的 `formatLocal/fromLocal/deviceTimeZone`（GBot 11-15 定）。
- 追加（需求单 §6）：颜色键见上；时区标签用 `timezone/contract.ts` 的 `zoneLabel(tz)`（返回「巴西」等国名，其他返回 IANA 名，界面拼「巴西时间（…）」）。
- 0.0.1 不含 move/purge/skipToday/people.*（0.0.2+ 再加）。

## CHANGELOG
- 0.0.1+：追加 colorKey / primaryColors / priorityColorKey（只加不改）。
- 0.0.1：契约定稿；实现待 DeepSeek 单 a-001-06。
- 0.0.1 a-001-04 接线（A）：apply = 守卫 → expectRevision → createItemOps.apply（各文件 expectSeq = 本 store 快照 seq）→ 成功后 revision+1、重建、emit apply；item-ops 失败结果（含 need_restore_status 完整对象）原样透传。
