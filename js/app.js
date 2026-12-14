/* =========================================================
   화면 + 네트워크
   - 서버 없이 PeerJS(WebRTC)로 브라우저끼리 직접 연결합니다.
   - 방장 = 게임 계산 담당. 나머지는 행동만 보내고 결과 화면을 받습니다.
   ========================================================= */
'use strict';

const PEER_PREFIX = 'ufjeon-v1-';
const MAX_PLAYERS = 8;
// 봇 이름 = 수식어 + 친구 이름 (여기 목록만 고치면 돼요)
const FRIEND_NAMES = ['김울', '윤서호', '나찬', '김민준', '김승현', '용상엽'];
const BOT_ADJ = ['뚱뚱한', '배고픈', '졸린', '삐진', '억울한', '수상한', '잘난척하는', '겁많은', '느끼한', '시끄러운', '방구뀐', '눈치없는'];
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
function makeBotName(lobby) {
  const used = new Set(lobby.map((p) => p.name));
  // 아직 안 쓴 친구 이름을 먼저 고름
  const fresh = FRIEND_NAMES.filter((f) => !lobby.some((p) => p.isBot && p.name.endsWith(' ' + f)));
  const pool = fresh.length ? fresh : FRIEND_NAMES;
  for (let i = 0; i < 100; i++) {
    const name = `${pick(BOT_ADJ)} ${pick(pool)}`;
    if (!used.has(name)) return name;
  }
  return `${pick(BOT_ADJ)} ${pick(pool)}`;
}
const AV_COLORS = ['#ffd23f', '#ff6b3d', '#35d49a', '#5cc8ff', '#9b6bff', '#ff4f8b'];

const $ = (s) => document.querySelector(s);

const App = {
  name: '', avatar: null,
  myId: null,
  mode: null,          // 'local'(봇전) | 'host'(방장) | 'client'(참가자)
  peer: null,
  conns: new Map(),    // 방장: 참가자 id -> 연결
  lastSeen: new Map(), // 방장: 참가자 id -> 마지막 메시지 시각
  hostConn: null,      // 참가자: 방장 연결
  hostSeen: 0,         // 참가자: 방장에게 마지막으로 받은 시각
  code: null,
  lobby: [],           // [{id,name,avatar,isBot,isHost}]
  started: false,
  game: null,          // 방장만: 실제 게임 상태
  view: null,          // 내 화면에 그릴 상태
  sel: null,           // 선택한 카드 uid
  defSel: new Set(),   // 방어로 고른 카드들
  boostSel: new Set(), // 공격 카드에 같이 올린 강화 카드(운석)들
  botTimer: null,
  lastSeq: -1,
  lastLogCount: null,  // 연출을 이미 재생한 기록 수
  chat: [],            // 채팅 메시지 [{id, from, name, text, ts}]
  chatOpen: false,     // 게임 중 채팅 창이 열려 있나
  unread: 0,
  say: {},             // 자리 위 말풍선: id -> {text, until}
  chatRate: new Map(), // 방장: 도배 방지용 최근 전송 시각
};

/* ---------- 유틸 ---------- */
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}
function busy(on, text) {
  $('#busy').classList.toggle('hidden', !on);
  if (text) $('#busyText').textContent = text;
}
function show(id) {
  ['auth', 'admin', 'title', 'lobby', 'game'].forEach((s) => $('#' + s).classList.toggle('hidden', s !== id));
  if (id !== 'game') closeLog(); // 게임 화면을 떠나면 기록 창도 닫음
  // 볼륨 버튼: 게임 중엔 위쪽 바(나가기 옆), 그 외엔 화면 구석
  // 채팅: 대기실에선 아래에 붙여 두고, 게임 중엔 버튼으로 여는 창
  const chat = $('#chatBox');
  const moveTo = (parent) => { if (chat.parentElement !== parent) parent.appendChild(chat); };
  if (id === 'lobby') {
    moveTo($('#lobbyChatSlot'));
    chat.className = 'chat docked';
  } else if (id === 'game') {
    moveTo(document.body);
    chat.className = 'chat overlay' + (App.chatOpen ? '' : ' hidden');
  } else {
    chat.className = 'chat hidden';
    App.chatOpen = false;
  }
  updateChatBadge();

  const vol = $('#volWrap');
  if (App.screen !== id) {
    $('#volPop').classList.add('hidden');
    $('#btnVol').setAttribute('aria-expanded', 'false');
  }
  App.screen = id;
  if (id === 'game') {
    const bar = $('#game .top-btns');
    if (vol.parentElement !== bar) bar.prepend(vol);
    vol.classList.remove('floating');
  } else if (vol.parentElement !== document.body) {
    document.body.appendChild(vol);
    vol.classList.add('floating');
  } else vol.classList.add('floating');
}
function store(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* 저장 불가 무시 */ } }
function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function cleanName(n) { return String(n || '').replace(/\s+/g, ' ').trim().slice(0, 12) || '익명'; }
function cleanAvatar(a) {
  return typeof a === 'string' && a.length < 150000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a) ? a : null;
}
function randomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 4; i++) s += A[(Math.random() * A.length) | 0];
  return s;
}
function send(conn, msg) {
  try { if (conn && conn.open) conn.send(msg); } catch (e) { console.warn(e); }
}

/* ---------- 프로필/아바타 ---------- */
function hashColor(s) {
  let h = 0;
  for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return AV_COLORS[Math.abs(h) % AV_COLORS.length];
}
function avatarHTML(p, cls = '') {
  if (p && p.avatar) return `<div class="pic ${cls}"><img src="${esc(p.avatar)}" alt=""></div>`;
  const name = (p && p.name) || '?';
  const ch = p && p.isBot ? '🤖' : esc([...name][0] || '?');
  return `<div class="pic ${cls}" style="--c:${hashColor(name)}">${ch}</div>`;
}
function profileOf(id) { return App.lobby.find((p) => p.id === id) || null; }

function loadAvatar(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const S = 128;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const m = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, S, S);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(); };
    img.src = url;
  });
}
/* ---------- 처음 화면 메뉴 ---------- */
// name: 'home'(메뉴 3개) | 'friends'(친구랑 하기) | 'bots'(봇이랑 연습)
function showMenu(name) {
  document.querySelectorAll('#title [data-menu]').forEach((m) => m.classList.toggle('hidden', m.dataset.menu !== name));
  $('#title .rules').classList.toggle('hidden', name !== 'home');
}
function setBotCount(n) {
  App.botCount = n;
  store('uf_bots', String(n));
  document.querySelectorAll('[data-bots]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.bots) === n)));
}

function renderMyAvatar() {
  $('#myAvatar').innerHTML = avatarHTML({ name: $('#nameInput').value || '?', avatar: App.avatar }, 'xl');
}
function requireName() {
  const n = $('#nameInput').value.trim();
  if (!n) { toast('닉네임을 입력하세요'); $('#nameInput').focus(); return false; }
  App.name = cleanName(n);
  store('uf_name', App.name);
  saveMyProfile({ name: App.name });
  return true;
}
function meProfile(id) { return { id, name: App.name, avatar: App.avatar, num: App.account ? App.account.num : null }; }
function cleanNum(n) { return typeof n === 'string' && /^[0-9]{6}$/.test(n) ? n : null; }

/* ---------- 공통: 행동 보내기 ---------- */
function sendAction(a) {
  App.sel = null;
  App.boostSel.clear();
  App.defSel.clear();
  if (App.mode === 'client') send(App.hostConn, { t: 'action', action: a });
  else hostHandleAction(App.myId, a);
}

/* =========================================================
   방장(호스트) / 봇전
   ========================================================= */
// 방 코드: 영어·숫자·한글 1~4글자. 영어/숫자만이면 그대로, 한글이 섞이면 접속용 ID는 16진수로 바꿔서 씀
const CODE_RE = /^[A-Z0-9가-힣]{1,4}$/;
function normCode(v) { return String(v || '').trim().replace(/\s+/g, '').toUpperCase(); }
function peerIdFor(code) {
  if (/^[A-Z0-9]+$/.test(code)) return PEER_PREFIX + code;
  return PEER_PREFIX + 'u' + Array.from(new TextEncoder().encode(code), (b) => b.toString(16).padStart(2, '0')).join('');
}

function hostCreate() {
  if (!requireName()) return;
  if (typeof Peer === 'undefined') return toast('네트워크 라이브러리를 못 불러왔어요 (인터넷 확인)');
  const custom = $('#title .custom-code').open ? normCode($('#myCodeInput').value) : '';
  if (custom && !CODE_RE.test(custom)) return toast('방 코드는 영어·숫자·한글로 1~4글자까지 돼요');
  const code = custom || randomCode();
  busy(true, '방 만드는 중…');
  const peer = new Peer(peerIdFor(code));
  App.peer = peer;
  peer.on('open', () => {
    busy(false);
    App.mode = 'host';
    App.code = code;
    App.myId = 'host';
    App.started = false;
    App.lobby = [{ ...meProfile('host'), isHost: true }];
    broadcastLobby();
  });
  peer.on('connection', hostAttach);
  peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* ignore */ } });
  peer.on('error', (e) => {
    if (e.type === 'unavailable-id' && !App.mode) {
      peer.destroy();
      if (custom) { busy(false); return toast(`'${code}' 코드는 지금 다른 방이 쓰고 있어요. 다른 코드로 해 주세요`); }
      hostCreate(); return;
    }
    if (!App.mode) { busy(false); leave(); }
    toast('연결 오류: ' + e.type);
  });
}

function hostAttach(conn) {
  conn.on('data', (m) => { App.lastSeen.set(conn.peer, Date.now()); hostOnMsg(conn, m); });
  conn.on('close', () => hostOnLeave(conn.peer));
  conn.on('error', () => hostOnLeave(conn.peer));
}

function hostOnMsg(conn, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') {
    const reject = (reason) => { send(conn, { t: 'reject', reason }); setTimeout(() => conn.close(), 400); };
    if (m.ver !== VERSION) {
      // 규칙이 다른 버전끼리 섞이면 게임이 꼬이니 막음
      return reject(`방장과 게임 버전이 달라요 (방장 v${VERSION} / 나 v${m.ver ? String(m.ver).slice(0, 12) : '옛날 버전'}). 둘 다 새로고침해 주세요`);
    }
    if (App.started) return reject('이미 게임이 진행 중이에요');
    if (App.lobby.length >= MAX_PLAYERS && !profileOf(conn.peer)) return reject('방이 꽉 찼어요');
    App.conns.set(conn.peer, conn);
    const prof = { id: conn.peer, name: cleanName(m.name), avatar: cleanAvatar(m.avatar), num: cleanNum(m.num) };
    const i = App.lobby.findIndex((p) => p.id === conn.peer);
    if (i >= 0) App.lobby[i] = prof; else App.lobby.push(prof);
    toast(`${prof.name} 입장!`);
    broadcastLobby();
    send(conn, { t: 'chatlog', list: App.chat.slice(-30) });
  } else if (m.t === 'action') {
    if (App.conns.has(conn.peer)) hostHandleAction(conn.peer, m.action);
  } else if (m.t === 'chat') {
    if (App.conns.has(conn.peer)) hostChat(conn.peer, m.text);
  } else if (m.t === 'bye') {
    hostOnLeave(conn.peer);
  }
}

