import { execFileSync } from "node:child_process";

const sql = "SELECT CASE WHEN " +
  "(SELECT COUNT(*) FROM token_ledger WHERE entry_id='legacy-seed' AND telegram_id='legacy-test-user' AND delta=25)=1 " +
  "AND EXISTS (SELECT 1 FROM sqlite_master WHERE type='table' AND name='game_token_ledger') " +
  "THEN 'PASS' ELSE 'FAIL' END AS compatibility;";

const output = execFileSync("npx", [
  "wrangler", "d1", "execute", "sw4g-staging",
  "--local",
  "--config", "wrangler.staging.jsonc",
  "--command", sql
], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

if (!output.includes("PASS")) {
  process.stderr.write(output);
  throw new Error("legacy_d1_migration_compatibility_failed");
}

console.log("PASS legacy token ledger row preserved and game_token_ledger created.");
