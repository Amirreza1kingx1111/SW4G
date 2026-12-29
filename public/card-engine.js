const SUITS = ["clubs", "diamonds", "hearts", "spades"];
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

function isCard(card) {
  return Boolean(card && SUITS.includes(card.suit) && RANKS.includes(String(card.rank)));
}

export function createDeck({ shuffle = true, random = Math.random } = {}) {
  if (typeof random !== "function") throw new TypeError("random must be a function");
  const deck = SUITS.flatMap(suit => RANKS.map(rank => ({
    suit,
    rank,
    code: suit + "-" + rank
  })));

  if (shuffle) {
    for (let i = deck.length - 1; i > 0; i--) {
      const sample = Number(random());
      if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
        throw new RangeError("random must return a number in [0, 1)");
      }
      const j = Math.floor(sample * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }
  return deck;
}

export function canPlayCard(card, topCard, activeSuit = topCard?.suit) {
  if (!isCard(card) || !isCard(topCard) || !SUITS.includes(activeSuit)) return false;
  return String(card.rank) === "J" || card.suit === activeSuit || String(card.rank) === String(topCard.rank);
}

export function getNextPlayer(currentIndex, direction, playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < 2 ||
      !Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= playerCount ||
      (direction !== 1 && direction !== -1)) {
    throw new RangeError("invalid turn state");
  }
  return (currentIndex + direction + playerCount) % playerCount;
}

export function getCardEffect(rank) {
  if (String(rank) === "7") return "draw-two-skip";
  if (String(rank) === "8") return "skip";
  if (String(rank) === "10") return "reverse";
  if (String(rank) === "J") return "choose-suit";
  return "none";
}
