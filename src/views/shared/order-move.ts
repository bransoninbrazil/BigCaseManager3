export interface OrderMove {
  before: string | null;
  undoBefore: string | null;
}

/** 键盘上移(-1)/下移(1)；到头或找不到返回 null。 */
export function stepMove(ids: readonly string[], id: string, dir: -1 | 1): OrderMove | null {
  const i = ids.indexOf(id);
  if (i < 0) return null;
  const undoBefore = ids[i + 1] ?? null;
  if (dir === -1) {
    if (i === 0) return null;
    return { before: ids[i - 1] ?? null, undoBefore };
  }
  if (i === ids.length - 1) return null;
  return { before: ids[i + 2] ?? null, undoBefore };
}

/** 拖放：dragged 放到 target 之前(before=true)或之后；位置不变或找不到返回 null。 */
export function dropMove(
  ids: readonly string[],
  dragged: string,
  target: string,
  before: boolean,
): OrderMove | null {
  const i = ids.indexOf(dragged);
  if (i < 0) return null;
  const ti = ids.indexOf(target);
  if (ti < 0) return null;
  if (dragged === target) return null;
  const undoBefore = ids[i + 1] ?? null;
  const b = before ? target : (ids[ti + 1] ?? null);
  if (b === dragged || b === undoBefore) return null;
  return { before: b, undoBefore };
}
