import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { loadEntries } from "./generate-seo.mjs";

const DEFAULT_ROOT = resolve(process.env.SITE_ROOT || join(process.cwd(), "dist"));
const DEFAULT_CONFIG = resolve(process.env.SEO_CONFIG || join(process.cwd(), "seo.config.json"));
const IMAGE_LIMIT = 180 * 1024;
const AGGREGATE_LIMIT = 1024 * 1024;
const AGGREGATE_RESERVE = 12 * 1024;
const JPEG_QUALITIES = [48, 42, 36, 32];
const FONT_STACK = "Arial, Helvetica, sans-serif";

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function displayTitle(title) {
  return String(title).replace(/\s*\|\s*Mantosh Kumar$/i, "").trim();
}

export function getEligibleSocialEntries(entries) {
  return entries.filter(({ page }) =>
    (page.kind === "article" || page.kind === "project") && !page.noindex
  );
}

export function getSocialCardImagePath(route) {
  const slug = String(route)
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.html$/i, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) throw new Error("Social card routes must identify a content page.");
  return "/assets/seo/social-cards/" + slug + ".jpg";
}

export function readJpegDimensions(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw new Error("Generated social card is not a JPEG image.");
  }
  const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (buffer[offset] === 0xff) offset += 1;
    const marker = buffer[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 1 >= buffer.length) break;
    const length = buffer.readUInt16BE(offset);
    if (startOfFrame.has(marker)) {
      if (length < 7 || offset + 6 >= buffer.length) break;
      return { height: buffer.readUInt16BE(offset + 3), width: buffer.readUInt16BE(offset + 5) };
    }
    if (length < 2) break;
    offset += length;
  }
  throw new Error("Generated social card JPEG has no readable dimensions.");
}

export async function launchChromium(chromium) {
  if (!chromium || typeof chromium.launch !== "function") {
    throw new Error("Social card generation requires the installed Playwright Chromium launcher.");
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (cause) {
    throw new Error(
      "Social card generation requires an installed Chromium browser. Install it explicitly with 'npx playwright install chromium'; the build will not download browsers.",
      { cause }
    );
  }
}

function cardHtml(site, entry) {
  const title = displayTitle(entry.page.title);
  const label = entry.page.kind === "article"
    ? (entry.page.card?.kicker || "Engineering insight")
    : "Engineering project";
  const host = new URL(site.url).host;
  return "<!doctype html>\n" +
    "<html lang=\"" + escapeHtml(site.language || "en") + "\"><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
    "<style>" +
    "*{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden}" +
    "body{font-family:" + FONT_STACK + ";background:#09121e;color:#f5f8fc}" +
    ".card{position:relative;width:1200px;height:630px;padding:58px 76px 48px;background:linear-gradient(135deg,#0a1422 0%,#101c2a 62%,#0c1723 100%);overflow:hidden}" +
    ".accent{position:absolute;left:0;top:0;width:10px;height:630px;background:#6fd5c5}" +
    ".orb{position:absolute;right:-132px;top:-180px;width:520px;height:520px;border:1px solid rgba(111,213,197,.18);border-radius:50%;box-shadow:0 0 0 52px rgba(111,213,197,.035),0 0 0 104px rgba(111,213,197,.025)}" +
    ".brand{position:relative;display:flex;align-items:center;gap:14px;color:#dce6ed;font-size:21px;letter-spacing:.02em}" +
    ".brand-name{font-weight:700;color:#fff}.brand-divider{width:1px;height:22px;background:#536474}.brand-kind{font-size:14px;letter-spacing:.13em;text-transform:uppercase;color:#a9bac6}" +
    ".content{position:relative;margin-top:76px;max-width:1030px}" +
    ".label{display:flex;align-items:center;gap:12px;margin-bottom:20px;color:#79ddcc;font-size:18px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}" +
    ".dot{width:9px;height:9px;background:#79ddcc;border-radius:50%}" +
    ".title{width:1030px;height:252px;max-height:252px;margin:0;color:#f5f8fc;font-size:70px;font-weight:700;line-height:1.12;letter-spacing:-.035em;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3}" +
    ".footer{position:absolute;left:76px;right:76px;bottom:45px;display:flex;justify-content:space-between;align-items:center;border-top:1px solid rgba(205,220,232,.2);padding-top:18px;color:#a9bac6;font-size:17px;letter-spacing:.025em}" +
    ".footer .name{color:#dce6ed;font-weight:600}" +
    "</style></head><body><main class=\"card\"><div class=\"accent\"></div><div class=\"orb\"></div>" +
    "<header class=\"brand\"><span class=\"brand-name\">" + escapeHtml(site.author) + "</span><span class=\"brand-divider\"></span><span class=\"brand-kind\">Engineering portfolio</span></header>" +
    "<section class=\"content\"><div class=\"label\"><span class=\"dot\"></span>" + escapeHtml(label) + "</div>" +
    "<h1 class=\"title\" data-social-title>" + escapeHtml(title) + "</h1></section>" +
    "<footer class=\"footer\"><span>" + escapeHtml(host) + "</span><span class=\"name\">Mantosh Kumar</span></footer>" +
    "</main></body></html>";
}

export async function renderSocialCard(page, site, entry, quality = 36) {
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(cardHtml(site, entry), { waitUntil: "load" });
  const fit = await page.evaluate(() => {
    const title = document.querySelector("[data-social-title]");
    let selected = 70;
    let fit = false;
    let measuredHeight = 0;
    for (let size = 70; size >= 42; size -= 2) {
      const probe = title.cloneNode(true);
      probe.style.position = "fixed";
      probe.style.visibility = "hidden";
      probe.style.display = "block";
      probe.style.width = title.clientWidth + "px";
      probe.style.height = "auto";
      probe.style.maxHeight = "none";
      probe.style.overflow = "visible";
      probe.style.webkitLineClamp = "unset";
      probe.style.webkitBoxOrient = "unset";
      probe.style.fontSize = size + "px";
      probe.style.lineHeight = "1.12";
      document.body.appendChild(probe);
      const height = probe.getBoundingClientRect().height;
      probe.remove();
      if (height <= size * 1.12 * 3 + 1) {
        selected = size;
        measuredHeight = height;
        fit = true;
        break;
      }
    }
    title.style.fontSize = selected + "px";
    return { fit, fontSize: selected, measuredHeight };
  });
  if (!fit.fit) {
    throw new Error(entry.route + ": title does not fit in three readable lines at the 42px minimum.");
  }
  const bytes = await page.screenshot({ type: "jpeg", quality, animations: "disabled" });
  const dimensions = readJpegDimensions(bytes);
  if (dimensions.width !== 1200 || dimensions.height !== 630) {
    throw new Error(entry.route + ": expected a 1200x630 social card, received " + dimensions.width + "x" + dimensions.height + ".");
  }
  if (bytes.length > IMAGE_LIMIT) {
    throw new Error(entry.route + ": social card exceeds the 180 KiB per-image budget (" + bytes.length + " bytes).");
  }
  return { bytes, fit };
}

async function publicBytesWithoutGeneratedCards(root) {
  const generatedDirectory = join(root, "assets", "seo", "social-cards");
  const files = [];
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(file);
      } else if (!file.startsWith(generatedDirectory + "/") && extname(file).toLowerCase() !== ".pdf") {
        files.push(file);
      }
    }
  }
  await visit(root);
  const sizes = await Promise.all(files.map(async (file) => (await stat(file)).size));
  return sizes.reduce((total, size) => total + size, 0);
}