/* 연결 확인: 3초마다 서로 ping, 12초 동안 소식이 없으면 나간 것으로 처리 */
const HEARTBEAT_MS = 3000;
const TIMEOUT_MS = 12000;
setInterval(() => {
  const now = Date.now();
  if (App.mode === 'host') {
    App.conns.forEach((c, id) => {
      send(c, { t: 'ping' });
      if (now - (App.lastSeen.get(id) || now) > TIMEOUT_MS) {
        try { c.close(); } catch (e) { /* ignore */ }
        hostOnLeave(id);
      }
    });
  } else if (App.mode === 'client' && App.hostConn && App.hostConn.open) {
    send(App.hostConn, { t: 'ping' });
    if (now - App.hostSeen > TIMEOUT_MS) { toast('방장과 연결이 끊겼어요'); leave(); }
  }
}, HEARTBEAT_MS);

window.addEventListener('pagehide', () => {
  if (App.mode === 'client') send(App.hostConn, { t: 'bye' });
});

function hostOnLeave(id) {
  if (!App.conns.has(id)) return;
  App.conns.delete(id);
  App.lastSeen.delete(id);
  const prof = profileOf(id);
  App.lobby = App.lobby.filter((p) => p.id !== id);
  if (!App.started) {
    if (prof) toast(`${prof.name} 퇴장`);
    broadcastLobby();
    return;
  }
  const p = App.game && App.game.players.find((x) => x.id === id);
  if (p && !p.isBot) {
    p.isBot = true;
    Engine.addLog(App.game, { k: 'leave', p: p.id });
    App.game.seq++;
    pushState();
  }
}

/* ---------- 장로드레곤 설정 (방장이 정함, 마지막 선택 기억) ---------- */
function voidLabel(r) {
  if (r == null) return '장로드레곤 없음';
  return r === 1 ? '처음부터' : `${r}라운드부터`;
}
function loadVoid() {
  const raw = load('uf_void');
  if (raw === 'off') return null;
  const n = Number(raw);
  return Engine.RULES.voidRounds.includes(n) ? n : 25; // 처음 기본값: 25라운드부터
}
function voidOptionsHTML(cur) {
  return Engine.RULES.voidRounds.map((r) =>
    `<option value="${r == null ? 'off' : r}"${r === cur ? ' selected' : ''}>${voidLabel(r)}</option>`).join('');
}
function setVoid(val) {
  App.voidRound = val === 'off' ? null : Number(val);
  store('uf_void', val);
  document.querySelectorAll('[data-void]').forEach((s) => { s.value = val; });
  if (App.mode === 'host' && !App.started) broadcastLobby();
}

function broadcastLobby() {
  const msg = { t: 'lobby', code: App.code, players: App.lobby, voidRound: App.voidRound };
  App.conns.forEach((c) => send(c, msg));
  show('lobby');
  renderLobby();
}

function addBot() {
  if (App.lobby.length >= MAX_PLAYERS) return toast('최대 8명까지예요');
  App.lobby.push({ id: 'bot-' + Math.random().toString(36).slice(2, 8), name: makeBotName(App.lobby), avatar: null, isBot: true });
  broadcastLobby();
}
function removeBot(id) {
  App.lobby = App.lobby.filter((p) => !(p.id === id && p.isBot));
  broadcastLobby();
}

function startBotGame(n) {
  if (!requireName()) return;
  App.mode = 'local';
  App.myId = 'me';
  App.lobby = [{ ...meProfile('me'), isHost: true }];
  for (let i = 0; i < n; i++) {
    App.lobby.push({ id: 'bot-' + i, name: makeBotName(App.lobby), avatar: null, isBot: true });
  }
  startGame();
}

function startGame() {
  if (App.lobby.length < 2) return toast('최소 2명이 필요해요 (봇 추가 가능)');
  App.game = Engine.create(App.lobby.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot })), { voidRound: App.voidRound });
  App.started = true;
  App.lastSeq = -1;
  App.lastLogCount = 0;
  pushState();
}

function pushState() {
  const g = App.game;
  App.conns.forEach((c, id) => send(c, { t: 'state', state: Engine.view(g, id) }));
  App.view = Engine.view(g, App.myId);
  show('game');
  renderGame();
  scheduleBot();
}

function hostHandleAction(pid, a) {
  if (!App.game) return;
  const err = Engine.apply(App.game, pid, a);
  if (err) {
    if (pid === App.myId) { toast(err); renderGame(); } else send(App.conns.get(pid), { t: 'error', msg: err });
    return;
  }
  pushState();
}

// 봇이 기다리는 시간(ms): 사람이 따라갈 수 있는 박자 + 가끔(15%) 오래 고민
function botDelay(phase, showcaseMs, rnd = Math.random) {
  const slow = rnd() < 0.15;
  if (phase === 'defend') return slow ? 3000 + rnd() * 1500 + showcaseMs : 1500 + showcaseMs;
  return slow ? 4000 + rnd() * 3000 : 2200 + rnd() * 600;
}

function scheduleBot() {
  clearTimeout(App.botTimer);
  const g = App.game;
  if (!g || g.phase === 'over') return;
  const id = Engine.actorId(g);
  const p = g.players.find((x) => x.id === id);
  if (!p || !p.isBot) return;
  // 사진 카드 공격은 등장 연출이 있으니 봇이 조금 더 기다렸다 방어
  const showcase = g.phase === 'defend' && CARDS[g.pending[0].card].art ? SHOWCASE_MS : 0;
  const delay = botDelay(g.phase, showcase);
  App.botTimer = setTimeout(() => {
    if (App.game !== g) return;
    let err = Engine.apply(g, id, Engine.botAction(g, id));
    if (err) {
      console.warn('봇 행동 실패:', err);
      Engine.apply(g, id, g.phase === 'defend' ? { type: 'defend', uids: [] } : { type: 'pray' });
    }
    pushState();
  }, delay);
}

function backToLobby() {
  clearTimeout(App.botTimer);
  App.started = false;
  App.game = null;
  App.view = null;
  broadcastLobby();
}

/* =========================================================
   참가자(클라이언트)
   ========================================================= */
function clientJoin() {
  if (!requireName()) return;
  const code = normCode($('#codeInput').value);
  if (!CODE_RE.test(code)) return toast('방 코드를 입력하세요 (최대 4글자)');
  if (typeof Peer === 'undefined') return toast('네트워크 라이브러리를 못 불러왔어요 (인터넷 확인)');
  busy(true, '방에 접속 중…');
  const peer = new Peer();
  App.peer = peer;
  peer.on('open', (id) => {
    App.myId = id;
    App.mode = 'client';
    App.code = code;
    const conn = peer.connect(peerIdFor(code), { reliable: true });
    App.hostConn = conn;
    const timer = setTimeout(() => {
      if (!conn.open) { busy(false); toast('접속 시간 초과… 코드를 확인하세요'); leave(); }
    }, 15000);
    conn.on('open', () => {
      clearTimeout(timer);
      App.hostSeen = Date.now();
      conn.send({ t: 'hello', ver: VERSION, name: App.name, avatar: App.avatar, num: App.account ? App.account.num : null });
    });
    conn.on('data', clientOnMsg);
    conn.on('close', () => {
      if (App.hostConn === conn) { toast('방장과 연결이 끊겼어요'); leave(); }
    });
  });
  peer.on('error', (e) => {
    busy(false);
    toast(e.type === 'peer-unavailable' ? '방을 찾을 수 없어요. 코드를 확인하세요' : '연결 오류: ' + e.type);
    if (!App.lobby.length) leave();
  });
}

function clientOnMsg(m) {
  App.hostSeen = Date.now();
  if (!m || typeof m !== 'object') return;
  if (m.t === 'lobby') {
    busy(false);
    App.code = m.code;
    App.lobby = (Array.isArray(m.players) ? m.players : []).map((p) => ({
      id: String(p.id), name: cleanName(p.name), avatar: cleanAvatar(p.avatar), num: cleanNum(p.num), isBot: !!p.isBot, isHost: !!p.isHost,
    }));
    App.lobbyVoid = Engine.RULES.voidRounds.includes(m.voidRound) ? m.voidRound : null;
    App.view = null;
    App.lastLogCount = 0;
    show('lobby');
    renderLobby();
  } else if (m.t === 'state') {
    App.view = m.state;
    show('game');
    renderGame();
  } else if (m.t === 'chat') {
    const msg = cleanMsg(m.msg);
    if (msg) addChat(msg);
  } else if (m.t === 'chatlog') {
    App.chat = (Array.isArray(m.list) ? m.list : []).map(cleanMsg).filter(Boolean);
    renderChat();
  } else if (m.t === 'error') {
    toast(m.msg);
    renderGame();
  } else if (m.t === 'reject') {
    busy(false);
    toast(m.reason);
    leave();
  }
}

/* ---------- 나가기 ---------- */
function leave() {
  // 처음 화면에서 접속에 실패한 경우(방 없음·시간 초과·거절)엔 보던 메뉴를 그대로 둠
  const wasTitle = App.screen === 'title';
  clearTimeout(App.botTimer);
  const peer = App.peer;
  App.hostConn = null;
  App.peer = null;
  App.conns = new Map();
  App.lastSeen = new Map();
  App.chatRate = new Map();
  Object.assign(App, { chat: [], chatOpen: false, unread: 0, say: {} });
  renderChat();
  Object.assign(App, { mode: null, myId: null, code: null, lobby: [], started: false, game: null, view: null, sel: null });
  App.defSel.clear();
  if (peer) try { peer.destroy(); } catch (e) { /* ignore */ }
  closeLog();
  App.logHTML = null;
  if (!wasTitle) showMenu('home');
  show(App.account ? 'title' : 'auth');
}

/* =========================================================
   렌더링: 대기실
   ========================================================= */
