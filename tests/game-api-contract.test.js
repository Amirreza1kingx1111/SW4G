import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations-cloudflare/0003_game_economy.sql", import.meta.url), "utf8");
const arcade = readFileSync(new URL("../public/arcade.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../public/arcade.html", import.meta.url), "utf8");

test("game profile, catalog, and wheel APIs are routed through the Worker", () => {
  assert.match(worker, /\/api\/game\/profile/);
  assert.match(worker, /\/api\/game\/catalog/);
  assert.match(arcade, /\/api\/game\/catalog/);
  assert.match(arcade, /openInvoice/);
  assert.match(arcade, /token_packs/);
  assert.match(worker, /\/api\/game\/wheel\/status/);
  assert.match(worker, /\/api\/game\/wheel\/spin/);
});

test("wheel reward selection is server-side, secure, and limited by the database", () => {
  assert.match(worker, /crypto\.getRandomValues/);
  assert.match(worker, /wheel_reward_config/);
  assert.match(worker, /env\.DB\.batch\(statements\)/);
  assert.match(migration, /UNIQUE \(telegram_user_id, spin_date\)/);
  assert.match(migration, /idx_game_product_offers_game_unlock/);
});

test("Stars fulfillment grants fixed token packs and premium game entitlements idempotently", () => {
  assert.match(worker, /token_pack_purchase/);
  assert.match(worker, /INSERT OR IGNORE INTO game_token_ledger/);
  assert.match(worker, /INSERT OR IGNORE INTO game_entitlements/);
  assert.match(worker, /telegram_payment_charge_id/);
  assert.match(worker, /delivery_manual_review/);
  assert.match(worker, /game_already_unlocked/);
  assert.match(worker, /\/api\/admin\/game-offers/);
});

test("Telegram Mini App arcade uses initData and does not award tokens locally", () => {
  assert.match(arcade, /Telegram\.WebApp/);
  assert.match(arcade, /\/api\/game\/wheel\/spin/);
  assert.doesNotMatch(arcade, /sw4g-token-(balance|wallet)/i);
  assert.match(html, /telegram-web-app\.js/);
  assert.match(html, /id="tokenBalance"/);
});
