# catalog-store

层级见根目录 layers.json。对外唯一入口 `contract.ts`；内部实现尚未交付。

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
|---|---|---|---|---|
| contract.ts 中接口 | 见签名 | 见签名 | 见签名 | 读取/投影不得写；写入仅 repo |
| `createCatalogStore(categoriesText, catalogText?)` | categories.json 文本、catalog.json 文本 | `CatalogStore` | 不抛错 | 只读，不写文件 |

许可证：内部专有。出处：BCM2 开发方案 §2–5；未搬旧业务实现。

## CHANGELOG
- 0.0.1：接口先行；失败测试和 DeepSeek 实现单随后提交。

## 一级颜色键（0.0.1 追加，只读，不写文件）
| 函数/常量 | 入参 | 出参 | 说明 |
|---|---|---|---|
| `assignColorKeys(primariesInOrder)` | categories.json `primaries` 的键顺序 | `{一级: 键}` | 旧 5 个一级沿用旧键；其他按下标 i 取 `COLOR_PALETTE[i % 8]` |
| `colorKeyOf(keys, primary, secondary)` | | 键 | 工作›重点 → `sl`；未知一级 → `""` |
| `LEGACY_COLOR_KEYS` / `PRIORITY_COLOR_KEY` / `COLOR_PALETTE` | | | `c1`–`c8` 的色值由设计师在 tokens.css 定 |

旧插件 5.0.4 色值（只读参考，给设计师对 tokens）：trip #A2845E、personal #0A84FF、work #FF3B30、course #34C759、gm #FFCC00、sl #AF52DE。
categories.json 目前没有颜色字段，所以不从文件读色。
