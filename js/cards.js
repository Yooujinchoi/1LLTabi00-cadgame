/* =========================================================
   카드 목록
   - 숫자(atk 공격력 / def 방어력 / heal 회복 / cost MP / count 덱 수량)를
     바꿔서 밸런스를 조절하세요.
   - info 는 카드 도감에 나오는 설명이에요.
   - once: true 를 붙인 특수스킬은 일회용: 스킬로 배우지 않고, 아이템처럼 카드를 뽑았을 때만 써요.
   - img 를 넣으면 이모지(icon) 대신 그 그림이 아이콘으로 나와요 (배경이 투명한 png 추천).
   - 새 카드를 추가할 때는 아래 형식 그대로 한 줄 추가하면 됩니다.
   ========================================================= */
/* 속성: 속성 있는 공격은 같은 속성 카드로만 막을 수 있어요.
   새 속성을 추가하려면 여기에 한 줄 넣고, 카드에 element: '키' 를 붙이면 됩니다. */
window.ELEMENTS = {
  dark: { name: '어둠', icon: '🌑', color: '#6b3fa0' },
  water: { name: '물', icon: '💧', color: '#2f8fe0' },
  magic: { name: '마법', icon: '🔮', color: '#3f6fe0' },
};

window.CARDS = {
  // ⚔️ 공격 — 내 차례에 상대 하나를 공격
  soyul: {
    type: 'weapon', name: '풀코어 소율', icon: '🧙', art: 'cards/soyul.webp',
    atk: 20, def: 10, element: 'dark', count: 2,
    info: '풀코어가 떠 버린 소율. 하지만 그 대가로 어둠에 잡아먹혀 버리고 만다…',
  },
  kkotul: {
    type: 'weapon', name: '김울꼬털', icon: '🧶', img: 'cards/kkotul.png', atk: 1, count: 20,
    info: '김울의 꼬털. 공격력은 1뿐이지만 덱에 제일 많아요.',
  },
  longsword: {
    type: 'weapon', name: '롱소드', icon: '🗡️', img: 'cards/longsword.png', atk: 3, count: 10,
    info: '기본에 충실한 긴 칼. 상대 하나를 공격 3으로 베어요.',
  },
  pickaxe: {
    type: 'weapon', name: '곡갱이', icon: '⛏️', img: 'cards/pickaxe.png', atk: 8, count: 6,
    info: '단단한 쇠로 만든 곡갱이. 상대 하나를 공격 8로 내리찍어요.',
  },
  bfsword: {
    type: 'weapon', name: 'BF대검', icon: '🗡️', img: 'cards/bfsword.png', atk: 17, count: 3,
    info: '황금 장식이 박힌 커다란 대검. 상대 하나를 공격 17로 베어요.',
  },
  sangyeop: {
    type: 'weapon', name: '가버린용상엽', icon: '🌊', art: 'cards/sangyeop.webp',
    atk: 8, element: 'water', allTargets: true, chance: 0.5, count: 2,
    info: '행복하게 가 버린 용상엽. 나를 뺀 모두에게 물 속성 공격 8을 날리는데, 한 명씩 따로 50% 확률로만 맞아요. 물 속성이라 물 속성 카드나 전속성 방어 카드로만 막을 수 있어요.',
  },
  infinity: {
    type: 'weapon', name: '무한의 대검', icon: '⚔️', img: 'cards/infinity.png', atk: 30, count: 1,
    info: '번개를 두른 전설의 대검. 상대 하나를 공격 30으로 내리쳐요. 막지 못하면 한 방에 쓰러질 수도 있어요. 덱에 단 1장.',
  },
  meteor: {
    type: 'weapon', name: '운석', icon: '☄️', img: 'cards/meteor.png', boost: 10, count: 4,
    info: '푸른 결정이 박힌 운석. 혼자는 못 쓰고, 공격 카드를 고른 뒤 같이 올리면 공격력이 10 늘어나요. 여러 장 겹칠 수도 있어요.',
  },

  // 🛡️ 방어 — 공격받을 때 여러 장 겹쳐서 사용
  daegal: {
    type: 'armor', name: '서호대갈통', icon: '🗿', img: 'cards/daegal.png', def: 4, count: 18,
    info: '윤서호의 단단한 대갈통. 공격을 4만큼 막아요. 여러 장 겹치면 더 많이 막아요.',
  },
  warden: {
    type: 'armor', name: '파수꾼의 갑옷', icon: '🛡️', img: 'cards/warden.png', def: 10, count: 6,
    info: '붉은 망토를 두른 파수꾼의 갑옷. 공격을 10만큼 막아요.',
  },
  seoho: {
    type: 'armor', name: '롤대남 서호', icon: '🎮', art: 'cards/seoho.webp',
    def: 2, atk: 4, allElements: true, count: 2,
    info: '롤대남 그 자체인 서호. 하지만 그는 항상 골드조차 갈 수 없는 운명에 걸렸다.',
  },
  haesin: {
    type: 'armor', name: '해신작쇼', icon: '🛡️', img: 'cards/haesin.png', def: 20, allElements: true, count: 3,
    info: '어둠 속에서 깨어난 갑옷. 공격을 20만큼 막고, 어떤 속성 공격이든 막을 수 있어요.',
  },
  gargoyle: {
    type: 'armor', name: '가고일 돌갑옷', icon: '🗿', img: 'cards/gargoyle.png',
    def: 30, count: 2,
    info: '가고일의 돌로 만든 단단한 갑옷. 공격을 30까지 막아요.',
  },
  cape: {
    type: 'armor', name: '음전자 망토', icon: '🧥', img: 'cards/cape.png',
    def: 13, element: 'magic', count: 4,
    info: '음전자가 흐르는 은빛 망토. 일반 공격과 마법 속성 공격을 13만큼 막아요.',
  },

  // 🍎 아이템 — 내 차례에 사용
  pasta: {
    type: 'item', name: '김울표파스타', icon: '🍝', heal: 2, count: 12,
    info: '김울이 직접 만든 파스타. 체력을 2 회복해요.',
  },
  tear: {
    type: 'item', name: '여신의 눈물', icon: '💧', img: 'cards/tear.png', mp: 10, count: 8,
    info: '여신이 흘린 푸른 눈물. MP를 10 회복해요.',
  },
  soup: {
    type: 'item', name: '만년 수프', icon: '🍲', img: 'cards/soup.webp', heal: 20, mp: 20, count: 2,
    info: '만 년 동안 끓인 수프. 체력과 MP를 20씩 회복해요.',
  },
  ignite: {
    type: 'item', name: '점화석', icon: '🔥', img: 'cards/ignite.png', heal: 15, count: 3,
    info: '불꽃이 소용돌이치는 붉은 구슬. 체력을 15 회복해요.',
  },
  ruby: {
    type: 'item', name: '루비 수정', icon: '💎', img: 'cards/ruby.png', heal: 7, count: 6,
    info: '붉게 빛나는 루비 조각. 체력을 7 회복해요.',
  },


  // ✨ 특수스킬 — MP를 소모. 카드로 한 번 쓰면 스킬로 배워서, 그 뒤로는 카드 없이 MP만 있으면 계속 사용
  ipnaemsae: {
    type: 'magic', name: '김민준입냄새', icon: '🤢', img: 'cards/ipnaemsae.png', effect: 'attack', atk: 10, cost: 8, count: 8,
    info: '김민준의 입냄새를 상대 하나에게 뿜어 공격 10. MP 8을 써요.',
  },
  takel: {
    type: 'magic', name: 'L을가져가김울', icon: '🫳', art: 'cards/takel.webp',
    effect: 'steal', steal: 3, cost: 10, once: true, count: 2,
    info: 'L을 가져가는 김울. 상대 하나를 골라 그 사람 손패에서 카드 3장을 무작위로 뺏어 와요. MP 10을 써요. 일회용이라 스킬로 남지 않고, 카드를 뽑았을 때만 쓸 수 있어요.',
  },
};
