import type { ReactElement } from "react";
import type { DoneResult } from "../../../modules/store/contract";
import type { TimezonePort } from "../../../modules/timezone/contract";
import { ItemRow } from "./ItemRow";
import { RestorePick } from "./RestorePick";

export interface DoneDayListProps {
  result: DoneResult; clock: TimezonePort; tz: string; writable: boolean;
  savingIds: ReadonlySet<string>; failedIds: ReadonlySet<string>; leavingIds: ReadonlySet<string>;
  rowErrors: ReadonlyMap<string, string>;
  restore: { recordId: string; choices: readonly string[] } | null;
  onToggle(recordId: string, label: string, status: string): void;
  onRetry(recordId: string, label: string): void;
  onRestorePick(status: string): void;
  onRestoreCancel(): void;
}

export function DoneDayList(props: DoneDayListProps): ReactElement {
  const { result, clock, tz, writable, savingIds, failedIds, leavingIds, rowErrors, restore } = props;
  return (
    <>
      {result.days.map((d) => (
        <section className="bcm2-group" data-day={d.day} key={d.day || "__unknown__"}>
          <header className="bcm2-group-head">
            <h3 className="bcm2-group-name">{d.day === "" ? "完成日未知" : d.day}</h3>
            <span className="bcm2-count">{d.rows.length}</span>
          </header>
          <div className="bcm2-rows">
            {d.rows.map((row) => {
              const label = row.work || row.short || row.recordId;
              const isRestore = restore !== null && restore.recordId === row.recordId;
              return (
                <div className="bcm2-row-wrap" key={row.recordId}>
                  <ItemRow
                    row={row}
                    clock={clock}
                    tz={tz}
                    saving={savingIds.has(row.recordId)}
                    failed={failedIds.has(row.recordId)}
                    leaving={leavingIds.has(row.recordId)}
                    writable={writable}
                    errorMessage={rowErrors.get(row.recordId) ?? null}
                    expanded={isRestore}
                    onToggle={() => props.onToggle(row.recordId, label, row.status)}
                    onRetry={() => props.onRetry(row.recordId, label)}
                    onEdit={() => {}}
                    temp={row.temp}
                    dotDisabled={!row.undoable}
                  />
                  {isRestore && restore !== null ? (
                    <RestorePick
                      choices={restore.choices}
                      onPick={props.onRestorePick}
                      onCancel={props.onRestoreCancel}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
