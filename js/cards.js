/* =========================================================
   카드 목록
   - 숫자(atk 공격력 / def 방어력 / heal 회복 / cost MP / count 덱 수량)를
     바꿔서 밸런스를 조절하세요.
   - info 는 카드 도감에 나오는 설명이에요.
   - 새 카드를 추가할 때는 아래 형식 그대로 한 줄 추가하면 됩니다.
   ========================================================= */
/* 속성: 속성 있는 공격은 같은 속성 카드로만 막을 수 있어요.
   새 속성을 추가하려면 여기에 한 줄 넣고, 카드에 element: '키' 를 붙이면 됩니다. */
window.ELEMENTS = {
  dark: { name: '어둠', icon: '🌑', color: '#6b3fa0' },
};

window.CARDS = {
  // 👤 친구 카드 — 사진(art)이 들어가는 카드. 공격(atk)과 방어(def)를 둘 다 가질 수 있어요.
  soyul: {
    type: 'weapon', name: '풀코어 소율', icon: '🧙', art: 'cards/soyul.webp',
    atk: 20, def: 10, element: 'dark', count: 2,
    info: '어둠의 마법진을 펼치는 친구. 어둠 속성 공격이라 어둠 속성 카드로만 막을 수 있어요. 공격받을 때는 방어 10짜리 어둠 방어 카드로도 쓸 수 있어요.',
  },

  // ⚔️ 무기 — 상대 하나를 공격
  stick:   { type: 'weapon', name: '나무 막대',     icon: '🏏', atk: 4,  count: 6, info: '길에서 주운 막대기. 약하지만 덱에 많아서 자주 나와요.' },
  dagger:  { type: 'weapon', name: '단검',          icon: '🗡️', atk: 6,  count: 6, info: '가볍고 흔한 기본 무기.' },
  bow:     { type: 'weapon', name: '활',            icon: '🏹', atk: 8,  count: 4, info: '멀리서 쏘는 쓸 만한 무기.' },
  sword:   { type: 'weapon', name: '장검',          icon: '⚔️', atk: 10, count: 5, info: '든든한 주력 무기. 냄비 뚜껑 하나로는 못 막아요.' },
  axe:     { type: 'weapon', name: '전투 도끼',     icon: '🪓', atk: 13, count: 3, info: '묵직한 한 방. 방어를 두 장은 겹쳐야 막혀요.' },
  flame:   { type: 'weapon', name: '화염검',        icon: '🔥', atk: 15, count: 2, info: '불타는 칼. 맞으면 체력 절반이 날아가요.' },
  hammer:  { type: 'weapon', name: '천둥 망치',     icon: '🔨', atk: 20, count: 1, info: '덱에 한 장뿐인 최강 무기.' },
  slipper: { type: 'weapon', name: '엄마의 슬리퍼', icon: '👡', atk: 6,  count: 3, unblockable: true, desc: '일반 방어 불가', info: '피할 수 없는 공포. 일반 방어 카드로는 못 막고, 회피의 깃털이나 반사 거울로만 막을 수 있어요.' },

  // 🛡️ 방어 — 공격받을 때 여러 장 겹쳐서 사용
  lid:     { type: 'armor', name: '냄비 뚜껑',   icon: '🍳', def: 3,  count: 4, info: '부엌에서 들고 나온 방패. 다른 방어 카드와 겹쳐 쓰면 좋아요.' },
  shield:  { type: 'armor', name: '나무 방패',   icon: '🛡️', def: 5,  count: 4, info: '기본 방패. 단검 정도는 혼자 막아요.' },
  iron:    { type: 'armor', name: '철 방패',     icon: '🔰', def: 8,  count: 3, info: '튼튼한 방패. 활까지 혼자 막아요.' },
  plate:   { type: 'armor', name: '기사 갑옷',   icon: '🥋', def: 12, count: 1, info: '덱에 한 장뿐인 최강 방어구.' },
  feather: { type: 'armor', name: '회피의 깃털', icon: '💨', special: 'evade',   count: 2, desc: '공격 완전 회피', info: '공격 하나를 통째로 피해요. 엄마의 슬리퍼도 피할 수 있어요. 속성 공격은 못 피해요.' },
  mirror:  { type: 'armor', name: '반사 거울',   icon: '🔄', special: 'reflect', count: 2, desc: '공격을 되돌림', info: '받은 공격을 그대로 때린 사람에게 돌려줘요. 엄마의 슬리퍼도 돌려줄 수 있어요. 속성 공격은 못 돌려줘요.' },

  // 🍎 아이템 — 내 차례에 사용
  apple:   { type: 'item', name: '사과',      icon: '🍎', heal: 6,  count: 4, info: '체력을 6 회복해요.' },
  potion:  { type: 'item', name: '회복 물약', icon: '🧪', heal: 10, count: 3, info: '체력을 10 회복해요.' },
  chicken: { type: 'item', name: '치킨',      icon: '🍗', heal: 15, count: 1, info: '체력을 15 회복해요. 체력은 최대 50까지 올라가요.' },
  ether:   { type: 'item', name: '마나 물약', icon: '💧', mp: 6,    count: 3, info: 'MP를 6 채워요. 스킬을 더 자주 쓸 수 있어요.' },

  // ✨ 특수스킬 — MP를 소모. 카드로 한 번 쓰면 스킬로 배워서, 그 뒤로는 카드 없이 MP만 있으면 계속 사용
  fireball: { type: 'magic', name: '파이어볼',  icon: '☄️', effect: 'attack',  atk: 11, cost: 3, count: 3, info: '상대 하나에게 불덩이를 던져 공격 11.' },
  meteor:   { type: 'magic', name: '메테오',    icon: '🌠', effect: 'all',     atk: 8,  cost: 7, count: 1, desc: '모두 공격', info: '나를 뺀 모든 사람에게 공격 8. 각자 따로 막아야 해요.' },
  vampire:  { type: 'magic', name: '흡혈',      icon: '🦇', effect: 'drain',   atk: 8,  cost: 4, count: 2, desc: '입힌 만큼 회복', info: '상대 하나에게 공격 8. 실제로 들어간 피해만큼 내 체력이 회복돼요.' },
  healing:  { type: 'magic', name: '치유의 빛', icon: '✨', effect: 'heal',    heal: 12, cost: 3, count: 2, info: '내 체력을 12 회복해요.' },
  thief:    { type: 'magic', name: '도둑질',    icon: '🦝', effect: 'steal',   cost: 2, count: 2, desc: '카드 1장 강탈', info: '상대 손패에서 카드 1장을 무작위로 뺏어 와요.' },
  curse:    { type: 'magic', name: '저주',      icon: '💀', effect: 'discard', cost: 4, count: 1, desc: '상대 카드 2장 버림', info: '상대 손패에서 카드 2장을 무작위로 버리게 해요.' },
};
