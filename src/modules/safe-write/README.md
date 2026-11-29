# safe-write

层级见根目录 layers.json。对外唯一入口 `contract.ts`；内部实现尚未交付。

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
|---|---|---|---|---|
| contract.ts 中接口 | 见签名 | 见签名 | 见签名 | 读取/投影不得写；写入仅 repo |

许可证：内部专有。出处：BCM2 开发方案 §2–5；未搬旧业务实现。

## CHANGELOG
- 0.0.1：接口先行；失败测试和 DeepSeek 实现单随后提交。

## v2 桩（对齐 /workspace/dev-modules-staging/safe-write-v2，11-15 18:35 版）
| 函数/类型 | 入参 | 出参 | 错误 | 说明 |
|---|---|---|---|---|
| `createSafeWriteV2(files, {readSeq, manifestDir?, lockDir?, trashDir?})` | FilePort、readSeq、目录（可选） | `SafeWriteV2` | — | 正式实现已合入（6803273 + c79278a）；目录选项已支持 |
| `TransactionPort.batch` | entries、journal | `{warnings}` | 抛 `{code,message?}` | 日志失败不抛，给 journal_failed |
| `copyTreeExclusive` | src、dst、{rebuild, archiveTo} | 文件数 | `{code:"sandbox_exists"}` 等 | |
| `recoverBatches(files, dir, opts?)` | | `{recovered, skipped}` | `rollback_failed` | 正式实现；dir = `<沙盒>/_sw` |
| FilePort 可选 `append`、`isSymlink` | | | | |

## CHANGELOG（v2）
- 11-15：合入管理员正式实现（impl/，keepBackups 默认 5）；工厂去掉 null；见根目录 DECISIONS.md D1–D3。
- 11-15：合入 c79278a 增量（目录选项、bak/日志兜底路径修正、+3 测）；导出 `SafeWriteDirs`。
