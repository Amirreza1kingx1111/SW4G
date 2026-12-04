const SUITS = Object.freeze(["clubs","diamonds","hearts","spades"]);
const RANKS = Object.freeze(["A","2","3","4","5","6","7","8","9","10","J","Q","K"]);
const SPECIAL_RANKS = new Set(["7","8","10","J"]);

function assertRandomInt(randomInt, max) {
  const value = randomInt(max);
  if (!Number.isSafeInteger(value) || value < 0 || value >= max) {
    throw new RangeError("randomInt must return an integer inside the requested range");
  }
  return value;
}

export function secureRandomInt(max, cryptoApi = globalThis.crypto) {
  if (!Number.isSafeInteger(max) || max < 1 || max > 0x100000000) {
    throw new RangeError("invalid_random_range");
  }
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== "function") {
    throw new Error("secure_random_unavailable");
  }
  const range = 0x100000000;
  const limit = Math.floor(range / max) * max;
  const sample = new Uint32Array(1);
  do {
    cryptoApi.getRandomValues(sample);
  } while (sample[0] >= limit);
  return sample[0] % max;
}

export function createDeck() {
  return SUITS.flatMap(suit => RANKS.map(rank => ({
    suit,
    rank,
    code: suit + "-" + rank
  })));
}

export function shuffleDeck(cards, randomInt = secureRandomInt) {
  if (!Array.isArray(cards) || typeof randomInt !== "function") {
    throw new TypeError("invalid_shuffle_arguments");
  }
  const deck = cards.map(card => ({...card}));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = assertRandomInt(randomInt, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function canPlayCard(card, topCard, activeSuit = topCard?.suit) {
  if (!card || !topCard || !SUITS.includes(card.suit) || !RANKS.includes(String(card.rank)) ||
      !SUITS.includes(topCard.suit) || !RANKS.includes(String(topCard.rank)) || !SUITS.includes(activeSuit)) {
    return false;
  }
  return String(card.rank) === "J" || card.suit === activeSuit || String(card.rank) === String(topCard.rank);
}

export function getCardEffect(rank) {
  if (String(rank) === "7") return "draw-two-skip";
  if (String(rank) === "8") return "skip";
  if (String(rank) === "10") return "reverse";
  if (String(rank) === "J") return "choose-suit";
  return "none";
}

export function getNextPlayer(currentIndex, direction, playerCount) {
  if (!Number.isInteger(playerCount) || playerCount < 2 ||
      !Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= playerCount ||
      (direction !== 1 && direction !== -1)) {
    throw new RangeError("invalid_turn_state");
  }
  return (currentIndex + direction + playerCount) % playerCount;
}

export function createMatch(playerIds, randomInt = secureRandomInt) {
  if (!Array.isArray(playerIds) || playerIds.length !== 4 ||
      playerIds.some(id => typeof id !== "string" || !id.trim()) ||
      new Set(playerIds).size !== 4) {
    throw new TypeError("four_unique_player_ids_required");
  }
  const deck = shuffleDeck(createDeck(), randomInt);
  const players = playerIds.map(id => ({id, hand:[]}));
  for (let round = 0; round < 5; round++) {
    for (const player of players) player.hand.push(deck.pop());
  }
  let firstTop = deck.pop();
  while (SPECIAL_RANKS.has(firstTop.rank) && deck.length) {
    deck.unshift(firstTop);
    firstTop = deck.pop();
  }
  return {
    version:1,
    players,
    drawPile:deck,
    discardPile:[firstTop],
    activeSuit:firstTop.suit,
    currentSeat:0,
    direction:1,
    status:"active",
    winnerId:null,
    moveCount:0,
    revision:0
  };
}

function cloneState(state) {
  return {
    ...state,
    players:state.players.map(player=>({id:player.id,hand:player.hand.map(card=>({...card}))})),
    drawPile:state.drawPile.map(card=>({...card})),
    discardPile:state.discardPile.map(card=>({...card}))
  };
}

function drawOne(state, randomInt) {
  if (!state.drawPile.length && state.discardPile.length > 1) {
    const top = state.discardPile[state.discardPile.length-1];
    const recycle = state.discardPile.slice(0,-1);
    state.drawPile = shuffleDeck(recycle,randomInt);
    state.discardPile = [top];
  }
  return state.drawPile.pop() || null;
}

export function getLegalCards(state, playerId) {
  const player = state.players.find(item=>item.id===playerId);
  if (!player || state.status!=="active" || state.players[state.currentSeat]?.id!==playerId) return [];
  const top = state.discardPile[state.discardPile.length-1];
  return player.hand.filter(card=>canPlayCard(card,top,state.activeSuit)).map(card=>card.code);
}

export function applyAction(state, playerId, action, randomInt = secureRandomInt) {
  if (!state || state.status!=="active") throw new Error("match_not_active");
  const current = state.players[state.currentSeat];
  if (!current || current.id!==playerId) throw new Error("not_your_turn");
  if (!action || typeof action!=="object") throw new TypeError("invalid_action");
  const next = cloneState(state);

  if (action.type === "draw") {
    const card = drawOne(next,randomInt);
    if (!card) throw new Error("draw_pile_empty");
    next.players[next.currentSeat].hand.push(card);
    next.currentSeat = getNextPlayer(next.currentSeat,next.direction,next.players.length);
  } else if (action.type === "play") {
    const hand = next.players[next.currentSeat].hand;
    const index = hand.findIndex(card=>card.code===action.cardCode);
    if (index<0) throw new Error("card_not_in_hand");
    const card = hand[index];
    const top = next.discardPile[next.discardPile.length-1];
    if (!canPlayCard(card,top,next.activeSuit)) throw new Error("illegal_card");
    if (card.rank==="J" && !SUITS.includes(action.chosenSuit)) throw new Error("suit_choice_required");

    hand.splice(index,1);
    next.discardPile.push(card);
    next.activeSuit = card.rank==="J" ? action.chosenSuit : card.suit;
    next.moveCount += 1;

    if (!hand.length) {
      next.status = "finished";
      next.winnerId = playerId;
    } else {
      const effect = getCardEffect(card.rank);
      if (effect==="draw-two-skip") {
        const target = getNextPlayer(next.currentSeat,next.direction,next.players.length);
        for (let i=0;i<2;i++) {
          const drawn = drawOne(next,randomInt);
          if (drawn) next.players[target].hand.push(drawn);
        }
        next.currentSeat = getNextPlayer(target,next.direction,next.players.length);
      } else if (effect==="skip") {
        const skipped = getNextPlayer(next.currentSeat,next.direction,next.players.length);
        next.currentSeat = getNextPlayer(skipped,next.direction,next.players.length);
      } else if (effect==="reverse") {
        next.direction *= -1;
        next.currentSeat = getNextPlayer(next.currentSeat,next.direction,next.players.length);
      } else {
        next.currentSeat = getNextPlayer(next.currentSeat,next.direction,next.players.length);
      }
    }
  } else {
    throw new Error("unsupported_action");
  }

  next.revision = Number(state.revision || 0) + 1;
  return next;
}

export function getPlayerView(state, playerId) {
  const player = state.players.find(item=>item.id===playerId);
  if (!player) throw new Error("player_not_in_match");
  return {
    version:state.version,
    players:state.players.map(item=>({
      id:item.id,
      cardCount:item.hand.length,
      ...(item.id===playerId?{hand:item.hand.map(card=>({...card}))}:{})
    })),
    topCard:{...state.discardPile[state.discardPile.length-1]},
    activeSuit:state.activeSuit,
    drawCount:state.drawPile.length,
    currentPlayerId:state.players[state.currentSeat]?.id || null,
    direction:state.direction,
    status:state.status,
    winnerId:state.winnerId,
    moveCount:state.moveCount,
    revision:state.revision
  };
}
