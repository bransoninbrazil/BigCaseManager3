# safe-write-v2

## 用途

通过注入的 `FilePort` 做真正的原子写：写 `path.tmp-seq` → 旧文件改名为 `path.bak-seq` → tmp 改名为正式路径 → 回读核对。任一步失败都回滚，禁止降级为直接覆盖正式文件（修正 v1 在 rename 失败后改用 `write` 覆盖的问题）。备份按 seq 保留 N 份，超出的只改名进 `_trash/`，不删。多文件 `commitBatch` 全成功或全回滚。操作日志一天一个 jsonl，每次追加一行。读取接口无写副作用。

## 接口表

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
| --- | --- | --- | --- | --- |
| `writeAtomic` | `files`, `path`, `data`, `{ seq?, keepBackups?=5, trashDir?="_trash" }?` | `{ seq, warnings }` | 同上；轮转失败不阻断，warnings 含 `backup_failed`；`keepBackups=0` 时仍先改名为 bak，回读成功后把该 bak 挪进 trashDir，目录不留 .bak | 写 path.tmp-seq；keepBackups>0 时可能 bak 并轮转进 trashDir |
| `commitBatch` | `files`, `ops`（`{path,data}` 或 `{path, remove:true}`）, 同上 opts 另加 `manifestDir?`/`lockDir?`（默认 `_sw`）及测试钩子 | `{ seq }` | `batch_failed`（cause 带原码）及同上 | 开写前原子写入 pending 清单 `.sw-batch-<seq>.json`，成功后改名为 `.done.json`；失败走内存回滚。若在清单改名前崩溃，留 pending，由 `recoverBatches` 整批回滚 |
| `createJournal` | `files`, `{ dir }` | `{ append, read }` | `journal_mismatch` 及 writeAtomic 错误码 | `append` 原子重写 `${dir}/${day}.jsonl` 多一行；`read` 无写 |
| `readText` / `listPaths` | 端口 + 路径/目录 | 文本 / 路径列表 | 透传端口错误 | 无写 |
| `readOnly` | `FilePort` | 只读 `FilePort` | `invalid`（写/改名/删除/mkdir） | 无写 |
| `isMissing` | `unknown` | `boolean` | 无 | 无 |
| `withLockFile` | `files`, `lockPath`, `fn` | `fn` 的返回值 | `invalid`（无 claimExclusive） | 经 claimExclusive 加锁 |
| `claimDirectoryLock` | `files`, `dir`, `{ staleMs?, now? }?` | `{ release }` | `invalid` | 在 `dir/.lock` 上声明独占 |
| `recoverBatches` | `files`, `dir`, `{ keepManifests?=5, trashDir? }?` | `{ recovered, skipped }` | `rollback_failed` | 扫描 pending 清单整批回滚，改名为 `.rolledback`；超额 `.done`/`.rolledback` 进 `_trash`，不删 |
| `createSafeWriteV2` | `files`, `{ readSeq }` | `{ version: 2, transaction }` | 见下（抛 `{ code }` 对象，不是 class SafeWriteError） | 无（工厂） |
| `transaction` | `lockKey`, `run(tx)` | `run` 的返回值 | `seq_conflict`（锁忙，不等待）、`safe_write_unavailable`、`io_failed` | `_sw/locks/<key>.lock` try-lock；结束释放进 `_trash` |
| `tx.batch` | `entries`（`path, expectSeq, text`）、`journal: { path, line }` | `{ warnings }` | 预检失败 `seq_conflict` 且不写；提交失败 `io_failed`；数据已落盘后日志追加失败不抛错，warnings 含 `journal_failed` | 预检通过后 `commitBatch`，再追加 journal 一行 |
| `tx.copyTreeExclusive` | `source`, `target`, `{ rebuild, archiveTo }` | 复制文件数 | `sandbox_exists`（目标已在且 !rebuild）、`io_failed` | 不改源、不跟随 symlink；rebuild 先把旧目标搬到 archiveTo，失败则保留旧数据 |
| `ErrorCode` | 联合类型 | 见上 | — | — |
| `SafeWriteError` | `code`, `message`, `cause?` | 异常 | `code` 字段 | — |

`FilePort` 与 v1 兼容，并增加可选 `append?(path, text)`。测试用内存实现见 `fixtures.ts`，不从 `contract.ts` 导出。`rename` 在目标已存在时必须失败（与 Obsidian 一致）。

## 依赖

零运行时依赖。测试使用 vitest。

## 出处

