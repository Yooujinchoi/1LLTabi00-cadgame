# 화면 정리 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 처음 화면을 메뉴 3개로, 게임 중 기록을 한 줄로 정리하고, 봇이 사람처럼 들쭉날쭉한 속도로 행동하게 한다.

**Architecture:** 빌드 없는 정적 사이트(`index.html` + `js/app.js` + `css/style.css`). 처음 화면은 `#title` 안에 메뉴 화면과 두 개의 하위 화면을 두고 `data-menu` 값으로 전환. 기록 한 줄은 `renderGame`에서 만들고, 전체 기록은 기존 업데이트 내역 창(`.dex` 대화상자) 모양을 재사용한 새 창에 그린다. 봇 박자는 `scheduleBot`의 대기 시간 계산만 바꾼다.

**Tech Stack:** 순수 HTML/CSS/JS, 로컬 서버 `tools/serve.ps1` (http://localhost:8765/), 테스트는 브라우저 콘솔 스크립트(테스트 프레임워크 없음).

**Spec:** `docs/superpowers/specs/2026-12-14-ui-cleanup-design.md`

## Global Constraints
- 게임 규칙·카드 수치는 바꾸지 않음 (`js/engine.js`, `js/cards.js` 변경 없음).
- 굵은 테두리·스티커 카드·노랑/하늘 색·기존 글꼴 유지. 기존 `.btn`, `.btn-sun`, `.btn-sky`, `.panel`, `.dex` 스타일 재사용.
- 기존 기능은 모두 남김 (한 번 더 눌러서라도 닿게).
- 버전 1.25.0: `js/version.js`의 `GAME_VERSION`, `CHANGELOG` 맨 위, `index.html`의 `?v=` 8군데.
- 업데이트 내역에는 친구들이 보는 변경만, 테스트 이야기 금지.
- 테스트는 로그인 없이 봇 게임으로. 효과음 볼륨 5 (`localStorage.setItem('uf_volume','0.05'); Sfx.setVolume(0.05)`).
- 봇 박자: 차례 2.2~2.8초, 막기 1.5초(+사진 카드 연출 시간), 약 15% 확률로 뜸 들이기 → 차례 4~7초, 막기 3~4.5초.

## Review Focus
- 초대 링크(`?room=ABCD`)로 들어옴 → "친구랑 하기" 화면이 열리고 코드칸에 ABCD. (Task 1 테스트)
- 게임 끝나고 "처음으로"/나가기로 돌아옴 → 메뉴 화면(하위 화면이 아님)으로 복귀. (Task 1 테스트)
- 기록이 비었을 때(게임 막 시작) 한 줄 칸 → "전투 시작!" 표시, 빈 칸이나 오류 없음. (Task 2 테스트)
- 게임 중 나갔다가 새 게임 → 기록 창이 열린 채 남지 않음. (Task 2 테스트)
- 봇 차례 도중 게임을 나감 → 남은 타이머가 새 게임에 끼어들지 않음 (`App.game !== g` 확인 유지). (Task 3 테스트)

---

### Task 1: 처음 화면 메뉴 3개

**Files:**
- Modify: `index.html` (`#title` 섹션, 약 84~140줄)
- Modify: `js/app.js` (`init()` 안 이벤트 연결, `leave()`, `?room=` 처리 약 1775줄)
- Modify: `css/style.css` (끝에 추가)

**Interfaces:**
- Produces: `showMenu(name: 'home' | 'friends' | 'bots'): void` — `#title` 안의 `[data-menu]` 블록 중 하나만 보이게.
- Produces: 봇 수는 `#botCount`를 `[data-bots]` 버튼 줄(1~5, 기본 3)로 대체, 값은 `App.botCount: number`, 시작 버튼 `#btnBot`은 `startBotGame(App.botCount)`.
- 기존 id 유지: `#nameInput`, `#avatarFile`, `#myAvatar`, `#myNum`, `#btnAdmin`, `#btnLogout`, `#myCodeInput`, `#btnCreate`, `#codeInput`, `#btnJoin`, `#btnBot`, `#btnDex`, `#voidSelTitle`, `[data-install]`, `.rules`.

- [ ] **Step 1: 콘솔 테스트 작성 (실패 확인용)**

```js
showMenu('home');
console.assert(!document.querySelector('[data-menu="home"]').classList.contains('hidden'));
console.assert(document.querySelector('[data-menu="friends"]').classList.contains('hidden'));
showMenu('friends');
console.assert(!$('#btnCreate').closest('.hidden') && !$('#codeInput').closest('.hidden'));
showMenu('bots');
console.assert(!$('#btnBot').closest('.hidden') && !$('#voidSelTitle').closest('.hidden'));
console.assert(document.querySelectorAll('[data-bots]').length === 5);
```

- [ ] **Step 2: 실행해서 실패 확인** — 브라우저 콘솔에서 실행 → `showMenu is not defined`.

- [ ] **Step 3: 구현**
  - 맨 위 내 정보 줄: 작은 사진(누르면 사진 고르기) + 닉네임 칸 + 번호/관리자/로그아웃.
  - `data-menu="home"`: 큰 스티커 버튼 3개 `👥 친구랑 하기`(노랑), `🤖 봇이랑 연습`(하늘), `📖 카드 도감`(흰색) + 설치 버튼 + 규칙.
  - `data-menu="friends"`: `← 뒤로`, `방 만들기`(큰 노랑), `방 코드 [____] 들어가기`, `<details>코드 직접 정하기</details>` 안에 `#myCodeInput`.
  - `data-menu="bots"`: `← 뒤로`, 봇 수 버튼 줄 1~5, `#voidSelTitle`, `연습 시작`.
  - 메뉴 전환에 짧은(150ms 정도) 등장 애니메이션, `prefers-reduced-motion`이면 없음.
  - `leave()` 끝에서 `showMenu('home')`. `?room=` 있으면 `showMenu('friends')` + 코드 채움.

- [ ] **Step 4: Step 1 테스트 + Review Focus 테스트 통과 확인**

```js
// 나가기 후 메뉴로
showMenu('bots'); startBotGame(1); clearTimeout(App.botTimer); leave();
console.assert(!document.querySelector('[data-menu="home"]').classList.contains('hidden'));
```
그리고 `http://localhost:8765/?room=ABCD` 로 열어 `#codeInput.value === 'ABCD'` 이고 friends 화면이 보이는지 확인. 스크린샷으로 모양 확인.

- [ ] **Step 5: 커밋** — `git commit -m "처음 화면을 메뉴 3개로 정리"`

### Task 2: 기록 한 줄 + 📜 기록 창

**Files:**
- Modify: `index.html` (게임 topbar에 `#btnLog`, `#notes` 아래에 `#logDlg` 대화상자, `#log` 자리 유지)
- Modify: `js/app.js` (`logLine`, `renderLog`, `renderGame`, `leave`)
- Modify: `css/style.css`

**Interfaces:**
- Produces: `lastLine(v): string` — 가장 최근 의미 있는 기록 한 줄 HTML (`turn`·`learn`·`start` 제외한 마지막 항목; 없으면 "전투 시작!"). 같은 차례에 `learn`이 있으면 끝에 `<span class="pill sk">📖 스킬 배움</span>`.
- Produces: `openLog(): void`, `closeLog(): void` — `#logDlg`에 `renderLog(v)` 결과(전체 차례) 표시.
- Changes: `logLine`의 `learn` 줄에서 "이제 MP만 있으면…" 설명 문장 제거.

- [ ] **Step 1: 콘솔 테스트 작성**

```js
startBotGame(2); clearTimeout(App.botTimer);
console.assert($('#log').querySelectorAll('.ll').length === 1);   // 한 줄만
console.assert(/전투 시작/.test($('#log').textContent));           // 시작 직후
openLog(); console.assert(!$('#logDlg').classList.contains('hidden'));
leave(); startBotGame(2); clearTimeout(App.botTimer);
console.assert($('#logDlg').classList.contains('hidden'));        // 새 게임엔 닫혀 있음
leave();
```

- [ ] **Step 2: 실행해서 실패 확인** — `openLog is not defined`.

- [ ] **Step 3: 구현** — `#log`에는 `lastLine(App.view)`만 (아바타 xs + 한 줄, 큰 글씨). `#btnLog`(📜)는 채팅 버튼 옆. 창은 `#notes`와 같은 `.dex`/`.dex-box` 모양, ✕·바깥 클릭·Esc로 닫힘. `leave()`에서 `closeLog()`.

- [ ] **Step 4: 테스트 통과 + 봇 몇 차례 진행 후 스크린샷으로 한 줄 모양 확인**

- [ ] **Step 5: 커밋** — `git commit -m "게임 기록을 한 줄로, 전체 기록은 📜 창으로"`

### Task 3: 봇 박자 + 생각 중 표시

**Files:**
- Modify: `js/app.js` (`scheduleBot` 약 368줄, `seatHTML`)
- Modify: `css/style.css`

**Interfaces:**
- Produces: `botDelay(phase: 'action' | 'defend', showcaseMs: number, rnd = Math.random): number` — 순수 함수.
  - 뜸 들이기 여부: `rnd() < 0.15`.
  - action: 보통 2200~2800, 뜸 4000~7000. defend: 보통 1500 + showcaseMs, 뜸 3000~4500 + showcaseMs.
- Produces: 봇 차례(또는 봇이 막는 중)일 때 그 봇 자리에 `<span class="thinking">생각 중…</span>` (점 세 개가 깜빡이는 작은 애니메이션, reduced-motion이면 정지).

- [ ] **Step 1: 콘솔 테스트 작성**

```js
const seq = (a) => { let i = 0; return () => a[i++]; };
let d = botDelay('action', 0, seq([0.5, 0]));   console.assert(d >= 2200 && d <= 2800);
d = botDelay('action', 0, seq([0.1, 1]));       console.assert(d >= 4000 && d <= 7000);
d = botDelay('defend', 900, seq([0.5]));        console.assert(d === 2400);
d = botDelay('defend', 0, seq([0.1, 0]));       console.assert(d >= 3000 && d <= 4500);
const ds = Array.from({ length: 2000 }, () => botDelay('action', 0));
const slow = ds.filter((x) => x >= 4000).length / ds.length;
console.assert(slow > 0.1 && slow < 0.2);
```

- [ ] **Step 2: 실행해서 실패 확인** — `botDelay is not defined`.

- [ ] **Step 3: 구현** — `scheduleBot`의 `delay` 계산을 `botDelay(g.phase, showcase)`로 교체. `App.game !== g` 확인은 그대로.

- [ ] **Step 4: 테스트 통과 + Review Focus**

```js
startBotGame(3); /* 봇 차례 오면 */ leave(); startBotGame(1);
// 이전 게임 타이머가 새 게임 상태를 바꾸지 않는지: 3초 기다린 뒤 App.game.log 길이가 새 게임 것만인지 확인
```
봇 자리에 "생각 중…"이 뜨는지 스크린샷 확인.

- [ ] **Step 5: 커밋** — `git commit -m "봇이 사람처럼 들쭉날쭉한 박자로 행동"`

### Task 4: 버전 올리기 + 전체 확인 + 배포

**Files:**
- Modify: `js/version.js`, `index.html` (`?v=` 8군데), `개발노트.md`

- [ ] **Step 1:** `GAME_VERSION = '1.25.0'`, CHANGELOG 맨 위:
  - `처음 화면 정리: 👥 친구랑 하기 / 🤖 봇이랑 연습 / 📖 카드 도감 메뉴로 나눴어요`
  - `게임 중 기록은 방금 일어난 일 한 줄만 보여요. 지난 기록은 위쪽 📜 버튼으로 볼 수 있어요`
  - `봇이 사람처럼 생각할 시간을 갖고 움직여요 (가끔은 오래 고민해요)`
- [ ] **Step 2:** 봇끼리 500판 (`Engine.create`/`botAction`/`apply`) → 오류 0, 멈춤 0, 카드 장수 그대로. 콘솔 오류 없음.
- [ ] **Step 3:** 개발노트에 화면 구조(`showMenu`, `lastLine`, `botDelay`) 한 단락.
- [ ] **Step 4:** 커밋 → `git push origin main` → 게임 주소 `js/version.js`가 1.25.0인지 확인.
