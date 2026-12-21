# ADVICEMAX

DJMAX RESPECT V 용 선곡 도우미입니다. **V-Archive** 기록을 가져와서
랜덤 선곡, 맞춤 곡 추천, 실력 어드바이스를 **게임 위 오버레이(인게임)** 와 **데스크톱 앱(아웃게임)** 에서 보여 줍니다.

> NEOWIZ 사와 무관한 개인 앱입니다 (맨 아래 "안내" 참고).
> 비공식 팬 도구입니다. 게임 파일이나 메모리를 건드리지 않고, 키 입력을 흉내 내지도 않습니다.
> V-Archive에 공개된 기록만 읽고, 기록 등록은 사용자가 직접 넣은 점수만 올립니다.

## 기능

| | 아웃게임 (앱) | 인게임 (오버레이) |
|---|---|---|
| 🎲 랜덤 선곡 | 버튼 · 난이도 · 레벨 · 보유 DLC · 플레이 상태(미플레이 / 맥콤 아님 / 퍼펙트 아님) · 점수 미만 · 방식(완전 랜덤 / 낮은 점수 우선 / 미플레이 우선) · 곡 수 · 최근 N곡 제외 · 곡당 1패턴 | 단축키 한 번으로 뽑아서 표시 |
| ✨ 곡 추천 | 성과 올리기 · 한 단계 도전 · 안정권 미플레이 · MAX COMBO 노리기 · 퍼펙트 직전 | 단축키로 추천을 하나씩 넘겨 보기 |
| 📈 어드바이스 | 버튼별 안정권·도전 상한 레벨, 약한 레벨, 콤보 안정성, 97~99% 정체, 버튼 편중, TOP50 컷, 최근 활동, 레벨별 표. 조언마다 "이 조건으로 랜덤" 버튼 | 뽑은 패턴에 맞춘 한 줄 조언과 목표 점수 |
| 📷 결과 화면 기록 | 설정에서 자동 저장 · 테스트 | 결과 화면에서 **Insert** → 캡처 → 곡·패턴·점수·MAX COMBO 인식 → 저장 → (켜 두면) V-Archive 업로드. 캡처 이미지는 인식 직후 삭제 |
| 📝 자체 클라이언트 | V-Archive 없이 플레이 기록을 직접 저장 · 플레이 로그 · JSON 내보내기/가져오기. V-Archive 기록과 합쳐서(높은 점수, MAX COMBO 는 어느 쪽이든) 추천·어드바이스에 반영 | 플레이 직후 점수 · MAX COMBO 입력 → 바로 저장 (Enter) |
| 🔗 V-Archive (선택) | 닉네임으로 4/5/6/8B 기록 불러오기, 곡 DB 갱신, 기록 등록 | 점수 저장할 때 "V-Archive" 체크를 켜면 함께 등록 |

### 기본 단축키 (설정에서 변경 가능)

| 단축키 | 동작 |
|---|---|
| `Insert` | 결과 화면 기록 (V-Archive 클라이언트와 같은 키) |
| `Ctrl+Alt+R` | 랜덤 선곡 (오버레이에 표시) |
| `Ctrl+Alt+N` | 다음 추천 |
| `Ctrl+Alt+O` | 오버레이 표시 / 숨김 |
| `Ctrl+Alt+L` | 클릭 통과 전환 (켜면 마우스가 게임으로 감) |

**게임은 "전체 창(테두리 없는 창)" 모드로 실행하세요.** 전체 화면(독점) 모드에서는 Windows 특성상 다른 창이 게임 위에 보이지 않습니다.

## 설치

