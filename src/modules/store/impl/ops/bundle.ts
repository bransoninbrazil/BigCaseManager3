/** dist/ops.js 入口：item-ops / 排单 / 迁移 / 后台一轮 / 待写入。 */
import type { OpsApi } from "../ops-api";
import { applyItemOp } from "./apply-item";
import { enqueueMobileOp } from "./mobile-enqueue";
import { excelTemplateOp, exportExcelOp, previewImportOp } from "./excel-io";
import { discardPluginQueueOp, inspectDataOp, pendingWritesOp, repairDataOp, tickBackgroundOp, upgradeDataOp } from "./background-ops";

export function getOpsApi(): OpsApi {
  return {
    applyItemOp,
    enqueueMobile: enqueueMobileOp,
    exportExcel: exportExcelOp,
    excelTemplate: excelTemplateOp,
    previewImport: previewImportOp,
    tickBackground: tickBackgroundOp,
    inspectData: inspectDataOp,
    repairData: repairDataOp,
    upgradeData: upgradeDataOp,
    discardPluginQueue: discardPluginQueueOp,
    pendingWrites: pendingWritesOp,
  };
}