function renderLobby() {
  const isHost = App.mode === 'host';
  $('#roomCode').textContent = App.code || '';
  $('#playerCount').textContent = `${App.lobby.length}/${MAX_PLAYERS}`;
  $('#playerList').innerHTML = App.lobby.map((p) => `
    <li>
      ${sayHTML(p.id)}
      ${p.isHost ? '<b class="badge">방장</b>' : ''}
      ${isHost && p.isBot ? `<button class="kick" data-kick="${esc(p.id)}" aria-label="${esc(p.name)} 빼기">✕</button>` : ''}
      ${avatarHTML(p)}
      <span class="pname">${esc(p.name)}${p.id === App.myId ? ' (나)' : ''}</span>
      ${p.num ? `<span class="pnum">#${esc(p.num)}</span>` : ''}
    </li>`).join('');
  // 장로드레곤: 방장은 고르고, 참가자는 방장이 정한 걸 봄
  $('#voidSel').disabled = !isHost;
  $('#voidSel').innerHTML = voidOptionsHTML(isHost ? App.voidRound : App.lobbyVoid);
  $('#hostCtrls').classList.toggle('hidden', !isHost);
  $('#waitMsg').classList.toggle('hidden', isHost);
}

function copyInvite() {
  const url = `${location.origin}${location.pathname}?room=${encodeURIComponent(App.code)}`;
  if (navigator.share && /Mobi/i.test(navigator.userAgent)) {
    navigator.share({ title: '울피드', text: `방 코드 ${App.code}`, url }).catch(() => {});
    return;
  }
  navigator.clipboard.writeText(url).then(() => toast('초대 링크를 복사했어요'), () => prompt('이 링크를 복사하세요', url));
}

/* =========================================================
   렌더링: 게임
   ========================================================= */
function ctx() {
  const v = App.view;
  if (!v) return null;
  const me = v.players.find((p) => p.id === App.myId) || null;
  const actor = Engine.actorId(v);
  const atk = v.phase === 'defend' ? v.pending[0] : null;
  return {
    v, me, actor, atk,
    myTurn: v.phase === 'action' && actor === App.myId,
    myDefend: v.phase === 'defend' && actor === App.myId,
  };
}

// 지금 고른 카드가 강화 카드(운석)를 붙일 수 있는 공격 카드면 그 카드 (스킬엔 못 붙임)
function boostBase(x) {
  if (!x.myTurn || !App.sel || App.sel.startsWith('sk:')) return null;
  const c = x.me.hand.find((h) => h.uid === App.sel);
  return c && Engine.isAttack(CARDS[c.id]) ? c : null;
}
function cardUsable(c, d, x) {
  if (x.myTurn && Engine.isBoost(d)) return !!boostBase(x);
  if (x.myTurn) return Engine.canUse(d, x.me, c.id);
  if (x.myDefend) return !Engine.blockError(d, x.atk);
  return false;
}

function elBadge(d) {
  if (d.allElements) return '<span class="el-badge" style="--el:#e0569a" title="모든 속성 방어">🌈</span>';
  const el = d.element && ELEMENTS[d.element];
  return el ? `<span class="el-badge" style="--el:${el.color}" title="${el.name} 속성">${el.icon}</span>` : '';
}
// 카드 아이콘: 그림(img)이 있으면 그림, 없으면 이모지
function ico(d) {
  if (d.img) return `<img class="ico" src="${esc(d.img)}" alt="">`;
  // 사진 카드는 작은 동그라미 사진으로 (스킬 버튼·기록 등)
  if (d.art) return `<img class="ico ico-art" src="${esc(d.art)}" alt="">`;
  return d.icon;
}
function elLabel(key) {
  const el = key && ELEMENTS[key];
  return el ? `${el.icon}${el.name}` : '';
}

// 카드 가운데 큰 숫자 + 작은 설명
function cardStat(d) {
  if (d.boost) return ['+' + d.boost, '공격 강화'];
  if (d.type === 'weapon') return [d.atk, '공격'];
  if (d.type === 'armor') return d.special === 'evade' ? ['회피', ''] : d.special === 'reflect' ? ['반사', ''] : [d.def, '방어'];
  if (d.type === 'item') {
    if (d.effect === 'steal') return [d.steal || 1, '장 뺏기'];
    if (d.heal && d.mp) return ['+' + d.heal, '체력·MP'];
    return d.heal ? ['+' + d.heal, '회복'] : ['+' + d.mp, 'MP'];
  }
  switch (d.effect) {
    case 'attack': return [d.atk, '공격'];
    case 'all': return [d.atk, '전체'];
    case 'drain': return [d.atk, '흡혈'];
    case 'heal': return ['+' + d.heal, '회복'];
    case 'steal': return ['강탈', ''];
    case 'discard': return ['저주', ''];
  }
  return ['', ''];
}

// 사진 카드: 사진 + 공격/방어 두 숫자
function artCardInner(d) {
  const stats = [];
  if (d.atk) stats.push(`<span><b>${d.atk}</b><small>공격</small></span>`);
  if (d.def) stats.push(`<span><b>${d.def}</b><small>방어</small></span>`);
  if (d.effect === 'steal') stats.push(`<span><b>${d.steal || 1}</b><small>장 뺏기</small></span>`);
  return `${elBadge(d)}
    <span class="card-art" style="background-image:url('${esc(d.art)}')"></span>
    <span class="card-name">${esc(d.name)}</span>
    <span class="card-dual">${stats.join('')}</span>`;
}

function cardHTML(c, d, usable, sel, cost = d.cost) {
  const [n, label] = cardStat(d);
  const elCls = d.element ? ` el-${d.element}` : '';
  if (d.art) {
    return `<button type="button" class="card art t-${d.type}${elCls}${sel ? ' sel' : ''}" data-uid="${esc(c.uid)}" aria-disabled="${!usable}" aria-pressed="${sel}">
      ${d.cost ? `<span class="cost" title="MP ${cost}">${cost}</span>` : ''}
      ${artCardInner(d)}
    </button>`;
  }
  return `<button type="button" class="card t-${d.type}${elCls}${sel ? ' sel' : ''}" data-uid="${esc(c.uid)}" aria-disabled="${!usable}" aria-pressed="${sel}">
    ${elBadge(d)}
    ${d.cost ? (cost ? `<span class="cost" title="MP ${cost}">${cost}</span>` : '<span class="cost free" title="이미 배운 스킬이라 공짜">0</span>') : ''}
    <span class="card-top">${ico(d)}</span>
    <span class="card-name">${esc(d.name)}</span>
    <span class="card-stat">${n}${label ? `<small>${label}</small>` : ''}</span>
    ${d.type === 'magic' ? `<span class="card-desc">${d.once ? '일회용' : '쓰면 스킬로 배움'}</span>` : d.desc ? `<span class="card-desc">${esc(d.desc)}</span>` : ''}
  </button>`;
}

function seatHTML(p, x, targeting, extra = '') {
  const v = x.v;
  const prof = profileOf(p.id) || { name: p.name };
  const cls = ['seat', extra];
  const isTurn = v.phase !== 'over' && v.players[v.turn].id === p.id;
  const isDef = x.atk && x.atk.to === p.id;
  if (!p.alive) cls.push('dead');
  if (isTurn) cls.push('turn');
  if (isDef) cls.push('defending');
  if (targeting && p.alive && p.id !== App.myId) cls.push('targetable');
  if (v.winner === p.id) cls.push('winner');
  const tape = isDef ? '막는 중' : isTurn ? '차례' : v.winner === p.id ? '우승' : '';
  // 봇이 행동할 차례면 "생각 중…" (막는 중이면 막을 차례, 아니면 자기 차례일 때)
  const thinking = p.isBot && p.alive && v.phase !== 'over' && (x.atk ? isDef : isTurn);
  const hpPct = Math.min(100, (p.hp / Engine.RULES.startHp) * 100);
  const mpPct = Math.min(100, (p.mp / Engine.RULES.mpBar) * 100);
  const name = p.id === App.myId ? `${esc(p.name)} (나)` : esc(p.name);
  const skills = (p.skills || []).filter((id) => CARDS[id]);
  const body = `
    <div class="seat-name">${name}${p.isBot && !prof.isBot ? ' 📴' : ''}</div>
    <div class="hp${p.hp <= 10 ? ' low' : ''}"><span class="hp-num">${p.hp}</span><div class="hp-bar"><i style="width:${hpPct}%"></i></div></div>
    <div class="mp-row"><span class="mp-num">${p.mp}</span><div class="mp-bar"><i style="width:${mpPct}%"></i></div></div>
    <div class="seat-meta"><span>카드 ${p.handCount}</span>${skills.length ? `<span class="sk-icons" title="배운 스킬: ${skills.map((id) => esc(CARDS[id].name)).join(', ')}">${skills.map((id) => ico(CARDS[id])).join('')}</span>` : ''}</div>`;
  return `<div class="${cls.join(' ')}" data-pid="${esc(p.id)}"${targeting && p.alive && p.id !== App.myId ? ' role="button" tabindex="0"' : ''}>
    ${tape ? `<span class="tape">${tape}</span>` : ''}
    ${thinking ? '<span class="thinking" aria-label="생각 중">생각 중<i>.</i><i>.</i><i>.</i></span>' : ''}
    ${sayHTML(p.id)}
    ${avatarHTML({ ...prof, name: p.name })}
    ${extra === 'me' ? `<div class="seat-body">${body}</div>` : body}
    ${p.alive ? '' : '<span class="stamp">탈락</span>'}
  </div>`;
}

function nameOf(v, id) {
  if (id === App.myId) return '나';
  const p = v.players.find((q) => q.id === id);
  return p ? esc(p.name) : '?';
}

/* ---------- 전투 기록: 차례별로 묶어서 최신이 위 ---------- */
// 공격에 같이 올린 강화 카드(운석 등) 꼬리표
function boostNote(e) {
  if (!Array.isArray(e.boost) || !e.boost.length) return '';
  return ' ' + e.boost.filter((id) => CARDS[id]).map((id) => `<span class="chip t-weapon">+ ${ico(CARDS[id])} ${esc(CARDS[id].name)}</span>`).join(' ');
}
function logLine(e, v) {
  const N = (id) => `<b class="who${id === App.myId ? ' me' : ''}">${nameOf(v, id)}</b>`;
  const C = (id, n) => {
    const d = CARDS[id];
    return d ? `<span class="chip t-${d.type}">${ico(d)} ${esc(d.name)}${n != null ? ` <em>${n}</em>` : ''}${d.element ? ` ${ELEMENTS[d.element].icon}` : ''}</span>` : '';
  };
  const used = (cards, def) => {
    if (!cards || !cards.length) return '';
    const names = cards.map((id) => ico(CARDS[id]) + ' ' + esc(CARDS[id].name)).join(' + ');
    return `<span class="note">${names}${def ? ` (방어 ${def})` : ''}</span>`;
  };
  const line = (html, cls = '') => `<div class="ll ${cls}">${e.skill ? '<span class="pill sk">스킬</span> ' : ''}${html}</div>`;
  switch (e.k) {
    case 'start': return line('전투 시작!', 'big');
    case 'learn': return line(`📖 ${C(e.card)} 스킬 배움`, 'sub');
    case 'attack': return line(`<span>${N(e.to)}에게</span> ${C(e.card, e.v)}${boostNote(e)}`);
    case 'attackAll': return line(`모두에게 ${C(e.card, e.v)}${boostNote(e)}`);
    case 'miss': return line(`${N(e.p)} <span class="pill def">빗나감</span>`, 'sub');
    case 'hit': return line(`${N(e.p)} <span class="pill dmg">-${e.v}</span> ${used(e.cards, e.def)}`, 'sub');
    case 'block': return line(`${N(e.p)} <span class="pill def">다 막음</span> ${used(e.cards, e.def)}`, 'sub');
    case 'evade': return line(`${N(e.p)} <span class="pill def">회피</span> ${used(e.cards)}`, 'sub');
    case 'reflect': return line(`${N(e.p)} <span class="pill def">반사</span> ${N(e.to)} <span class="pill dmg">-${e.v}</span>`, 'sub');
    case 'drain': return line(`${N(e.p)} <span class="pill heal">+${e.v}</span> <span class="note">흡혈</span>`, 'sub');
    case 'heal': return line(`${e.to && e.to !== e.p ? `<span>${N(e.to)}에게</span> ` : ''}${C(e.card)} <span class="pill heal">+${e.v}</span>`);
    case 'mp': return line(`${e.to && e.to !== e.p ? `<span>${N(e.to)}에게</span> ` : ''}${C(e.card)} <span class="pill mp">MP +${e.v}</span>`);
    case 'steal': return line(`<span>${N(e.to)}에게</span> ${C(e.card)} ${e.v ? `카드 ${e.v}장 뺏음` : '뺏을 카드 없음'}`);
    case 'curse': return line(`<span>${N(e.to)}에게</span> ${C(e.card)} 카드 ${e.v}장 버리게 함`);
    case 'pray': return line('🙏 기도해서 카드 2장 받음');
    case 'void': return line(`🐉 ${N(e.p)} 장로드레곤 ${e.hurt ? `<span class="pill dmg">-${e.v}</span>` : `<span class="pill heal">+${e.v}</span>`}`);
    case 'dead': return line(`💀 ${N(e.p)} 탈락`, 'big');
    case 'win': return line(`🏆 ${N(e.p)} 우승!`, 'big');
    case 'draw': return line('😵 전원 탈락, 무승부', 'big');
    case 'leave': return line(`📴 ${N(e.p)} 연결이 끊겨서 봇이 대신 해요`);
  }
  return '';
}

// 전체 기록 (📜 기록 창): 차례별로 묶어서 최신이 위
function renderLog(v) {
  const groups = [{ p: null, items: [] }];
  for (const e of v.log) {
    if (!e || typeof e !== 'object') continue;
    if (e.k === 'turn') groups.push({ p: e.p, round: e.round, items: [] });
    else groups[groups.length - 1].items.push(e);
  }
  // 기록은 최근 80개만 남아서, 잘린 앞부분(차례 머리 없는 묶음)은 빼고 보여줌
  const cut = !v.log.some((e) => e && e.k === 'start');
  const shown = groups.filter((g, gi) => (g.p || g.items.length) && !(gi === 0 && cut)).reverse();
  return shown.map((g, i) => {
    const lines = g.items.map((e) => logLine(e, v)).join('');
    if (!g.p) return `<div class="turn sys">${lines}</div>`;
    const now = i === 0 && v.phase !== 'over';
    const p = v.players.find((q) => q.id === g.p);
    const prof = profileOf(g.p) || { name: p ? p.name : '?' };
    return `<div class="turn${now ? ' now' : ''}">
      ${avatarHTML({ ...prof, name: p ? p.name : prof.name }, 'xs')}
      <div class="turn-body">
        <div class="turn-head"><span>${g.p === App.myId ? '내' : nameOf(v, g.p)} 차례</span><span class="rd">${g.round}라운드</span></div>
        ${lines || (now ? '<div class="ll wait">고르는 중…</div>' : '')}
      </div>
    </div>`;
  }).join('');
}

// 게임 화면 기록 칸: 방금 일어난 일 한 줄 (행동 + 그 결과)
const LOG_ACTIONS = ['attack', 'attackAll', 'heal', 'mp', 'steal', 'curse', 'pray', 'void', 'quake', 'win', 'draw'];
function lastLine(v) {
  const log = (v.log || []).filter((e) => e && typeof e === 'object');
  let i = log.length - 1;
  while (i >= 0 && !LOG_ACTIONS.includes(log[i].k)) i--;
  if (i < 0) return '<div class="last-line"><div class="ll big">⚔️ 전투 시작!</div></div>';
  // 이 행동이 일어난 차례의 주인 (아바타용)
  let actor = log[i].p;
  for (let j = i; j >= 0; j--) if (log[j].k === 'turn') { actor = log[j].p; break; }
  const parts = log.slice(i).filter((e) => !['turn', 'learn', 'leave'].includes(e.k));
  // 같은 차례에 스킬을 처음 배웠으면 작은 꼬리표
  let learned = false;
  for (let j = i - 1; j >= 0 && log[j].k !== 'turn' && !LOG_ACTIONS.includes(log[j].k); j--) if (log[j].k === 'learn') learned = true;
  const p = v.players.find((q) => q.id === actor);
  const prof = profileOf(actor) || { name: p ? p.name : '?' };
  const ended = ['win', 'draw'].includes(log[i].k);
  return `<div class="last-line${ended ? ' end' : ''}">
    ${ended ? '' : avatarHTML({ ...prof, name: p ? p.name : prof.name }, 'xs')}
    <div class="last-body">${parts.map((e) => logLine(e, v)).join('')}${learned ? '<span class="pill sk">📖 스킬 배움</span>' : ''}</div>
  </div>`;
}

function openLog() {
  if (!App.view) return;
  Sfx.play('tap');
  App.logListHTML = renderLog(App.view);
  $('#logList').innerHTML = App.logListHTML;
  $('#logDlg').classList.remove('hidden');
  $('#logClose').focus();
}
function closeLog() {
  const dlg = $('#logDlg');
  if (dlg.classList.contains('hidden')) return;
  dlg.classList.add('hidden');
  if (App.screen === 'game') $('#btnLog').focus();
}

function renderGame() {
  const x = ctx();
  if (!x) return;
  const { v, me } = x;

  if (v.seq !== App.lastSeq) {
    App.sel = null;
    App.defSel.clear();
    App.boostSel.clear();
    App.lastSeq = v.seq;
  }
  // App.sel: 고른 카드 uid, 또는 스킬이면 'sk:스킬id'
  const selSkill = App.sel && App.sel.startsWith('sk:') && me && (me.skills || []).includes(App.sel.slice(3)) ? App.sel.slice(3) : null;
  const selCard = !selSkill && App.sel && me ? me.hand.find((c) => c.uid === App.sel) : null;
  if (!selCard && !selSkill) App.sel = null;
  if (!boostBase(x)) App.boostSel.clear();
  else App.boostSel.forEach((uid) => { if (!me.hand.some((h) => h.uid === uid)) App.boostSel.delete(uid); });
  const selDef = selCard ? CARDS[selCard.id] : selSkill ? CARDS[selSkill] : null;
  const targeting = x.myTurn && selDef && Engine.needsTarget(selDef);
  // 회복 아이템: '나에게 사용' 버튼 = 나, 위에서 사람을 누르면 그 사람에게
  const giving = x.myTurn && selCard && Engine.canGive(selDef);

  $('#turnInfo').innerHTML = `<span class="tag">${v.round}라운드</span><span class="tag">남은 덱 ${v.deckCount}</span>` +
    (Engine.voidOn(v) ? '<span class="tag void">🐉 장로드레곤</span>'
      : v.voidRound != null ? `<span class="tag">🐉 장로드레곤 ${v.voidRound}라운드부터</span>` : '');

  $('#opponents').innerHTML = v.players.filter((p) => p.id !== App.myId)
    .map((p) => seatHTML(p, x, targeting || giving)).join('');
  $('#meSeat').innerHTML = me ? seatHTML(me, x, false, 'me') : '';

  // 말풍선 + 버튼
  const bubble = $('#prompt');
  let mood = '';
  let prompt = '';
  let acts = '';
  if (v.phase === 'over') {
    const w = v.players.find((p) => p.id === v.winner);
    mood = 'mine';
    prompt = `<span class="big">${w ? (w.id === App.myId ? '내가 우승!' : `${esc(w.name)} 우승!`) : '무승부'}</span>`;
    if (App.mode === 'local') acts = '<button data-act="again" class="btn btn-sun">한 판 더</button><button data-act="quit" class="btn">처음으로</button>';
    else if (App.mode === 'host') acts = '<button data-act="again" class="btn btn-sun">대기실로</button>';
    else prompt += '<span class="sub">방장이 대기실로 돌아가면 같이 이동해요</span>';
  } else if (x.myDefend) {
    const a = x.atk;
    const d = CARDS[a.card];
    const sum = [...App.defSel].reduce((t, uid) => {
      const c = me.hand.find((h) => h.uid === uid);
      return t + (c ? CARDS[c.id].def || 0 : 0);
    }, 0);
    mood = 'alert';
    prompt = `${nameOf(v, a.from)}의 ${ico(d)} ${esc(d.name)} 공격! 공격력 ${a.atk}${a.boost ? ` (☄️ 운석 +${a.boost})` : ''}` +
      `<span class="sub">${a.element ? `${elLabel(a.element)} 속성이라 ${ELEMENTS[a.element].name} 속성 카드로만 막을 수 있어요. ` : ''}${a.unblockable ? '일반 방어로는 못 막아요. ' : ''}` +
      (sum ? `방어 ${sum}, 받을 피해 ${Math.max(0, a.atk - sum)}` : '막을 카드를 골라요') + '</span>';
    acts = (App.defSel.size ? '<button data-act="defend" class="btn btn-sky">이걸로 막기</button>' : '') +
      '<button data-act="take" class="btn btn-pink">그냥 맞기</button>';
  } else if (v.phase === 'defend') {
    const a = x.atk;
    prompt = `${nameOf(v, a.from)} → ${nameOf(v, a.to)} ${ico(CARDS[a.card])} 공격력 ${a.atk}${a.boost ? ` (☄️ 운석 +${a.boost})` : ''}<span class="sub">${nameOf(v, a.to)}이(가) 막을 카드를 고르는 중</span>`;
  } else if (x.myTurn) {
    mood = 'mine';
    const tag = selSkill ? ` <small class="sk-tag">스킬 · MP ${selDef.cost}</small>` : '';
    // 공격 카드 + 올린 운석: "롱소드 3 + ☄️ 운석 10 = 공격 13"
    const boostCards = [...App.boostSel].map((uid) => me.hand.find((h) => h.uid === uid)).filter(Boolean);
    const bonus = boostCards.reduce((t, c) => t + CARDS[c.id].boost, 0);
    const boostTxt = bonus
      ? ` <small class="sk-tag">${selDef.atk} + ${boostCards.map((c) => `${ico(CARDS[c.id])} ${esc(CARDS[c.id].name)}`).join(' + ')} ${bonus} = 공격 ${selDef.atk + bonus}</small>`
      : '';
    const hasBoost = !!boostBase(x) && me.hand.some((h) => Engine.isBoost(CARDS[h.id]));
    const boostHint = hasBoost && !bonus ? ' (운석을 누르면 같이 올려서 공격력이 세져요)' : '';
    if (targeting) prompt = `${ico(selDef)} ${esc(selDef.name)}${tag}${boostTxt}<span class="sub">누구에게 쓸지 위에서 골라요${boostHint}</span>`;
    else if (giving) prompt = `${ico(selDef)} ${esc(selDef.name)}<span class="sub">나에게 쓰거나, 위에서 사람을 눌러서 그 사람에게 줘요</span>`;
    else if (selDef) prompt = `${ico(selDef)} ${esc(selDef.name)}${tag}${boostTxt}<span class="sub">사용할까요?${boostHint}</span>`;
    else prompt = '내 차례!<span class="sub">카드나 스킬을 고르거나, 기도해서 카드를 받아요</span>';
    if (selDef && !targeting) acts += `<button data-act="use" class="btn btn-sun">${giving ? '나에게 사용' : '사용하기'}</button>`;
    if (selDef) acts += '<button data-act="cancel" class="btn">취소</button>';
    acts += '<button data-act="pray" class="btn">🙏 기도하기</button>';
  } else {
    prompt = `${nameOf(v, x.actor)} 차례<span class="sub">기다리는 중</span>`;
  }
  if (me && !me.alive && v.phase !== 'over') prompt += '<span class="sub">탈락했어요. 끝날 때까지 구경해요</span>';
  bubble.className = 'bubble' + (mood ? ' ' + mood : '');
  bubble.innerHTML = prompt;
  $('#actions').innerHTML = acts;

  // 배운 특수스킬
  const mySkills = me ? (me.skills || []).filter((id) => CARDS[id]) : [];
  $('#skills').innerHTML = !me || !me.alive || v.phase === 'over' ? '' : mySkills.length
    ? `<span class="sk-label">내 스킬</span>` + mySkills.map((id) => {
      const d = CARDS[id];
      const ok = x.myTurn && me.mp >= d.cost;
      const sel = App.sel === 'sk:' + id;
      return `<button type="button" class="skill${sel ? ' sel' : ''}" data-skill="${esc(id)}" aria-disabled="${!ok}" aria-pressed="${sel}" title="${esc(d.name)} · MP ${d.cost}">
        <span class="sk-icon">${ico(d)}</span><span class="sk-name">${esc(d.name)}</span><span class="sk-cost">${d.cost}</span>
      </button>`;
    }).join('')
    : '<span class="sk-hint">✨ 마법 카드를 한 번 쓰면 여기 스킬로 남아서, MP만 있으면 계속 쓸 수 있어요</span>';

  // 손패
  const hand = me ? me.hand : [];
  $('#hand').innerHTML = hand.length
    ? hand.map((c) => {
      const d = CARDS[c.id];
      return cardHTML(c, d, cardUsable(c, d, x), App.sel === c.uid || App.defSel.has(c.uid) || App.boostSel.has(c.uid), Engine.cardCost(d, me, c.id));
    }).join('')
    : `<div class="empty-hand">${me && me.alive ? '손에 카드가 없어요. 기도해서 받아요' : ''}</div>`;

  // 기록
  // 내용이 바뀔 때만 다시 그림 (카드만 눌러도 줄이 깜빡이거나 다시 읽히지 않게)
  const line = lastLine(v);
  if (line !== App.logHTML) { $('#log').innerHTML = line; App.logHTML = line; }
  if (!$('#logDlg').classList.contains('hidden')) {
    const list = renderLog(v);
    if (list !== App.logListHTML) {
      // 아래로 내려 읽는 중이면 새 기록이 위에 쌓여도 보던 자리 유지
      const box = $('#logList');
      const fromBottom = box.scrollTop > 0 ? box.scrollHeight - box.scrollTop : null;
      box.innerHTML = list; App.logListHTML = list;
      if (fromBottom != null) box.scrollTop = box.scrollHeight - fromBottom;
    }
  }

  playEvents(v);
}

/* =========================================================
   연출(애니메이션 + 효과음)
   - 새로 생긴 전투 기록을 보고 순서대로 재생합니다.
   ========================================================= */
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const moving = () => !reduceMotion.matches;

function seatEl(id) { return document.querySelector(`[data-pid="${CSS.escape(id)}"]`); }
function picOf(id) { const el = seatEl(id); return el ? el.querySelector('.pic') || el : null; }
function centerOf(id) {
  const p = picOf(id);
  if (!p) return null;
  const r = p.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
}
function overlay(cls, html, at) {
  const el = document.createElement('div');
  el.className = cls;
  el.innerHTML = html;
  el.style.left = at.x + 'px';
  el.style.top = at.y + 'px';
  document.body.appendChild(el);
  return el;
}
function after(ms, fn) { setTimeout(fn, ms); }

// 데미지/회복 숫자 (만화식)
function floatText(id, kind, text) {
  const c = centerOf(id);
  if (!c) return;
  const el = overlay('float ' + kind, kind === 'dmg' ? `<span>${text}</span>` : text, c);
  after(1400, () => el.remove());
}

// 공격자가 대상 쪽으로 튀어나감
function lunge(fromId, toId) {
  const el = seatEl(fromId), a = centerOf(fromId), b = centerOf(toId);
  if (!el || !a || !b || !moving()) return;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = ((b.x - a.x) / len) * 18, uy = ((b.y - a.y) / len) * 18;
  el.animate([
    { translate: '0 0', scale: '1' },
    { translate: `${-ux * 0.5}px ${-uy * 0.5}px`, scale: '0.95', offset: 0.35 },
    { translate: `${ux}px ${uy}px`, scale: '1.08', offset: 0.6 },
    { translate: '0 0', scale: '1' },
  ], { duration: 420, easing: 'ease-out' });
}

// 카드가 포물선을 그리며 날아감
const FLY_MS = 380;
// 사진 카드를 냈을 때 화면 가운데에 크게 보여주기
const SHOWCASE_MS = 1100;
function showcase(d, who) {
  const wrap = document.createElement('div');
  wrap.className = 'showcase';
  wrap.innerHTML = `<div class="showcase-who">${esc(who)}</div>
    <div class="card art big t-${d.type}${d.element ? ' el-' + d.element : ''}">${artCardInner(d)}</div>`;
  document.body.appendChild(wrap);
  const card = wrap.querySelector('.card');
  if (moving()) {
    card.animate([
      { transform: 'scale(.2) rotate(-25deg)', opacity: 0 },
      { transform: 'scale(1.12) rotate(4deg)', opacity: 1, offset: 0.35 },
      { transform: 'scale(1) rotate(-2deg)', opacity: 1, offset: 0.55 },
      { transform: 'scale(1) rotate(-2deg)', opacity: 1, offset: 0.85 },
      { transform: 'scale(.6) rotate(10deg)', opacity: 0 },
    ], { duration: SHOWCASE_MS, easing: 'ease-out' });
  }
  wrap.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: SHOWCASE_MS })
    .onfinish = () => wrap.remove();
}

function flyIcon(fromId, toId, icon, type, art) {
  const a = centerOf(fromId), b = centerOf(toId);
  if (!a || !b || !moving()) return;
  const el = overlay(`fly-card t-${type || 'weapon'}`, art ? '' : `<span>${icon}</span>`, a);
  if (art) {
    el.classList.add('has-art');
    Object.assign(el.style, { backgroundImage: `url('${art}')`, backgroundSize: 'cover', backgroundPosition: 'center 20%' });
  }
  const dx = b.x - a.x, dy = b.y - a.y;
  const lift = Math.min(90, Math.abs(dx) * 0.3 + 40);
  el.animate([
    { transform: 'translate(-50%,-50%) scale(.3) rotate(0deg)', opacity: 0 },
    { transform: `translate(calc(-50% + ${dx * 0.35}px), calc(-50% + ${dy * 0.35 - lift}px)) scale(1.15) rotate(${dx >= 0 ? -25 : 25}deg)`, opacity: 1, offset: 0.4 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.8) rotate(${dx >= 0 ? 160 : -160}deg)`, opacity: 1 },
  ], { duration: FLY_MS, easing: 'cubic-bezier(.45,0,.85,.55)' }).onfinish = () => el.remove();
}