export async function generateSocialCards(root = DEFAULT_ROOT, configPath = DEFAULT_CONFIG) {
  const { config, entries } = await loadEntries(root, configPath);
  const eligible = getEligibleSocialEntries(entries);
  const routes = eligible.map(({ route }) => route);
  if (new Set(routes).size !== routes.length) {
    throw new Error("Social card generation received duplicate canonical routes.");
  }
  let chromium;
  try {
    ({ chromium } = await import("@playwright/test"));
  } catch (cause) {
    throw new Error("Social card generation requires the repository's installed @playwright/test dependency.", { cause });
  }
  const browser = await launchChromium(chromium);
  const images = new Map();
  const outputEvidence = [];
  const playwrightVersion = JSON.parse(
    await readFile(new URL("../node_modules/@playwright/test/package.json", import.meta.url), "utf8")
  ).version;
  let totalBytes = 0;
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1, viewport: { width: 1200, height: 630 } });
    const publicBytes = await publicBytesWithoutGeneratedCards(root);
    const cardBudget = AGGREGATE_LIMIT - publicBytes - AGGREGATE_RESERVE;
    if (cardBudget <= 0) {
      throw new Error("Existing public output leaves no safe room for social cards under the 1 MiB site budget (" + publicBytes + " bytes before cards).");
    }

    let selectedQuality;
    let renderedCards;
    for (const quality of JPEG_QUALITIES) {
      renderedCards = [];
      for (const entry of eligible) {
        renderedCards.push({ entry, rendered: await renderSocialCard(page, config.site, entry, quality) });
      }
      totalBytes = renderedCards.reduce((total, { rendered }) => total + rendered.bytes.length, 0);
      if (totalBytes <= cardBudget) {
        selectedQuality = quality;
        break;
      }
    }
    if (selectedQuality === undefined) {
      throw new Error("Generated social cards need " + totalBytes + " bytes at the minimum JPEG quality; only " + cardBudget + " bytes are available under the 1 MiB site budget.");
    }

    for (const { entry, rendered } of renderedCards) {
      const imagePath = getSocialCardImagePath(entry.route);
      const file = join(root, imagePath.replace(/^\/+/, ""));
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, rendered.bytes);
      images.set(entry.route, imagePath);
      outputEvidence.push(entry.route + "=" + rendered.bytes.length + "B/" + rendered.fit.fontSize + "px");
    }
    console.log(
      "Social-card renderer @playwright/test " + playwrightVersion + "; Chromium " + browser.version() +
      "; Node " + process.version + "; OS " + process.platform + " " + os.release() +
      "; requested font stack " + FONT_STACK + "."
    );
    console.log("Generated " + images.size + " social cards at JPEG quality " + selectedQuality + " (" + totalBytes + " bytes; " + cardBudget + " available after " + publicBytes + " non-card public bytes): " + outputEvidence.join(", "));
  } catch (error) {
    throw new Error("Social card generation failed: " + error.message, { cause: error });
  } finally {
    await browser.close();
  }
  return images;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await generateSocialCards();
}
