import { createElement } from "react";
import type { ViewDef } from "../shared/services";
import { TrashView } from "./TrashView";

export const trashView: ViewDef = {
  id: "trash",
  title: "回收站",
  slot: "tab",
  order: 90,
  render() {
    return createElement(TrashView);
  },
};