// 화면 전체 흔들림
function screenShake(power) {
  if (!moving()) return;
  const p = power;
  $('#game').animate([
    { translate: '0 0' }, { translate: `${-p}px ${p * 0.6}px` }, { translate: `${p}px ${-p * 0.4}px` },
    { translate: `${-p * 0.6}px ${-p * 0.3}px` }, { translate: `${p * 0.3}px ${p * 0.2}px` }, { translate: '0 0' },
  ], { duration: 380, easing: 'ease-out' });
}

// 불꽃 튀기기
function sparks(id, color, count) {
  const c = centerOf(id);
  if (!c || !moving()) return;
  for (let i = 0; i < count; i++) {
    const s = overlay('spark', '', c);
    s.style.background = color;
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const dist = 40 + Math.random() * 40;
    s.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist}px)) scale(.2)`, opacity: 0 },
    ], { duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => s.remove();
  }
}

// 원형 파동
function ring(id, color) {
  const c = centerOf(id);
  if (!c) return;
  const r = overlay('ring', '', c);
  r.style.borderColor = color;
  r.style.width = r.style.height = c.w + 'px';
  r.animate([
    { transform: 'translate(-50%,-50%) scale(.6)', opacity: 1 },
    { transform: 'translate(-50%,-50%) scale(2)', opacity: 0 },
  ], { duration: 500, easing: 'ease-out' }).onfinish = () => r.remove();
}

// 큰 아이콘이 툭 튀어나옴 (방패, 거울 등)
function popIcon(id, icon) {
  const c = centerOf(id);
  if (!c) return;
  const el = overlay('pop-icon', icon, c);
  el.animate([
    { transform: 'translate(-50%,-50%) scale(.2) rotate(-30deg)', opacity: 0 },
    { transform: 'translate(-50%,-50%) scale(1.4) rotate(8deg)', opacity: 1, offset: 0.3 },
    { transform: 'translate(-50%,-50%) scale(1) rotate(0)', opacity: 1, offset: 0.7 },
    { transform: 'translate(-50%,-60%) scale(1)', opacity: 0 },
  ], { duration: 700, easing: 'ease-out' }).onfinish = () => el.remove();
}

function flash(id, color) {
  const el = seatEl(id);
  if (!el) return;
  const f = document.createElement('div');
  f.className = 'seat-flash';
  f.style.background = color;
  el.appendChild(f);
  f.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 350, easing: 'ease-out' }).onfinish = () => f.remove();
}

/* ---------- 상황별 연출 ---------- */
function fxHit(id, v) {
  const el = seatEl(id), pic = picOf(id);
  const big = v >= 10;
  const isMe = id === App.myId;
  Sfx.play('hit', { big, me: isMe });
  flash(id, '#ff4f8b');
  floatText(id, 'dmg', `-${v}`);
  sparks(id, '#ffd23f', big ? 12 : 7);
  if (moving()) {
    if (pic) pic.animate([
      { scale: '1 1' }, { scale: '1.35 .7', offset: 0.15 }, { scale: '.85 1.2', offset: 0.4 }, { scale: '1 1' },
    ], { duration: 380, easing: 'ease-out' });
    if (el) {
      const p = big ? 10 : 6;
      el.animate([
        { translate: '0 0' }, { translate: `${-p}px 0` }, { translate: `${p}px 0` },
        { translate: `${-p / 2}px 0` }, { translate: `${p / 2}px 0` }, { translate: '0 0' },
      ], { duration: 400 });
    }
  }
  if (big || isMe) screenShake(big ? 9 : 5);
  if (isMe && navigator.vibrate) navigator.vibrate(big ? [60, 40, 120] : 80);
}

function fxBlock(id) {
  Sfx.play('block');
  popIcon(id, '🛡️');
  ring(id, '#5cc8ff');
  floatText(id, 'block', '막음!');
  const el = seatEl(id);
  if (el && moving()) el.animate([{ scale: '1' }, { scale: '.94' }, { scale: '1.03' }, { scale: '1' }], { duration: 300 });
}

// 전체 공격이 빗나갔을 때: 몸을 살짝 피하면서 "빗나감!"
function fxMiss(id) {
  Sfx.play('evade');
  floatText(id, 'miss', '빗나감!');
  ring(id, '#7fd6ff');
  const el = seatEl(id);
  if (el && moving()) {
    el.animate([
      { translate: '0 0', rotate: '0deg', opacity: 1 },
      { translate: '-22px -4px', rotate: '-6deg', opacity: 0.45, offset: 0.35 },
      { translate: '-22px -4px', rotate: '-6deg', opacity: 0.45, offset: 0.55 },
      { translate: '0 0', rotate: '0deg', opacity: 1 },
    ], { duration: 560, easing: 'ease-in-out' });
  }
}
function fxEvade(id) {
  Sfx.play('evade');
  floatText(id, 'miss', '회피!');
  const el = seatEl(id);
  if (el && moving()) {
    el.animate([
      { translate: '0 0', opacity: 1 },
      { translate: '28px -6px', opacity: 0.35, offset: 0.3 },
      { translate: '28px -6px', opacity: 0.35, offset: 0.55 },
      { translate: '0 0', opacity: 1 },
    ], { duration: 520, easing: 'ease-in-out' });
  }
}

function fxHeal(id, v, sound = 'heal') {
  Sfx.play(sound);
  ring(id, '#35d49a');
  floatText(id, 'heal', `+${v}`);
  sparks(id, '#35d49a', 6);
}

function fxDead(id) {
  Sfx.play('dead');
  const el = seatEl(id);
  const stamp = el && el.querySelector('.stamp');
  if (!moving()) return;
  if (el) el.animate([{ translate: '0 -6px' }, { translate: '0 6px' }, { translate: '0 0' }], { duration: 400, easing: 'ease-out' });
  if (stamp) stamp.animate([
    { transform: 'translate(-50%,-50%) rotate(-14deg) scale(3)', opacity: 0 },
    { transform: 'translate(-50%,-50%) rotate(-14deg) scale(.9)', opacity: 1, offset: 0.6 },
    { transform: 'translate(-50%,-50%) rotate(-14deg) scale(1)', opacity: 1 },
  ], { duration: 380, easing: 'cubic-bezier(.3,1.6,.5,1)' });
  screenShake(6);
}

function bubbleBounce() {
  if (!moving()) return;
  $('#prompt').animate([{ scale: '1' }, { scale: '1.06' }, { scale: '.98' }, { scale: '1' }], { duration: 380, easing: 'ease-out' });
}

// 기록 하나 → 연출 하나. 다음 연출이 시작될 시각(ms)을 돌려줌
function scheduleEvent(e, v, t) {
  const me = App.myId;
  const alive = (id) => { const p = v.players.find((q) => q.id === id); return p && p.alive; };
  switch (e.k) {
    case 'attack': {
      const d = CARDS[e.card];
      if (d.art) {
        // 사진 카드는 먼저 크게 등장
        const who = e.p === me ? '내 카드!' : `${(v.players.find((q) => q.id === e.p) || {}).name}의 카드!`;
        after(t, () => { Sfx.play('deal', { vol: 0.6 }); showcase(d, who); });
        t += SHOWCASE_MS;
      }
      after(t, () => {
        // 카드 던지는 소리 + (무기면) 칼 휘두르는 소리 / (마법이면) 마법 소리
        Sfx.play('throw');
        Sfx.play(d.type === 'magic' ? 'zap' : 'swing', {}, 0.12);
        lunge(e.p, e.to);
        flyIcon(e.p, e.to, ico(d), d.type, d.art);
      });
      if (e.to === me) after(t + FLY_MS, () => { Sfx.play('alarm'); bubbleBounce(); });
      return t + FLY_MS + 40;
    }
    case 'attackAll': {
      const d = CARDS[e.card];
      if (d.art) {
        const who = e.p === me ? '내 카드!' : `${(v.players.find((q) => q.id === e.p) || {}).name}의 카드!`;
        after(t, () => { Sfx.play('deal', { vol: 0.6 }); showcase(d, who); });
        t += SHOWCASE_MS;
      }
      after(t, () => {
        Sfx.play('zap');
        v.players.forEach((p) => { if (p.id !== e.p && p.alive) flyIcon(e.p, p.id, ico(d), d.type, d.art); });
        screenShake(4);
      });
      if (e.p !== me && alive(me)) after(t + FLY_MS, () => { Sfx.play('alarm'); bubbleBounce(); });
      return t + FLY_MS + 40;
    }
    // 빗나감은 한 명씩 차례로 (다음 사람은 앞사람 연출이 끝난 뒤)
    case 'miss': after(t, () => fxMiss(e.p)); return t + 700;
    case 'hit': after(t, () => fxHit(e.p, e.v)); return t + 300;
    case 'block': after(t, () => fxBlock(e.p)); return t + 300;
    case 'evade': after(t, () => fxEvade(e.p)); return t + 300;
    case 'reflect':
      after(t, () => { Sfx.play('reflect'); popIcon(e.p, '🔄'); ring(e.p, '#9b6bff'); flyIcon(e.p, e.to, '🔄', 'magic'); });
      after(t + FLY_MS, () => fxHit(e.to, e.v));
      return t + FLY_MS + 300;
    case 'drain': after(t, () => fxHeal(e.p, e.v)); return t + 200;
    case 'heal': after(t, () => fxHeal(e.to || e.p, e.v)); return t + 250;
    case 'mp': after(t, () => { const w = e.to || e.p; Sfx.play('mana'); ring(w, '#9b6bff'); floatText(w, 'mana', `MP+${e.v}`); }); return t + 250;
    case 'steal': {
      const d = CARDS[e.card];
      if (d.art) {
        const who = e.p === me ? '내 카드!' : `${(v.players.find((q) => q.id === e.p) || {}).name}의 카드!`;
        after(t, () => { Sfx.play('deal', { vol: 0.6 }); showcase(d, who); });
        t += SHOWCASE_MS;
      }
      // 뺏은 장수만큼 카드가 한 장씩 날아옴
      after(t, () => {
        Sfx.play('steal'); lunge(e.p, e.to);
        for (let i = 0; i < e.v; i++) after(150 + i * 180, () => flyIcon(e.to, e.p, '🃏', 'magic'));
        if (e.v) after(150 + e.v * 180, () => floatText(e.p, 'mana', `카드 +${e.v}`));
      });
      return t + FLY_MS + 150 + Math.max(0, e.v - 1) * 180;
    }
    case 'curse':
      after(t, () => { Sfx.play('curse'); flyIcon(e.p, e.to, '💀', 'magic'); });
      after(t + FLY_MS, () => { flash(e.to, '#9b6bff'); floatText(e.to, 'mana', `카드 -${e.v}`); });
      return t + FLY_MS + 100;
    case 'pray': after(t, () => { Sfx.play('pray'); ring(e.p, '#ffd23f'); floatText(e.p, 'mana', '카드 +2'); }); return t + 200;
    case 'void':
      if (e.hurt) after(t, () => { Sfx.play('quake'); screenShake(12); flash(e.p, '#7a3cff'); floatText(e.p, 'dmg', `-${e.v}`); });
      else after(t, () => { ring(e.p, '#7a3cff'); fxHeal(e.p, e.v); });
      return t + 400;
    case 'dead': after(t, () => fxDead(e.p)); return t + 500;
    case 'win': after(t, () => { Sfx.play(e.p === me ? 'win' : 'lose'); bubbleBounce(); }); return t;
    case 'draw': after(t, () => Sfx.play('lose')); return t;
    case 'start': after(t, () => Sfx.play('deal')); return t + 300;
    case 'learn': after(t, () => { Sfx.play('mana'); ring(e.p, '#9b6bff'); floatText(e.p, 'mana', '스킬 습득!'); }); return t + 300;
    case 'turn': if (e.p === me) after(t, () => { Sfx.play('myTurn'); bubbleBounce(); }); return t;
    case 'leave': after(t, () => { Sfx.play('tap'); toast(`📴 ${nameOf(v, e.p)} 연결이 끊겨서 봇이 대신 해요`); }); return t;
  }
  return t;
}

function playEvents(v) {
  const total = v.logCount || 0;
  if (App.lastLogCount == null || total < App.lastLogCount) { App.lastLogCount = total; return; }
  const n = Math.min(total - App.lastLogCount, v.log.length);
  App.lastLogCount = total;
  let t = 0;
  v.log.slice(v.log.length - n).forEach((e) => { if (e && typeof e === 'object') t = scheduleEvent(e, v, t); });
}

/* =========================================================
   채팅
   ========================================================= */
const SAY_MS = 4000;
function cleanText(t) { return String(t || '').replace(/\s+/g, ' ').trim().slice(0, 100); }
function cleanMsg(m) {
  if (!m || typeof m !== 'object') return null;
  const text = cleanText(m.text);
  if (!text) return null;
  return { id: String(m.id || Math.random()), from: String(m.from || ''), name: cleanName(m.name), text, ts: +m.ts || Date.now() };
}

function sendChat(text) {
  text = cleanText(text);
  if (!text) return;
  if (App.mode === 'client') send(App.hostConn, { t: 'chat', text });
  else if (App.mode) hostChat(App.myId, text);
}

// 방장(또는 봇전)에서 메시지를 받아 모두에게 뿌림
function hostChat(pid, text) {
  text = cleanText(text);
  if (!text) return;
  const now = Date.now();
  const recent = (App.chatRate.get(pid) || []).filter((t) => now - t < 4000);
  if (recent.length >= 5) return; // 4초에 5개 넘게 보내면 무시(도배 방지)
  recent.push(now);
  App.chatRate.set(pid, recent);
  const prof = profileOf(pid);
  const msg = { id: now + '-' + Math.random().toString(36).slice(2, 6), from: pid, name: prof ? prof.name : '?', text, ts: now };
  App.conns.forEach((c) => send(c, { t: 'chat', msg }));
  addChat(msg);
}

function chatVisible() {
  return App.screen === 'lobby' || (App.screen === 'game' && App.chatOpen);
}

function addChat(msg) {
  App.chat.push(msg);
  if (App.chat.length > 60) App.chat.shift();
  App.say[msg.from] = { text: msg.text, until: Date.now() + SAY_MS };
  if (msg.from !== App.myId) {
    Sfx.play('tap');
    if (!chatVisible()) App.unread++;
  }
  renderChat();
  refreshSays();
  setTimeout(refreshSays, SAY_MS + 50);
}

function refreshSays() {
  if (App.screen === 'game' && App.view) renderGame();
  else if (App.screen === 'lobby') renderLobby();
}

function sayHTML(id) {
  const s = App.say[id];
  return s && s.until > Date.now() ? `<div class="say">${esc(s.text)}</div>` : '';
}

function renderChat() {
  const list = $('#chatList');
  list.innerHTML = App.chat.length
    ? App.chat.map((m) => `<div class="msg${m.from === App.myId ? ' mine' : ''}">
        ${m.from === App.myId ? '' : `<b>${esc(m.name)}</b>`}<span>${esc(m.text)}</span>
      </div>`).join('')
    : '<div class="chat-empty">아직 조용해요. 먼저 한마디 해 봐요</div>';
  list.scrollTop = list.scrollHeight;
  updateChatBadge();
}

function updateChatBadge() {
  if (chatVisible()) App.unread = 0;
  const b = $('#chatBadge');
  b.textContent = App.unread > 9 ? '9+' : App.unread;
  b.classList.toggle('hidden', !App.unread);
  $('#btnChat').setAttribute('aria-expanded', App.chatOpen);
}

function setChatOpen(open) {
  App.chatOpen = open;
  if (App.screen === 'game') $('#chatBox').classList.toggle('hidden', !open);
  updateChatBadge();
  if (open) {
    const list = $('#chatList');
    list.scrollTop = list.scrollHeight;
    if (window.matchMedia('(hover: hover)').matches) $('#chatInput').focus();
  }
}

function initChat() {
  $('#btnChat').onclick = () => { Sfx.play('tap'); setChatOpen(!App.chatOpen); };
  $('#chatClose').onclick = () => setChatOpen(false);
  $('#chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#chatInput');
    sendChat(input.value);
    input.value = '';
  });
  $('.chat-quick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-say]');
    if (b) sendChat(b.dataset.say);
  });
  renderChat();
}

/* ---------- 볼륨 조절 창 ---------- */
function updateVolUI() {
  const pct = Math.round(Sfx.volume * 100);
  const silent = Sfx.muted || pct === 0;
  $('#btnVol').textContent = silent ? '🔇' : pct < 40 ? '🔉' : '🔊';
  $('#volRange').value = pct;
  $('#volRange').style.setProperty('--fill', pct + '%');
  $('#volNum').textContent = Sfx.muted ? '꺼짐' : pct;
  const m = $('#volMute');
  m.textContent = Sfx.muted ? '소리 켜기' : '소리 끄기';
  m.classList.toggle('on', Sfx.muted);
}

function initVolume() {
  const pop = $('#volPop'), btn = $('#btnVol');
  const setOpen = (open) => { pop.classList.toggle('hidden', !open); btn.setAttribute('aria-expanded', open); };
  btn.onclick = (e) => { e.stopPropagation(); setOpen(pop.classList.contains('hidden')); };
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#volWrap')) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });

  let previewAt = 0;
  $('#volRange').addEventListener('input', (e) => {
    Sfx.setVolume(e.target.value / 100);
    if (Sfx.muted) Sfx.toggle(); // 슬라이더를 움직이면 다시 켬
    updateVolUI();
    const now = Date.now();
    if (now - previewAt > 120) { previewAt = now; Sfx.play('select'); } // 크기 미리 듣기
  });
  $('#volMute').onclick = () => { Sfx.toggle(); updateVolUI(); };
  updateVolUI();
}

/* =========================================================
   카드 도감
   ========================================================= */
// 공격도 되고 방어도 되는 카드 (풀코어 소율, 롤대남 서호 등)
function isDual(d) { return (d.type === 'weapon' || d.type === 'armor') && (d.atk || 0) > 0 && (d.def || 0) > 0; }
const DEX_GROUPS = [
  { key: 'all', label: '전체' },
  { key: 'weapon', label: '⚔️ 공격', test: (d) => d.type === 'weapon' && !isDual(d), note: '내 차례에 상대 하나를 골라 공격해요.' },
  { key: 'armor', label: '🛡️ 방어', test: (d) => d.type === 'armor' && !isDual(d), note: '공격받을 때 여러 장 겹쳐서 막아요. 방어 숫자를 더한 만큼 피해가 줄어요.' },
  { key: 'dual', label: '⚔️🛡️ 공격/방어', test: (d) => isDual(d), note: '공격력과 방어력이 둘 다 있는 카드. 내 차례엔 공격으로, 공격받을 때는 방어로 쓸 수 있어요.' },
  { key: 'item', label: '🍎 아이템', test: (d) => d.type === 'item', note: '내 차례에 써서 체력이나 MP를 채워요. 다른 사람을 골라서 줄 수도 있어요.' },
  { key: 'magic', label: '✨ 특수스킬', test: (d) => d.type === 'magic', note: 'MP를 써요. 카드로 한 번 쓰면 스킬로 배워서, 그 뒤로는 카드 없이 MP만 있으면 계속 쓸 수 있어요. 처음 카드로 쓸 때도 MP가 들고, 이미 배운 스킬의 카드는 더 이상 내 손에 들어오지 않아요.' },
];
let dexTab = 'all';

function dexStats(d) {
  const s = [];
  if (d.atk) s.push(`<span class="ds atk">공격 ${d.atk}</span>`);
  if (d.def) s.push(`<span class="ds def">방어 ${d.def}</span>`);
  if (d.special === 'evade') s.push('<span class="ds def">완전 회피</span>');
  if (d.special === 'reflect') s.push('<span class="ds def">반사</span>');
  if (d.heal) s.push(`<span class="ds heal">회복 ${d.heal}</span>`);
  if (d.mp) s.push(`<span class="ds mp">MP +${d.mp}</span>`);
  if (d.cost) s.push(`<span class="ds mp">MP ${d.cost} 소모</span>`);
  if (d.once) s.push('<span class="ds warn">일회용 · 스킬로 안 남음</span>');
  if (d.effect === 'all') s.push('<span class="ds">전체 공격</span>');
  if (d.effect === 'steal') s.push(`<span class="ds">상대 카드 ${d.steal || 1}장 뺏기</span>`);
  if (d.allTargets) s.push(`<span class="ds">전체 공격${d.chance != null && d.chance < 1 ? ` · 한 명당 ${Math.round(d.chance * 100)}% 확률` : ''}</span>`);
  if (d.unblockable) s.push('<span class="ds warn">일반 방어 불가</span>');
  if (d.element) s.push(`<span class="ds el" style="--el:${ELEMENTS[d.element].color}">${elLabel(d.element)} 속성</span>`);
  if (d.allElements) s.push('<span class="ds el" style="--el:#e0569a">🌈 전속성 방어</span>');
  s.push(`<span class="ds cnt">덱에 ${d.count}장</span>`);
  return s.join('');
}

function renderDex() {
  $('#dexTabs').innerHTML = DEX_GROUPS.map((g) =>
    `<button type="button" role="tab" data-dex="${g.key}" aria-selected="${dexTab === g.key}">${g.label}</button>`).join('');
  const groups = DEX_GROUPS.filter((g) => g.test && (dexTab === 'all' || dexTab === g.key));
  const total = Object.values(CARDS).reduce((t, d) => t + d.count, 0);
  $('#dexList').innerHTML = (dexTab === 'all' ? `<p class="dex-total">카드 ${Object.keys(CARDS).length}종류 · 덱 전체 ${total}장</p>` : '') +
    groups.map((g) => {
      const items = Object.entries(CARDS).filter(([, d]) => g.test(d));
      if (!items.length) return '';
      return `<section class="dex-group">
        <h3>${g.label} <small>${items.length}종류</small></h3>
        <p class="dex-note">${g.note}</p>
        ${items.map(([id, d]) => `<article class="dex-item">
          ${d.art
            ? `<div class="dex-pic art" style="background-image:url('${esc(d.art)}')"></div>`
            : `<div class="dex-pic t-${d.type}">${ico(d)}</div>`}
          <div class="dex-body">
            <b>${esc(d.name)}</b>
            <div class="dex-stats">${dexStats(d)}</div>
            <p>${esc(d.info || d.desc || '')}</p>
          </div>
        </article>`).join('')}
      </section>`;
    }).join('');
}

function openDex() {
  Sfx.play('tap');
  renderDex();
  $('#dex').classList.remove('hidden');
  $('#dexList').scrollTop = 0;
  $('#dexClose').focus();
}
function closeDex() { $('#dex').classList.add('hidden'); }

function initDex() {
  $('#btnDex').onclick = openDex;
  $('#btnDexGame').onclick = openDex;
  $('#dexClose').onclick = closeDex;
  $('#dex').addEventListener('click', (e) => { if (e.target.id === 'dex') closeDex(); });
  $('#dexTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dex]');
    if (!b) return;
    dexTab = b.dataset.dex;
    renderDex();
    $('#dexList').scrollTop = 0;
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#dex').classList.contains('hidden')) closeDex(); });
}

/* =========================================================
   버전 / 업데이트 내역
   ========================================================= */
const VERSION = window.GAME_VERSION || '0.0.0';
function renderNotes() {
  $('#notesList').innerHTML = (window.CHANGELOG || []).map((n, i) => `
    <section class="note-ver${i === 0 ? ' latest' : ''}">
      <h3>v${esc(n.v)} ${i === 0 ? '<em>지금 버전</em>' : ''}<small>${esc(n.date || '')}</small></h3>
      <ul>${n.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </section>`).join('');
}
function openNotes() {
  Sfx.play('tap');
  renderNotes();
  $('#notes').classList.remove('hidden');
  $('#notesClose').focus();
}
function closeNotes() { $('#notes').classList.add('hidden'); }
function initVersion() {
  document.querySelectorAll('[data-notes]').forEach((b) => {
    b.innerHTML = `v${esc(VERSION)} <span>업데이트 내역</span>`;
    b.onclick = openNotes;
  });
  $('#notesClose').onclick = closeNotes;
  $('#notes').addEventListener('click', (e) => { if (e.target.id === 'notes') closeNotes(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#notes').classList.contains('hidden')) closeNotes(); });
}

/* ---------- 입력 ---------- */
function onCardClick(uid) {
  const x = ctx();
  if (!x || !x.me) return;
  const c = x.me.hand.find((h) => h.uid === uid);
  if (!c) return;
  const d = CARDS[c.id];
  // 강화 카드(운석): 고른 공격 카드에 같이 올리거나 내림
  if (x.myTurn && Engine.isBoost(d)) {
    if (!boostBase(x)) return toast(`${d.name}은(는) 공격 카드를 먼저 고른 뒤 같이 올려요`);
    App.boostSel.has(uid) ? App.boostSel.delete(uid) : App.boostSel.add(uid);
    Sfx.play('select');
    return renderGame();
  }
  if (!cardUsable(c, d, x)) {
    if (x.myDefend) toast(Engine.blockError(d, x.atk));
    else if (x.myTurn && d.type === 'armor') toast('방어 카드는 공격받을 때 써요');
    else if (x.myTurn && d.type === 'magic') toast(`MP가 부족해요 (필요: ${Engine.cardCost(d, x.me, c.id)})`);
    return;
  }
  if (x.myTurn) {
    App.sel = App.sel === uid ? null : uid;
    App.boostSel.clear(); // 다른 카드를 고르면 올려 둔 운석은 내려놓음
  }
  else if (x.myDefend) App.defSel.has(uid) ? App.defSel.delete(uid) : App.defSel.add(uid);
  Sfx.play('select');
  renderGame();
}

function onSkillClick(id) {
  const x = ctx();
  if (!x || !x.me || !(x.me.skills || []).includes(id)) return;
  const d = CARDS[id];
  if (!x.myTurn) return toast('스킬은 내 차례에 쓸 수 있어요');
  if (x.me.mp < d.cost) return toast(`MP가 부족해요 (필요: ${d.cost}, 지금: ${x.me.mp})`);
  App.sel = App.sel === 'sk:' + id ? null : 'sk:' + id;
  Sfx.play('select');
  renderGame();
}

// 고른 카드나 스킬을 (대상에게) 쓰기
function useSelected(target) {
  if (!App.sel) return;
  if (App.sel.startsWith('sk:')) sendAction({ type: 'skill', id: App.sel.slice(3), target });
  else sendAction({ type: 'play', uid: App.sel, target, boost: App.boostSel.size ? [...App.boostSel] : undefined });
}

function onAct(act) {
  Sfx.play('tap');
  switch (act) {
    case 'pray': return sendAction({ type: 'pray' });
    case 'use': return useSelected();
    case 'cancel': App.sel = null; App.boostSel.clear(); return renderGame();
    case 'defend': return sendAction({ type: 'defend', uids: [...App.defSel] });
    case 'take': return sendAction({ type: 'defend', uids: [] });
    case 'again': return App.mode === 'local' ? startGame() : backToLobby();
    case 'quit': return leave();
  }
}

/* =========================================================
   계정: 로그인 화면 / 내 번호 / 관리자 화면
   ========================================================= */
let authMode = 'login';
function authMsg(text, ok) {
  const m = $('#authMsg');
  m.textContent = text || '';
  m.classList.toggle('ok', !!ok);
}
function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll('[data-auth]').forEach((b) => b.setAttribute('aria-selected', b.dataset.auth === mode));
  document.querySelector('.signup-only').classList.toggle('hidden', mode !== 'signup');
  $('#pwInput').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
  $('#btnIdSubmit').textContent = mode === 'signup' ? '가입하고 시작' : '로그인';
  authMsg('');
}

async function authRun(fn, text) {
  authMsg('');
  busy(true, text);
  try {
    // 로그인 상태 유지 체크에 따라 저장 방식을 정하고, 선택도 기억해 둠
    const keep = $('#keepLogin').checked;
    store('uf_keep', keep ? '1' : '0');
    await Account.setKeep(keep);
    await fn();
  } catch (e) {
    busy(false);
    authMsg(Account.errMsg(e));
  }
}

function onIdSubmit(e) {
  e.preventDefault();
  const id = Account.normId($('#idInput').value);
  const pw = $('#pwInput').value;
  if (!Account.validId(id)) return authMsg('아이디는 영문·숫자·_ 3~20자로 해 주세요');
  if (pw.length < 6) return authMsg('비밀번호는 6자 이상으로 해 주세요');
  // 아이디 저장 (비밀번호는 저장하지 않음)
  const saveId = $('#saveId').checked;
  store('uf_saveid', saveId ? '1' : '0');
  store('uf_lastid', saveId ? id : null);
  if (authMode === 'signup') {
    if (pw !== $('#pw2Input').value) return authMsg('비밀번호 확인이 달라요');
    authRun(() => Account.signUpId(id, pw), '가입하는 중…');
  } else {
    authRun(() => Account.signInId(id, pw), '로그인 중…');
  }
}

// 로그인 상태가 바뀔 때마다 (새로고침 포함)
async function onAuthChange(u) {
  if (!u) {
    App.account = null;
    App.uid = null;
    busy(false);
    if (App.mode) leave();
    show('auth');
    return;
  }
  busy(true, '내 정보 불러오는 중…');
  try {
    const data = await Account.loadOrCreate(u, {
      name: cleanName(App.name || u.displayName || Account.idOf(u) || '친구'),
      avatar: App.avatar,
    });
    if (data.blocked) {
      await Account.signOut();
      authMsg('차단된 계정이에요. 관리자에게 물어보세요');
      return;
    }
    App.uid = u.uid;
    App.account = { ...data, isAdmin: data.role === 'admin' && Account.isAdminUser(u) };
    App.name = cleanName(data.name);
    store('uf_name', App.name);
    if (data.avatar) {
      App.avatar = cleanAvatar(data.avatar);
      store('uf_avatar', App.avatar);
    } else if (App.avatar) {
      saveMyProfile({ avatar: App.avatar }); // 이 기기에 있던 사진을 계정에 올림
    }
    $('#nameInput').value = App.name;
    renderMyAvatar();
    renderAccountBar();
    busy(false);
    $('#pwInput').value = $('#pw2Input').value = '';
    show('title');
  } catch (e) {
    console.error(e);
    busy(false);
    authMsg(Account.errMsg(e));
    try { await Account.signOut(); } catch (e2) { /* ignore */ }
  }
}

function renderAccountBar() {
  const a = App.account;
  if (!a) return;
  $('#myNum').innerHTML = `<small>내 번호</small> #${esc(a.num)}${a.isAdmin ? ' <b>관리자</b>' : ''}`;
  $('#btnAdmin').classList.toggle('hidden', !a.isAdmin);
}

