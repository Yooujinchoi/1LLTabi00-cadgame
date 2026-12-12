# ⚡ 우정파괴전

친구끼리만 하는 브라우저 카드 배틀 게임. PC·모바일 모두 됩니다.
서버 없이 GitHub Pages에 올리기만 하면 돼요 (PeerJS로 브라우저끼리 직접 연결).

## 깃허브에 올리기
1. GitHub에서 새 저장소 만들기 (예: `ufjeon`)
2. 이 폴더의 파일을 전부 업로드 (`index.html`, `README.md`, `css/`, `js/`, `sounds/`, `cards/`) — `.claude/` 폴더는 안 올려도 됩니다
3. 저장소 **Settings → Pages → Build and deployment**
   - Source: `Deploy from a branch`
   - Branch: `main` / `/ (root)` → Save
4. 1~2분 뒤 `https://<아이디>.github.io/ufjeon/` 주소로 접속

## 노는 법
- 닉네임 입력 + 📷 사진 등록 (사진은 내 기기에만 저장되고, 방에 들어갈 때 친구들에게 전송돼요)
- **방 만들기** → 4자리 코드나 초대 링크를 친구에게 공유
- 친구는 코드 입력 후 **들어가기**
- 방장은 봇을 추가해서 인원을 채울 수 있어요 (최대 8명)
- **봇전**: 혼자 봇들이랑 연습

## 파일 구조
| 파일 | 내용 |
|---|---|
| `js/cards.js` | 카드 목록 — 숫자만 바꿔서 밸런스 조절 |
| `js/engine.js` | 게임 규칙 + 봇 AI (방장 기기에서 계산) |
| `js/app.js` | 화면, 방 만들기/입장, 네트워크 |
| `js/version.js` | 게임 버전 + 업데이트 내역 (업데이트할 때 여기 버전과 `index.html`의 `?v=` 숫자를 같이 올리기) |
| `js/sound.js` | 효과음 재생 |
| `js/firebase-config.js` | Firebase 설정값 (공개돼도 되는 값) |
| `js/account.js` | 로그인(구글·아이디), 고유번호 발급, 관리자 기능 |
| `firestore.rules` | Firestore 보안 규칙 — 콘솔 **Firestore → 규칙** 탭에 붙여넣고 게시 |
| `css/style.css` | 디자인 |
| `cards/` | 친구 사진 카드 그림 |
| `sounds/` | 효과음 파일 |

## 효과음
`sounds/` 폴더의 효과음은 [Kenney](https://kenney.nl)의 Impact Sounds, RPG Audio, Casino Audio, Interface Sounds에서 골랐어요.
전부 CC0(퍼블릭 도메인)라 자유롭게 써도 됩니다. 다른 소리로 바꾸려면 같은 이름의 `.ogg` 파일로 덮어쓰거나 `js/sound.js`의 목록을 고치세요.

## 알아둘 점
- 방장이 나가면 방이 끝나요. 게임 중 다른 사람이 나가면 봇이 대신 플레이합니다.
- 무료 PeerJS 공개 서버로 연결해요. 아주 드물게 일부 모바일 데이터망에서 연결이 안 될 수 있어요 (그럴 땐 와이파이로).
