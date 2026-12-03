import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const failures = [];
const pass = (s) => console.log('PASS  ' + s);
const fail = (s) => failures.push(s);
const read = (p) => readFileSync(join(process.cwd(), p), 'utf8');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === '.git' || name === 'node_modules') return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

try {
  const worker = read('src/index.js');
  const admin = read('public/admin.html');
  const migration = read('migrations-cloudflare/0001_initial.sql');
  const wm = worker.match(/const categories\s*=\s*\[([\s\S]*?)\]/);
  const am = admin.match(/name="category">([\s\S]*?)<\/select>/);
  const mm = migration.match(/category TEXT NOT NULL CHECK \(category IN \(([\s\S]*?)\)\)/);

  if (!wm || !am || !mm) fail('Could not locate category contracts in Worker, admin form and D1 migration.');
  else {
    const wc = [...wm[1].matchAll(/"([^"]+)"/g)].map(m => m[1]).sort();
    const ac = [...am[1].matchAll(/value="([^"]+)"/g)].map(m => m[1]).sort();
    const dc = [...mm[1].matchAll(/'([^']+)'/g)].map(m => m[1]).sort();
    const same = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);
    if (same(wc,ac)) pass('Admin and Worker category allowlists match.'); else fail('Admin category options differ from Worker allowlist.');
    if (same(wc,dc)) pass('D1 and Worker category allowlists match.'); else fail('D1 category constraint differs from Worker allowlist.');
  }

  const cfg = JSON.parse(read('wrangler.staging.jsonc'));
  if (cfg.name !== 'sw4g-staging') fail('Worker name must be sw4g-staging.'); else pass('Staging Worker identity is isolated.');
  if (cfg.main !== 'src/index.js') fail('Staging Worker entry point is incorrect.');
  if (!cfg.assets || cfg.assets.directory !== './public' || cfg.assets.binding !== 'ASSETS') fail('Static asset binding is incorrect.'); else pass('Static asset binding is configured.');
  const d1 = (cfg.d1_databases || []).find(x => x.binding === 'DB');
  if (!d1 || d1.database_name !== 'sw4g-staging' || d1.database_id !== 'e7782f8b-fd69-42b3-adc5-dd555a89c50f' || d1.migrations_dir !== 'migrations-cloudflare') fail('D1 must point only to the verified staging database.');
  else pass('D1 points to the isolated staging database.');

  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  for (const icon of manifest.icons || []) {
    try { readFileSync(join(process.cwd(), 'public', icon.src.replace(/^\//, ''))); pass('PWA icon exists: ' + icon.src); }
    catch { fail('PWA icon is missing: ' + icon.src); }
  }
  const sw = read('public/sw.js');
  const shell = sw.match(/APP_SHELL\s*=\s*\[([\s\S]*?)\]/);
  if (!shell) fail('Could not locate service-worker app shell.');
  else {
    const assets = [...shell[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
    for (const asset of assets) {
      if (asset === '/') continue;
      try { readFileSync(join(process.cwd(), 'public', asset.replace(/^\//, ''))); }
      catch { fail('Service-worker shell asset is missing: ' + asset); }
    }
    if (!failures.some(x => x.startsWith('Service-worker shell asset'))) pass('PWA app-shell assets exist.');
  }

  for (const route of ['/api/catalog','/api/telegram/health','/api/telegram/webhook','/api/admin/telegram-status','/api/admin/telegram-webhook','/api/orders/create','/api/orders/mine','/api/tickets','/api/daily-claim','/api/admin/dashboard']) {
    if (worker.includes(route)) pass('Worker route exists: ' + route); else fail('Worker route missing: ' + route);
  }


  const arcadeHtml = read('public/arcade.html');
  const arcadeJs = read('public/arcade.js');
  const cardEngine = read('public/card-engine.js');
  const cardGames = read('public/card-games.js');
  const homeHtml = read('public/index.html');
  for (const asset of ['public/arcade.html','public/arcade.css','public/arcade.js','public/arcade-entry.css','public/card-engine.js','public/card-games.js']) {
    try { readFileSync(join(process.cwd(), asset)); pass('Arcade asset exists: ' + asset); }
    catch { fail('Arcade asset is missing: ' + asset); }
  }
  if (!homeHtml.includes('href="/arcade.html"')) fail('Storefront does not link to SW4G Arcade.');
  else pass('Storefront links to SW4G Arcade.');
  for (const game of ['2048','memory','reaction','wheel']) {
    if (arcadeJs.includes('game' + game[0].toUpperCase() + game.slice(1)) || arcadeJs.includes(game)) pass('Arcade game module is present: ' + game);
    else fail('Arcade game module is missing: ' + game);
  }
  if (!arcadeHtml.includes('FREE PLAY') || !arcadeHtml.includes('بدون شرط‌بندی')) fail('Arcade safety and free-play notice is missing.');
  else pass('Arcade free-play notice is present.');
  if (!arcadeHtml.includes('id="openCardsGame"') || !arcadeHtml.includes('id="cardsDialog"') || !arcadeHtml.includes('src="/card-games.js"')) fail('Card game entry, dialog, or module link is missing.');
  else pass('SW4G card table is linked from the arcade.');
  if (!cardEngine.includes('export function createDeck') || !cardEngine.includes('export function canPlayCard') || !cardEngine.includes('export function getNextPlayer') || !cardEngine.includes('export function getCardEffect')) fail('Card engine contract is incomplete.');
  else pass('Card engine exports deterministic deck and turn helpers.');
  if (!cardGames.includes('function startGame') || !cardGames.includes('drawFor') || !cardGames.includes('botTurn')) fail('Card game logic is incomplete.');
  else pass('Card game includes local draw, bot, and turn logic.');

  const sourceFiles = walk(process.cwd()).filter(p => /\.(js|html|css|sql|toml|json|jsonc|webmanifest|md)$/.test(p));
  const tokenPattern = /\b\d{8,}:[A-Za-z0-9_-]{30,}\b/;
  for (const path of sourceFiles) if (tokenPattern.test(readFileSync(path, 'utf8'))) fail('Possible Telegram bot token in source: ' + path);
  if (!failures.some(x => x.startsWith('Possible Telegram bot token'))) pass('No Telegram bot token pattern found in tracked source.');
} catch (error) {
  fail('Verification could not complete: ' + (error?.message || String(error)));
}

if (failures.length) {
  console.error('\nSW4G staging verification failed:');
  for (const item of failures) console.error('- ' + item);
  process.exitCode = 1;
} else {
  console.log('\nSW4G staging verification passed.');
}
