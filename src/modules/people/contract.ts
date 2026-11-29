import type { Person } from "../schema/contract";
/** people.json 永远只读；seed 只在内存中合并；local / identity 由本版叠加。 */
export interface People {
  read(): readonly Person[];
  normalize(name: string): string | null;
  /** 0.0.7：people.json 文本缺失。 */
  missing: boolean;
  /** 0.0.7：同一套解析，供选人、显示、上传。 */
  resolve(name: string): { kind: "person" | "bot" | "unresolved" | "non_person"; person?: Person; display: string };
}
export { createPeople } from "./impl/create-people";
export { isNonPersonName } from "./impl/is-person";
