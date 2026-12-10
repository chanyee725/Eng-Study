# Eng-Study

개인용 영단어 Chrome 확장 프로그램(사이드 패널)입니다. **암기** 탭에서 Day별 단어를 가리기(`영어` / `뜻`)로 외우고 부족한 단어를 체크하며, **시험** 탭에서 단어를 보고 뜻을(또는 뜻을 보고 단어를) 입력합니다.

## 웹앱: 노랭이 보카 (`web/`)

예전 웹앱 화면(Day 카드, 클래스카드식 플래시카드, 퀴즈, 오답 노트)을 `web/`에 두고 Vercel에 배포합니다. 단어는 아래 Apps Script 웹 앱에서 불러옵니다.

- 처음 열면 오른쪽 위 **⚙**에 Apps Script 웹 앱 URL(`.../exec`)을 넣습니다. Vercel 환경 변수 `VITE_SCRIPT_URL`(선택 `VITE_SCRIPT_TOKEN`)을 넣어 두면 기본값이 됩니다. `VITE_PASSCODE`를 넣으면 비밀번호 화면이 켜집니다.
- **오답 노트 = 시트의 노란색 행**입니다. 체크에서 *몰라요*나 퀴즈 오답이면 노란색이 칠해지고, 오답 퀴즈를 2번 연속 맞히면 지워집니다.
- 발음은 브라우저 음성(TTS)으로 읽습니다. 시트의 다른 열(발음 메모 등)은 뜻 아래에 보입니다.

```bash
npm run dev:web        # 로컬 미리보기
npm run build:vercel   # dist-vercel/ 로 빌드
npx vercel --prod      # 배포
```

## Google Drive 연동 (Apps Script)

Google 스프레드시트를 연결하면 빌드 없이 단어를 실시간으로 불러오고, **부족한 단어 체크 시 해당 시트 행의 배경색이 노란색(`#ffe599`)으로 자동 반영**(양방향 동기화)됩니다.

### 1. Google 스프레드시트 준비 (둘 중 택 1)

- **방법 A — 스프레드시트 1개 + Day별 탭 (추천, 빠름)**
  - 스프레드시트 하나에 시트 탭을 `Day 1`, `Day 2`, … 이름으로 만듭니다.
  - 해당 스프레드시트 메뉴에서 **확장 프로그램 → Apps Script**를 열고 [`apps-script/Code.gs`](apps-script/Code.gs) 내용을 붙여넣습니다. (`FOLDER_ID = ''` 유지)
