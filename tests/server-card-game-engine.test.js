import test from "node:test";
import assert from "node:assert/strict";
import {
  createDeck,
  shuffleDeck,
  createMatch,
  applyAction,
  getLegalCards,
  getPlayerView,
  getNextPlayer
} from "../src/card-game-engine.js";

const ids=["p1","p2","p3","p4"];
const sequence=(value=0)=>max=>Math.min(value,max-1);
const card=(suit,rank)=>({suit,rank,code:suit+"-"+rank});

function stateWith({hands,top=card("hearts","5"),drawPile=[],currentSeat=0,direction=1,activeSuit=top.suit}){
  return {
    version:1,
    players:ids.map((id,i)=>({id,hand:hands[i]||[]})),
    drawPile,
    discardPile:[top],
    activeSuit,
    currentSeat,
    direction,
    status:"active",
    winnerId:null,
    moveCount:0,
    revision:0
  };
}

test("creates a 52-card deck with unique codes",()=>{
  const deck=createDeck();
  assert.equal(deck.length,52);
  assert.equal(new Set(deck.map(item=>item.code)).size,52);
});

test("shuffle is deterministic with an injected integer source",()=>{
  const deck=createDeck();
  const shuffled=shuffleDeck(deck,sequence(0));
  assert.equal(shuffled.length,52);
  assert.notDeepEqual(shuffled,deck);
  assert.deepEqual(deck,createDeck());
});

test("creates four five-card hands and a normal opening card",()=>{
  const match=createMatch(ids,sequence(0));
  assert.equal(match.players.length,4);
  assert.deepEqual(match.players.map(player=>player.hand.length),[5,5,5,5]);
  assert.equal(match.drawPile.length,31);
  assert.equal(match.discardPile.length,1);
  assert.ok(!["7","8","10","J"].includes(match.discardPile[0].rank));
});

test("rejects duplicate players and out-of-turn actions",()=>{
  assert.throws(()=>createMatch(["p1","p1","p3","p4"]),/four_unique/);
  const match=createMatch(ids,sequence(0));
  assert.throws(()=>applyAction(match,"p2",{type:"draw"},sequence(0)),/not_your_turn/);
});

test("legal cards are filtered using active suit, rank, and jack",()=>{
  const hands=[[card("clubs","5"),card("spades","9"),card("diamonds","J")],[],[],[]];
  const state=stateWith({hands,top:card("hearts","5"),activeSuit:"hearts"});
  assert.deepEqual(getLegalCards(state,"p1"),["clubs-5","diamonds-J"]);
});

test("jack requires a valid chosen suit and changes the active suit",()=>{
  const state=stateWith({hands:[[card("diamonds","J"),card("hearts","2")],[],[],[]]});
  assert.throws(()=>applyAction(state,"p1",{type:"play",cardCode:"diamonds-J"},sequence(0)),/suit_choice_required/);
  const next=applyAction(state,"p1",{type:"play",cardCode:"diamonds-J",chosenSuit:"spades"},sequence(0));
  assert.equal(next.activeSuit,"spades");
  assert.equal(next.currentSeat,1);
});

test("seven draws two cards for the next player and skips that turn",()=>{
  const hands=[[card("clubs","7"),card("hearts","2")],[card("spades","3")],[card("clubs","4")],[card("diamonds","6")]];
  const drawPile=[card("clubs","A"),card("spades","K"),card("hearts","9")];
  const state=stateWith({hands,drawPile,top:card("clubs","5"),activeSuit:"clubs"});
  const next=applyAction(state,"p1",{type:"play",cardCode:"clubs-7"},sequence(0));
  assert.equal(next.players[1].hand.length,3);
  assert.equal(next.currentSeat,2);
});

test("eight skips the next player",()=>{
  const state=stateWith({hands:[[card("clubs","8"),card("hearts","2")],[],[],[]],top:card("clubs","5"),activeSuit:"clubs"});
  const next=applyAction(state,"p1",{type:"play",cardCode:"clubs-8"},sequence(0));
  assert.equal(next.currentSeat,2);
});

test("ten reverses direction before choosing the next player",()=>{
  const state=stateWith({hands:[[card("clubs","10"),card("hearts","2")],[],[],[]],top:card("clubs","5"),activeSuit:"clubs"});
  const next=applyAction(state,"p1",{type:"play",cardCode:"clubs-10"},sequence(0));
  assert.equal(next.direction,-1);
  assert.equal(next.currentSeat,3);
});

test("draw advances the turn and does not mutate the prior state",()=>{
  const state=stateWith({hands:[[],[],[],[]],drawPile:[card("clubs","A")]});
  const next=applyAction(state,"p1",{type:"draw"},sequence(0));
  assert.equal(next.players[0].hand.length,1);
  assert.equal(next.currentSeat,1);
  assert.equal(state.players[0].hand.length,0);
});

test("winner is set when the final card is played",()=>{
  const state=stateWith({hands:[[card("clubs","5")],[],[],[]]});
  const next=applyAction(state,"p1",{type:"play",cardCode:"clubs-5"},sequence(0));
  assert.equal(next.status,"finished");
  assert.equal(next.winnerId,"p1");
});

test("player view hides opponents' hands",()=>{
  const state=stateWith({hands:[[card("clubs","5")],[card("spades","2")],[],[]]});
  const view=getPlayerView(state,"p1");
  assert.equal(view.players[0].hand.length,1);
  assert.equal("hand" in view.players[1],false);
  assert.equal(view.players[1].cardCount,1);
});

test("turn helper handles reverse direction and invalid input",()=>{
  assert.equal(getNextPlayer(0,-1,4),3);
  assert.throws(()=>getNextPlayer(4,1,4),/invalid_turn_state/);
});
