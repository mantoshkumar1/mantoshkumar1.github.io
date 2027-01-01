import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getEligibleSocialEntries, getSocialCardImagePath, readJpegDimensions } from "./generate-social-cards.mjs";
import { loadEntries } from "./generate-seo.mjs";

const SOURCE_ROOT = fileURLToPath(new URL("../", import.meta.url));
const ROOT = resolve(process.env.SITE_ROOT || join(SOURCE_ROOT, "dist"));
const CONFIG = resolve(process.env.SEO_CONFIG || join(SOURCE_ROOT, "seo.config.json"));
const IMAGE_LIMIT = 180 * 1024;
const AGGREGATE_LIMIT = 1024 * 1024;
const VERIFICATION_FILENAME = "google10e2869e3c05c107.html";
const VERIFICATION_ROUTE = "/" + VERIFICATION_FILENAME;
const VERIFICATION_LENGTH = 53;
const VERIFICATION_SHA256 = "265bc650f48dcb782103b69a3eab29d15ef9b29d77eedf50b6221c937503ad0e";

function fileForRoute(route) {
  const relative = route.replace(/^\/+/, "");
  if (!relative) return join(ROOT, "index.html");
  if (relative.endsWith("/")) return join(ROOT, relative, "index.html");
  return join(ROOT, relative);
}

function imageMeta(html, attribute, name) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const tag = tags.find((candidate) => candidate.includes(attribute + '="' + name + '"'));
  const value = tag?.match(/\bcontent="([^"]*)"/i)?.[1];
  return value || null;
}

async function filesIn(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await filesIn(path));
    else files.push(path);
  }
  return files;
}

export async function auditSocialCards(root = ROOT, configPath = CONFIG) {
  const { config, entries } = await loadEntries(root, configPath);
  const eligible = getEligibleSocialEntries(entries);
  const generated = new Map(eligible.map(({ route }) => [route, getSocialCardImagePath(route)]));
  const errors = [];
  const imageFiles = [];
  let totalBytes = 0;
  let verificationSeen = false;
  for (const entry of entries) {
    if (entry.route === VERIFICATION_ROUTE) {
      verificationSeen = true;
      const verificationFile = join(root, VERIFICATION_FILENAME);
      try {
        const metadata = await lstat(verificationFile);
        if (!metadata.isFile()) {
          errors.push(VERIFICATION_FILENAME + ": verification document must be a regular file with the exact owner-supplied bytes");
        } else {
          const bytes = await readFile(verificationFile);
          const digest = createHash("sha256").update(bytes).digest("hex");
          if (bytes.length !== VERIFICATION_LENGTH || digest !== VERIFICATION_SHA256) {
            errors.push(VERIFICATION_FILENAME + ": verification document must be a regular file with the exact owner-supplied bytes");
          }
        }
      } catch {
        errors.push(VERIFICATION_FILENAME + ": verification document must be a regular file with the exact owner-supplied bytes");
      }
      continue;
    }
    const html = await readFile(fileForRoute(entry.route), "utf8");
    const expectedPath = entry.page.image || generated.get(entry.route) || config.site.socialImage;
    const expectedUrl = new URL(expectedPath, config.site.url).href;
    const ogImage = imageMeta(html, "property", "og:image");
    const twitterImage = imageMeta(html, "name", "twitter:image");
    if (ogImage !== expectedUrl) errors.push(entry.route + ": og:image expected " + expectedUrl + ", received " + ogImage);
    if (twitterImage !== expectedUrl) errors.push(entry.route + ": twitter:image expected " + expectedUrl + ", received " + twitterImage);
    if (!generated.has(entry.route)) continue;
    const imageFile = join(root, generated.get(entry.route).replace(/^\/+/, ""));
    const bytes = await readFile(imageFile);
    const dimensions = readJpegDimensions(bytes);
    if (dimensions.width !== 1200 || dimensions.height !== 630) {
      errors.push(entry.route + ": expected 1200x630, received " + dimensions.width + "x" + dimensions.height);
    }
    if (bytes.length > IMAGE_LIMIT) errors.push(entry.route + ": image exceeds 180 KiB (" + bytes.length + " bytes)");
    totalBytes += bytes.length;
    imageFiles.push(imageFile);
  }
  if (!verificationSeen) errors.push(VERIFICATION_FILENAME + ": missing verification document in built output");
  const fallbackFile = join(root, config.site.socialImage.replace(/^\/+/, ""));
  try {
    await readFile(fallbackFile);
  } catch {
    errors.push("Configured utility-page fallback image is missing: " + config.site.socialImage);
  }
  const generatedDirectory = join(root, "assets", "seo", "social-cards");
  let generatedFiles = [];
  try {
    generatedFiles = (await filesIn(generatedDirectory)).filter((file) => extname(file).toLowerCase() === ".jpg");
  } catch {
    errors.push("Generated social-card directory is missing.");
  }
  if (generatedFiles.length !== eligible.length) {
    errors.push("Expected " + eligible.length + " generated route images, found " + generatedFiles.length + ".");
  }
  if (totalBytes > AGGREGATE_LIMIT) errors.push("Generated cards exceed the 1 MiB aggregate budget (" + totalBytes + " bytes).");
  assert.deepEqual(new Set(imageFiles).size, eligible.length, "Each eligible route must map to one unique generated image.");
  assert.deepEqual(errors, [], "Social-card output audit failed.");
  console.log("Social-card audit passed for " + eligible.length + " eligible routes and " + (entries.length - eligible.length) + " fallback/explicit-image routes; generated bytes " + totalBytes + ".");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await auditSocialCards();
}
