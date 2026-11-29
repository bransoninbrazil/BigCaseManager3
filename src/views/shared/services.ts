import { createContext, useContext } from "react";
import type { ReactElement } from "react";
import type { ErrorCode, Store, StoreWarning } from "../../modules/store/contract";
import type { TimezonePort } from "../../modules/timezone/contract";

/** 唯一定义：错误码 + 警告码（journal_failed），中文由 L4 codes-zh 注入。 */
export type ErrorTextCode = ErrorCode | StoreWarning["code"];

export interface Route {
  view: string;
  /** 0.0.4：跳转后要定位的条目（例行动作 id 等）；目标页不认识就忽略。 */
  focus?: string;
  /** 0.1.0：设置页子页签（general/folders/people/check）；目标页不认识就忽略。 */
  tab?: string;
}

export interface ViewDef {
  id: string;
  title: string;
  slot: "tab" | "side";
  order: number;
  render(): ReactElement;
}

export interface ViewServices {
  store: Store;
  clock: TimezonePort;
  tz: string;
  errorText(e: { code: ErrorTextCode }): string;
  go(route: Route): void;
  layer: HTMLElement | null;
  renderSettings?(el: HTMLElement): void;
  /** 0.0.5：当前路由（目标页读 focus 定位条目）。 */
  route?: Route;
}

export const ServicesContext = createContext<ViewServices | null>(null);

export function useServices(): ViewServices {
  const s = useContext(ServicesContext);
  if (!s) throw new Error("ServicesContext 未提供");
  return s;
}

export const READONLY_WRITE_TITLE = "正式数据当前不可写，请检查写入设备状态和数据检查结果";

export function writeControlProps(writable: boolean): { disabled: boolean; title?: string } {
  if (!writable) return { disabled: true, title: READONLY_WRITE_TITLE };
  return { disabled: false };
}
