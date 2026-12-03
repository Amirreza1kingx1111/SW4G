import { createDeck, canPlayCard, getNextPlayer, getCardEffect } from "./card-engine.js";

const dialog = document.querySelector("#cardsDialog");
const mount = document.querySelector("#cardsMount");
const openButton = document.querySelector("#openCardsGame");
const closeButton = document.querySelector("#closeCardsGame");
const SUITS = ["clubs", "diamonds", "hearts", "spades"];
const SUIT_LABELS = { clubs:"♣ خاج", diamonds:"♦ خشت", hearts:"♥ دل", spades:"♠ پیک" };
const SUIT_GLYPHS = { clubs:"♣", diamonds:"♦", hearts:"♥", spades:"♠" };
let cleanup = () => {};

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function startGame() {
  cleanup();
  mount.replaceChildren();
  let deck = createDeck();
  const hands = [[], [], [], []];
  for (let round = 0; round < 5; round++) {
    for (let player = 0; player < 4; player++) hands[player].push(deck.pop());
  }
  let firstTop = deck.pop();
  while (["J", "7", "8", "10"].includes(firstTop.rank) && deck.length) {
    deck.unshift(firstTop);
    firstTop = deck.pop();
  }
  const state = {
    hands, drawPile:deck, discard:[firstTop], activeSuit:firstTop.suit,
    current:0, direction:1, finished:false, awaitingSuit:false
  };
  const status = node("p", "cards-status", "نوبت توست. کارت هم‌رنگ یا هم‌عدد بازی کن.");
  const table = node("div", "cards-table");
  const opponents = node("div", "cards-opponents");
  const topArea = node("div", "cards-top-area");
  const topCard = node("div", "playing-card top-card");
  const active = node("div", "cards-active-suit");
  const handArea = node("div", "cards-hand");
  const actions = node("div", "cards-actions");
  const drawButton = node("button", "game-btn", "برداشتن کارت");
  drawButton.type = "button";
  const restartButton = node("button", "game-btn secondary", "شروع دوباره");
  restartButton.type = "button";
  actions.append(drawButton, restartButton);
  const suitPicker = node("div", "cards-suit-picker");
  suitPicker.setAttribute("aria-label", "انتخاب خال");
  table.append(opponents, topArea, handArea, suitPicker, actions);
  mount.append(status, table);
  let timer = null;

  function drawFor(player, count=1) {
    for (let i=0; i<count; i++) {
      if (!state.drawPile.length && state.discard.length > 1) {
        const top = state.discard.pop();
        state.drawPile = state.discard.slice().sort(() => Math.random()-.5);
        state.discard = [top];
      }
      const card = state.drawPile.pop();
      if (card) state.hands[player].push(card);
    }
  }

  function legalCards(player) {
    const top = state.discard[state.discard.length-1];
    return state.hands[player].filter(card => canPlayCard(card, top, state.activeSuit));
  }

  function chooseSuit(player) {
    const counts = Object.fromEntries(SUITS.map(s => [s, state.hands[player].filter(c => c.suit===s).length]));
    return [...SUITS].sort((a,b)=>counts[b]-counts[a])[0];
  }

  function render() {
    opponents.replaceChildren();
    for (let i=1;i<4;i++) {
      const seat=node("div","cards-seat"+(state.current===i?" active":""));
      seat.append(node("b","",["تو","بازیکن ۲","بازیکن ۳","بازیکن ۴"][i]),node("span","","🂠 "+state.hands[i].length+" کارت"));
      opponents.append(seat);
    }
    const top=state.discard[state.discard.length-1];
    topCard.className="playing-card top-card "+top.suit;
    topCard.textContent=top.rank+SUIT_GLYPHS[top.suit];
    topArea.replaceChildren(topCard,active);
    active.textContent="خال فعال: "+SUIT_LABELS[state.activeSuit];
    handArea.replaceChildren();
    state.hands[0].forEach(card=>{
      const button=node("button","playing-card hand-card "+card.suit,card.rank+SUIT_GLYPHS[card.suit]);
      button.type="button";
      button.disabled=state.current!==0||state.finished||state.awaitingSuit||!canPlayCard(card,top,state.activeSuit);
      button.setAttribute("aria-label",card.rank+" "+SUIT_LABELS[card.suit]);
      button.addEventListener("click",()=>play(0,card.code));
      handArea.append(button);
    });
    drawButton.disabled=state.current!==0||state.finished||state.awaitingSuit;
    restartButton.disabled=false;
  }

  function finishIfNeeded(player) {
    if (state.hands[player].length===0) {
      state.finished=true;
      status.textContent=player===0?"برنده شدی! دور بعدی آماده‌ای؟":"بازیکن "+(player+1)+" این دور را برد.";
      render();
      return true;
    }
    return false;
  }

  function nextTurn() {
    state.current=getNextPlayer(state.current,state.direction,4);
    if (state.current!==0 && !state.finished) timer=setTimeout(botTurn,650);
    render();
    if (state.current===0 && !state.finished) status.textContent="نوبت توست.";
  }

  function afterCard(player, card) {
    if (finishIfNeeded(player)) return;
    if (getCardEffect(card.rank)==="draw-two-skip") {
      const target=getNextPlayer(player,state.direction,4);
      drawFor(target,2);
      state.current=getNextPlayer(target,state.direction,4);
      status.textContent="هفت خبیث! نفر بعدی ۲ کارت برداشت و نوبتش رد شد.";
    } else if (getCardEffect(card.rank)==="skip") {
      state.current=getNextPlayer(getNextPlayer(player,state.direction,4),state.direction,4);
      status.textContent="هشت! نوبت نفر بعدی رد شد.";
    } else if (getCardEffect(card.rank)==="reverse") {
      state.direction*=-1;
      state.current=getNextPlayer(player,state.direction,4);
      status.textContent="ده! جهت بازی برعکس شد.";
    } else {
      state.current=getNextPlayer(player,state.direction,4);
    }
    if (state.current!==0) timer=setTimeout(botTurn,650);
    render();
    if (state.current===0 && !state.finished) status.textContent="نوبت توست.";
  }

  function play(player, code) {
    if (state.finished || state.awaitingSuit || state.current!==player) return;
    const index=state.hands[player].findIndex(c=>c.code===code);
    if (index<0) return;
    const card=state.hands[player][index];
    const top=state.discard[state.discard.length-1];
    if (!canPlayCard(card,top,state.activeSuit)) return;
    state.hands[player].splice(index,1);
    state.discard.push(card);
    if (getCardEffect(card.rank)==="choose-suit") {
      state.activeSuit=player===0?state.activeSuit:chooseSuit(player);
      if (player===0) {
        state.awaitingSuit=true;
        suitPicker.replaceChildren();
        for (const suit of SUITS) {
          const b=node("button","suit-choice "+suit,SUIT_LABELS[suit]);
          b.type="button";
          b.addEventListener("click",()=>{
            state.activeSuit=suit;
            state.awaitingSuit=false;
            suitPicker.replaceChildren();
            afterCard(player,card);
          });
          suitPicker.append(b);
        }
        status.textContent="سرباز بازی کردی؛ خال بعدی را انتخاب کن.";
        render();
        return;
      }
    } else {
      state.activeSuit=card.suit;
    }
    afterCard(player,card);
  }

  function botTurn() {
    if (state.finished || state.current===0) return;
    const player=state.current;
    const options=legalCards(player);
    if (options.length) {
      const chosen=options.find(c=>c.rank!=="J")||options[0];
      play(player,chosen.code);
    } else {
      drawFor(player,1);
      status.textContent="بازیکن "+(player+1)+" کارت برداشت.";
      nextTurn();
    }
  }

  drawButton.addEventListener("click",()=>{
    if (state.current!==0||state.finished||state.awaitingSuit) return;
    drawFor(0,1);
    status.textContent="یک کارت برداشتی. نوبت به نفر بعد می‌رسد.";
    nextTurn();
  });
  restartButton.addEventListener("click",startGame);
  render();
  cleanup=()=>clearTimeout(timer);
}

openButton?.addEventListener("click",()=>{
  dialog.showModal();
  startGame();
});
closeButton?.addEventListener("click",()=>dialog.close());
dialog?.addEventListener("close",()=>{cleanup();mount.replaceChildren()});
