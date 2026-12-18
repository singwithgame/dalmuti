// src/gameLogic.js

export const CARD_NAMES = {
  1: '달무티 (Dalmuti)',
  2: '대주교 (Erzbischof)',
  3: '시종장 (Hofmarschall)',
  4: '남작부인 (Baronin)',
  5: '수녀원장 (Äbtissin)',
  6: '기사 (Ritter)',
  7: '재봉사 (Näherin)',
  8: '석공 (Steinmetz)',
  9: '요리사 (Köchin)',
  10: '양치기 (Schafhirtin)',
  11: '광부 (Bergmann)',
  12: '농노 (Tagelöhner)',
  13: '어릿광대 (Narr)'
};

const FORBIDDEN_KEY_CHARS = /[.$#[\]/]/;

function hasControlChar(str) {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function sanitizeNickname(raw) {
  const value = (raw || '').trim();
  if (!value) {
    return { valid: false, value: '', reason: '닉네임을 입력해주세요.' };
  }
  if (value.length > 20) {
    return { valid: false, value, reason: '닉네임은 최대 20자까지 입력할 수 있습니다.' };
  }
  if (FORBIDDEN_KEY_CHARS.test(value) || hasControlChar(value)) {
    return { valid: false, value, reason: '닉네임에 특수문자(. $ # [ ] /)는 사용할 수 없습니다.' };
  }
  return { valid: true, value, reason: '' };
}

export function formatCardLabel(rank) {
  const fullName = CARD_NAMES[rank];
  if (!fullName) return `카드(${rank})`;
  return `${fullName.split(' ')[0]}(${rank})`;
}

export function getRankTitle(idx, total) {
  if (idx < 0 || !total) return '-';
  if (idx === 0) return '👑 왕';
  if (idx === total - 1) return '⛏️ 노예';
  if (total >= 4 && idx === 1) return '💎 귀족';
  if (total >= 4 && idx === total - 2) return '🌾 평민';
  return '💰 상인';
}

function getRandomInt(maxExclusive) {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const array = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let rand = 0;
    do {
      crypto.getRandomValues(array);
      rand = array[0];
    } while (rand >= limit);
    return rand % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function shuffleArray(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = getRandomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function generateDeck() {
  const deck = [];
  // 1번 카드 1장, 2번 카드 2장 ... 12번 카드 12장
  for (let rank = 1; rank <= 12; rank++) {
    for (let count = 0; count < rank; count++) {
      deck.push(rank);
    }
  }
  // 13 어릿광대(Jester) 2장
  deck.push(13, 13);
  return deck;
}

export function shuffleDeck(deck) {
  return shuffleArray(deck);
}

export function distributeCards(deck, playerNames) {
  const hands = {};
  playerNames.forEach(name => {
    hands[name] = [];
  });

  let i = 0;
  while (i < deck.length) {
    for (const name of playerNames) {
      if (i < deck.length) {
        hands[name].push(deck[i]);
        i++;
      } else {
        break;
      }
    }
  }

  // 손패를 숫자 순서대로 정렬 (보기 편하게)
  for (const name in hands) {
    hands[name].sort((a, b) => a - b);
  }
  return hands;
}

export function getNextPlayer(currentPlayer, playerNames, passedPlayers = [], finishedPlayers = []) {
  if (!playerNames || playerNames.length === 0) return null;
  const currentIndex = playerNames.indexOf(currentPlayer);
  for (let i = 1; i <= playerNames.length; i++) {
    const nextIndex = (currentIndex + i) % playerNames.length;
    const nextPlayer = playerNames[nextIndex];
    if (!passedPlayers.includes(nextPlayer) && !finishedPlayers.includes(nextPlayer)) {
      return nextPlayer;
    }
  }
  return null;
}

export function validatePlay(selectedCards, centerCards) {
  if (!selectedCards || selectedCards.length === 0) {
    return { valid: false, reason: '카드를 선택해주세요.' };
  }

  if (!selectedCards.every(c => Number.isInteger(c) && c >= 1 && c <= 13)) {
    return { valid: false, reason: '유효하지 않은 카드가 포함되어 있습니다.' };
  }

  const nonJesters = selectedCards.filter(c => c !== 13);
  let rank = 13;

  if (nonJesters.length > 0) {
    const targetRank = nonJesters[0];
    const allSame = nonJesters.every(c => c === targetRank);
    if (!allSame) {
      return { valid: false, reason: '서로 다른 숫자의 카드를 함께 낼 수 없습니다.' };
    }
    rank = targetRank;
  }

  const count = selectedCards.length;

  if (centerCards && centerCards.count > 0) {
    if (count !== centerCards.count) {
      return {
        valid: false,
        reason: `현재 중앙에 놓인 카드(${centerCards.count}장)와 동일한 장수를 내야 합니다.`
      };
    }
    if (rank >= centerCards.rank) {
      return {
        valid: false,
        reason: '현재 중앙에 놓인 카드보다 더 낮은 숫자를 내야 합니다.'
      };
    }
  }

  return { valid: true, rank, count };
}
