export const ORDER_SOURCES = ["gbot", "gleader", "unfinished", "calendar", "followup", "subordinate", "files", "minutes", "mobile"] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];
export const GAP_WAIT_MS = 10 * 60 * 1000;
export const ARCHIVE_DAYS = 30;
export const OPS = ["create", "update", "set_status", "append_note", "log", "people_add", "people_rename", "people_update", "people_disable", "identity_upsert", "cancel_order"] as const;
