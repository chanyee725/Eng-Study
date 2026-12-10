/**
 * Eng-Study Google Apps Script Web App
 *
 * Google 스프레드시트의 단어를 읽고, 부족한 단어 체크 시 해당 행의 배경을 노란색으로 표시합니다.
 *
 * 사용 방식 (둘 중 하나 선택):
 * 1) 스프레드시트 1개에 Day별 시트 탭(Day 1, Day 2, ...)으로 관리:
 *    - 해당 스프레드시트에서 [확장 프로그램 > Apps Script]를 열고 이 코드를 붙여넣기
 *    - FOLDER_ID 는 빈 문자열('')로 두기
 *
 * 2) Google Drive 폴더 하나에 Day별 스프레드시트 파일(Day - 1, Day - 2, ...)로 관리:
 *    - https://script.google.com 에서 새 프로젝트 생성 후 이 코드를 붙여넣기
 *    - 아래 FOLDER_ID 에 해당 드라이브 폴더 ID 입력 (폴더 URL의 /folders/<여기가 ID>)
 *    - 주의: .xlsx 파일은 Google 드라이브에서 [파일 > Google 스프레드시트로 저장]으로 변환되어 있어야 합니다.
 *
 * 배포 방법:
 *   [배포 > 새 배포 > 유형: 웹 앱]
 *   - 다음 사용자 권한으로 실행: 나
 *   - 액세스 권한이 있는 사용자: 모든 사용자
 *   배포 후 발급된 웹 앱 URL(.../exec)을 Eng-Study 확장 프로그램 설정에 입력합니다.
 *
 * 웹 앱 화면:
 *   `npm run build:web` 으로 만든 apps-script/Index.html 을 같은 프로젝트에 HTML 파일 "Index" 로 추가하면
 *   웹 앱 URL(.../exec)을 브라우저로 열었을 때 확장 프로그램과 같은 화면이 뜹니다.
 *   확장 프로그램은 ?api=1 을 붙여 JSON 을 받습니다.
 */

// 드라이브 폴더 방식일 때만 폴더 ID 입력. 시트 1개(탭별 Day) 방식이면 빈 문자열로 두세요.
const FOLDER_ID = '';

// 선택사항: URL이 외부에 노출될 때를 대비한 간단한 비밀 토큰 (확장 프로그램 설정에도 동일하게 입력)
const API_TOKEN = '';

// 부족한 단어 체크 시 칠할 노란색 (Google Sheets 연한 노란색 2)
const YELLOW_HEX = '#ffe599';

