import fs from 'node:fs';
import path from 'node:path';
import type { Plugin, ViteDevServer } from 'vite';
import type { DayData, StudyManifest, WordItem } from './src/types';

const VIRTUAL_ID = 'virtual:study-data';
const RESOLVED_VIRTUAL_ID = '\0' + VIRTUAL_ID;

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsv(content: string): Record<string, string>[] {
  const clean = content.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });
    if (row.word) {
      rows.push(row);
    }
  }
  return rows;
}

/** Keep in sync with word_slug() in scripts/make-word-audio.py */
function wordSlug(word: string): string {
  return word
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function padDay(day: number): string {
  return String(day).padStart(2, '0');
}

function buildManifest(rootDir: string): StudyManifest {
  const dataDir = path.join(rootDir, 'data');
  const wordsDir = path.join(dataDir, 'words');
  const audioDir = path.join(dataDir, 'audio');

  const dayWordsMap = new Map<number, WordItem[]>();
  for (let d = 1; d <= 40; d++) {
    dayWordsMap.set(d, []);
  }

  let hasAnySource = false;

  // 1. Check single words.csv (data/words.csv or data/words/words.csv)
  const singleCsvCandidates = [
    path.join(dataDir, 'words.csv'),
    path.join(wordsDir, 'words.csv'),
  ];
  for (const csvPath of singleCsvCandidates) {
    if (fs.existsSync(csvPath)) {
      hasAnySource = true;
      const rows = parseCsv(fs.readFileSync(csvPath, 'utf-8'));
      rows.forEach((row, idx) => {
        const dayNum = Number.parseInt(row.day ?? '', 10);
        if (dayNum >= 1 && dayNum <= 40) {
          dayWordsMap.get(dayNum)!.push({
            id: `d${padDay(dayNum)}-${row.word.toLowerCase()}-${idx}`,
            day: dayNum,
            word: row.word,
            meaning: row.meaning ?? '',
            example: row.example ?? '',
            example_ko: row.example_ko ?? '',
          });
        }
      });
    }
  }

  // 2. Check per-day CSV files: data/words/day01.csv ... day40.csv
  if (fs.existsSync(wordsDir)) {
    for (let d = 1; d <= 40; d++) {
      const candidates = [
        path.join(wordsDir, `day${padDay(d)}.csv`),
        path.join(wordsDir, `day${d}.csv`),
      ];
      for (const filePath of candidates) {
        if (fs.existsSync(filePath)) {
          hasAnySource = true;
          const rows = parseCsv(fs.readFileSync(filePath, 'utf-8'));
          const list = dayWordsMap.get(d)!;
          rows.forEach((row, idx) => {
            list.push({
              id: `d${padDay(d)}-${row.word.toLowerCase()}-${idx}`,
              day: d,
              word: row.word,
              meaning: row.meaning ?? '',
              example: row.example ?? '',
              example_ko: row.example_ko ?? '',
            });
          });
          break;
        }
      }
    }
  }

  // 3. Index audio files: data/audio/day01/*.mp3 and data/audio/day01.mp3
  const days: DayData[] = [];
  let totalWords = 0;

  for (let d = 1; d <= 40; d++) {
    const padded = padDay(d);
    const words = dayWordsMap.get(d)!;

    // Per-word audio map
    const wordAudioMap = new Map<string, string>();
    const dayAudioFolder = path.join(audioDir, `day${padded}`);
    if (fs.existsSync(dayAudioFolder) && fs.statSync(dayAudioFolder).isDirectory()) {
      for (const entry of fs.readdirSync(dayAudioFolder)) {
        if (entry.toLowerCase().endsWith('.mp3')) {
          const base = entry.slice(0, -4).trim().toLowerCase();
          wordAudioMap.set(base, `/data/audio/day${padded}/${encodeURIComponent(entry)}`);
        }
      }
    }

    // Pronunciation files from scripts/make-word-audio.py (public/audio/dayNN/<slug>.mp3)
    const publicWordFolder = path.join(rootDir, 'public', 'audio', `day${padded}`);
    const publicWordFiles =
      fs.existsSync(publicWordFolder) && fs.statSync(publicWordFolder).isDirectory()
        ? new Set(fs.readdirSync(publicWordFolder))
        : new Set<string>();

    for (const item of words) {
      const slug = wordSlug(item.word);
      const matched = slug && publicWordFiles.has(`${slug}.mp3`)
        ? `/audio/day${padded}/${slug}.mp3`
        : wordAudioMap.get(item.word.trim().toLowerCase());
      if (matched) {
        item.audioUrl = matched;
      }
    }

    // Whole-day audio track (prefer public/audio, fallback to data/audio)
    let dayAudioUrl: string | undefined;
    const publicDayTrackPath = path.join(rootDir, 'public', 'audio', `day${padded}.mp3`);
    const dataDayTrackPath = path.join(audioDir, `day${padded}.mp3`);
    if (fs.existsSync(publicDayTrackPath)) {
      dayAudioUrl = `/audio/day${padded}.mp3`;
    } else if (fs.existsSync(dataDayTrackPath)) {
      dayAudioUrl = `/data/audio/day${padded}.mp3`;
    }

    totalWords += words.length;
    days.push({
      day: d,
      words,
      dayAudioUrl,
    });
  }

  return {
    days,
    totalWords,
    sourceInfo: hasAnySource ? 'data/' : 'empty',
  };
}

function attachAudioMiddleware(server: ViteDevServer, rootDir: string) {
  server.middlewares.use('/data/audio', (req, res, next) => {
    const reqPath = decodeURIComponent((req.url ?? '').split('?')[0]);
    const safeRel = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
    const fullPath = path.join(rootDir, 'data', 'audio', safeRel);

    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      const stat = fs.statSync(fullPath);
      const range = req.headers.range;

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = Number.parseInt(parts[0], 10);
        const end = parts[1] ? Number.parseInt(parts[1], 10) : stat.size - 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': 'audio/mpeg',
        });
        fs.createReadStream(fullPath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Length': stat.size,
          'Content-Type': 'audio/mpeg',
          'Accept-Ranges': 'bytes',
        });
        fs.createReadStream(fullPath).pipe(res);
      }
      return;
    }
    next();
  });
}

