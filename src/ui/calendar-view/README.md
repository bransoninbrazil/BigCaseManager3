# calendar-view（L0）

## 用途

BCM2 0.0.4 日历网格：月/周网格（周日为第一列）、格子拉长（同一时间只一格，约 14 条起格内滚动）、显示比例档位（Max / 80%）。纯组件，只依赖 react；不碰 store、repo、FilePort，不读系统时钟（「今天」由调用方传入）。照 bcm2-kit 模板建（contract / impl / fixtures / test / README）。

## 接口表

| 函数/类型 | 入参 | 出参 | 错误码 | 副作用 |
| --- | --- | --- | --- | --- |
| `CalendarMode` / `CalendarScale` / `CalendarDay` | — | 类型 | 无 | 无 |
| `CALENDAR_FOLD_AT`(3) / `CALENDAR_SCROLL_AT`(14) / `WEEKDAY_LABELS` | — | 常量 | 无 | 无 |
| `addDays(day, n)` | YYYY-MM-DD, 整数 | YYYY-MM-DD | 无 | 无 |
| `weekdayOf(day)` | YYYY-MM-DD | 0=周日…6 | 无 | 无 |
| `monthWeeks(year, month, today)` | 年, 1–12, 今天 | 周×7 格，排到含月末那周（4–6 行） | 无 | 无 |
| `weekOf(anchor, today)` | 任一天, 今天 | 该周 7 格 | 无 | 无 |
| `visibleRange(mode, anchor)` | | `{from,to}` | 无 | 无 |
| `shiftAnchor(mode, anchor, dir)` | | 月 → 上/下月 1 号；周 → ±7 天 | 无 | 无 |
| `rangeTitle(mode, anchor)` | | 「2026年11月」/「2026年11月15日 – 11月21日」 | 无 | 无 |
| `CalendarGrid(props)` | 见 `CalendarGridProps` | React 元素 | 无 | 只回调 onExpand / onSelect / onDropData |

单击格子只拉长（条数 > 3 才拉长；点别的格收起原格），从不切换选中日；双击格子 = onSelect。DOM class 见 `/workspace/bcm2/b-004/dom-004.md`。

## 依赖

react（peer）；测试依赖 vitest + jsdom。

## 出处

BigCaseManager2 0.0.4（程序员B），取代旧插件 CaseApp.tsx:861+ / monthCells332 / ui-332 比例档。

## 许可证

内部专有。
