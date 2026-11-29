import { useCallback } from "react";
import type { ItemRow, MoveTarget } from "../../modules/store/contract";
import type { FlowNotice } from "../flow/useFlowToast";
import {
  TODAY_BUCKETS,
  dropMessage,
  judgeDrop,
  type TodayBucket,
  type TodayDragSource,
  type TodayDropTarget,
} from "./today-layout";
import type { TodayPort, TodayVM } from "./today-port";

export interface ItemLocation {
  bucket: TodayBucket;
  primary: string;
  secondary: string;
  row: ItemRow;
}

export function locateItem(vm: TodayVM, recordId: string): ItemLocation | null {
  for (const card of vm.cards) {
    for (const group of card.groups) {
      for (const row of group.rows) {
        if (row.recordId === recordId) {
          return {
            bucket: card.bucket,
            primary: group.primary,
            secondary: group.secondary,
            row,
          };
        }
      }
    }
  }
  return null;
}

export interface TodayDropDeps {
  port: TodayPort;
  vm: TodayVM;
  showNotice(n: FlowNotice): void;
  refresh(): void;
}

export function useTodayDrop(
  deps: TodayDropDeps,
): (target: TodayDropTarget, recordId: string) => void {
  const { port, vm, showNotice, refresh } = deps;
  return useCallback(
    (target: TodayDropTarget, recordId: string) => {
      const loc = locateItem(vm, recordId);
      if (!loc) return;
      const kind: TodayDragSource["kind"] = loc.row.kind === "临时追加" ? "temp" : "item";
      const v = judgeDrop(
        { kind, bucket: loc.bucket, primary: loc.primary, secondary: loc.secondary },
        target,
      );
      if (!v.ok) {
        const msg = dropMessage(v.reason);
        if (msg) showNotice({ kind: "error", text: msg });
        return;
      }
      if (target.bucket === "overdue") return;
      const title = TODAY_BUCKETS.find((b) => b.key === target.bucket)?.title ?? "";
      // 0.0.2 move 规则：二级组没有大事项，改分组 = 解挂 caseId:null + 新一级/二级（未完事项已由 judgeDrop 拒）
      const regroup =
        target.type === "group" && (target.primary !== loc.primary || target.secondary !== loc.secondary);
      let promise: Promise<import("./today-port").TodayWrite>;
      let text: string;
      if (target.type === "bucket" || !regroup) {
        promise = port.reschedule(recordId, target.bucket);
        text = `已改到${title}`;
      } else if (target.bucket === loc.bucket) {
        const to: MoveTarget = { caseId: null, primary: target.primary, secondary: target.secondary };
        promise = port.regroup(recordId, to);
        text = "已改分组";
      } else {
        const move: MoveTarget = { caseId: null, primary: target.primary, secondary: target.secondary };
        promise = port.reschedule(recordId, target.bucket, move);
        text = `已改到${title}并改分组`;
      }
      void promise.then((res) => {
        if (res.ok) {
          refresh();
          const undo = res.undo;
          showNotice({
            kind: "done",
            text,
            undo: undo
              ? () => {
                  void undo().then((u) => {
                    if (!u.ok) showNotice({ kind: "error", text: u.message });
                    refresh();
                  });
                }
              : undefined,
          });
        } else {
          showNotice({ kind: "error", text: res.message });
          refresh();
        }
      });
    },
    [port, vm, showNotice, refresh],
  );
}