// 이름·사진 바뀌면 계정에 저장 (바뀐 것만)
function saveMyProfile(patch) {
  const a = App.account;
  if (!a || !App.uid) return;
  const diff = {};
  for (const k in patch) if (patch[k] !== a[k]) diff[k] = patch[k];
  if (!Object.keys(diff).length) return;
  Object.assign(a, diff);
  Account.saveProfile(App.uid, diff).catch((e) => toast(Account.errMsg(e)));
}

async function logout() {
  if (!confirm('로그아웃할까요?')) return;
  if (App.mode) leave();
  await Account.signOut();
}

/* ---------- 관리자 화면 ---------- */
let adminUsers = [];
async function openAdmin() {
  if (!App.account || !App.account.isAdmin) return;
  show('admin');
  await loadAdminUsers();
}
async function loadAdminUsers() {
  $('#adminCount').textContent = '불러오는 중…';
  try {
    adminUsers = await Account.listUsers();
    renderAdmin();
  } catch (e) {
    $('#adminCount').textContent = Account.errMsg(e);
  }
}
function fmtDate(ts) {
  const d = ts && ts.toDate ? ts.toDate() : null;
  return d ? `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}` : '';
}
function renderAdmin() {
  const q = $('#adminSearch').value.trim().toLowerCase();
  const list = adminUsers.filter((u) => !q || String(u.name).toLowerCase().includes(q) || String(u.num).includes(q));
  const blocked = adminUsers.filter((u) => u.blocked).length;
  $('#adminCount').textContent = `전체 ${adminUsers.length}명${blocked ? ` · 차단 ${blocked}명` : ''}${q ? ` · 찾은 결과 ${list.length}명` : ''}`;
  $('#userList').innerHTML = list.map((u) => {
    const admin = u.role === 'admin';
    return `<li class="${u.blocked ? 'is-blocked' : ''}">
      ${avatarHTML({ name: u.name, avatar: cleanAvatar(u.avatar) }, 'xs')}
      <div class="u-info">
        <b>${esc(u.name)}${u.uid === App.uid ? ' (나)' : ''}</b>
        <span><span class="u-num">#${esc(u.num)}</span>${admin ? ' <em class="u-admin">관리자</em>' : ''}${u.blocked ? ' <em class="u-blocked">차단됨</em>' : ''} ${fmtDate(u.createdAt) ? `· ${fmtDate(u.createdAt)} 가입` : ''}</span>
      </div>
      <div class="u-btns">
        <button class="btn btn-small" data-uact="rename" data-uid="${esc(u.uid)}">이름</button>
        ${u.avatar ? `<button class="btn btn-small" data-uact="nopic" data-uid="${esc(u.uid)}">사진 삭제</button>` : ''}
        ${admin ? '' : `<button class="btn btn-small ${u.blocked ? 'btn-sky' : 'btn-pink'}" data-uact="${u.blocked ? 'unblock' : 'block'}" data-uid="${esc(u.uid)}">${u.blocked ? '차단 풀기' : '차단'}</button>`}
      </div>
    </li>`;
  }).join('') || '<li class="empty">아무도 없어요</li>';
}
async function onAdminAct(act, uid) {
  const u = adminUsers.find((x) => x.uid === uid);
  if (!u) return;
  let patch = null;
  if (act === 'rename') {
    const n = prompt(`#${u.num}의 새 이름 (12자까지)`, u.name);
    if (n == null || !n.trim()) return;
    patch = { name: cleanName(n) };
  } else if (act === 'nopic') {
    if (!confirm(`${u.name}의 사진을 지울까요?`)) return;
    patch = { avatar: null };
  } else if (act === 'block') {
    if (!confirm(`${u.name}(#${u.num})을 차단할까요? 다음 로그인부터 못 들어와요`)) return;
    patch = { blocked: true };
  } else if (act === 'unblock') {
    patch = { blocked: false };
  }
  if (!patch) return;
  try {
    await Account.adminUpdate(uid, patch);
    Object.assign(u, patch);
    if (uid === App.uid) { Object.assign(App.account, patch); if (patch.name) { App.name = patch.name; $('#nameInput').value = App.name; renderMyAvatar(); } }
    renderAdmin();
    toast('저장했어요');
  } catch (e) {
    toast(Account.errMsg(e));
  }
}

