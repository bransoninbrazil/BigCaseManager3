# BigCaseManager3 使用教程

适用版本：3.1.5。需要 Obsidian 1.8.7 或更新版本。插件界面是中文。

[English quick guide](#english-quick-guide)

## 一、安装

**从 Obsidian 里安装（推荐）**

1. 打开 Obsidian 的“设置 > 第三方插件”。如果还开着安全模式，先关闭它。
2. 点“浏览”，搜索 `BigCaseManager3`，点“安装”，再点“启用”。

**手动安装**

1. 到 [Releases](https://github.com/bransoninbrazil/BigCaseManager3/releases/latest) 下载 `main.js`、`manifest.json`、`styles.css`。
2. 在你的笔记库里新建文件夹 `.obsidian/plugins/bigcase-manager-three/`，把三个文件放进去。
3. 重新打开 Obsidian，在“第三方插件”里启用 BigCaseManager3。

## 二、第一次打开

1. 点侧边栏的 BigCaseManager3 图标，或在命令面板里运行“打开 BigCaseManager3”。
2. 如果顶部显示“本机还不是写入设备，只读”，点“设为写入设备”。

为什么要这一步：笔记库可能同步在几台设备上，两台同时写容易冲突，所以一次只让一台设备写入，其他设备可以看。想换到另一台设备上编辑，就在那台设备上点“设为写入设备”。

## 三、先弄懂几个词

| 名称 | 意思 | 例子 |
|---|---|---|
| 一级、二级 | 分类。一级有行程、个人、工作、课程、其他，二级自己建 | 工作 > 客户项目 |
| 大事项 | 一个项目或一件大事，放在某个分类下 | 新办公室装修 |
| 未完事项 | 大事项下面要做的一件件事，有负责人和日期 | 确认水电图纸 |
| 临时追加 | 不属于任何大事项的零散事情 | 给房东回电话 |
| 例行 | 按周期重复的事 | 每周一交周报 |
| 日常 | 挂在大事项下、需要跟踪完成百分比和进度说明的事 | 整理供应商资料 |

## 四、添加第一件事

1. 在“设置 > 人员”里添加负责人。
2. 在“设置 > 目录”里，给要用的一级分类点“＋新建二级…”，建好二级分类。
3. 打开“Excel 表格”，点“＋新建大事项”，填名称，选一级和二级。
4. 点“＋新建事项”，选刚才的大事项，填写事项内容、负责人和计划完成日期。

零散的小事不想挂大事项，把类型选成“临时追加”就行，但要填负责人。

## 五、每天怎么用

**未完事项**：所有没做完的事，按大事项分组，可以按负责人筛选。点圆点标记完成；右边的“更多”里可以标为急、延期或取消。

**当下清单**：按日期分成已逾期、今天、明天、后天几张卡片，还会列出今天的例行和日常。把未完事项拖到另一天，日期就改好了。例行做完点一下打卡，也可以“只跳过今天”。

**日历**：按周或按月看，不同一级分类用不同颜色。把事项拖到某天就能改日期。

**例行**：添加会重复的事，周期可以按天、周、月、年设置。

**日常**：记录完成百分比、当前状态和进度说明。

## 六、用 Excel 批量导入和导出

请在电脑上操作。

1. 打开“Excel 表格”，点“上传”，再点“下载 17 列模板”。
2. 按模板填好，保存成 `.xlsx`，文件不要超过 5MB。
3. 选择这个文件。插件会先显示预览，标出新增、跳过和有错误的行。
4. 有错误行时不能导入，改好文件再上传。没问题就点“确认导入”。

点“下载”可以把记录导出成 Excel 文件。

## 七、改错了怎么办

- **撤销**：在“最近修改”里可以撤销，只能撤销最近一次。
- **删除**：删掉的东西先进“回收站”，可以恢复。在回收站里选“彻底删除”后，就不能在插件里恢复了。
- **取消事项**：取消后不能撤销，操作前会问你一次。

## 常见问题

**数据存在哪里？**
存在你自己的笔记库里，主要在 `99-System/bigcase/` 文件夹。插件不联网，不需要账号。备份笔记库时会一起备份。请不要手动改里面的文件。

**提示“旧插件还在启用”怎么办？**
在“第三方插件”里停用旧版的 BigCaseManager，再点“设为写入设备”。两个版本同时写同一份记录会出错，所以插件会先停下来。

**提示“另一台设备正在写入，本机只读”？**
写入权在另一台设备上。确认那边不再编辑后，在这台点“设为写入设备”。

**提示“已记为待写入”？**
这台不是写入设备，修改先排队，等写入设备处理后生效。

**提示“数据检查有待修项”？**
打开“设置 > 数据检查”，点“检查数据”，按报告处理。检查本身不会改文件。

**手机上能用吗？**
插件没有限制只能在电脑上用。Excel 上传和下载请在电脑上操作。

**卸载后数据会丢吗？**
记录在笔记库的 `99-System/bigcase/` 里，停用或卸载插件不会删除它。

遇到问题请到 [Issues](https://github.com/bransoninbrazil/BigCaseManager3/issues) 留言，写上插件版本和提示文字，不要贴真实的项目资料。

## English quick guide

The interface is in Chinese. These are the labels you need first.

1. Install: in Obsidian, open **Settings > Community plugins > Browse**, search for `BigCaseManager3`, then install and enable it.
2. Open: run the command **打开 BigCaseManager3** or click its ribbon icon.
3. Allow editing: click **设为写入设备** ("Make this the write device"). Only one device can write at a time.
4. Add people under **设置 > 人员** (Settings > People) and categories under **设置 > 目录** (Settings > Catalog).
5. Open **Excel 表格** (Excel table). Click **＋新建大事项** to add a project, then **＋新建事项** to add a task.

| Label | Meaning |
|---|---|
| 未完事项 | Open items |
| 当下清单 | Now list: overdue, today, tomorrow, the day after |
| 日历 | Calendar |
| 例行 | Routines (recurring) |
| 日常 | Ongoing tasks with percent complete |
| 回收站 | Trash |
| 人员 | People |
| 设置 | Settings |
