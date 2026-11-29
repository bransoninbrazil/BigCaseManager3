# schema

层级见根目录 layers.json。对外唯一入口 `contract.ts`；内部实现尚未交付。

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
|---|---|---|---|---|
| contract.ts 中接口 | 见签名 | 见签名 | 见签名 | 读取/投影不得写；写入仅 repo |
| `parseTable(text, path)` | 主表 JSON 文本、路径 | `ParseResult<TableFile>` | `parse_failed` | 无 |
| `parseTrash(text)` | trash.json 文本 | `ParseResult<{schema,seq,entries}>` | `parse_failed` | 无 |
| `parseItem(raw)` | 单条 record | `ParseResult<Item \| Case>` | `parse_failed` | 无 |

许可证：内部专有。出处：BCM2 开发方案 §2–5；未搬旧业务实现。

## CHANGELOG
- 0.0.1：接口先行；失败测试和 DeepSeek 实现单随后提交。
