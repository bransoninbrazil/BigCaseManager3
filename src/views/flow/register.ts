import { createElement } from "react";
import type { ViewDef } from "../shared/services";
import { FlowView } from "./FlowView";

export const flowView: ViewDef = {
  id: "flow",
  title: "未完事项",
  slot: "tab",
  order: 10,
  render() {
    return createElement(FlowView);
  },
};
