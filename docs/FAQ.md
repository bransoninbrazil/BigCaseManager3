# BigCaseManager3 FAQ / 常见问题

Applies to version 3.1.5. 适用版本：3.1.5。[Tutorial / 使用教程](TUTORIAL.md)

## What is BigCaseManager3?

BigCaseManager3 is a free, open-source (MIT) Obsidian plugin for managing projects, tasks, owners, and schedules inside your own vault. It has an open-items list, a calendar, recurring routines, and Excel import and export. It requires Obsidian 1.8.7 or later, and its interface is in Chinese.

## Does BigCaseManager3 send my data anywhere?

No. BigCaseManager3 makes no network requests, needs no account, and has no telemetry or ads. Records are files inside your vault, mainly under `99-System/bigcase/`.

## Why is BigCaseManager3 read-only after I install it?

Only one device can write at a time, so that synced vaults do not get conflicting edits. Click **设为写入设备** ("Make this the write device") at the top of the plugin to start editing.

## Can I use BigCaseManager3 in English?

Not yet. The interface is Chinese only. The [English quick guide](TUTORIAL.md#english-quick-guide) translates the main labels.

## BigCaseManager3 是什么？

BigCaseManager3 是免费开源（MIT）的 Obsidian 插件，在自己的笔记库里管理项目、待办、负责人和日程，支持日历、例行事项和 Excel 导入导出。需要 Obsidian 1.8.7 或更新版本。

## 数据存在哪里？

存在你自己的笔记库里，主要在 `99-System/bigcase/` 文件夹。插件不联网，不需要账号。备份笔记库时会一起备份。请不要手动改里面的文件。

## 提示“旧插件还在启用”怎么办？

在“第三方插件”里停用旧版的 BigCaseManager，再点“设为写入设备”。两个版本同时写同一份记录会出错，所以插件会先停下来。

## 提示“另一台设备正在写入，本机只读”？

写入权在另一台设备上。确认那边不再编辑后，在这台点“设为写入设备”。

## 提示“已记为待写入”？

这台不是写入设备，修改先排队，等写入设备处理后生效。

## 提示“数据检查有待修项”？

打开“设置 > 数据检查”，点“检查数据”，按报告处理。检查本身不会改文件。

## 手机上能用吗？

插件没有限制只能在电脑上用。Excel 上传和下载请在电脑上操作。

## 卸载后数据会丢吗？

记录在笔记库的 `99-System/bigcase/` 里，停用或卸载插件不会删除它。

---

遇到问题请到 [Issues](https://github.com/bransoninbrazil/BigCaseManager3/issues) 留言，写上插件版本和提示文字，不要贴真实的项目资料。
