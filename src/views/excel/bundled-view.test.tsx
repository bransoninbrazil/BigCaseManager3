// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, flush, show } from "../shared/dom-test";
import { createFakeClock, renderWithServices } from "../shared/testing";
import { createExcelStore, excelResult, excelRow } from "./excel-testing";
import { createExcelView, loadExcelView } from "./register";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(cleanup);

it("opens the bundled spreadsheet using the main view's services", async () => {
  await loadExcelView();
  const bag = createExcelStore({ writable: true, query: () => excelResult([excelRow({ recordId: "row-1" })]) });
  const view = createExcelView(undefined, loadExcelView);
  const host = show(renderWithServices(bag.store, createFakeClock(), view.render()));
  await flush();
  expect(host.querySelector('tr.bcm2-xl-row[data-record-id="row-1"]')).not.toBeNull();
});
