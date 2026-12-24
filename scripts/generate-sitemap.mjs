import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE_ORIGIN = "https://alekscp.com";
const IGNORED_DIRS = new Set([
  ".ansible",
  ".git",
  ".github",
  ".worktrees",
  ".wrangler",
  "assets",
  "node_modules",
  "scripts",
  "src",
]);
const IGNORED_FILES = new Set(["404.html"]);
const ISO_DATE_RE = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outputPath = path.join(rootDir, "src", "sitemap.generated.mjs");

function collectHtmlFiles(dir, prefix = "") {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      results.push(...collectHtmlFiles(path.join(dir, entry.name), nextPrefix));
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (IGNORED_FILES.has(entry.name) || relPath === "404/index.html") {
        continue;
      }
      results.push(relPath);
    }
  }
  return results;
}

function getTagAttribute(tag, attrName) {
  const re = new RegExp(
    `\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + "`" + `]+))`,
    "i",
  );
  const match = tag.match(re);
  return match ? (match[1] ?? match[2] ?? match[3] ?? "").trim() : null;
}

function hasNoIndex(html) {
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const name = getTagAttribute(tag, "name");
    if (name && name.toLowerCase() === "robots") {
      const content = getTagAttribute(tag, "content") ?? "";
      if (/\bnoindex\b/i.test(content)) {
        return true;
      }
    }
  }
  return false;
}

function extractCanonical(html) {
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    const rel = getTagAttribute(tag, "rel");
    if (rel && rel.toLowerCase().split(/\s+/).includes("canonical")) {
      const href = getTagAttribute(tag, "href");
      if (href) {
        return href;
      }
    }
  }
  return null;
}

function normalizeDate(value) {
  if (typeof value !== "string") {
    return null;
  }
  const match = value.trim().match(ISO_DATE_RE);
  return match ? match[1] : null;
}

function extractMetaLastModified(html) {
  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const name = getTagAttribute(tag, "name");
    if (name && name.toLowerCase() === "last-modified") {
      const date = normalizeDate(getTagAttribute(tag, "content"));
      if (date) {
        return date;
      }
    }
  }
  return null;
}

function findDatesInJsonLd(node, found) {
  if (!node || typeof node !== "object") {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      findDatesInJsonLd(item, found);
    }
    return;
  }
  const modified = normalizeDate(node.dateModified);
  if (modified) {
    found.modified.push(modified);
  }
  const published = normalizeDate(node.datePublished);
  if (published) {
    found.published.push(published);
  }
  for (const value of Object.values(node)) {
    if (value && typeof value === "object") {
      findDatesInJsonLd(value, found);
    }
  }
}

function extractJsonLdDate(html) {
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const found = { modified: [], published: [] };
  for (const match of html.matchAll(re)) {
    try {
      const data = JSON.parse(match[1]);
      findDatesInJsonLd(data, found);
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  if (found.modified.length > 0) {
    return found.modified.sort().at(-1);
  }
  if (found.published.length > 0) {
    return found.published.sort().at(-1);
  }
  return null;
}

function runGit(args) {
  return execFileSync("git", args, {
    cwd: rootDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

function canUseGitDates() {
  try {
    let isShallow = runGit(["rev-parse", "--is-shallow-repository"]) === "true";
    const isCi = Boolean(process.env.CI || process.env.WORKERS_CI || process.env.CF_PAGES);
    if (isShallow && isCi) {
      try {
        runGit(["fetch", "--unshallow"]);
        isShallow = runGit(["rev-parse", "--is-shallow-repository"]) === "true";
      } catch {
        // Offline or restricted remote; fall back gracefully
      }
    }
    return !isShallow;
  } catch {
    return false;
  }
}

function getGitLastMod(relPath) {
  try {
    const date = runGit(["log", "-1", "--format=%cs", "--", relPath]);
    return normalizeDate(date);
  } catch {
    return null;
  }
}

function deriveUrlFromPath(relPath) {
  if (relPath === "index.html") {
    return `${SITE_ORIGIN}/`;
  }
  if (relPath.endsWith("/index.html")) {
    return `${SITE_ORIGIN}/${relPath.slice(0, -"index.html".length)}`;
  }
  return `${SITE_ORIGIN}/${relPath}`;
}

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function buildSitemapXml(entries) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const entry of entries) {
    lines.push("  <url>");
    lines.push(`    <loc>${escapeXml(entry.loc)}</loc>`);
    if (entry.lastmod) {
      lines.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
    }
    lines.push("  </url>");
  }
  lines.push("</urlset>", "");
  return lines.join("\n");
}

function generate() {
  const htmlFiles = collectHtmlFiles(rootDir);
  const gitDatesAvailable = canUseGitDates();
  const byLoc = new Map();

  for (const relPath of htmlFiles) {
    const fullPath = path.join(rootDir, relPath);
    const html = readFileSync(fullPath, "utf8");

    if (hasNoIndex(html)) {
      continue;
    }

    let loc;
    const canonical = extractCanonical(html);
    if (canonical) {
      let parsed;
      try {
        parsed = new URL(canonical, SITE_ORIGIN);
      } catch {
        continue;
      }
      if (parsed.origin !== SITE_ORIGIN) {
        continue;
      }
      loc = parsed.toString();
    } else {
      loc = deriveUrlFromPath(relPath);
    }

    const lastmod =
      extractMetaLastModified(html) ??
      extractJsonLdDate(html) ??
      (gitDatesAvailable ? getGitLastMod(relPath) : null);

    if (!byLoc.has(loc)) {
      byLoc.set(loc, { loc, lastmod });
    }
  }

  const rootUrl = `${SITE_ORIGIN}/`;
  const entries = [...byLoc.values()].sort((a, b) => {
    if (a.loc === rootUrl) return -1;
    if (b.loc === rootUrl) return 1;
    return a.loc.localeCompare(b.loc);
  });

  const xml = buildSitemapXml(entries);
  const moduleSource = [
    "// Auto-generated by scripts/generate-sitemap.mjs. Do not edit manually.",
    `export const SITEMAP_XML = ${JSON.stringify(xml)};`,
    "",
  ].join("\n");

  const existing = existsSync(outputPath) ? readFileSync(outputPath, "utf8") : null;
  if (existing !== moduleSource) {
    writeFileSync(outputPath, moduleSource, "utf8");
  }

  console.log(`Generated sitemap with ${entries.length} URL(s).`);
}

generate();
