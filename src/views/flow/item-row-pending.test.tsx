// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { cleanup, q, show } from "../shared/dom-test";
import { createFakeClock, itemRow } from "../shared/testing";
import { EMPTY_PENDING, MOBILE_PENDING_TAG, PendingProvider } from "../shared/pending-marks";
import { ItemRow } from "./blocks/ItemRow";

afterEach(cleanup);
const noop = (): void => {};
function mount(targets: string[]) {
  const clock = createFakeClock();
  const row = createElement(ItemRow, {
    row: itemRow({ recordId: "r1", work: "收资料" }), clock, tz: clock.deviceTimeZone(), saving: false, failed: false, leaving: false,
    writable: true, errorMessage: null, expanded: false, onToggle: noop, onRetry: noop, onEdit: noop,
  });
  return show(createElement(PendingProvider, { value: { ...EMPTY_PENDING, mobileTargets: new Set(targets) }, children: row }));
}

describe("未完事项行「待写入」（0.0.8 r2 手机排单）", () => {
  it("有手机待写入：行 data-pending=mobile，名字后小标「待写入」", () => {
    const h = mount(["r1"]);
    const art = q(h, 'article.bcm2-row[data-record-id="r1"]');
    expect(art.getAttribute("data-pending")).toBe("mobile");
    expect(q(art, '.bcm2-row-name .bcm2-pending-tag[data-source="mobile"]').textContent).toBe(MOBILE_PENDING_TAG);
  });
  it("没有：无属性、无小标", () => {
    const h = mount(["r9"]);
    const art = q(h, "article.bcm2-row");
    expect(art.getAttribute("data-pending")).toBeNull();
    expect(art.querySelector(".bcm2-pending-tag")).toBeNull();
  });
});
