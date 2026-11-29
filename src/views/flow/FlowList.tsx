import type { ReactElement, ReactNode } from "react";
import type { ApplyResult, DoneResult, FlowResult, FlowSpec, Store } from "../../modules/store/contract";
import type { TimezonePort } from "../../modules/timezone/contract";
import type { ErrorTextCode } from "../shared/services";
import { FlowToolbar } from "./blocks/FlowToolbar";
import { GroupList } from "./blocks/GroupList";
import { DoneDayList } from "./blocks/DoneDayList";
import type { RestoreState } from "./useFlowSubmit";
import type { RowActions } from "./useRowActions";
import type { NewKind } from "./FlowView";
import type { DragActions } from "./useDragActions";

export interface FlowListProps {
  result: FlowResult;
  spec: FlowSpec;
  clock: TimezonePort;
  tz: string;
  writable: boolean;
  newKind: NewKind;
  onNewToggle(kind: "item" | "case"): void;
  savingIds: ReadonlySet<string>;
  failedIds: ReadonlySet<string>;
  leavingIds: ReadonlySet<string>;
  rowErrors: ReadonlyMap<string, string>;
  restore: RestoreState | null;
  onSpecChange(patch: Partial<FlowSpec>): void;
  onToggle(recordId: string, label: string, status: string): void;
  onRetry(recordId: string, label: string): void;
  onRestorePick(status: string): void;
  onRestoreCancel(): void;
  onSaved(res: ApplyResult): void;
  onDeleted(res: ApplyResult, label: string): void;
  store: Store;
  errorText(e: { code: ErrorTextCode }): string;
  newForm: ReactNode;
  doneResult: DoneResult | null;
  rowActions: RowActions;
  pendingNextDue?: { recordId: string; label: string } | null;
  onNextDue?(dueIso: string): void;
  onNextDueCancel?(): void;
  dragActions?: DragActions;
}

export function FlowList(props: FlowListProps): ReactElement {
  const { result, spec, clock, tz, writable, savingIds, failedIds, leavingIds, rowErrors, restore, newKind } = props;
  return (
    <>
      <FlowToolbar
        result={result}
        spec={spec}
        onSpecChange={props.onSpecChange}
        writable={writable}
        newKind={newKind}
        onNewToggle={props.onNewToggle}
      />
      {props.newForm}
      <div className="bcm2-groups" data-view="flow" data-group-by={props.doneResult ? "done-on" : undefined}>
        {props.doneResult ? (
          <DoneDayList result={props.doneResult} clock={clock} tz={tz} writable={writable} savingIds={savingIds} failedIds={failedIds} leavingIds={leavingIds} rowErrors={rowErrors} restore={restore} onToggle={props.onToggle} onRetry={props.onRetry} onRestorePick={props.onRestorePick} onRestoreCancel={props.onRestoreCancel} />
        ) : (
        <GroupList
          result={result}
          rowActions={props.rowActions}
          clock={clock}
          tz={tz}
          savingIds={savingIds}
          failedIds={failedIds}
          leavingIds={leavingIds}
          writable={writable}
          rowErrors={rowErrors}
          restore={restore}
          onToggle={props.onToggle}
          onRetry={props.onRetry}
          onRestorePick={props.onRestorePick}
          onRestoreCancel={props.onRestoreCancel}
          onSaved={props.onSaved}
          onDeleted={props.onDeleted}
          store={props.store}
          errorText={props.errorText}
          pendingNextDue={props.pendingNextDue}
          onNextDue={props.onNextDue}
          onNextDueCancel={props.onNextDueCancel}
          dragActions={props.dragActions}
          spec={spec}
          onSpecChange={props.onSpecChange}
        />
        )}
      </div>
    </>
  );
}

export type { ErrorTextCode };
