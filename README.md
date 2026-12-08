# Eng-Study

개인용 30일 영어 단어 학습 웹앱입니다. 모든 학습 데이터는 사용자가 직접 `data/` 폴더에 넣어 사용하며, 외부 사이트에서 데이터를 내려받지 않습니다. (`data/` 폴더는 `.gitignore`에 포함되어 있습니다.)

## 파일 넣는 위치

### 1. 단어 CSV 파일 (UTF-8)
아래 두 방식 중 하나를 선택해 `data/`에 넣으세요.

- **Day별 파일**: `data/words/day01.csv` ~ `data/words/day30.csv`
  - 컬럼: `word,meaning,example,example_ko`
  - 원본 `data/source/yellow.xlsx`를 `data/words/dayNN.csv`로 변환해 사용하며, 빈 예문/해석은 `python3 scripts/add-examples.py [--model gemini-4-hydrogen-low] [--days 1-30]`로 채울 수 있습니다. (이미 채워진 Day는 건너뜁니다.)
- **통합 파일**: `data/words.csv` (또는 `data/words/words.csv`)
  - 컬럼: `day,word,meaning,example`

예시 파일은 `samples/` 폴더에서 확인할 수 있습니다.

### 2. 음성 MP3 파일 (선택)
- **단어별 음원**: `data/audio/day01/단어.mp3` (예: `data/audio/day01/lumina.mp3` — 파일명이 `word`와 일치하면 자동 연결)
- **Day 전체 트랙**: `data/audio/day01.mp3` ~ `data/audio/day30.mp3`

## 실행 및 빌드

```bash
npm install
npm run dev
```

프로덕션 빌드 및 타입 체크:

```bash
npm run typecheck
npm run build
```

## 단축키 (학습 화면)
- `Space`: 음원 재생 / 일시정지
- `Enter`: 가려진 뜻(또는 단어) 보기 / 다시 가리기
- `H`: 가리기 전환 (없음 → 뜻 → 단어)
- `←` / `→`: 이전 / 다음 단어

## 가리기 (암기 모드)
학습 화면의 **가리기** 탭에서 `없음` / `뜻` / `단어` 를 고르면 그쪽이 가려진 채로 카드가 나옵니다. 가려진 칸을 탭하거나 `Enter` 를 누르면 그 단어만 보이고, 다음 단어로 넘어가면 다시 가려집니다. `단어` 를 가리면 영어 예문도 함께 가려집니다. 선택은 브라우저에 저장되어 다음에도 유지됩니다.
