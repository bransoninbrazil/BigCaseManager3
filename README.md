# BigCaseManager3

[English](#english) | [中文](#中文)

## English

BigCaseManager3 is an Obsidian plugin for managing projects, tasks, owners, and schedules inside your vault. It offers an open-items list, a "Today" view, a calendar, routine and daily-task pages, a people page, and Excel import/export. Records are stored as table files inside your own vault.

Current version: 3.1.5 (2026-11-29). Free, MIT license. Requires Obsidian 1.8.7 or later.

> The plugin's user interface is currently in Chinese.

### Features

- Track projects, tasks, owners, and due dates; filter open items by owner.
- Follow up on deadlines in a calendar and a "Today" view.
- Routine and daily-task pages.
- Import and export your own records as Excel (`.xlsx`) files. Excel actions are always started by you.
- Undo the most recent change.

### Install

In Obsidian (1.8.7 or later), open **Settings > Community plugins > Browse**, search for `BigCaseManager3`, install it, and enable it. To install by hand, download `main.js`, `manifest.json`, and `styles.css` from [Releases](https://github.com/bransoninbrazil/BigCaseManager3/releases/latest) into `<your vault>/.obsidian/plugins/bigcase-manager-three/`.

### Getting started

1. Run the command **打开 BigCaseManager3** ("Open BigCaseManager3", command palette) or click the ribbon icon.
2. Follow the on-screen prompt to make the current device the write device before editing records.
3. Add your own records.

The [tutorial](docs/TUTORIAL.md) covers everyday use in Chinese, with a [short English guide](docs/TUTORIAL.md#english-quick-guide).

### Documentation

| File | For |
|---|---|
| [Tutorial](docs/TUTORIAL.md) | First-time users |
| [FAQ](docs/FAQ.md) | Common questions, in English and Chinese |
| [Changelog](CHANGELOG.md) | What changed in each version |
| [llms.txt](llms.txt) | AI assistants: a short fact sheet |
| [llms-full.txt](llms-full.txt) | AI assistants: all documentation in one file |

### Data, network, and permissions

- Everything runs locally. The plugin makes **no network requests**, needs **no account or login**, has **no telemetry**, and shows no ads.
- Records are read from and written to files inside the current vault (under `99-System/bigcase/`, plus helper folders next to it for safe-write logs and undo snapshots). The plugin does not access files outside the vault.
- Small UI preferences are kept in Obsidian's local storage; device settings are kept in the plugin's `data.json`.
- To avoid two builds writing the same records, the plugin reads the vault's `.obsidian/community-plugins.json` and, if present, the settings of an older internal build of this plugin (id `bigcase-manager-3`), and refuses to write while both are enabled.
- The plugin is not desktop-only, but the first-run vault-path check uses a desktop-only API when it is available.

### Build from source

Requirements: Node.js 20+ and [pnpm](https://pnpm.io) (the project pins `pnpm@11.25.0` in `package.json`; with Corepack enabled it is picked up automatically).

```sh
pnpm install --frozen-lockfile
pnpm run build        # writes dist/main.js, dist/styles.css, dist/manifest.json
pnpm test             # unit and compatibility tests (all use fake data)
pnpm run check        # typecheck + layer-boundary check + tests
```

To try it, copy `dist/main.js`, `dist/styles.css`, and `dist/manifest.json` into `<your vault>/.obsidian/plugins/bigcase-manager-three/`, then enable the plugin.

Released builds contain `main.js` produced by `esbuild` (minified) from this source. The bundled third-party libraries are React, React DOM, and Scheduler (MIT); their notices are included at the end of `main.js`.

### License

MIT. See [LICENSE](LICENSE).

## 中文

BigCaseManager3 是一个 Obsidian 插件，用来在笔记库里管理项目、待办、日程和负责人。提供未完事项、「今天」、日历、例行、日常和人员等页面，并支持 Excel 导入导出。记录以表格文件的形式保存在你自己的笔记库中。

当前版本：3.1.5（2026-11-29）。免费，MIT 许可。需要 Obsidian 1.8.7 或更新版本。

> 插件界面目前为中文。

### 功能

- 管理项目、待办、负责人和截止日期，可按负责人筛选未完事项。
- 在日历和「今天」页面跟进截止日期。
- 例行事项与日常事项页面。
- 导入、导出自己的记录（Excel `.xlsx`），导入导出均由你主动发起。
- 可撤销最近一次修改。

### 安装

在 Obsidian（1.8.7 或更新版本）里打开“设置 > 第三方插件 > 浏览”，搜索 `BigCaseManager3`，安装并启用。也可以到 [Releases](https://github.com/bransoninbrazil/BigCaseManager3/releases/latest) 下载 `main.js`、`manifest.json`、`styles.css`，放进 `<你的笔记库>/.obsidian/plugins/bigcase-manager-three/`。

### 开始使用

1. 启用插件后，在命令面板选择「打开 BigCaseManager3」，或点击侧边栏图标。
2. 按页面提示，先把当前设备设为写入设备，再编辑记录。
3. 添加自己的记录。

### 说明文件

| 文件 | 给谁看 |
|---|---|
| [使用教程](docs/TUTORIAL.md) | 第一次使用的人，一步一步讲 |
| [常见问题](docs/FAQ.md) | 遇到提示看不懂，或想先了解数据和设备的人 |
| [更新记录](CHANGELOG.md) | 想知道每个版本改了什么的人 |
| [llms.txt](llms.txt) | AI 助手，集中列出准确信息 |
| [llms-full.txt](llms-full.txt) | AI 助手，全部说明合成一个文件 |

### 数据、网络与权限

- 全部在本地运行：**不联网**、**无需账号登录**、**无遥测**、无广告。
- 记录读写于当前笔记库内的文件（`99-System/bigcase/`，以及与之并列的安全写入日志、撤销快照目录），不访问笔记库以外的文件。
- 界面偏好保存在 Obsidian 本地存储，设备设置保存在插件自己的 `data.json`。
- 为避免两个版本同时写同一份记录，插件会读取库内 `.obsidian/community-plugins.json`，以及（若存在）本插件早期内部版本（id 为 `bigcase-manager-3`）的设置；两个版本同时启用时拒绝写入。

### 从源码构建

需要 Node.js 20+ 和 [pnpm](https://pnpm.io)（`package.json` 固定了 `pnpm@11.25.0`，启用 Corepack 后会自动使用）。

```sh
pnpm install --frozen-lockfile
pnpm run build        # 生成 dist/main.js、dist/styles.css、dist/manifest.json
pnpm test             # 单元与兼容性测试（均使用虚构数据）
pnpm run check        # 类型检查 + 分层检查 + 测试
```

试用时，把 `dist/` 下三个文件复制到 `<你的笔记库>/.obsidian/plugins/bigcase-manager-three/` 后启用即可。

发布的 `main.js` 由 `esbuild` 从本仓库源码压缩打包而成。内置的第三方库为 React、React DOM、Scheduler（MIT），其许可声明附在 `main.js` 末尾。

### 许可

MIT，见 [LICENSE](LICENSE)。
