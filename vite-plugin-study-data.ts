import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { Plugin } from 'vite';
import type { DayData, WordItem } from './src/types';

const VIRTUAL_ID = 'virtual:study-data';
const RESOLVED_VIRTUAL_ID = '\0' + VIRTUAL_ID;
const DATA_DIR = path.resolve(__dirname, 'data');

// --- Minimal .xlsx (zip + XML) reader, enough for a plain word sheet ---

function unzip(buf: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip directory');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const dataStart =
      localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    const raw = buf.subarray(dataStart, dataStart + compSize);
    if (method === 0) files.set(name, raw);
    else if (method === 8) files.set(name, zlib.inflateRawSync(raw));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&');
}

function textRuns(xml: string): string {
  const runs = [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]);
  return decodeXml(runs.join(''));
}

function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Rows of the workbook's first sheet, as arrays of trimmed cell strings. */
function readFirstSheet(file: string): string[][] {
  const files = unzip(fs.readFileSync(file));
  const get = (name: string) => files.get(name)?.toString('utf8') ?? '';

  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    textRuns(m[1]),
  );

  let sheetPath = 'xl/worksheets/sheet1.xml';
  const firstSheet = get('xl/workbook.xml').match(/<sheet\b[^>]*\br:id="([^"]+)"/);
  if (firstSheet) {
    const rel = get('xl/_rels/workbook.xml.rels').match(
      new RegExp(`<Relationship\\b[^>]*Id="${firstSheet[1]}"[^>]*>`),
    );
    const target = rel?.[0].match(/Target="([^"]+)"/)?.[1];
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  }

  const rows: string[][] = [];
  for (const rowMatch of get(sheetPath).matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const c of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const body = c[2] ?? '';
      const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1];
      if (!ref) continue;
      const type = attrs.match(/\bt="([^"]+)"/)?.[1];
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let value = '';
      if (type === 's' && v !== undefined) value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') value = textRuns(body);
      else if (v !== undefined) value = decodeXml(v);
      row[colIndex(ref)] = value.trim();
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
}

// --- Sheet → words ---

/** "1. resume" → "resume", "opening ( 2 )" → "opening" */
function cleanWord(raw: string): string {
  return raw
    .replace(/^\s*\d+\s*[.)]\s*/, '')
    .replace(/\s*\(\s*\d+\s*\)\s*$/, '')
    .trim();
}

function sheetToWords(rows: string[][], day: number): WordItem[] {
  if (rows.length === 0) return [];
  let wordCol = 0;
  let meaningCol = 1;
  let start = 0;
  const header = rows[0];
  const w = header.findIndex((h) => /영단어|단어|word/i.test(h));
  const m = header.findIndex((h) => /뜻|meaning/i.test(h));
  if (w >= 0 && m >= 0) {
    wordCol = w;
    meaningCol = m;
    start = 1;
  } else {
    // No header: first two filled columns of the first row
    const filled = header.map((h, i) => (h ? i : -1)).filter((i) => i >= 0);
    if (filled.length >= 2) [wordCol, meaningCol] = filled;
  }

  const words: WordItem[] = [];
  for (const row of rows.slice(start)) {
    const word = cleanWord(row[wordCol] ?? '');
    const meaning = (row[meaningCol] ?? '').trim();
    if (!word || !meaning) continue;
    const note = row
      .filter((cell, i) => i !== wordCol && i !== meaningCol && cell)
      .join(' · ');
    words.push({ id: `d${day}-${words.length}`, word, meaning, ...(note ? { note } : {}) });
  }
  return words;
}

/** "Day - 1.xlsx", "day01.xlsx", "Day 12 단어.xlsx" → day number */
function dayFromFileName(name: string): number | null {
  const m = name.match(/day\s*[-_ ]?\s*(\d+)/i) ?? name.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

function loadDays(): DayData[] {
  if (!fs.existsSync(DATA_DIR)) return [];
  const byDay = new Map<number, WordItem[]>();
  for (const name of fs.readdirSync(DATA_DIR).sort()) {
    if (!/\.xlsx$/i.test(name) || name.startsWith('~$')) continue;
    const day = dayFromFileName(name);
    if (day === null) {
      console.warn(`[study-data] skip ${name}: no day number in the file name`);
      continue;
    }
    try {
      const words = sheetToWords(readFirstSheet(path.join(DATA_DIR, name)), day);
      byDay.set(day, [...(byDay.get(day) ?? []), ...words]);
    } catch (err) {
      console.warn(`[study-data] skip ${name}: ${(err as Error).message}`);
    }
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a - b)
    .map(([day, words]) => ({ day, words }));
}

/** empty: leave out the local data/ words (the web app reads them from Google Sheets). */
export function studyDataPlugin({ empty = false }: { empty?: boolean } = {}): Plugin {
  return {
    name: 'study-data',
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_VIRTUAL_ID : undefined;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ID) return;
      if (empty) return 'export default [];';
      if (fs.existsSync(DATA_DIR)) this.addWatchFile(DATA_DIR);
      return `export default ${JSON.stringify(loadDays())};`;
    },
    configureServer(server) {
      server.watcher.add(DATA_DIR);
      const reload = (file: string) => {
        if (!file.startsWith(DATA_DIR)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', reload);
      server.watcher.on('change', reload);
      server.watcher.on('unlink', reload);
    },
  };
}
