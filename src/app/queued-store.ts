import type { ApplyResult, Op, Store } from "../modules/store/contract";

/** 0.0.8：手机写入排入 orders/mobile（ApplyResult.queued）后给的短提示。 */
export const QUEUED_TEXT = "已记为待写入，写入设备处理后生效";

/** op 指向的行 recordId；新建等没有 ref 的返回 null。 */
export function opRecordId(op: Op): string | null {
  const ref = (op as { ref?: { recordId?: unknown } }).ref;
  return ref && typeof ref.recordId === "string" ? ref.recordId : null;
}

/** 包一层 store：apply 成功且 queued === true 时回调；其余方法原样转发（绑定到原 store）。 */
export function withQueuedHook(store: Store, onQueued: (op: Op, res: ApplyResult) => void): Store {
  return new Proxy(store, {
    get(target, key) {
      if (key === "apply") {
        return async (op: Op): Promise<ApplyResult> => {
          const res = await target.apply(op);
          if (res.ok && res.queued === true) onQueued(op, res);
          return res;
        };
      }
      const v: unknown = Reflect.get(target, key, target);
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}
