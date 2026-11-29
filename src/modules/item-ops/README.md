# item-ops

层级见根目录 layers.json。对外唯一入口 `contract.ts`；内部实现尚未交付。

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
|---|---|---|---|---|
| contract.ts 中接口 | 见签名 | 见签名 | 见签名 | 读取/投影不得写；写入仅 repo |

许可证：内部专有。出处：BCM2 开发方案 §2–5；未搬旧业务实现。

## CHANGELOG
- 0.0.1：接口先行；失败测试和 DeepSeek 实现单随后提交。
- 0.0.1 a-001-04（A 自写，审合批准用自身用量）：`allocateNumber`（扫表 + trash.json records）、`createItemOps({repo,clock,ids,guard})`。
  内部 `impl/plan.ts` 分派 → `plan-items.ts`（item.*）/ `plan-cases.ts`（case.*、trash.restore、catalog.*）/ `plan-shared.ts`（草稿、校验、日志行）。
  校验失败（含 need_restore_status 完整对象）原样返回且零写入；case.create 同名复用返回 `changed: []`；`revision` 为表 seq，store 用自己的 revision 覆盖。
  常量（撤销可选状态、保留名、名长上限、旧状态写回值）只在 `item-ops/constants.ts`。
