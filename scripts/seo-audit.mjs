import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

const root = resolve(process.env.SITE_ROOT || join(import.meta.dirname, ".."));
// Only the built artifact contains the owner-supplied non-page verification document.
const builtOutput = Boolean(process.env.SITE_ROOT);
const verificationFilename = "google10e2869e3c05c107.html";
const verificationLength = 53;
const verificationSha256 = "265bc650f48dcb782103b69a3eab29d15ef9b29d77eedf50b6221c937503ad0e";
let verificationSeen = false;
const required = [
  /<meta\s+charset=/i,
  /<meta\s+name=["']viewport["']/i,
  /<meta\s+name=["']theme-color["']/i,
  /<meta\s+name=["']description["']/i,
  /<meta\s+name=["']robots["']/i,
  /<link\s+rel=["']canonical["']\s+href=["']https:\/\/mantoshkumar1\.github\.io\//i,
  /<meta\s+property=["']og:title["']/i,
  /<meta\s+property=["']og:description["']/i,
  /<meta\s+property=["']og:image["']/i,
  /<meta\s+name=["']twitter:card["']\s+content=["']summary_large_image["']/i,
  /<title>[^<]+<\/title>/i,
  /<script\s+type=["']application\/ld\+json["']/i
];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => entry.isDirectory()
    ? entry.name.startsWith(".") || ["chat-worker", "knowledge", "node_modules", "scripts", "templates", "dist"].includes(entry.name) ? [] : walk(join(directory, entry.name))
    : [join(directory, entry.name)]));
  return nested.flat();
}

const files = (await walk(root)).filter((file) => file.endsWith(".html"));
const failures = [];
const origin = "https://mantoshkumar1.github.io";
function routeFor(path) {
  const normalized = path.replaceAll("\\", "/");
  if (normalized === "index.html") return "/";
  if (normalized.endsWith("/index.html")) return `/${normalized.slice(0, -"index.html".length)}`;
  return `/${normalized}`;
}

for (const file of files) {
  const path = relative(root, file);
  if (builtOutput && path === verificationFilename) {
    verificationSeen = true;
    const metadata = await lstat(file);
    if (!metadata.isFile()) {
      failures.push(`${path}: verification document must be a regular file with the exact owner-supplied bytes`);
      continue;
    }
    const bytes = await readFile(file);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (bytes.length === verificationLength && digest === verificationSha256) continue;
    failures.push(`${path}: verification document must be a regular file with the exact owner-supplied bytes`);
  }
  const html = await readFile(file, "utf8");
  if (path === "404.html") {
    if (!/<meta\s+name=["']robots["']\s+content=["']noindex,?\s*follow["']/i.test(html)) failures.push(`${path}: missing noindex directive`);
    continue;
  }
  for (const pattern of required) if (!pattern.test(html)) failures.push(`${path}: missing ${pattern}`);
  const redirectTarget = /<meta\s+http-equiv=["']refresh["']\s+content=["'][^"']*url=([^"';]+)["']/i.exec(html)?.[1]?.trim();
  const isNoindexRedirect = Boolean(redirectTarget && /<meta\s+name=["']robots["']\s+content=["']noindex,?\s*follow["']/i.test(html));
  if (isNoindexRedirect) {
    const canonical = /<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i.exec(html)?.[1];
    const expectedCanonical = new URL(redirectTarget, origin).href;
    if (canonical !== expectedCanonical) failures.push(`${path}: redirect canonical must match ${expectedCanonical}`);
    if (!new RegExp(`<a\\s+[^>]*href=["']${redirectTarget.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`, "i").test(html)) failures.push(`${path}: redirect needs a visible fallback link to ${redirectTarget}`);
    continue;
  }
  const canonical = /<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i.exec(html)?.[1];
  const expectedCanonical = `${origin}${routeFor(path)}`;
  if (canonical !== expectedCanonical) failures.push(`${path}: canonical must match ${expectedCanonical}`);
  const openGraphUrl = /<meta\s+property=["']og:url["']\s+content=["']([^"']+)["']/i.exec(html)?.[1];
  if (openGraphUrl !== expectedCanonical) failures.push(`${path}: Open Graph URL must match ${expectedCanonical}`);
  const headings = html.match(/<h1(?:\s[^>]*)?>/gi) || [];
  if (headings.length !== 1) failures.push(`${path}: expected exactly one h1, found ${headings.length}`);
  for (const image of html.matchAll(/<img\b[^>]*>/gi)) if (!/\balt=["'][^"']*["']/i.test(image[0])) failures.push(`${path}: image missing alt text`);
  for (const block of html.matchAll(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { JSON.parse(block[1]); } catch { failures.push(`${path}: invalid JSON-LD`); }
  }
}

if (builtOutput && !verificationSeen) failures.push(`${verificationFilename}: missing verification document in built output`);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`SEO audit passed for ${files.length - (builtOutput ? 1 : 0)} HTML pages.${builtOutput ? " Exact Google verification document validated." : ""}`);