[Releases](https://github.com/jkyou1127-ship-it/DMRV_RS_AD/releases)에서 `ADVICEMAX-Setup-버전.exe`를 받아 실행하세요.
설치 위치를 고를 수 있고, 바탕 화면과 시작 메뉴에 바로가기가 생깁니다. 서명이 없는 설치 파일이라 처음에 Windows SmartScreen 경고가 뜰 수 있습니다 ("추가 정보" → "실행").

### 자동 업데이트

- **앱:** 켤 때와 켜 둔 동안 6시간마다 Releases에서 새 버전을 확인해 뒤에서 받아 둡니다. 다 받으면 OPTION의 "재시작해서 설치"를 누르거나, 앱을 끌 때 설치됩니다. OPTION에서 끌 수 있습니다.
- **곡 DB:** 켤 때(하루 지났으면)와 켜 둔 동안 6시간마다 V-Archive에서 다시 받습니다. 새 곡이 늘면 알려 줍니다.

### 새 버전 내기 (개발자용)

`package.json`의 `version`을 올리고 같은 이름의 태그를 올리면, GitHub Actions가 Windows에서 설치 파일을 만들어 Releases에 올립니다. 설치된 앱은 그걸 보고 업데이트합니다.

```bash
npm version patch
```

```bash
git push --follow-tags
```

## 실행 (개발)

Node.js 20 이상이 필요합니다.

```bash
npm install
```

```bash
npm start
```

Windows 설치 파일 만들기 (결과: `dist/ADVICEMAX-Setup-버전.exe`):

```bash
npm run dist
```

처음 실행하면 V-Archive에서 곡 DB를 받습니다. **설정** 탭에서 닉네임을 넣고 "기록 불러오기"를 누르면 추천과 어드바이스가 켜집니다.
V-Archive 쪽 기록이 공개 상태여야 불러올 수 있습니다.

### 결과 화면 기록 (Insert)

결과 화면에서 Insert 를 누르면:

1. 오버레이를 잠깐 숨기고 게임 화면을 캡처합니다.
2. 캡처를 임시 파일로 저장해 OCR(tesseract.js, 한국어+영어, PC 안에서만 처리)로 읽고, **읽자마자 파일을 지웁니다.**
3. 곡 이름은 곡 DB와 비교해 찾고, "6B MAXIMUM" 같은 줄에서 버튼·난이도를, `99.37%` 에서 점수를, `BREAK 0` 이나 `PERFECT PLAY` 에서 MAX COMBO 를 읽습니다. 직전에 오버레이에 띄운 곡이 있으면 힌트로 씁니다.
4. 확실하게 읽히면 바로 저장하고 (V-Archive 업로드를 켜 두었다면 같이 올림), 애매하면 오버레이에 값을 띄워 확인 후 저장합니다.

V-Archive 클라이언트를 함께 켜 두면 Insert 키가 겹쳐서 등록에 실패할 수 있습니다. 그럴 땐 설정에서 키를 바꾸세요.
OCR 은 실제 게임 결과 화면으로 아직 맞춰 보지 않았습니다. 인식이 자주 틀리면 "자동 저장"을 끄고 확인 후 저장하세요.

### 테마

설정의 테마에서 기본 테마(RESPECT · TECHNIKA · NIGHT · PAPER)를 고르거나 테마 파일(JSON)을 불러옵니다.
"현재 테마 내보내기"로 받은 파일을 고쳐서 다시 불러오면 됩니다. 앱과 오버레이에 같이 적용됩니다.

```json
{ "name": "내 테마", "vars": { "bg": "#050505", "panel": "#101010", "accent": "#00d2ff", "accent-2": "#ffd400" } }
```

쓸 수 있는 키: `bg` `panel` `panel-2` `line` `text` `muted` `accent` `accent-2` `ok` `warn` `err` `nm` `hd` `mx` `sc` `radius` `overlay-bg`

### 자체 기록 (V-Archive 계정 없이)

오버레이나 **검색 · 기록 입력** 탭에서 점수와 MAX COMBO 를 넣고 "기록 저장"(또는 Enter)을 누르면 ADVICEMAX 에 저장됩니다.
**내 기록** 탭에서 플레이 로그를 보고, JSON 으로 내보내거나 다른 PC 에서 가져올 수 있습니다.
곡 목록은 V-Archive 의 공개 곡 DB(`songs.json`, 계정 불필요)를 씁니다.

### ADVICEMAX 기록을 V-Archive로 옮기기

RECORD 탭의 "V-ARCHIVE로 보내기"에 V-Archive에 없거나 V-Archive보다 높은 기록만 모여 있습니다.
"전부 보내기" 또는 고른 것만 "선택한 것 보내기"로 한꺼번에 올립니다. 이미 같은 값으로 보낸 기록은 다시 안 나옵니다. 토큰이 틀리면 거기서 멈춥니다.

### V-Archive 등록 (선택)

점수를 저장할 때 V-Archive에도 올리려면 설정의 "기록 등록용 계정"에 V-Archive **userNo** 와 **계정 토큰** 을 넣으세요.
"V-Archive" 체크를 켜고 저장하면 로컬 저장 후 V-Archive 에도 등록합니다 (등록이 실패해도 로컬 기록은 남습니다). 토큰은 이 PC에만 저장되며, 가능하면 OS 암호화(Electron `safeStorage`)로 보관합니다.

## 쓰는 V-Archive API

공개 API 안내: <https://v-archive.net/info/manual/api>

| 용도 | 요청 |
|---|---|
| 곡 DB | `GET /db/songs.json` |
| 버튼별 기록 | `GET /api/v2/archive/{닉네임}/button/{4\|5\|6\|8}` |
| 기록 등록 | `POST /client/open/{userNo}/score` (헤더 `Authorization: 토큰`) |

## 추천 · 어드바이스는 이렇게 계산합니다

- **안정권 레벨**: 평균 97% 이상을 꾸준히(2개 이상) 내는 가장 높은 레벨
- **도전 상한**: 평균 90% 이상을 내는 가장 높은 레벨
- NM/HD/MX 와 SC 는 레벨 척도가 달라서 따로 계산합니다 (버튼마다 따로).
- **성과 올리기**: `maxDjpower - djpower` 여유의 40% 정도를 현실적인 향상치로 보고, TOP50 안이면 그만큼, 밖이면 컷을 넘는 만큼을 이득으로 계산합니다. 안정권+1 레벨보다 높으면 한 레벨마다 0.6배로 줄입니다.
- **약한 레벨**: 기록이 3개 이상인 레벨 중 주변 레벨 평균보다 1%p 이상 낮거나, 더 높은 레벨보다 0.5%p 이상 낮은 레벨

모두 추정치이며, 기록이 많을수록 정확해집니다.

## 구조

```
src/core/      기능 로직 (Electron 없이 테스트 가능)
  songs.js       songs.json → 패턴 목록
  records.js     V-Archive 기록 정규화
  random.js      랜덤 선곡 (필터, 가중치, 곡당 1패턴)
  analysis.js    레벨별 통계, 실력 추정, TOP50 컷
  recommend.js   곡 추천
  advice.js      어드바이스, 패턴별 조언
  ocr-parse.js   결과 화면 OCR 텍스트 해석
  varchive.js    V-Archive API 클라이언트
  engine.js      상태 · 저장 · 기능 묶음
src/main/      Electron 메인 프로세스 (창, 오버레이, 전역 단축키, IPC, 저장, capture.js: 캡처+OCR)
src/renderer/  앱 화면(app) · 오버레이 화면(overlay)
test/          단위 테스트 (가짜 데이터)
```

## 안내

해당 앱은 DJMAX IP를 이용한 개인 앱이며 NEOWIZ 사와 무관합니다.
DJMAX IP의 출처 © NEOWIZ, DJMAX. All rights reserved.

본 앱에는 AI 생성 콘텐츠가 포함되어 있으며 개발에 AI가 관여했습니다.

데이터는 `%APPDATA%/advicemax/data` 에 JSON으로 저장됩니다. 환경 변수 `ADVICEMAX_DATA_DIR` 로 위치를 바꿀 수 있습니다.

```bash
npm test
```
