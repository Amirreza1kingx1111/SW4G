import test from "node:test";
import assert from "node:assert/strict";
import { createDeck, canPlayCard, getNextPlayer } from "../public/card-engine.js";

test("createDeck returns 52 unique cards in stable suit/rank order when shuffle is false", () => {
  const deck = createDeck({ shuffle: false });
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map(card => card.code)).size, 52);
  assert.deepEqual(deck[0], { suit: "clubs", rank: "A", code: "clubs-A" });
  assert.deepEqual(deck.at(-1), { suit: "spades", rank: "K", code: "spades-K" });
});

test("createDeck shuffles with the injected random source", () => {
  const deck = createDeck({ random: () => 0 });
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map(card => card.code)).size, 52);
  assert.notEqual(deck[0].code, "clubs-A");
});

test("canPlayCard accepts a matching suit or rank", () => {
  const top = { suit: "hearts", rank: "9" };
  assert.equal(canPlayCard({ suit: "hearts", rank: "K" }, top), true);
  assert.equal(canPlayCard({ suit: "spades", rank: "9" }, top), true);
});

test("canPlayCard rejects a card with neither matching suit nor rank", () => {
  assert.equal(canPlayCard({ suit: "spades", rank: "Q" }, { suit: "hearts", rank: "9" }), false);
});

test("getNextPlayer wraps forward and backward", () => {
  assert.equal(getNextPlayer(3, 1, 4), 0);
  assert.equal(getNextPlayer(0, -1, 4), 3);
  assert.equal(getNextPlayer(1, 1, 4), 2);
});

test("getNextPlayer rejects invalid player state", () => {
  assert.throws(() => getNextPlayer(-1, 1, 4), RangeError);
  assert.throws(() => getNextPlayer(0, 0, 4), RangeError);
  assert.throws(() => getNextPlayer(0, 1, 1), RangeError);
});
