/* =========================================================
   게임 규칙 엔진 (화면/네트워크와 무관한 순수 로직)
   - 방장(호스트) 컴퓨터에서만 실제 상태를 갖고 계산합니다.
   - 다른 사람들은 view()로 가려진 상태만 받습니다.
   ========================================================= */
(function (global) {
  'use strict';
  const CARDS = global.CARDS;

  const RULES = {
    startHp: 30,
    maxHp: 50,
    startMp: 20,
    maxMp: 30,
    startHand: 6,
    // 장로드레곤: 방장이 정한 라운드부터, 차례가 시작될 때 voidChance 확률로 무작위 피해 또는 회복
    // 장로드레곤: 방장이 정한 라운드부터 매 차례 시작할 때 무작위로 피해 또는 회복
    voidRounds: [null, 1, 25, 50, 75, 100], // null = 장로드레곤 없음, 1 = 처음부터
    voidAmounts: [5, 10, 15, 30],
    voidChance: 0.3, // 켜진 뒤 매 차례 시작할 때 이 확률로만 장로드레곤이 나타남
  };

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildDeck() {
    let n = 0;
    const deck = [];
    for (const id in CARDS) {
      for (let i = 0; i < CARDS[id].count; i++) deck.push({ uid: 'c' + n++, id });
    }
    return shuffle(deck);
  }

  const P = (s, id) => s.players.find((p) => p.id === id);

  function log(s, msg) {
    s.logCount = (s.logCount || 0) + 1; // 지금까지 쌓인 기록 수(효과음이 새 기록만 고르는 데 사용)
    s.log.push(msg);
    if (s.log.length > 80) s.log.shift();
  }

  // 이미 배운 특수스킬의 카드인가 (그런 카드는 그 사람 손에 안 들어옴)
  function learned(p, id) {
    return CARDS[id].type === 'magic' && p.skills && p.skills.includes(id);
  }

  function draw(s, p, n) {
    let tries = s.deck.length + s.discard.length + 1; // 배운 스킬 카드만 남았을 때 무한 반복 방지
    for (let i = 0; i < n; i++) {
      if (p.hand.length >= RULES.maxHand) return;
      if (!s.deck.length) {
        s.deck = shuffle(s.discard);
        s.discard = [];
      }
      if (!s.deck.length) return;
      const c = s.deck.pop();
      if (learned(p, c.id)) {
        // 이미 배운 스킬 카드는 버리고 다시 뽑음
        s.discard.push(c);
        i--;
        if (--tries <= 0) return;
        continue;
      }
      p.hand.push(c);
    }
  }

  // 손에 있는 배운 스킬 카드를 버리고 그만큼 새로 뽑기
  function purgeLearned(s, p) {
    const out = p.hand.filter((c) => learned(p, c.id));
    if (!out.length) return;
    p.hand = p.hand.filter((c) => !learned(p, c.id));
    s.discard.push(...out);
    draw(s, p, out.length);
  }

  function removeCard(s, p, uid) {
    const i = p.hand.findIndex((c) => c.uid === uid);
    if (i < 0) return null;
    const [c] = p.hand.splice(i, 1);
    s.discard.push(c);
    return c;
  }

  // 무기처럼 쓰는 카드: 무기 + 공격력도 있는 방어 카드(롤대남 서호 등)
  function isWeaponLike(def) {
    return (def.type === 'weapon' && !def.boost) || (def.type === 'armor' && (def.atk || 0) > 0);
  }
  function needsTarget(def) {
    if (def.allTargets) return false; // 전체 공격 카드는 대상 안 고름
    return isWeaponLike(def) ||
      ['steal', 'discard'].includes(def.effect) || // 뺏기/버리게 하기는 마법이든 아이템이든 대상 필요
      (def.type === 'magic' && ['attack', 'drain'].includes(def.effect));
  }
  // 남에게도 줄 수 있는 아이템 (체력/MP 회복). 대상을 안 고르면 나에게 씀
  function canGive(def) {
    return def.type === 'item' && !def.effect && !!(def.heal || def.mp);
  }
  function isAttack(def) {
    return isWeaponLike(def) || (def.type === 'magic' && ['attack', 'drain', 'all'].includes(def.effect));
  }
  // 방어에 쓸 수 있는 카드인가 (방어 카드 + 방어력이 있는 친구 카드)
  function isDefense(def) {
    return def.type === 'armor' || (def.def || 0) > 0;
  }
  // 이 공격을 이 카드로 막을 수 있나? 막을 수 없으면 이유를 돌려줌
  function blockError(def, atk) {
    if (!isDefense(def)) return '방어에 쓸 수 있는 카드만 고를 수 있어요';
    // allElements: 모든 속성 공격을 막을 수 있는 방어 카드
    if (atk.element && !def.allElements && def.element !== atk.element) {
      const el = global.ELEMENTS[atk.element];
      return `${el.icon}${el.name} 속성 공격은 ${el.name} 속성 카드로만 막을 수 있어요`;
    }
    if (atk.unblockable && !def.special) return '이 공격은 일반 방어로 막을 수 없어요';
    return null;
  }
  // 마법 카드의 MP 비용: 처음 쓸 때(카드로 배울 때)도 MP를 씀
  function cardCost(def) {
    return def.type === 'magic' ? def.cost : 0;
  }
  // 강화 카드(운석 등): 혼자는 못 쓰고 공격 카드에 붙여서 공격력을 더함
  function isBoost(def) { return !!(def && def.boost); }
  function canUse(def, p, id) {
    if (isBoost(def)) return false;
    if (def.type === 'armor' && !isWeaponLike(def)) return false;
    if (def.type === 'magic' && p.mp < cardCost(def, p, id)) return false;
    return true;
  }

  /* ---------- 생성 ---------- */
  function create(list, opts = {}) {
    const vr = RULES.voidRounds.includes(opts.voidRound) ? opts.voidRound : null;
    const s = {
      voidRound: vr,   // 장로드레곤가 시작되는 라운드 (null이면 없음)
      players: shuffle(list.map((p) => ({
        id: p.id, name: p.name, isBot: !!p.isBot,
        hp: RULES.startHp, mp: RULES.startMp, hand: [], alive: true,
        skills: [], // 한 번 쓴 마법 카드 = 배운 특수스킬 (MP만 있으면 계속 사용)
      }))),
      turn: 0,
      round: 1,
      phase: 'action', // action | defend | over
      pending: [],     // 막아야 할 공격 대기열
      deck: buildDeck(),
      discard: [],
      log: [],
      fx: [],          // 화면 연출용(데미지 숫자 등)
      winner: null,
      seq: 0,
    };
    s.players.forEach((p) => draw(s, p, RULES.startHand));
    log(s, { k: 'start' });
    log(s, { k: 'turn', p: s.players[0].id, round: 1 });
    voidTick(s, s.players[0]); // 장로드레곤가 "처음부터"면 첫 차례부터 적용
    return s;
  }

  // 장로드레곤: 차례가 시작될 때 반반 확률로 5/10/15/30 피해 또는 회복 (방어 불가)
  function voidOn(s) {
    return s.voidRound != null && s.round >= s.voidRound;
  }
  function voidTick(s, p) {
    if (!voidOn(s) || s.phase === 'over') return;
    if (Math.random() >= RULES.voidChance) return; // 매번이 아니라 가끔
    const a = RULES.voidAmounts;
    const amount = a[(Math.random() * a.length) | 0];
    if (Math.random() < 0.5) {
      log(s, { k: 'void', p: p.id, v: amount, hurt: true });
      damage(s, p, amount);
      if (checkWin(s)) return;
      if (!p.alive) finishAction(s);
    } else {
      const h = heal(s, p, amount);
      log(s, { k: 'void', p: p.id, v: h });
    }
  }

  function actorId(s) {
    if (s.phase === 'action') return s.players[s.turn].id;
    if (s.phase === 'defend') return s.pending[0].to;
    return null;
  }

  /* ---------- 체력 변화 ---------- */
  function damage(s, target, amount) {
    if (!target.alive || amount <= 0) return 0;
    const dealt = Math.min(target.hp, amount);
    target.hp -= amount;
    s.fx.push({ pid: target.id, kind: 'dmg', v: amount });
    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      s.discard.push(...target.hand);
      target.hand = [];
      log(s, { k: 'dead', p: target.id });
    }
    return dealt;
  }

  function heal(s, p, amount) {
    const before = p.hp;
    p.hp = Math.min(RULES.maxHp, p.hp + amount);
    const v = p.hp - before;
    if (v > 0) s.fx.push({ pid: p.id, kind: 'heal', v });
    return v;
  }

  function checkWin(s) {
    const alive = s.players.filter((p) => p.alive);
    if (alive.length > 1) return false;
    s.phase = 'over';
    s.pending = [];
    s.winner = alive[0] ? alive[0].id : null;
    log(s, alive[0] ? { k: 'win', p: alive[0].id } : { k: 'draw' });
    return true;
  }

  /* ---------- 진행 ---------- */
  function continueOrFinish(s) {
    if (checkWin(s)) return;
    while (s.pending.length && !P(s, s.pending[0].to).alive) s.pending.shift();
    if (s.pending.length) {
      s.phase = 'defend';
      return;
    }
    finishAction(s);
  }

  function finishAction(s) {
    const actor = s.players[s.turn];
    // 도둑질 등으로 배운 스킬 카드가 손에 들어왔으면 정리
    s.players.forEach((q) => { if (q.alive) purgeLearned(s, q); });
    // 카드를 쓰면 1장 보충. 스킬은 카드를 안 쓰니 보충 없음
    if (actor.alive && !s.noDraw) draw(s, actor, 1);
    s.noDraw = false;

    let i = s.turn;
    do {
      i = (i + 1) % s.players.length;
      if (i === 0) s.round++;
    } while (!s.players[i].alive);

    s.turn = i;
    s.phase = 'action';
    const p = s.players[i];
    p.mp = Math.min(RULES.maxMp, p.mp + 1);
    log(s, { k: 'turn', p: p.id, round: s.round });

    voidTick(s, p);
  }

  /* ---------- 행동 처리 ---------- */
  function apply(s, pid, a) {
    if (!a || typeof a !== 'object') return '잘못된 행동이에요';
    if (s.phase === 'over') return '게임이 끝났어요';
    if (actorId(s) !== pid) return '지금은 당신 차례가 아니에요';
    const p = P(s, pid);
    const prevFx = s.fx;
    s.fx = [];
    const err = s.phase === 'action' ? doAction(s, p, a) : doDefend(s, p, a);
    if (err) { s.fx = prevFx; return err; }
    s.seq++;
    return null;
  }

  function doAction(s, p, a) {
    if (a.type === 'pray') {
      log(s, { k: 'pray', p: p.id });
      draw(s, p, 1);
      finishAction(s);
      return null;
    }
    // 배운 특수스킬 쓰기: 카드 없이 MP만 소모
    if (a.type === 'skill') {
      const id = String(a.id || '');
      if (!p.skills.includes(id) || !CARDS[id]) return '아직 배우지 않은 스킬이에요';
      const def = CARDS[id];
      if (p.mp < def.cost) return `MP가 부족해요 (필요: ${def.cost})`;
      let target = null;
      if (needsTarget(def)) {
        target = P(s, a.target);
        if (!target || !target.alive || target.id === p.id) return '대상을 골라주세요';
      }
      p.mp -= def.cost;
      s.noDraw = true;
      effect(s, p, def, id, target, true);
      continueOrFinish(s);
      return null;
    }
    if (a.type !== 'play') return '알 수 없는 행동이에요';

    const card = p.hand.find((c) => c.uid === a.uid);
    if (!card) return '그 카드가 없어요';
    const def = CARDS[card.id];
    if (def.type === 'armor' && !isWeaponLike(def)) return '방어 카드는 공격받을 때만 쓸 수 있어요';
    if (isBoost(def)) return `${def.name}은(는) 공격 카드를 고른 뒤 같이 올려서 써요`;
    // 공격 카드에 같이 올린 강화 카드들 (운석 +10 등)
    let bonus = 0;
    const boosts = [];
    if (a.boost != null) {
      if (!Array.isArray(a.boost) || a.boost.length > RULES.maxHand) return '같이 쓸 카드가 이상해요';
      if (a.boost.length && !isAttack(def)) return '강화 카드는 공격 카드에만 붙일 수 있어요';
      for (const uid of a.boost) {
        const bc = p.hand.find((c) => c.uid === uid);
        if (!bc || bc.uid === card.uid || boosts.includes(bc)) return '그 카드가 없어요';
        if (!isBoost(CARDS[bc.id])) return '공격에 같이 올릴 수 있는 건 강화 카드(운석 등)뿐이에요';
        boosts.push(bc);
        bonus += CARDS[bc.id].boost;
      }
    }
    const cost = cardCost(def, p, card.id);
    if (p.mp < cost) return `MP가 부족해요 (필요: ${cost})`;

    let target = null;
    if (needsTarget(def)) {
      target = P(s, a.target);
      if (!target || !target.alive || target.id === p.id) return '대상을 골라주세요';
    } else if (canGive(def) && a.target != null && a.target !== p.id) {
      target = P(s, a.target);
      if (!target || !target.alive) return '대상을 골라주세요';
    }

    removeCard(s, p, card.uid);
    boosts.forEach((bc) => removeCard(s, p, bc.uid));
    if (def.type === 'magic') {
      p.mp -= cost;
      if (def.once) {
        // 일회용 스킬: 아이템처럼 카드를 쓰면 끝. 배우지 않으니 다시 뽑으면 또 쓸 수 있음
      } else if (!p.skills.includes(card.id)) {
        p.skills.push(card.id);
        log(s, { k: 'learn', p: p.id, card: card.id });
        purgeLearned(s, p); // 같은 스킬 카드가 손에 더 있으면 버리고 새로 뽑음
      }
    }
    effect(s, p, def, card.id, target, false, bonus, boosts.map((bc) => bc.id));
    continueOrFinish(s);
    return null;
  }

  // 카드/스킬의 실제 효과
  function effect(s, p, def, cardId, target, skill, bonus = 0, boostIds = []) {
    const base = { p: p.id, card: cardId, to: target ? target.id : undefined };
    if (skill) base.skill = true;
    if (bonus) base.boost = boostIds; // 기록에 운석 등 같이 쓴 카드 표시
    const atk = (def.atk || 0) + bonus;

    if (def.allTargets) {
      // 전체 공격: 다른 사람마다 따로 확률(chance)을 굴려서 맞은 사람만 공격받음
      log(s, { k: 'attackAll', ...base, v: atk });
      const chance = def.chance == null ? 1 : def.chance;
      s.players.forEach((o) => {
        if (!o.alive || o.id === p.id) return;
        if (Math.random() < chance) {
          s.pending.push({ from: p.id, to: o.id, atk, boost: bonus || undefined, card: cardId, element: def.element || null });
        } else {
          log(s, { k: 'miss', p: o.id, from: p.id, card: cardId });
        }
      });
    } else if (isWeaponLike(def) || def.effect === 'attack' || def.effect === 'drain') {
      log(s, { k: 'attack', ...base, v: atk });
      s.pending.push({
        from: p.id, to: target.id, atk, boost: bonus || undefined, card: cardId,
        unblockable: !!def.unblockable, drain: def.effect === 'drain',
        element: def.element || null,
      });
    } else if (def.effect === 'all') {
      log(s, { k: 'attackAll', ...base, v: atk });
      s.players.forEach((o) => {
        if (o.alive && o.id !== p.id) s.pending.push({ from: p.id, to: o.id, atk, boost: bonus || undefined, card: cardId, element: def.element || null });
      });
    } else if (def.heal) {
      const r = target || p; // 아이템은 다른 사람에게 줄 수도 있음
      const h = heal(s, r, def.heal);
      log(s, { k: 'heal', ...base, v: h });
      // 체력과 MP를 같이 채우는 아이템 (만년 수프 등)
      if (def.mp) {
        const before = r.mp;
        r.mp = Math.min(RULES.maxMp, r.mp + def.mp);
        log(s, { k: 'mp', ...base, v: r.mp - before });
      }
    } else if (def.mp) {
      const r = target || p;
      const before = r.mp;
      r.mp = Math.min(RULES.maxMp, r.mp + def.mp);
      log(s, { k: 'mp', ...base, v: r.mp - before });
    } else if (def.effect === 'steal') {
      // 상대 손패에서 무작위로 steal장(기본 1장) 뺏기. 내 손패 최대치까지만
      let v = 0;
      const n = def.steal || 1;
      while (v < n && target.hand.length && p.hand.length < RULES.maxHand) {
        const [c] = target.hand.splice((Math.random() * target.hand.length) | 0, 1);
        p.hand.push(c);
        v++;
      }
      log(s, { k: 'steal', ...base, v });
    } else if (def.effect === 'discard') {
      const n = Math.min(2, target.hand.length);
      for (let i = 0; i < n; i++) {
        const [c] = target.hand.splice((Math.random() * target.hand.length) | 0, 1);
        s.discard.push(c);
      }
      log(s, { k: 'curse', ...base, v: n });
    }
  }

  function doDefend(s, p, a) {
    if (a.type !== 'defend') return '방어를 선택해주세요';
    const atk = s.pending[0];
    const uids = Array.isArray(a.uids) ? [...new Set(a.uids)] : [];
    const cards = [];
    for (const uid of uids) {
      const c = p.hand.find((x) => x.uid === uid);
      if (!c) return '그 카드가 없어요';
      const err = blockError(CARDS[c.id], atk);
      if (err) return err;
      cards.push(c);
    }

    s.pending.shift();
    cards.forEach((c) => removeCard(s, p, c.uid));
    const attacker = P(s, atk.from);
    const specials = cards.map((c) => CARDS[c.id].special).filter(Boolean);

    const used = cards.map((c) => c.id);
    if (specials.includes('evade')) {
      log(s, { k: 'evade', p: p.id, cards: used });
      s.fx.push({ pid: p.id, kind: 'miss' });
    } else if (specials.includes('reflect')) {
      log(s, { k: 'reflect', p: p.id, to: attacker.id, v: atk.atk, cards: used });
      damage(s, attacker, atk.atk);
    } else {
      const defSum = cards.reduce((t, c) => t + (CARDS[c.id].def || 0), 0);
      const dmg = Math.max(0, atk.atk - defSum);
      if (dmg > 0) {
        log(s, { k: 'hit', p: p.id, v: dmg, def: defSum, cards: used });
        const dealt = damage(s, p, dmg);
        if (atk.drain && attacker.alive && dealt > 0) {
          heal(s, attacker, dealt);
          log(s, { k: 'drain', p: attacker.id, v: dealt });
        }
      } else {
        log(s, { k: 'block', p: p.id, def: defSum, cards: used });
        s.fx.push({ pid: p.id, kind: 'block' });
      }
    }

    continueOrFinish(s);
    return null;
  }

  /* ---------- 다른 사람에게 보낼 화면용 상태(남의 손패는 가림) ---------- */
  function view(s, pid) {
    const v = JSON.parse(JSON.stringify(s));
    v.deckCount = s.deck.length;
    delete v.deck;
    delete v.discard;
    v.players.forEach((p) => {
      p.handCount = p.hand.length;
      if (p.id !== pid) p.hand = [];
    });
    return v;
  }

  /* ---------- 봇 AI ---------- */
  function botAction(s, pid) {
    const p = P(s, pid);
    if (s.phase === 'defend') return { type: 'defend', uids: botDefend(p, s.pending[0]) };

    const play = (x, t) => x.skill
      ? { type: 'skill', id: x.skill, target: t ? t.id : undefined }
      : { type: 'play', uid: x.c.uid, target: t ? t.id : undefined };
    const best = (arr, score) => arr.slice().sort((a, b) => score(b) - score(a))[0];
    const opps = s.players.filter((o) => o.alive && o.id !== pid);
    // 손패 카드 + 배운 스킬(MP 되는 것)을 함께 후보로. 배운 스킬의 카드가 손에 있으면 공짜인 카드를 먼저 씀
    const cards = p.hand.map((c) => ({ c, d: CARDS[c.id] })).filter((x) => canUse(x.d, p, x.c.id));
    const usable = cards.concat(p.skills
      .filter((id) => p.mp >= CARDS[id].cost && !cards.some((x) => x.c.id === id))
      .map((id) => ({ skill: id, d: CARDS[id] })));
    const heals = usable.filter((x) => x.d.heal);

    if (p.hp <= 12 && heals.length) return play(best(heals, (x) => x.d.heal));

    const ether = usable.find((x) => x.d.mp);
    if (ether && p.mp < 10 && Math.random() < 0.7) return play(ether);

    // 골고루 때리기: 지금까지 봇들한테 덜 맞은 사람일수록 잘 걸림 (한 사람만 집중 공격 X).
    // 체력이 낮다고 더 노리지 않음. 한 방에 끝낼 수 있을 때만 가끔(20%) 마무리.
    if (!s.aggro) s.aggro = {};
    const hitCount = (o) => s.aggro[o.id] || 0;
    const pickFair = (list) => {
      const min = Math.min(...list.map(hitCount));
      const w = list.map((o) => 1 / Math.pow(1 + hitCount(o) - min, 2));
      let r = Math.random() * w.reduce((a, b) => a + b, 0);
      for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
      return list[list.length - 1];
    };
    const mark = (o) => { if (o) s.aggro[o.id] = hitCount(o) + 1; return o; };
    const pickTarget = (atk) => {
      const killable = opps.filter((o) => o.hp <= atk);
      if (killable.length && Math.random() < 0.2) return mark(pickFair(killable));
      return mark(pickFair(opps));
    };

    const attacks = usable.filter((x) => isAttack(x.d));
    if (attacks.length) {
      const x = best(attacks, (y) => y.d.atk * (y.d.effect === 'all' ? opps.length : 1) + Math.random() * 4);
      const allHit = x.d.effect === 'all' || x.d.allTargets;
      // 운석 같은 강화 카드가 있으면 손패 카드 공격에 대부분 같이 올림
      const boosts = x.c ? p.hand.filter((c) => isBoost(CARDS[c.id])) : [];
      const useBoost = boosts.length && Math.random() < 0.7 ? boosts : [];
      const bonus = useBoost.reduce((t, c) => t + CARDS[c.id].boost, 0);
      const a = play(x, allHit ? null : pickTarget(x.d.atk + bonus));
      if (useBoost.length) a.boost = useBoost.map((c) => c.uid);
      return a;
    }

    const tricks = usable.filter((x) => x.d.effect === 'steal' || x.d.effect === 'discard');
    if (tricks.length) {
      const rich = opps.filter((o) => o.hand.length >= 3);
      if (rich.length) return play(tricks[0], mark(pickFair(rich)));
    }

    if (heals.length && p.hp <= RULES.maxHp - 15) return play(best(heals, (x) => -x.d.heal));
    return { type: 'pray' };
  }

  function botDefend(p, atk) {
    // 이 공격을 막을 수 있는 카드만 후보로 (속성/방어 불가 규칙 반영)
    const armors = p.hand.filter((c) => !blockError(CARDS[c.id], atk));
    const special = (k) => armors.find((c) => CARDS[c.id].special === k);
    if (atk.atk >= 10 || atk.atk >= p.hp) {
      const sp = special('reflect') || special('evade');
      if (sp) return [sp.uid];
    }
    const pick = (list) => {
      const sorted = list.slice().sort((a, b) => CARDS[a.id].def - CARDS[b.id].def);
      const single = sorted.find((c) => CARDS[c.id].def >= atk.atk);
      if (single) return [single.uid];
      const out = [];
      let sum = 0;
      for (const c of sorted.reverse()) {
        if (sum >= atk.atk) break;
        out.push(c.uid);
        sum += CARDS[c.id].def;
      }
      return out;
    };
    const normal = armors.filter((c) => !CARDS[c.id].special && CARDS[c.id].def);
    // 공격에도 쓰는 친구 카드는 아껴 두고, 순수 방어 카드부터 씀
    const pure = normal.filter((c) => CARDS[c.id].type === 'armor' && !CARDS[c.id].atk);
    const first = pick(pure);
    const firstSum = first.reduce((t, uid) => t + CARDS[p.hand.find((c) => c.uid === uid).id].def, 0);
    if (firstSum >= atk.atk || atk.atk < p.hp / 2) return first;
    return pick(normal);
  }

  global.Engine = {
    RULES, create, apply, voidOn, view, actorId, botAction,
    needsTarget, canGive, isAttack, isBoost, canUse, cardCost, isDefense, blockError, addLog: log,
  };
})(typeof window !== 'undefined' ? window : globalThis);
