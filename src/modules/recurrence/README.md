# recurrence

层级见根目录 layers.json。对外唯一入口 `contract.ts`。纯函数：例行周期规则 → 发生日（动作时区当地日）。本版不做例行页写入。

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
|---|---|---|---|---|
| `occurrenceDays` | 归一化规则、开始日、IANA 区、闭区间 | `YYYY-MM-DD[]` | 无 | 无 |
| `nextDay` | 同上 + fromDay、horizonYears（默认 5） | 日或 `null` | 无 | 无 |
| `ianaZone` | 五档偏好、设备时区 | IANA 名 | 无 | 无 |

许可证：内部专有。出处：BCM2 0.0.3 brief、PRD §3.7、data-api-003.md。未搬旧业务实现。