function initAccount() {
  document.querySelectorAll('[data-auth]').forEach((b) => { b.onclick = () => setAuthMode(b.dataset.auth); });
  $('#idForm').addEventListener('submit', onIdSubmit);
  $('#btnGoogle').onclick = () => authRun(() => Account.signInGoogle(), '구글 로그인 중…');
  // 지난번 선택 불러오기 (처음엔 둘 다 켜짐)
  $('#keepLogin').checked = load('uf_keep') !== '0';
  $('#saveId').checked = load('uf_saveid') !== '0';
  if ($('#saveId').checked && load('uf_lastid')) $('#idInput').value = load('uf_lastid');
  $('#saveId').addEventListener('change', () => {
    if (!$('#saveId').checked) { store('uf_saveid', '0'); store('uf_lastid', null); }
  });
  $('#btnLogout').onclick = logout;
  $('#btnAdmin').onclick = openAdmin;
  $('#btnAdminBack').onclick = () => show('title');
  $('#btnAdminReload').onclick = loadAdminUsers;
  $('#adminSearch').addEventListener('input', renderAdmin);
  $('#userList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-uact]');
    if (b) onAdminAct(b.dataset.uact, b.dataset.uid);
  });

  if (!window.Account || !Account.ok) {
    busy(false);
    show('auth');
    authMsg('로그인 서버를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요');
    return;
  }
  Account.redirectResult().catch((e) => authMsg(Account.errMsg(e)));
  Account.onChange(onAuthChange);
}

