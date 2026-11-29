import { decidePluginLoad, resolveViewMountElement, showPaneError } from "./mount";
export type LoadDecision = { load: boolean; notice: string | null };
export type ShellOptions = {
  viewType: string;
  displayText: string;
  icon?: string;
  commandId?: string;
  commandName?: string;
  ribbonIcon?: string;
  ribbonLabel?: string;
  decideLoad?(vaultPath: string | null): LoadDecision;
  readVaultPath?(app: unknown): string | null;
  render(host: HTMLElement): { unmount(): void };
  viewClass?: string;
  hostClass?: string;
  errorTitle?: string;
  renderSettings?(ctx: { containerEl: HTMLElement; activate: () => Promise<void>; plugin: unknown }): void;
};
export type ShellApi = {
  Plugin: abstract new (...args: any[]) => any;
  ItemView: abstract new (leaf: any) => any;
  PluginSettingTab: abstract new (app: any, plugin: any) => any;
  Notice: new (message: string) => any;
  Setting?: new (el: HTMLElement) => any;
};
function defaultReadVaultPath(app: unknown): string | null {
  try {
    const adapter = (app as any)?.vault?.adapter;
    const base = adapter?.getBasePath?.();
    return typeof base === "string" ? base : null;
  } catch {
    return null;
  }
}
export function createShellPlugin(api: ShellApi, options: ShellOptions): unknown {
  const { Plugin, ItemView, PluginSettingTab, Notice } = api;
  const viewClass = options.viewClass ?? "ps-view";
  const hostClass = options.hostClass ?? "ps-host";
  const errorTitle = options.errorTitle ?? "界面没有画出来";
  const decide = options.decideLoad ?? decidePluginLoad;
  const readVaultPath = options.readVaultPath ?? defaultReadVaultPath;
  class ShellView extends ItemView {
    private mounted: { unmount(): void } | null = null;
    getViewType(): string {
      return options.viewType;
    }
    getDisplayText(): string {
      return options.displayText;
    }
    getIcon(): string {
      return options.icon ?? "file";
    }
    async onOpen(): Promise<void> {
      const mountEl = resolveViewMountElement(this.containerEl, this.contentEl);
      mountEl.replaceChildren();
      mountEl.classList.add(viewClass);
      const host = document.createElement("div");
      host.className = hostClass;
      mountEl.append(host);
      try {
        this.mounted = options.render(host);
      } catch (error) {
        this.mounted?.unmount();
        this.mounted = null;
        showPaneError(mountEl, error, { title: errorTitle, className: viewClass });
      }
    }
    async onClose(): Promise<void> {
      this.mounted?.unmount();
      this.mounted = null;
    }
  }
  class ShellSettingTab extends PluginSettingTab {
    display(): void {
      const { containerEl } = this as any;
      containerEl.empty();
      options.renderSettings?.({
        containerEl,
        activate: () => this.plugin.activateView(),
        plugin: this.plugin,
      });
    }
  }
  class ShellPlugin extends Plugin {
    async activateView(): Promise<void> {
      const workspace = (this.app as any).workspace;
      const leaves = workspace.getLeavesOfType(options.viewType);
      if (leaves.length > 0) {
        await workspace.revealLeaf(leaves[0]);
        return;
      }
      const leaf = workspace.getLeaf(true);
      await leaf.setViewState({ type: options.viewType, active: true });
    }
    async onload(): Promise<void> {
      const decision = decide(readVaultPath(this.app));
      if (!decision.load) {
        if (decision.notice) new Notice(decision.notice);
        return;
      }
      this.registerView(options.viewType, (leaf: any) => new ShellView(leaf));
      if (options.ribbonIcon) {
        this.addRibbonIcon(options.ribbonIcon, options.ribbonLabel ?? options.displayText, () => {
          void this.activateView();
        });
      }
      if (options.commandId) {
        this.addCommand({
          id: options.commandId,
          name: options.commandName ?? options.displayText,
          callback: () => {
            void this.activateView();
          },
        });
      }
      this.addSettingTab(new ShellSettingTab(this.app, this));
    }
  }
  return ShellPlugin;
}
