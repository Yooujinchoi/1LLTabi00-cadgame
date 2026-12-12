/* =========================================================
   카드 목록
   - 숫자(atk 공격력 / def 방어력 / heal 회복 / cost MP / count 덱 수량)를
     바꿔서 밸런스를 조절하세요.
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
  },

  // ⚔️ 무기 — 상대 하나를 공격
  stick:   { type: 'weapon', name: '나무 막대',     icon: '🏏', atk: 4,  count: 6 },
  dagger:  { type: 'weapon', name: '단검',          icon: '🗡️', atk: 6,  count: 6 },
  bow:     { type: 'weapon', name: '활',            icon: '🏹', atk: 8,  count: 4 },
  sword:   { type: 'weapon', name: '장검',          icon: '⚔️', atk: 10, count: 5 },
  axe:     { type: 'weapon', name: '전투 도끼',     icon: '🪓', atk: 13, count: 3 },
  flame:   { type: 'weapon', name: '화염검',        icon: '🔥', atk: 15, count: 2 },
  hammer:  { type: 'weapon', name: '천둥 망치',     icon: '🔨', atk: 20, count: 1 },
  slipper: { type: 'weapon', name: '엄마의 슬리퍼', icon: '👡', atk: 6,  count: 3, unblockable: true, desc: '일반 방어 불가' },

  // 🛡️ 방어 — 공격받을 때 여러 장 겹쳐서 사용
  lid:     { type: 'armor', name: '냄비 뚜껑',   icon: '🍳', def: 3,  count: 4 },
  shield:  { type: 'armor', name: '나무 방패',   icon: '🛡️', def: 5,  count: 4 },
  iron:    { type: 'armor', name: '철 방패',     icon: '🔰', def: 8,  count: 3 },
  plate:   { type: 'armor', name: '기사 갑옷',   icon: '🥋', def: 12, count: 1 },
  feather: { type: 'armor', name: '회피의 깃털', icon: '💨', special: 'evade',   count: 2, desc: '공격 완전 회피' },
  mirror:  { type: 'armor', name: '반사 거울',   icon: '🔄', special: 'reflect', count: 2, desc: '공격을 되돌림' },

  // 🍎 아이템 — 내 차례에 사용
  apple:   { type: 'item', name: '사과',      icon: '🍎', heal: 6,  count: 4 },
  potion:  { type: 'item', name: '회복 물약', icon: '🧪', heal: 10, count: 3 },
  chicken: { type: 'item', name: '치킨',      icon: '🍗', heal: 15, count: 1 },
  ether:   { type: 'item', name: '마나 물약', icon: '💧', mp: 6,    count: 3 },

  // ✨ 마법 — MP를 소모
  fireball: { type: 'magic', name: '파이어볼',  icon: '☄️', effect: 'attack',  atk: 11, cost: 3, count: 3 },
  meteor:   { type: 'magic', name: '메테오',    icon: '🌠', effect: 'all',     atk: 8,  cost: 7, count: 1, desc: '모두 공격' },
  vampire:  { type: 'magic', name: '흡혈',      icon: '🦇', effect: 'drain',   atk: 8,  cost: 4, count: 2, desc: '입힌 만큼 회복' },
  healing:  { type: 'magic', name: '치유의 빛', icon: '✨', effect: 'heal',    heal: 12, cost: 3, count: 2 },
  thief:    { type: 'magic', name: '도둑질',    icon: '🦝', effect: 'steal',   cost: 2, count: 2, desc: '카드 1장 강탈' },
  curse:    { type: 'magic', name: '저주',      icon: '💀', effect: 'discard', cost: 4, count: 1, desc: '상대 카드 2장 버림' },
};