export function studyDataPlugin(): Plugin {
  let rootDir = process.cwd();

  return {
    name: 'vite-plugin-study-data',
    configResolved(config) {
      rootDir = config.root;
    },
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_VIRTUAL_ID;
      return null;
    },
    load(id) {
      if (id === RESOLVED_VIRTUAL_ID) {
        const manifest = buildManifest(rootDir);
        return `export default ${JSON.stringify(manifest)};`;
      }
      return null;
    },
    configureServer(server) {
      attachAudioMiddleware(server, rootDir);
      const dataDir = path.join(rootDir, 'data');
      server.watcher.add(dataDir);
      server.watcher.on('all', (_event, filePath) => {
        if (filePath.startsWith(dataDir)) {
          const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_ID);
          if (mod) {
            server.moduleGraph.invalidateModule(mod);
          }
        }
      });
    },
    configurePreviewServer(server) {
      attachAudioMiddleware(server as unknown as ViteDevServer, rootDir);
    },
    generateBundle() {
      const manifest = buildManifest(rootDir);
      this.emitFile({
        type: 'asset',
        fileName: 'study-manifest.json',
        source: JSON.stringify(manifest, null, 2),
      });
    },
    writeBundle(options) {
      const outDir = options.dir ?? path.join(rootDir, 'dist');
      const srcAudio = path.join(rootDir, 'data', 'audio');
      const destAudio = path.join(outDir, 'data', 'audio');
      if (fs.existsSync(srcAudio)) {
        fs.cpSync(srcAudio, destAudio, { recursive: true });
      }
    },
  };
}
