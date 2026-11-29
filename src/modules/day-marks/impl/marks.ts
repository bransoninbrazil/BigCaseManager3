import type { DayMark, DayMarkKey, DayMarksDoc } from "../contract";

/** 旧插件查询会把已是「组#动作」的 actId 再拼成「组#组#动作」；读取两种都认，写入仍用「组#动作」。 */
export function sameActId(a: string | null, b: string | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  const norm = (s: string): string => {
    const parts = s.split("#");
    if (parts.length >= 3 && parts[0] === parts[1]) return `${parts[0]}#${parts.slice(2).join("#")}`;
    return s;
  };
  return norm(a) === norm(b);
}

function matchesKey(mark: DayMark, key: DayMarkKey): boolean {
  return (
    mark.table === key.table &&
    mark.recordId === key.recordId &&
    sameActId(mark.actId, key.actId) &&
    mark.date === key.date
  );
}

export function findMark(doc: DayMarksDoc, key: DayMarkKey): DayMark | null {
  for (const mark of doc.marks) {
    if (matchesKey(mark, key)) return mark;
  }
  return null;
}

export function appendMark(doc: DayMarksDoc, mark: DayMark): DayMarksDoc {
  const exists = doc.marks.some(
    (m) => matchesKey(m, mark) && m.kind === mark.kind,
  );
  if (exists) {
    return { schema: "bigcase-day-marks/v1", seq: doc.seq, marks: doc.marks.slice() };
  }
  return {
    schema: "bigcase-day-marks/v1",
    seq: doc.seq,
    marks: [...doc.marks, mark],
  };
}

export function removeMark(doc: DayMarksDoc, key: DayMarkKey): { doc: DayMarksDoc; mark: DayMark | null } {
  const index = doc.marks.findIndex((m) => matchesKey(m, key));
  if (index < 0) {
    return {
      doc: { schema: "bigcase-day-marks/v1", seq: doc.seq, marks: doc.marks.slice() },
      mark: null,
    };
  }
  const mark = doc.marks[index] ?? null;
  const marks = doc.marks.slice();
  marks.splice(index, 1);
  return {
    doc: { schema: "bigcase-day-marks/v1", seq: doc.seq, marks },
    mark,
  };
}
