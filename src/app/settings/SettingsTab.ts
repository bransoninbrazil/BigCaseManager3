import type { Store, StoreError } from "../../modules/store/contract";
import type { SourceKind } from "../../modules/store/contract";
import { SOURCE_OPTIONS } from "../source-kinds";

export interface SettingsDeps {
  errorText(e: StoreError): string;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts?: { cls?: string; text?: string; type?: string; name?: string; value?: string },
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (opts?.cls) n.className = opts.cls;
  if (opts?.text) n.textContent = opts.text;
  if (opts?.type) (n as HTMLInputElement).type = opts.type;
  if (opts?.name) (n as HTMLInputElement).name = opts.name;
  if (opts?.value) (n as HTMLInputElement).value = opts.value;
  return n;
}

export function renderBcm2Settings(containerEl: HTMLElement, store: Store, deps: SettingsDeps): void {
  containerEl.replaceChildren();
  const root = el("div", { cls: "bcm2-settings" });
  containerEl.append(root);

  const makeRadio = (value: SourceKind, label: string): HTMLInputElement => {
    const l = el("label");
    const input = el("input", { type: "radio", name: "bcm2-source", value });
    l.append(input, document.createTextNode(label));
    root.append(l);
    return input;
  };

  const inputs = new Map<SourceKind, HTMLInputElement>();
  for (const o of SOURCE_OPTIONS) inputs.set(o.kind, makeRadio(o.kind, o.label));

  const msg = el("p", { cls: "bcm2-settings-msg" });
  root.append(msg);
  let target: SourceKind = "official-rw";

  const refresh = (): void => {
    for (const [k, input] of inputs) input.checked = target === k;
  };

  const showError = (e: StoreError): void => {
    msg.textContent = deps.errorText(e);
  };

  const onSelect = async (kind: SourceKind): Promise<void> => {
    target = kind;
    try {
      const res = await store.setSource(kind);
      if (!res.ok) showError(res.error);
    } catch (e) {
      msg.textContent = String(e);
    }
    refresh();
  };

  for (const [k, input] of inputs) input.addEventListener("change", () => void onSelect(k));
  refresh();
}
