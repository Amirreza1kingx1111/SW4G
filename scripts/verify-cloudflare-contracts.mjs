import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const failures = [];
const pass = (message) => console.log('PASS  ' + message);
const fail = (message) => failures.push(message);
const read = (path) => readFileSync(join(root, path), 'utf8');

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
  const workerMatch = worker.match(/const categories\s*=\s*\[([^\]]+)\]/);
  const adminMatch = admin.match(/name="category">([\s\S]*?)<\/select>/);
  const migrationMatch = migration.match(/category TEXT NOT NULL CHECK \(category IN \(([\s\S]*?)\)\)/);

  if (!workerMatch || !adminMatch || !migrationMatch) {
    fail('Could not locate category contracts in Worker, admin form, and D1 migration.');
  } else {
    const workerCategories = [...workerMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
    const adminCategories = [...adminMatch[1].matchAll(/value="([^"]+)"/g)].map((m) => m[1]).sort();
    const dbCategories = [...migrationMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

    if (!same(workerCategories, adminCategories)) fail('Admin form categories do not match the Worker allowlist.');
    else pass('Admin form and Worker category lists match.');
    if (!same(workerCategories, dbCategories)) fail('D1 category constraint does not match the Worker allowlist.');
    else pass('D1 migration and Worker category lists match.');
  }

  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  for (const icon of manifest.icons || []) {
    try {
      readFileSync(join(root, 'public', icon.src.replace(/^\//, '')));
      pass('PWA icon exists: ' + icon.src);
    } catch {
      fail('PWA icon is missing: ' + icon.src);
    }
  }

  const serviceWorker = read('public/sw.js');
  const shellMatch = serviceWorker.match(/APP_SHELL\s*=\s*\[([\s\S]*?)\]/);
  if (!shellMatch) {
    fail('Could not locate service-worker app shell.');
  } else {
    const assets = [...shellMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    for (const asset of assets) {
      if (asset === '/') continue;
      try {
        readFileSync(join(root, 'public', asset.replace(/^\//, '')));
      } catch {
        fail('Service-worker shell asset is missing: ' + asset);
      }
    }
    if (!failures.some((item) => item.startsWith('Service-worker shell asset'))) pass('All service-worker app-shell assets exist.');
  }

  const wrangler = JSON.parse(read('wrangler.jsonc'));
  if (wrangler.main !== 'src/index.js') fail('Wrangler entry point must remain src/index.js.');
  else pass('Wrangler entry point is configured.');
  if (!wrangler.assets || wrangler.assets.directory !== './public' || wrangler.assets.binding !== 'ASSETS') fail('Static asset binding is misconfigured.');
  else pass('Static asset binding is configured.');
  if (!Array.isArray(wrangler.d1_databases) || !wrangler.d1_databases.some((db) => db.binding === 'DB' && db.migrations_dir === 'migrations-cloudflare')) fail('D1 binding or migration directory is missing.');
  else pass('D1 binding and migration directory are configured.');

  const staging = JSON.parse(read('wrangler.staging.jsonc'));
  if (staging.name !== 'sw4g-staging') fail('Staging Worker must use the isolated sw4g-staging name.');
  else pass('Staging Worker name is isolated.');
  if (staging.main !== 'src/index.js') fail('Staging Worker entry point must remain src/index.js.');
  if (!staging.assets || staging.assets.directory !== './public' || staging.assets.binding !== 'ASSETS') fail('Staging static asset binding is misconfigured.');
  if (!Array.isArray(staging.d1_databases) || !staging.d1_databases.some((db) => db.binding === 'DB' && db.database_name === 'sw4g-staging' && db.database_id !== wrangler.d1_databases[0]?.database_id && db.migrations_dir === 'migrations-cloudflare')) fail('Staging D1 must use its own database ID and migration directory.');
  else pass('Staging D1 is isolated from production.');

  for (const route of ['/api/catalog','/api/telegram/webhook','/api/orders/create','/api/orders/mine','/api/tickets','/api/daily-claim','/api/admin/dashboard']) {
    if (!worker.includes(route)) fail('Required Worker route is missing: ' + route);
    else pass('Worker route exists: ' + route);
  }

  const sourceFiles = walk(root).filter((path) => /\.(js|html|css|sql|toml|json|jsonc|webmanifest|md)$/.test(path));
  const tokenPattern = /\b\d{8,}:[A-Za-z0-9_-]{30,}\b/;
  for (const path of sourceFiles) {
    if (tokenPattern.test(readFileSync(path, 'utf8'))) fail('Possible Telegram bot token found: ' + relative(root, path));
  }
  if (!failures.some((item) => item.startsWith('Possible Telegram bot token'))) pass('No Telegram bot token pattern found in source files.');
} catch (error) {
  fail('Verification could not complete: ' + (error?.message || String(error)));
}

if (failures.length) {
  console.error('\nSW4G Cloudflare contract verification failed:');
  for (const failure of failures) console.error('- ' + failure);
  process.exitCode = 1;
} else {
  console.log('\nSW4G Cloudflare contract verification passed.');
}
