import { createElement } from "react";
import { Plugin, ItemView, PluginSettingTab, Notice } from "obsidian";
import { createShellPlugin, mountReact, showPaneError } from "../vendor/plugin-shell";
import { AppShell } from "./AppShell";
import { createAppDeps } from "./deps";
import type { Bcm2Settings } from "./deps";
import { renderBcm2Settings } from "./settings/SettingsTab";
import { errorText } from "./errors/codes-zh";
import type { Store } from "../modules/store/contract";
import type { TimezonePort } from "../modules/timezone/contract";
import { createRegistry } from "./registry";
import { flowView } from "../views/flow/register";
import { createTodayView } from "../views/today/register";
import { createCalendarView } from "../views/calendar/register";
import { viewPrefsCalendarStorage } from "../views/calendar/calendar-prefs";
import { createRoutineView } from "../views/routine/register";
import { createDailyView } from "../views/daily/register";
import { createExcelView, loadExcelView, type ExcelViewComponent } from "../views/excel/register";
import { peopleView } from "../views/people/register";
import { readVaultPath } from "./read-vault-path";
import { LegacyEditionActive, loadEditionSettings } from "./edition-settings";

function fillHost(host: HTMLElement): void {
  host.style.height = "100%";
  host.style.minHeight = "0";
  host.style.overflow = "hidden";
  host.style.display = "flex";
  host.style.flexDirection = "column";
}

type PluginHost = {
  app: ConstructorParameters<typeof Plugin> extends never ? unknown : InstanceType<typeof Plugin>["app"];
  store?: Store;
  clock?: TimezonePort;
  bcm2Settings: Bcm2Settings;
  initError?: unknown;
  loadExcelChunk: () => Promise<ExcelViewComponent>;
  loadData(): Promise<unknown>;
  saveData(data: unknown): Promise<void>;
};

/** plugin-shell 的 render 拿不到 this；onload 里写入。 */
let current: PluginHost | null = null;

const Base = createShellPlugin(
  { Plugin, ItemView, PluginSettingTab, Notice },
  {
    viewType: "bigcase-manager-three-main",
    displayText: "BigCaseManager3",
    icon: "list-checks",
    commandId: "open-bigcase-manager-3",
    commandName: "打开 BigCaseManager3",
    ribbonIcon: "list-checks",
    ribbonLabel: "打开 BigCaseManager3",
    errorTitle: "BigCaseManager3 加载失败",
    readVaultPath,
    render(host: HTMLElement) {
      fillHost(host);
      const plugin = current;
      if (!plugin?.store || !plugin.clock) {
        showPaneError(host, plugin?.initError ?? new Error("插件未初始化"), {
          title: "BigCaseManager3 加载失败",
          className: "bcm2-error-panel",
        });
        return { unmount(): void {} };
      }
      const prefs = {
        load: (key: string): unknown => plugin.app.loadLocalStorage(key),
        save: (key: string, data: string): void => {
          plugin.app.saveLocalStorage(key, data);
        },
      };
      const registry = createRegistry();
      registry.registerView(flowView);
      registry.registerView(createTodayView(prefs));
      // 0.0.4：日历偏好记在 bcm2:prefs 的 calendar 字段
      registry.registerView(createCalendarView(viewPrefsCalendarStorage(prefs)));
      // 0.0.5：例行页，一级筛选记在 bcm2:prefs 的 routine 字段
      registry.registerView(createRoutineView(prefs));
      // 0.0.5：日常页，一级与完成状态筛选记在 bcm2:prefs 的 daily 字段
      registry.registerView(createDailyView(prefs));
      // 0.0.6：Excel 表格（侧挂，不占页签），谁/状态/搜索/排序/列筛选记在 bcm2:prefs 的 excel 字段
      // Excel loads on first use from the installed main bundle.
      registry.registerView(createExcelView(prefs, plugin.loadExcelChunk));
      // 0.0.7：人员页（顶栏最右页签；设置页「人员」标签同一组件）
      registry.registerView(peopleView);
      return mountReact(
        host,
        createElement(AppShell, {
          store: plugin.store,
          clock: plugin.clock,
          registry,
          prefs,
        }),
      );
    },
    renderSettings(ctx: { containerEl: HTMLElement; activate: () => Promise<void>; plugin: unknown }) {
      const plugin = (ctx.plugin as PluginHost | undefined) ?? current;
      const { containerEl } = ctx;
      if (!plugin?.store) {
        const p = document.createElement("p");
        p.textContent = errorText({ code: "io_failed" });
        containerEl.replaceChildren(p);
        return;
      }
      renderBcm2Settings(containerEl, plugin.store, { errorText });
    },
  },
) as typeof Plugin;

class Bcm2Plugin extends Base {
  store?: Store;
  clock?: TimezonePort;
  bcm2Settings: Bcm2Settings = {};
  initError?: unknown;
  loadExcelChunk = loadExcelView;

  override async onload(): Promise<void> {
    current = this as unknown as PluginHost;
    try {
      const existing = await this.loadData() as Bcm2Settings | null;
      const loaded = await loadEditionSettings(existing, this.app.vault);
      this.bcm2Settings = loaded;
      const deps = await createAppDeps({ app: this.app, settings: loaded });
      this.store = deps.store;
      this.clock = deps.clock;
      // 0.0.8：外部改动监听与 60 秒调度（只读刷新；后台写只在沙盒 + 写入设备，数据层把关）
      this.store.startBackground();
      this.bcm2Settings = deps.settings;
      if (!existing?.deviceId) await this.saveData(this.bcm2Settings);
    } catch (e) {
      this.initError = e;
      if (e instanceof LegacyEditionActive) {
        new Notice(e.message);
        return;
      }
    }
    await super.onload();
  }

  override onunload(): void {
    this.store?.stopBackground();
    super.onunload();
  }
}

export default Bcm2Plugin;
export type { Bcm2Settings };
