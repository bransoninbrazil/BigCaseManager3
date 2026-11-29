import { createElement } from "react";
import type { ViewDef } from "../shared/services";
import { PeopleView } from "./PeopleView";

/** 0.0.7 人员页：顶栏最右的「人员」页签；设置页「人员」标签渲染同一个 PeopleView（不做两套）。 */
export const peopleView: ViewDef = {
  id: "people",
  title: "人员",
  slot: "tab",
  order: 95,
  render() {
    return createElement(PeopleView, {});
  },
};
