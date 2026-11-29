/** 自写 spreadsheetml（无第三方库），移植自旧插件 xlsx-329.ts。 */
import { utf8, buildZip, parseCentralDirectory, readEntry, decodeUtf8, XlsxEnvError } from "./crc-zip";
import type { CentralEntry } from "./crc-zip";

function escapeXml(raw: string): string {
  const s = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "&") out += "&amp;";
    else if (ch === "<") out += "&lt;";
    else if (ch === ">") out += "&gt;";
    else if (ch === '"') out += "&quot;";
    else out += ch;
  }
  return out;
}

function colName(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function sheetXml(rows: (string | number | null)[][]): string {
  let body = "";
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] ?? [];
    let cells = "";
    for (let c = 0; c < row.length; c++) {
      const v = row[c];
      if (v === null || v === undefined) continue;
      const ref = colName(c) + String(r + 1);
      const style = r === 0 ? ' s="1"' : "";
      if (typeof v === "number" && Number.isFinite(v)) {
        cells += `<c r="${ref}"${style}><v>${v}</v></c>`;
      } else {
        const text = escapeXml(String(v));
        cells += `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
      }
    }
    body += `<row r="${r + 1}">${cells}</row>`;
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

export function writeXlsx(sheets: { name: string; rows: (string | number | null)[][] }[]): Uint8Array {
  const files: { name: string; data: Uint8Array }[] = [];

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
    .map(
      (_s, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join("")}</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const sheetEntries = sheets
    .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("");
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetEntries}</sheets></workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
    .map(
      (_s, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  files.push({ name: "[Content_Types].xml", data: utf8(contentTypes) });
  files.push({ name: "_rels/.rels", data: utf8(rootRels) });
  files.push({ name: "xl/workbook.xml", data: utf8(workbook) });
  files.push({ name: "xl/_rels/workbook.xml.rels", data: utf8(wbRels) });
  files.push({ name: "xl/styles.xml", data: utf8(styles) });
  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
    if (sheet === undefined) continue;
    files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: utf8(sheetXml(sheet.rows)) });
  }

  return buildZip(files);
}

function decodeEntities(s: string): string {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "&") {
      const semi = s.indexOf(";", i + 1);
      if (semi > i) {
        const ent = s.slice(i + 1, semi);
        let replaced: string | null = null;
        if (ent === "amp") replaced = "&";
        else if (ent === "lt") replaced = "<";
        else if (ent === "gt") replaced = ">";
        else if (ent === "quot") replaced = '"';
        else if (ent === "apos") replaced = "'";
        else if (ent.length > 1 && ent[0] === "#") {
          let code = -1;
          if (ent[1] === "x" || ent[1] === "X") {
            const hex = ent.slice(2);
            if (/^[0-9a-fA-F]+$/.test(hex)) code = parseInt(hex, 16);
          } else {
            const dec = ent.slice(1);
            if (/^[0-9]+$/.test(dec)) code = parseInt(dec, 10);
          }
          if (code >= 0 && code <= 0x10ffff) replaced = String.fromCodePoint(code);
        }
        if (replaced !== null) {
          out += replaced;
          i = semi + 1;
          continue;
        }
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function attrValue(tag: string, name: string): string | null {
  const re = new RegExp("\\s" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)')");
  const m = re.exec(tag);
  if (!m) return null;
  return decodeEntities((m[2] !== undefined ? m[2] : m[3]) ?? "");
}

function collectText(xml: string): string {
  let out = "";
  // 审合时改（A）：支持自闭合 <t/>，并跳过注音 <rPh> 里的 <t>
  const re = /<t\b([^>]*?)(\/>|>([\s\S]*?)<\/t>)/g;
  const body = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    if (m[2] !== "/>") out += decodeEntities(m[3] ?? "");
  }
  return out;
}

function parseSharedStrings(xml: string): string[] {
  const result: string[] = [];
  const re = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    result.push(collectText(m[1] ?? ""));
  }
  return result;
}

function parseRef(ref: string): { col: number; row: number } | null {
  const m = /^([A-Za-z]+)([0-9]+)$/.exec(ref);
  if (!m) return null;
  const letters = (m[1] ?? "").toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return { col: col - 1, row: parseInt(m[2] ?? "0", 10) - 1 };
}

function parseSheet(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  // 审合时改（A）：<row .../> 与 <c .../> 自闭合（Excel 常见的带样式空单元格）不能吞掉后面的内容
  const rowRe = /<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g;
  let rm: RegExpExecArray | null;
  let autoRow = 0;
  while ((rm = rowRe.exec(xml)) !== null) {
    const rowTag = " " + (rm[1] || "");
    const rowBody = rm[2] === "/>" ? "" : (rm[3] ?? "");
    const rowAttr = attrValue(rowTag, "r");
    let rowIndex = autoRow;
    if (rowAttr !== null) {
      const n = parseInt(rowAttr, 10);
      if (!Number.isNaN(n) && n > 0) rowIndex = n - 1;
    }
    autoRow = rowIndex + 1;
    while (rows.length < rowIndex) rows.push([]);
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g;
    let cm: RegExpExecArray | null;
    let autoCol = 0;
    while ((cm = cellRe.exec(rowBody)) !== null) {
      const cellTag = " " + (cm[1] || "");
      const inner = cm[2] === "/>" ? "" : (cm[3] ?? "");
      const refAttr = attrValue(cellTag, "r");
      let colIndex = autoCol;
      if (refAttr !== null) {
        const parsed = parseRef(refAttr);
        if (parsed) colIndex = parsed.col;
      }
      autoCol = colIndex + 1;
      const type = attrValue(cellTag, "t");
      let value = "";
      if (type === "s") {
        const vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner);
        if (vm) {
          const idx = parseInt(decodeEntities(vm[1] ?? "").trim(), 10);
          if (!Number.isNaN(idx) && idx >= 0 && idx < shared.length) value = shared[idx] ?? "";
        }
      } else if (type === "inlineStr") {
        value = collectText(inner);
      } else if (type === "b") {
        const vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner);
        const raw = vm ? decodeEntities(vm[1] ?? "").trim() : "";
        value = raw === "1" ? "TRUE" : raw === "0" ? "FALSE" : raw;
      } else if (type === "str") {
        const vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner);
        value = vm ? decodeEntities(vm[1] ?? "") : "";
      } else {
        const vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner);
        value = vm ? decodeEntities(vm[1] ?? "") : "";
      }
      while (cells.length < colIndex) cells.push("");
      cells[colIndex] = value;
    }
    rows[rowIndex] = cells;
  }
  return rows;
}

function resolvePath(base: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const baseParts = base.split("/");
  baseParts.pop();
  const parts = target.split("/");
  for (const p of parts) {
    if (p === "..") baseParts.pop();
    else if (p !== "." && p !== "") baseParts.push(p);
  }
  return baseParts.join("/");
}

function findRelTarget(relsXml: string, typeSuffix: string): string | null {
  const re = /<Relationship(\s[^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(relsXml)) !== null) {
    const tag = m[1] ?? "";
    const type = attrValue(tag, "Type");
    if (type && type.endsWith(typeSuffix)) {
      const target = attrValue(tag, "Target");
      if (target) return target;
    }
  }
  return null;
}

export async function readFirstSheet(bytes: Uint8Array): Promise<string[][]> {
  try {
    if (!(bytes instanceof Uint8Array) || bytes.length < 22) {
      throw new Error("不是有效的 .xlsx 文件");
    }
    const entries = parseCentralDirectory(bytes);
    const byName = new Map<string, CentralEntry>();
    for (const e of entries) byName.set(e.name, e);

    const readByName = async (name: string): Promise<string | null> => {
      const e = byName.get(name);
      if (!e) return null;
      const data = await readEntry(bytes, e);
      return decodeUtf8(data);
    };

    const workbookXml = await readByName("xl/workbook.xml");
    if (!workbookXml) throw new Error("不是有效的 .xlsx 文件");

    const sheetRe = /<sheet(\s[^>]*?)\/?>/g;
    const sm = sheetRe.exec(workbookXml);
    if (!sm) throw new Error("不是有效的 .xlsx 文件");
    const sheetTag = sm[1] ?? "";
    const relId = attrValue(sheetTag, "r:id") || attrValue(sheetTag, "id");

    const wbRelsXml = await readByName("xl/_rels/workbook.xml.rels");
    if (!wbRelsXml) throw new Error("不是有效的 .xlsx 文件");

    let sheetPath: string | null = null;
    if (relId) {
      const relRe = /<Relationship(\s[^>]*?)\/?>/g;
      let rm: RegExpExecArray | null;
      while ((rm = relRe.exec(wbRelsXml)) !== null) {
        const tag = rm[1] ?? "";
        if (attrValue(tag, "Id") === relId) {
          const target = attrValue(tag, "Target");
          if (target) sheetPath = resolvePath("xl/workbook.xml", target);
          break;
        }
      }
    }
    if (!sheetPath) {
      const target = findRelTarget(wbRelsXml, "/worksheet");
      if (target) sheetPath = resolvePath("xl/workbook.xml", target);
    }
    if (!sheetPath) throw new Error("不是有效的 .xlsx 文件");

    const sheetXml = await readByName(sheetPath);
    if (!sheetXml) throw new Error("不是有效的 .xlsx 文件");

    let shared: string[] = [];
    const sharedXml = await readByName("xl/sharedStrings.xml");
    if (sharedXml) shared = parseSharedStrings(sharedXml);

    return parseSheet(sheetXml, shared);
  } catch (err) {
    if (err instanceof XlsxEnvError) throw new Error(err.message);
    throw new Error("不是有效的 .xlsx 文件");
  }
}


export async function readXlsxSheets(bytes: Uint8Array): Promise<{ name: string; rows: string[][] }[]> {
  const firstTried = await readFirstSheet(bytes);
  // 再扫工作簿全部工作表（readFirstSheet 已校验格式）
  const entries = parseCentralDirectory(bytes);
  const byName = new Map<string, CentralEntry>();
  for (const e of entries) byName.set(e.name, e);
  const readByName = async (name: string): Promise<string | null> => {
    const e = byName.get(name);
    if (!e) return null;
    return decodeUtf8(await readEntry(bytes, e));
  };
  const workbookXml = await readByName("xl/workbook.xml");
  const wbRelsXml = await readByName("xl/_rels/workbook.xml.rels");
  if (!workbookXml || !wbRelsXml) return [{ name: "事项", rows: firstTried }];
  let shared: string[] = [];
  const sharedXml = await readByName("xl/sharedStrings.xml");
  if (sharedXml) shared = parseSharedStrings(sharedXml);
  const out: { name: string; rows: string[][] }[] = [];
  const sheetRe = /<sheet(\s[^>]*?)\/?>/g;
  let sm: RegExpExecArray | null;
  while ((sm = sheetRe.exec(workbookXml)) !== null) {
    const tag = sm[1] ?? "";
    const name = attrValue(tag, "name") ?? `sheet${out.length + 1}`;
    const relId = attrValue(tag, "r:id") || attrValue(tag, "id");
    let sheetPath: string | null = null;
    if (relId) {
      const relRe = /<Relationship(\s[^>]*?)\/?>/g;
      let rm: RegExpExecArray | null;
      while ((rm = relRe.exec(wbRelsXml)) !== null) {
        const rtag = rm[1] ?? "";
        if (attrValue(rtag, "Id") === relId) {
          const target = attrValue(rtag, "Target");
          if (target) sheetPath = resolvePath("xl/workbook.xml", target);
          break;
        }
      }
    }
    if (!sheetPath) continue;
    const xml = await readByName(sheetPath);
    if (!xml) continue;
    out.push({ name, rows: parseSheet(xml, shared) });
  }
  return out.length > 0 ? out : [{ name: "事项", rows: firstTried }];
}

/** 优先工作表「事项」，否则第一张。 */
export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const sheets = await readXlsxSheets(bytes);
  const named = sheets.find((s) => s.name === "事项");
  return (named ?? sheets[0]!).rows;
}
