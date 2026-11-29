import type { FilePort, Journal, JournalOptions } from "./types";
import { SafeWriteError } from "./errors";
import { joinPath } from "./paths";
import { writeAtomic } from "./write-atomic";

export function createJournal(files: FilePort, opts: JournalOptions): Journal {
  const dir = opts.dir;

  function fileOf(day: string): string {
    return joinPath(dir, `${day}.jsonl`);
  }

  async function read(day: string): Promise<unknown[]> {
    const filePath = fileOf(day);
    let raw: string;
    try {
      raw = await files.read(filePath);
    } catch {
      return [];
    }
    const lines = raw.split("\n").filter((line) => line.length > 0);
    return lines.map((line) => JSON.parse(line) as unknown);
  }

  async function append(day: string, record: unknown): Promise<void> {
    const filePath = fileOf(day);
    const line = JSON.stringify(record);

    if (files.append) {
      // 有 append 端口：直接追加，不产生 .bak/.tmp
      await files.append(filePath, line + "\n");
      await verifyLastLine(day, line);
      return;
    }

    // 无 append 端口：读出已有 + 拼接，再走 writeAtomic（不保留备份）
    const existing = await read(day);
    const next = existing.map((r) => JSON.stringify(r)).concat(line).join("\n") + "\n";
    await writeAtomic(files, filePath, next, opts.trashDir ? { keepBackups: 0, trashDir: opts.trashDir } : { keepBackups: 0 });
    await verifyLastLine(day, line);
  }

  async function verifyLastLine(day: string, expected: string): Promise<void> {
    const after = await read(day);
    const last = after.length > 0 ? JSON.stringify(after[after.length - 1]) : "";
    if (last !== expected) {
      throw new SafeWriteError("journal_mismatch", "日志追加后回读不一致");
    }
  }

  return { append, read };
}
