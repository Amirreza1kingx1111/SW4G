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
  const api = read('api/admin/products.js');
  const admin = read('public/admin.html');
  const migration = read('migrations/0002_expand_product_categories.sql');
  const apiMatch = api.match(/!\s*\[([^\]]+)\]\.includes\(category\)/);
  const adminMatch = admin.match(/name="category">([\s\S]*?)<\/select>/);
  const migrationMatch = migration.match(/category IN \(([\s\S]*?)\)/);

  if (!apiMatch || !adminMatch || !migrationMatch) {
    fail('Could not locate category contracts in API, admin form, and migration.');
  } else {
    const apiCategories = [...apiMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    const adminCategories = [...adminMatch[1].matchAll(/value="([^"]+)"/g)].map((m) => m[1]).sort();
    const dbCategories = [...migrationMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

    if (new Set(apiCategories).size !== apiCategories.length) fail('API category allowlist contains duplicates.');
    if (!same(apiCategories, adminCategories)) fail('Admin form categories do not match the API allowlist.');
    else pass('Admin form and product API category lists match.');
    if (!same(apiCategories, dbCategories)) fail('Database category constraint does not match the API allowlist.');
    else pass('Database migration and product API category lists match.');
  }

  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  for (const icon of manifest.icons || []) {
    const path = join(root, 'public', icon.src.replace(/^\//, ''));
    try {
      readFileSync(path);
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
      const path = join(root, 'public', asset.replace(/^\//, ''));
      try {
        readFileSync(path);
      } catch {
        fail('Service-worker shell asset is missing: ' + asset);
      }
    }
    if (!failures.some((item) => item.startsWith('Service-worker shell asset'))) {
      pass('All service-worker app-shell assets exist.');
    }
  }

  const config = read('hatchable.toml');
  for (const secret of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET']) {
    if (!config.includes('name = "' + secret + '"')) fail('Missing Hatchable secret declaration: ' + secret);
    else pass('Hatchable secret declaration exists: ' + secret);
  }

  const sourceFiles = walk(root).filter((path) => /\.(js|html|css|sql|toml|json|webmanifest|md)$/.test(path));
  const tokenPattern = /\b\d{8,}:[A-Za-z0-9_-]{30,}\b/;
  for (const path of sourceFiles) {
    if (tokenPattern.test(readFileSync(path, 'utf8'))) {
      fail('Possible Telegram bot token found in source file: ' + relative(root, path));
    }
  }
  if (!failures.some((item) => item.startsWith('Possible Telegram bot token'))) {
    pass('No Telegram bot token pattern found in tracked source files.');
  }
} catch (error) {
  fail('Verification could not complete: ' + (error?.message || String(error)));
}

if (failures.length) {
  console.error('\nSW4G contract verification failed:');
  for (const failure of failures) console.error('- ' + failure);
  process.exitCode = 1;
} else {
  console.log('\nSW4G contract verification passed.');
}