以 `/workspace/dev-modules/safe-write`（BigCaseManage 5.0.4 / 6ad49fb 抽出）为基础的 v2。对照 BigCaseManager2 0.0.1 方案与 data-flow 问题 R7（日志堆积）、R8（rename 降级覆盖）、R9（删除非原子）。


## 崩溃恢复

`commitBatch` 在写数据前，先把清单原子写入 `<manifestDir 或 lockDir 或 _sw>/.sw-batch-<seq>.json`。清单预先记录每项的原路径、是否有原文件，以及写入用的临时路径和备份路径，或移除用的回收站路径。整批写入和回读成功后，清单改名为 `.sw-batch-<seq>.done.json`。配置 `keepBackups=0` 时，完成此改名后才会清理数据文件的备份。

若进程在提交中途或「全部提交后、清单尚未改名为 done」时崩溃，磁盘上会留下 pending 清单。`recoverBatches(files, dir)` 扫描这些 pending 清单，按整批回滚：已提交的新文件改名进 `_trash`，bak 改回原名，残留 tmp 进 `_trash`，然后把清单改名为 `.rolledback.json`。对已 `.rolledback` / 无 pending 的批次再次调用是幂等的。最近 N 份（默认 5）`.done`/`.rolledback` 保留，多余的改名进 `_trash`，永不直接删除。

测试可用 `onAfterItem` / `onBeforeManifestDone` 在对应点抛错；此时跳过内存回滚与 done 改名，以便模拟崩溃现场。

## createSafeWriteV2（对照 A 的桩）

类型抄到 `impl/v2-contract.ts`，不 import `/workspace/bcm2-src`。工厂签名是 `createSafeWriteV2(files, { readSeq })`：`readSeq(path, text) => number | null` 由调用方注入。本模块返回实现实例（桩仓库里的同名函数仍返回 null，那是调用方仓库的事）。

seq 口径：文件不存在时当前 seq 为 `null`（不调用 `readSeq`）；`expectSeq === null` 表示必须是新文件，已存在则 `seq_conflict`。测试默认 `readSeq`：普通 JSON 取顶层 `"seq"`，`.jsonl` 取最后一行的 `seq`。

`transaction` 用「写临时文件再 rename 到锁路径」做非等待 try-lock，不用会排队的 `claimExclusive`。适配层抛普通对象 `{ code, message? }`，避免与本模块已有的 `class SafeWriteError` 同名冲突。`sandbox_exists` 已补进 v2-contract 错误联合（A 侧桩需同步）。FilePort 没有 lstat/isSymlink 时，copyTree 把 list 到的路径当普通文件，无法识别或拒绝跟随 symlink。

## 许可证

内部专有

## 接入示例

```ts
import { commitBatch, createJournal, writeAtomic } from "./contract";
import { FIXED_DATE, memoryFiles } from "./fixtures";

const files = memoryFiles({ "items.json": "{}", "trash.json": "[]" });
await writeAtomic(files, "items.json", "{}" );

await commitBatch(files, [
  { path: "trash.json", data: '[{"id":"1"}]' },
  { path: "items.json", data: "{}" },
]);

const journal = createJournal(files, { dir: "actions" });
await journal.append(FIXED_DATE, { op: "update" });
```

## 目录选项（0.0.1 沙盒期）
`createSafeWriteV2(files, { readSeq, manifestDir?, lockDir?, trashDir? })` 与 `recoverBatches(files, dir, { manifestDir?, lockDir?, trashDir? })` 同形。不传时默认 `_sw`、`_sw/locks`、`_trash`。沙盒期传 `<沙盒>/_sw`、`<沙盒>/_sw/locks`、`<沙盒>/_trash`，所有清单、锁、备份挪移都留在沙盒内（有测试断言）。`recoverBatches` 的 `manifestDir` 优先于位置参数 `dir`。`createJournal` 也接受 `trashDir`。

## 测试替身 memorySafeWriteV2
`memorySafeWriteV2(files, { readSeq?, faults?, manifestDir?, lockDir?, trashDir? })` 直接用真实 `createSafeWriteV2` 跑在内存 FilePort 上，写入顺序和整批回滚与线上一致，不再是一套简化逻辑。故障注入：`journal`（日志失败只出警告）、`batch` / `copy`（一开始就抛 `{code}`，兼容旧用法）、`fail: { path, step }`（step 可取 tmp / backup / rename / readback；path 以 `/` 结尾时按前缀匹配），用于验证「回收站写入失败时主表不变」。
