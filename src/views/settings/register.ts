import { createElement } from "react";
import type { ViewDef } from "../shared/services";
import { SettingsView } from "./SettingsView";

export const settingsView: ViewDef = {
  id: "settings",
  title: "设置",
  slot: "side",
  order: 100,
  render() {
    return createElement(SettingsView);
  },
};
