import { readFileSync, accessSync } from "node:fs";
import { resolve, relative, sep } from "node:path";

const root = process.cwd();
const failures = [];
const pass = (message) => console.log(`PASS  ${message}`);
const fail = (message) => failures.push(message);

function checkPublicAsset(path, label) {
  const clean = path.replace(/^\/+/, "");
  const full = resolve(root, "public", clean);
  const rel = relative(resolve(root, "public"), full);
  if (rel.startsWith(".."+sep) || rel === "..") {
    fail(`${label}: path escapes public/: ${path}`);
    return;
  }
  try {
    accessSync(full);
    pass(`${label}: ${path}`);
  } catch {
    fail(`${label} is missing: ${path}`);
  }
}

try {
  const index = readFileSync(resolve(root, "public/index.html"), "utf8");
  if (!/<html\b[^>]*\blang=["']fa["'][^>]*\bdir=["']rtl["']|<html\b[^>]*\bdir=["']rtl["'][^>]*\blang=["']fa["']/.test(index)) {
    fail("Storefront document should declare Persian language and RTL direction.");
  } else pass("Persian RTL document metadata exists.");

  const manifest = JSON.parse(readFileSync(resolve(root, "public/manifest.webmanifest"), "utf8"));
  if (manifest.lang !== "fa" || manifest.dir !== "rtl") fail("PWA manifest must declare Persian and RTL.");
  else pass("PWA manifest language and direction are valid.");
  for (const icon of manifest.icons || []) checkPublicAsset(icon.src, "PWA icon");
  if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) fail("PWA manifest must declare at least one icon.");

  const sw = readFileSync(resolve(root, "public/sw.js"), "utf8");
  const shell = sw.match(/APP_SHELL\s*=\s*\[([\s\S]*?)\]/);
  if (!shell) fail("Service worker app-shell list could not be found.");
  else {
    const assets = [...shell[1].matchAll(/["']([^"']+)["']/g)].map((match) => match[1]);
    for (const asset of assets) {
      if (asset === "/") continue;
      if (!asset.startsWith("/") || asset.includes("..")) {
        fail(`Invalid service-worker app-shell path: ${asset}`);
        continue;
      }
      checkPublicAsset(asset, "Service-worker asset");
    }
  }

  for (const asset of ["index.html", "app.js", "admin.js", "theme.css", "miniapp.css", "motion.css", "terms.html"]) {
    checkPublicAsset(asset, "Required storefront file");
  }
} catch (error) {
  fail(`Storefront verification could not complete: ${error?.message || String(error)}`);
}

if (failures.length) {
  console.error("\nStorefront verification failed:");
  for (const failure of failures) console.error("- " + failure);
  process.exitCode = 1;
} else {
  console.log("\nSW4G storefront checks passed.");
}