/* ---------- 앱 설치 (홈 화면에 추가) ---------- */
let installPrompt = null;
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function showInstall(on) {
  document.querySelectorAll('[data-install]').forEach((b) => b.classList.toggle('hidden', !on));
}
function initInstall() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
  if (isStandalone()) return; // 이미 앱으로 실행 중
  // 아이폰·아이패드(사파리)는 설치 창을 못 띄워서 방법을 알려줌
  if (isIOS()) showInstall(true);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    showInstall(true);
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    showInstall(false);
    toast('앱으로 설치했어요! 홈 화면에서 열 수 있어요');
  });
  document.querySelectorAll('[data-install]').forEach((b) => {
    b.onclick = async () => {
      if (installPrompt) {
        installPrompt.prompt();
        const r = await installPrompt.userChoice.catch(() => null);
        if (r && r.outcome === 'accepted') { installPrompt = null; showInstall(false); }
      } else if (isIOS()) {
        alert('아이폰·아이패드는 이렇게 설치해요\n\n1. 사파리 아래쪽 공유 버튼(□↑)을 누르고\n2. "홈 화면에 추가"를 눌러 주세요');
      }
    };
  });
}

/* ---------- 시작 ---------- */
function init() {
  initInstall();
  App.name = load('uf_name') || '';
  App.avatar = cleanAvatar(load('uf_avatar'));
  $('#nameInput').value = App.name;
  renderMyAvatar();

  $('#nameInput').addEventListener('input', renderMyAvatar);
  $('#avatarFile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      App.avatar = await loadAvatar(f);
      store('uf_avatar', App.avatar);
      renderMyAvatar();
      saveMyProfile({ avatar: App.avatar });
    } catch (err) { toast('사진을 불러올 수 없어요'); }
    e.target.value = '';
  });

  $('#btnCreate').onclick = hostCreate;
  $('#btnJoin').onclick = clientJoin;
  $('#codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') clientJoin(); });
  // 한글 입력 중(조합 중)에는 건드리지 않음
  ['#codeInput', '#myCodeInput'].forEach((sel) => {
    $(sel).addEventListener('input', (e) => { if (!e.isComposing) e.target.value = e.target.value.toUpperCase(); });
  });
  // '코드 직접 정하기'를 접으면 적어둔 코드도 지움 (접었는데 쓰이면 헷갈림)
  $('#title .custom-code').addEventListener('toggle', (e) => { if (!e.target.open) $('#myCodeInput').value = ''; });
  $('#myCodeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) hostCreate(); });
  // 처음 화면 메뉴 전환 + 봇 수 고르기 (마지막 선택 기억, 처음엔 3명)
  document.querySelectorAll('[data-go]').forEach((b) => {
    b.addEventListener('click', () => { Sfx.play('tap'); showMenu(b.dataset.go); });
  });
  const savedBots = Number(load('uf_bots'));
  setBotCount(savedBots >= 1 && savedBots <= 5 ? savedBots : 3);
  document.querySelectorAll('[data-bots]').forEach((b) => {
    b.addEventListener('click', () => { Sfx.play('select'); setBotCount(Number(b.dataset.bots)); });
  });
  $('#btnBot').onclick = () => startBotGame(App.botCount);
  $('#btnAddBot').onclick = addBot;
  App.voidRound = loadVoid();
  document.querySelectorAll('[data-void]').forEach((s) => {
    s.innerHTML = voidOptionsHTML(App.voidRound);
    s.addEventListener('change', () => setVoid(s.value));
  });
  $('#btnStart').onclick = startGame;
  $('#btnLeaveLobby').onclick = leave;
  $('#btnCopy').onclick = copyInvite;
  $('#btnQuit').onclick = () => { if (confirm('게임에서 나갈까요?')) leave(); };
  $('#btnLog').onclick = openLog;
  $('#logClose').onclick = closeLog;
  $('#logDlg').addEventListener('click', (e) => { if (e.target.id === 'logDlg') closeLog(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#logDlg').classList.contains('hidden')) closeLog(); });
  initVolume();
  initChat();
  initDex();
  initVersion();
  $('#nameInput').addEventListener('change', () => { if ($('#nameInput').value.trim()) requireName(); });

  $('#playerList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kick]');
    if (b) removeBot(b.dataset.kick);
  });
  $('#opponents').addEventListener('click', (e) => {
    const seat = e.target.closest('.seat.targetable');
    if (seat && App.sel) useSelected(seat.dataset.pid);
  });
  $('#opponents').addEventListener('keydown', (e) => {
    const seat = e.target.closest('.seat.targetable');
    if (seat && App.sel && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      useSelected(seat.dataset.pid);
    }
  });
  $('#skills').addEventListener('click', (e) => {
    const b = e.target.closest('[data-skill]');
    if (b) onSkillClick(b.dataset.skill);
  });
  $('#hand').addEventListener('click', (e) => {
    const c = e.target.closest('.card');
    if (c) onCardClick(c.dataset.uid);
  });
  $('#actions').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) onAct(b.dataset.act);
  });

  const room = new URLSearchParams(location.search).get('room');
  if (room) {
    $('#codeInput').value = normCode(room).slice(0, 4);
    showMenu('friends'); // 초대 링크로 오면 바로 들어가기 화면
  }
  initAccount();
}

init();
