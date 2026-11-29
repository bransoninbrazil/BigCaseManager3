# timezone

层级见根目录 layers.json。对外唯一入口 `contract.ts`；内部实现尚未交付。

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
|---|---|---|---|---|
| contract.ts 中接口 | 见签名 | 见签名 | 见签名 | 读取/投影不得写；写入仅 repo |

许可证：内部专有。出处：BCM2 开发方案 §2–5；未搬旧业务实现。

## CHANGELOG
- 0.0.1：接口先行；失败测试和 DeepSeek 实现单随后提交。

## zoneLabel（0.0.1 追加）
| 函数 | 入参 | 出参 |
|---|---|---|
| `zoneLabel(tz)` | IANA 名 | 巴西/墨西哥/中国/越南全部 IANA 区（含旧别名，见 `ZONE_COUNTRY`）→ 国名；其他 → IANA 名原样 |