function doGet(e) {
  const params = (e && e.parameter) || {};
  // 확장 프로그램(?api=1, 예전 빌드는 ?token=...)은 JSON, 브라우저로 열면 웹 앱 화면
  if (!params.api && params.token === undefined) {
    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('Eng Study')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  try {
    verifyToken_(params.token || '');
    const days = loadAllDays_();
    return jsonResponse_({ ok: true, days: days });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    verifyToken_(body.token || '');

    if (body.action === 'setFlag') {
      const updatedRow = setRowFlag_(body);
      return jsonResponse_({ ok: true, row: updatedRow, flagged: !!body.flagged });
    }

    throw new Error('지원하지 않는 요청입니다: ' + body.action);
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

/** 웹 앱 화면에서 google.script.run 으로 호출: 모든 Day 단어 */
function apiGetDays(token) {
  try {
    verifyToken_(token || '');
    return { ok: true, days: loadAllDays_() };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
}

/** 웹 앱 화면에서 google.script.run 으로 호출: 부족한 단어 노란색 표시 */
function apiSetFlag(body) {
  try {
    body = body || {};
    verifyToken_(body.token || '');
    const updatedRow = setRowFlag_(body);
    return { ok: true, row: updatedRow, flagged: !!body.flagged };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
}

function verifyToken_(token) {
  if (API_TOKEN && token !== API_TOKEN) {
    throw new Error('토큰이 일치하지 않습니다.');
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

/** "1. resume" -> "resume", "opening ( 2 )" -> "opening" */
function cleanWord_(raw) {
  return String(raw || '')
    .replace(/^\s*\d+\s*[.)]\s*/, '')
    .replace(/\s*\(\s*\d+\s*\)\s*$/, '')
    .trim();
}

/** "Day - 1", "Day 12 단어", "day01" -> 1, 12, 1 */
function dayFromName_(name) {
  const s = String(name || '');
  const m = s.match(/day\s*[-_ ]?\s*(\d+)/i) || s.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

/** 노란색 계열 배경색인지 판별 (#fff2cc, #ffe599, #ffd966, #ffff00 등) */
function isYellowHex_(hex) {
  if (!hex || typeof hex !== 'string') return false;
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return false;
  const r = parseInt(m[1].slice(0, 2), 16);
  const g = parseInt(m[1].slice(2, 4), 16);
  const b = parseInt(m[1].slice(4, 6), 16);
  return r >= 200 && g >= 180 && r - b >= 35 && g - b >= 30 && Math.abs(r - g) <= 60;
}

function detectColumns_(headerRow) {
  let wordCol = 0;
  let meaningCol = 1;
  let start = 0;

  const w = headerRow.findIndex(function (h) {
    return /영단어|단어|word/i.test(String(h || '').trim());
  });
  const m = headerRow.findIndex(function (h) {
    return /뜻|meaning/i.test(String(h || '').trim());
  });

  if (w >= 0 && m >= 0) {
    wordCol = w;
    meaningCol = m;
    start = 1;
  } else {
    const filled = [];
    for (let i = 0; i < headerRow.length; i++) {
      if (String(headerRow[i] || '').trim()) filled.push(i);
    }
    if (filled.length >= 2) {
      wordCol = filled[0];
      meaningCol = filled[1];
    }
  }

  return { wordCol: wordCol, meaningCol: meaningCol, start: start };
}

function readSheetWords_(sheet, day, fileId, offset) {
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) return [];

  const range = sheet.getRange(1, 1, lastRow, lastCol);
  const values = range.getDisplayValues();
  const backgrounds = range.getBackgrounds();
  const cols = detectColumns_(values[0]);
  const sheetName = sheet.getName();

  const words = [];
  for (let r = cols.start; r < values.length; r++) {
    const row = values[r];
    const word = cleanWord_(row[cols.wordCol]);
    const meaning = String(row[cols.meaningCol] || '').trim();
    if (!word || !meaning) continue;

    const notes = [];
    for (let c = 0; c < row.length; c++) {
      if (c === cols.wordCol || c === cols.meaningCol) continue;
      const cell = String(row[c] || '').trim();
      if (cell) notes.push(cell);
    }

    const bgRow = backgrounds[r] || [];
    const flagged = isYellowHex_(bgRow[cols.wordCol]) || isYellowHex_(bgRow[cols.meaningCol]);

    const item = {
      id: 'd' + day + '-' + (offset + words.length),
      word: word,
      meaning: meaning,
      flagged: flagged,
      sheet: {
        sheetName: sheetName,
        row: r + 1, // 1-based row number
      },
    };
    if (fileId) item.sheet.fileId = fileId;
    if (notes.length > 0) item.note = notes.join(' · ');

    words.push(item);
  }
  return words;
}

function loadAllDays_() {
  const byDay = {};

  function appendWords(day, words) {
    if (!byDay[day]) byDay[day] = [];
    for (let i = 0; i < words.length; i++) byDay[day].push(words[i]);
  }

  if (FOLDER_ID) {
    const folder = DriveApp.getFolderById(FOLDER_ID);
    const files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
    const fileList = [];
    while (files.hasNext()) {
      const f = files.next();
      fileList.push({ id: f.getId(), name: f.getName() });
    }
    fileList.sort(function (a, b) {
      return a.name.localeCompare(b.name);
    });

    for (let i = 0; i < fileList.length; i++) {
      const day = dayFromName_(fileList[i].name);
      if (day === null) continue;
      const ss = SpreadsheetApp.openById(fileList[i].id);
      const sheet = ss.getSheets()[0];
      if (!sheet) continue;
      const offset = byDay[day] ? byDay[day].length : 0;
      appendWords(day, readSheetWords_(sheet, day, fileList[i].id, offset));
    }
  } else {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      throw new Error('연결된 스프레드시트가 없습니다. 시트에서 Apps Script를 열거나 FOLDER_ID를 설정하세요.');
    }
    const sheets = ss.getSheets();
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i];
      let day = dayFromName_(sheet.getName());
      if (day === null && sheets.length === 1) day = 1;
      if (day === null) continue;
      const offset = byDay[day] ? byDay[day].length : 0;
      appendWords(day, readSheetWords_(sheet, day, '', offset));
    }
  }

  return Object.keys(byDay)
    .map(Number)
    .sort(function (a, b) {
      return a - b;
    })
    .map(function (day) {
      return { day: day, words: byDay[day] };
    });
}

function setRowFlag_(body) {
  const fileId = body.fileId || '';
  const sheetName = body.sheetName;
  const requestedRow = Number(body.row);
  const expectedWord = cleanWord_(body.word || '');
  const flagged = !!body.flagged;

  const ss = fileId ? SpreadsheetApp.openById(fileId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('스프레드시트를 찾을 수 없습니다.');

  const sheet = sheetName ? ss.getSheetByName(sheetName) : ss.getSheets()[0];
  if (!sheet) throw new Error('시트를 찾을 수 없습니다: ' + sheetName);

  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), 2);
  if (lastRow === 0) throw new Error('시트가 비어 있습니다.');

  const values = sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  const cols = detectColumns_(values[0]);

  let targetRow = requestedRow;
  const rowValid =
    targetRow >= 1 &&
    targetRow <= lastRow &&
    (!expectedWord || cleanWord_(values[targetRow - 1][cols.wordCol]) === expectedWord);

  if (!rowValid && expectedWord) {
    // 행이 추가/삭제되어 번호가 밀린 경우 단어로 다시 탐색
    targetRow = -1;
    for (let r = cols.start; r < values.length; r++) {
      if (cleanWord_(values[r][cols.wordCol]) === expectedWord) {
        targetRow = r + 1;
        break;
      }
    }
  }

  if (targetRow < 1 || targetRow > lastRow) {
    throw new Error('해당 단어 행을 찾을 수 없습니다: ' + expectedWord);
  }

  const colorColCount = Math.max(cols.wordCol + 1, cols.meaningCol + 1, lastCol);
  sheet.getRange(targetRow, 1, 1, colorColCount).setBackground(flagged ? YELLOW_HEX : null);
  return targetRow;
}
