# day-marks

层级见根目录 layers.json。对外唯一入口 `contract.ts`。纯函数：在 `bigcase-day-marks/v1` 文档上追加/撤销今天的完成或跳过标记。不写盘、不进回收站。

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
|---|---|---|---|---|
| `appendMark` | 文档、标记 | 新文档 | 无 | 无（不改入参） |
| `removeMark` | 文档、键 | `{doc, mark}` | 无 | 无 |
| `findMark` | 文档、键 | 标记或 `null` | 无 | 无 |

许可证：内部专有。出处：BCM2 0.0.3 brief、PRD §3.5、features.md F47–F48、data-api-003.md。未搬旧业务实现。