- **방법 B — 드라이브 폴더 1개 + Day별 스프레드시트 파일**
  - 기존 `.xlsx` 파일을 Google 드라이브에서 열고 **파일 → Google 스프레드시트로 저장**으로 변환합니다 (`Day - 1`, `Day - 2`, …).
  - [script.google.com](https://script.google.com)에서 새 프로젝트를 만들고 [`apps-script/Code.gs`](apps-script/Code.gs) 내용을 붙여넣은 뒤, `FOLDER_ID`에 해당 폴더 ID(`/folders/<ID>`)를 입력합니다.

### 2. 웹 앱 배포

1. Apps Script 편집기 오른쪽 위 **배포 → 새 배포**
2. 유형: **웹 앱**
3. 다음 사용자 권한으로 실행: **나**
4. 액세스 권한이 있는 사용자: **모든 사용자**
5. **배포** 후 발급된 웹 앱 URL(`https://script.google.com/macros/s/.../exec`) 복사
   - 보안을 원하면 `Code.gs`의 `API_TOKEN`에 원하는 문자열을 넣고 확장 프로그램 설정에도 동일하게 입력합니다.

### 3. 확장 프로그램에 연결

1. 사이드 패널 오른쪽 위 **설정(⚙)** 버튼 클릭
2. 복사한 **Apps Script 웹 앱 URL** (및 설정했다면 토큰) 입력 후 **저장 및 동기화**

### 4. 웹 앱으로도 보기 (선택)

같은 Apps Script 배포 URL을 브라우저(휴대폰 포함)에서 열면 확장 프로그램과 같은 화면이 뜹니다.

1. `npm run build:web` → `apps-script/Index.html` 생성
2. Apps Script 편집기에서 **파일 + → HTML** 로 `Index` 파일을 만들고 `apps-script/Index.html` 내용을 통째로 붙여넣기
3. `Code.gs`도 최신 내용으로 바꾼 뒤 **배포 → 배포 관리 → 수정 → 버전: 새 버전 → 배포** (URL은 그대로 유지)
4. 웹 앱 URL(`.../exec`)을 브라우저로 열기. 웹 앱에서는 URL 설정 없이 바로 연결되고, `API_TOKEN`을 썼다면 설정(⚙)에 토큰만 입력합니다.

> 확장 프로그램은 `?api=1`을 붙여 JSON을 받습니다. `Code.gs`를 바꿨다면 확장 프로그램도 `npm run build`로 다시 빌드하세요.

---

## 로컬 단어 파일 (오프라인 폴백)

Google Drive를 연결하지 않으면 `data/` 폴더의 엑셀 파일을 사용합니다. `data/`는 `.gitignore`에 있어 커밋되지 않습니다.

- 파일 이름에 Day 번호를 넣습니다: `Day - 1.xlsx`, `Day - 2.xlsx`, … `Day - 30.xlsx`
- 첫 번째 시트만 읽습니다. 1행 헤더에 `영단어`와 `뜻`이 있으면 그 열을 쓰고, 없으면 처음 두 칸을 단어·뜻으로 봅니다.
- 단어 앞 번호(`1. resume`)와 끝의 `( 2 )` 표시는 지웁니다. 다른 열에 적은 메모(발음 등)는 함께 보여 줍니다.

## 듣기용 MP3 (Day별)

`data/`의 `Day - N.xlsx`마다 `audio/Day-NN.mp3`를 만듭니다. 단어마다 **영어 → 잠깐 쉼 → 한국어 뜻 → 쉼** 순서로 읽으니, 폰 음악 앱 등에서 전체 반복으로 들으면 됩니다.

```bash
uv run scripts/make_audio.py            # data/의 모든 Day
uv run scripts/make_audio.py --day 2 3  # 일부 Day만
uv run scripts/make_audio.py --gap 1 --next 2   # 쉼 길이(초) 조절
```

- `uv`와 `ffmpeg`가 필요합니다. 음성은 Microsoft Edge TTS로 만들며, 단어와 뜻 텍스트만 전송됩니다.
- 뜻의 괄호 안 설명은 읽지 않습니다. 만든 음성 조각은 `audio/.cache`에 남아, 다시 만들 때 바뀐 단어만 새로 만듭니다.
- Google 스프레드시트에만 있는 Day는 **파일 → 다운로드 → Microsoft Excel(.xlsx)** 로 받아 `data/Day - N.xlsx`로 넣은 뒤 실행합니다.
- 만든 파일은 `web/public/audio/`에도 복사되어(`index.json` 포함), 다음 Vercel 배포 때 웹앱 오른쪽 위 **🎧 듣기**에서 재생됩니다. 폰에서는 "전체"(모든 Day 반복) 또는 Day 하나(그 Day 반복)를 고르면 됩니다.
- `audio/`, `web/public/audio/`는 `.gitignore`에 있어 커밋되지 않습니다.

## 설치 (한 번)

```bash
npm install
npm run build
```

1. Chrome에서 `chrome://extensions` 열기
2. 오른쪽 위 **개발자 모드** 켜기
3. **압축해제된 확장 프로그램을 로드합니다** → 이 저장소의 `dist/` 폴더 선택
4. 툴바의 확장 아이콘(필요하면 고정)을 누르면 사이드 패널이 열립니다.

## 채점

- 단어 → 뜻: 뜻을 쉼표로 나눈 것 중 하나만 맞아도 정답입니다. 띄어쓰기와 괄호 안 설명은 무시합니다.
- 뜻 → 단어: 대소문자를 무시합니다. 같은 Day에 뜻이 같은 단어가 여럿이면 어느 것이든 정답입니다.
- 오답이 사실상 맞으면 **맞은 걸로**를 누릅니다. 끝나면 **틀린 것만 다시**로 오답만 다시 풉니다.

## 개발

```bash
npm run dev       # 브라우저에서 화면 미리보기 (data/ 변경 시 자동 새로고침)
npm run typecheck
```
