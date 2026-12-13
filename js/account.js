/* =========================================================
   계정: Firebase 로그인(구글 / 아이디·비밀번호) + 고유번호 + 관리자
   - 아이디 로그인은 내부적으로 "아이디@ufjeon.game" 이메일 계정으로 만듦
   - 관리자 판정은 Firestore 보안 규칙이 서버에서 다시 확인함 (firestore.rules)
   ========================================================= */
(function (global) {
  const ID_DOMAIN = 'ufjeon.game';
  const ADMIN_ID = 'yooujin_choi'; // 이 아이디로 가입한 계정이 관리자 (번호 000000)
  const ADMIN_NUM = '000000';

  let auth = null;
  let db = null;
  let loadError = null;
  try {
    firebase.initializeApp(global.FIREBASE_CONFIG);
    auth = firebase.auth();
    db = firebase.firestore();
  } catch (e) {
    loadError = e;
    console.error(e);
  }

  const normId = (id) => String(id || '').trim().toLowerCase();
  const validId = (id) => /^[a-z0-9_]{3,20}$/.test(id);
  const idToEmail = (id) => `${normId(id)}@${ID_DOMAIN}`;
  const isAdminUser = (u) => !!u && u.email === idToEmail(ADMIN_ID);
  function idOf(u) {
    return u && u.email && u.email.endsWith('@' + ID_DOMAIN) ? u.email.split('@')[0] : null;
  }

  function errMsg(e) {
    const code = (e && e.code) || '';
    const map = {
      'auth/invalid-credential': '아이디나 비밀번호가 틀렸어요',
      'auth/invalid-login-credentials': '아이디나 비밀번호가 틀렸어요',
      'auth/wrong-password': '아이디나 비밀번호가 틀렸어요',
      'auth/user-not-found': '없는 아이디예요. 회원가입부터 해 주세요',
      'auth/email-already-in-use': '이미 있는 아이디예요',
      'auth/weak-password': '비밀번호는 6자 이상으로 해 주세요',
      'auth/too-many-requests': '너무 여러 번 시도했어요. 잠시 뒤에 다시 해 주세요',
      'auth/network-request-failed': '인터넷 연결을 확인해 주세요',
      'auth/operation-not-allowed': 'Firebase에서 이 로그인 방법이 꺼져 있어요 (Authentication → 로그인 방법)',
      'auth/unauthorized-domain': '이 주소가 Firebase 승인된 도메인에 없어요',
      'auth/popup-closed-by-user': '',
      'auth/cancelled-popup-request': '',
      'permission-denied': '저장이 거부됐어요. Firestore 보안 규칙을 확인해 주세요',
      'unavailable': '서버에 연결할 수 없어요. 인터넷을 확인해 주세요',
    };
    if (code in map) return map[code];
    return (e && e.message) || '알 수 없는 오류가 났어요';
  }

  async function signInGoogle() {
    const p = new firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    try {
      await auth.signInWithPopup(p);
    } catch (e) {
      // 팝업이 막힌 환경이면 페이지 이동 방식으로
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
        await auth.signInWithRedirect(p);
        return;
      }
      throw e;
    }
  }
  const signInId = (id, pw) => auth.signInWithEmailAndPassword(idToEmail(id), pw);
  const signUpId = (id, pw) => auth.createUserWithEmailAndPassword(idToEmail(id), pw);
  const signOut = () => auth.signOut();
  // 로그인 상태 유지: 켜면 브라우저를 닫아도 로그인 유지, 끄면 창(탭)을 닫으면 로그아웃
  const setKeep = (keep) => auth.setPersistence(keep
    ? firebase.auth.Auth.Persistence.LOCAL
    : firebase.auth.Auth.Persistence.SESSION);
  const onChange = (cb) => auth.onAuthStateChanged(cb);
  const redirectResult = () => auth.getRedirectResult();

  function randNum() {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return String(a[0] % 1000000).padStart(6, '0');
  }

  // 내 프로필을 읽고, 처음이면 고유번호를 발급해서 만듦
  async function loadOrCreate(u, defaults) {
    const ref = db.collection('users').doc(u.uid);
    const snap = await ref.get();
    if (snap.exists) return snap.data();

    const admin = isAdminUser(u);
    let lastErr = null;
    for (let i = 0; i < 8; i++) {
      const num = admin ? ADMIN_NUM : randNum();
      if (!admin && num === ADMIN_NUM) continue;
      const data = {
        num,
        name: defaults.name,
        avatar: defaults.avatar || null,
        role: admin ? 'admin' : 'user',
        blocked: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      };
      // 번호표(nums/번호)와 프로필을 한 번에 저장. 이미 누가 쓰는 번호면 거부되고 다른 번호로 재시도
      const b = db.batch();
      b.set(db.collection('nums').doc(num), { uid: u.uid });
      b.set(ref, data);
      try {
        await b.commit();
        return { ...data, createdAt: null };
      } catch (e) {
        lastErr = e;
        if (e.code !== 'permission-denied' || admin) break;
      }
    }
    throw lastErr || new Error('고유번호를 만들지 못했어요');
  }

  const saveProfile = (uid, patch) => db.collection('users').doc(uid).update(patch);

  async function listUsers() {
    const snap = await db.collection('users').orderBy('createdAt', 'desc').get();
    return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  }
  const adminUpdate = (uid, patch) => db.collection('users').doc(uid).update(patch);

  global.Account = {
    ok: !!auth && !!db,
    loadError,
    ADMIN_NUM,
    normId, validId, idOf, isAdminUser, errMsg,
    signInGoogle, signInId, signUpId, signOut, setKeep, onChange, redirectResult,
    loadOrCreate, saveProfile, listUsers, adminUpdate,
  };
})(window);
