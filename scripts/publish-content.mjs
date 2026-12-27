#!/usr/bin/env node
// Publishes Markdown files in content/ to Strapi through its REST API.
//
//   content/posts/<slug>.md          -> Post    (/blog/<slug> on the site)
//   content/posts/<slug>/index.md    -> Post, with its images beside it
//   content/projects/<slug>.md       -> Project (the "article" type, /projects/<slug>)
//   content/projects/<slug>/index.md -> Project, with its images beside it
//
// Usage:
//   node scripts/publish-content.mjs --check --all          validate every file, no network
//   node scripts/publish-content.mjs --check <file>...      validate some files, no network
//   node scripts/publish-content.mjs --all                  publish every file
//   node scripts/publish-content.mjs --list-file <path>     publish the files listed in <path>
//   node scripts/publish-content.mjs <file>...              publish these files
//
// Publishing needs STRAPI_URL and STRAPI_API_TOKEN in the environment.
// --check never reads the token and makes no requests.
//
// Each file is matched to an entry by slug, so running it twice updates the
// same entry instead of making a copy. Images are uploaded once, named by
// slug and content hash, and reused on later runs.
//
// No dependencies: Node 20+ (fetch, FormData and Blob are built in).

import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT_ROOT = path.join(REPO_ROOT, "content");

const TYPES = {
  posts: {
    label: "post",
    collection: "posts",
    writerField: "writer",
    categoryField: "categories",
    multipleCategories: true,
  },
  projects: {
    label: "project",
    collection: "articles",
    writerField: "author",
    categoryField: "category",
    multipleCategories: false,
  },
};

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMAGE_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const KNOWN_KEYS = new Set([
  "title",
  "slug",
  "description",
  "writer",
  "categories",
  "category",
  "hero_image",
  "hero_image_alt",
  "seo_title",
  "seo_description",
  "share_image",
  "draft",
]);

class ContentError extends Error {}

// ---------------------------------------------------------------------------
// Front matter: a small YAML subset (key: value, quoted strings, true/false,
// [a, b] lists and "- item" lists). Nothing is evaluated.

function parseScalar(raw) {
  const v = raw.trim();
  if (v === "") return "";
  if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
    try {
      return JSON.parse(v);
    } catch {
      throw new ContentError(`can't read the quoted value ${v}`);
    }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) {
    return v.slice(1, -1).replace(/''/g, "'");
  }
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}

function parseInlineList(raw) {
  const inner = raw.trim().slice(1, -1).trim();
  if (!inner) return [];
  return inner.split(",").map((item) => parseScalar(item));
}

export function parseFrontMatter(text) {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    throw new ContentError("the file must start with a --- front matter block");
  }
  const end = normalized.indexOf("\n---", 4);
  if (end === -1) throw new ContentError("the front matter block has no closing ---");
  const after = normalized.slice(end + 4);
  if (after !== "" && !after.startsWith("\n")) {
    throw new ContentError("the closing --- must be on a line of its own");
  }
  const header = normalized.slice(4, end);
  const body = after.replace(/^\n+/, "");

  const data = {};
  let listKey = null;
  for (const [i, line] of header.split("\n").entries()) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const item = line.match(/^\s+-\s+(.*)$/) || line.match(/^-\s+(.*)$/);
    if (item && listKey) {
      data[listKey].push(parseScalar(item[1]));
      continue;
    }
    const kv = line.match(/^([A-Za-z_][A-Za-z0-9_]*):(?:\s+(.*))?$/);
    if (!kv) throw new ContentError(`front matter line ${i + 1} isn't "key: value": ${line}`);
    const [, key, rawValue = ""] = kv;
    if (key in data) throw new ContentError(`front matter has "${key}" twice`);
    if (rawValue.trim() === "") {
      data[key] = [];
      listKey = key;
    } else if (rawValue.trim().startsWith("[") && rawValue.trim().endsWith("]")) {
      data[key] = parseInlineList(rawValue);
      listKey = null;
    } else {
      data[key] = parseScalar(rawValue);
      listKey = null;
    }
  }
  // A key with nothing after it and no list items is just empty.
  for (const [k, v] of Object.entries(data)) {
    if (Array.isArray(v) && v.length === 0 && k !== "categories") data[k] = "";
  }
  return { data, body };
}

// ---------------------------------------------------------------------------
// Reading and checking files (no network)

async function realpathInside(file, root) {
  const real = await fs.realpath(file);
  const realRoot = await fs.realpath(root);
  if (real !== realRoot && !real.startsWith(realRoot + path.sep)) {
    throw new ContentError(`${path.relative(REPO_ROOT, file)} is outside ${path.relative(REPO_ROOT, root) || "."}`);
  }
  return real;
}

function classify(relPath) {
  const parts = relPath.split("/");
  if (parts[0] !== "content" || !(parts[1] in TYPES)) return null;
  if (parts.length === 3 && parts[2].endsWith(".md") && parts[2].toLowerCase() !== "readme.md") {
    return { typeKey: parts[1], defaultSlug: parts[2].slice(0, -3) };
  }
  if (parts.length === 4 && parts[3] === "index.md") {
    return { typeKey: parts[1], defaultSlug: parts[2] };
  }
  return null;
}

async function checkImage(ref, mdDir, field) {
  if (typeof ref !== "string" || !ref) throw new ContentError(`${field} must be a file path`);
  if (/^[a-z]+:/i.test(ref) || ref.startsWith("/")) {
    throw new ContentError(`${field} must be a path relative to the Markdown file, not ${ref}`);
  }
  const abs = path.resolve(mdDir, ref);
  let real;
  try {
    real = await realpathInside(abs, CONTENT_ROOT);
  } catch (err) {
    if (err.code === "ENOENT") throw new ContentError(`${field}: ${ref} doesn't exist`);
    throw err;
  }
  const ext = path.extname(real).toLowerCase();
  if (!IMAGE_TYPES[ext]) throw new ContentError(`${field}: ${ref} isn't a supported image type`);
  const stat = await fs.stat(real);
  if (!stat.isFile()) throw new ContentError(`${field}: ${ref} isn't a file`);
  if (stat.size > MAX_IMAGE_BYTES) throw new ContentError(`${field}: ${ref} is over 10 MB`);
  return { abs: real, ref, ext };
}

const INLINE_IMAGE_RE = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(\s+"[^"]*")?\s*\)/g;

function isLocalRef(ref) {
  return !/^[a-z][a-z0-9+.-]*:/i.test(ref) && !ref.startsWith("/") && !ref.startsWith("#");
}

export async function loadContentFile(relPath) {
  const kind = classify(relPath);
  if (!kind) {
    throw new ContentError(
      `${relPath} isn't a content file; use content/posts/<slug>.md, content/posts/<slug>/index.md, or the same under content/projects`,
    );
  }
  const abs = await realpathInside(path.join(REPO_ROOT, relPath), CONTENT_ROOT);
  const text = await fs.readFile(abs, "utf8");
  const { data, body } = parseFrontMatter(text);
  const type = TYPES[kind.typeKey];
  const mdDir = path.dirname(abs);

  for (const key of Object.keys(data)) {
    if (!KNOWN_KEYS.has(key)) throw new ContentError(`unknown front matter key "${key}"`);
  }
  const str = (key) => {
    const v = data[key];
    if (v === undefined || v === "") return undefined;
    if (typeof v !== "string") throw new ContentError(`"${key}" must be text`);
    return v.trim();
  };

  const slug = str("slug") ?? kind.defaultSlug;
  if (!SLUG_RE.test(slug)) {
    throw new ContentError(`slug "${slug}" must be lowercase letters, numbers and single hyphens`);
  }
  const title = str("title");
  if (!title) throw new ContentError('"title" is required');
  const description = str("description");
  if (!description) throw new ContentError('"description" is required');
  if (!body.trim()) throw new ContentError("the article body is empty");
  if (data.draft !== undefined && typeof data.draft !== "boolean") {
    throw new ContentError('"draft" must be true or false');
  }

  let categories = [];
  if (type.multipleCategories) {
    if (data.category !== undefined) throw new ContentError('posts use "categories" (a list), not "category"');
    const raw = data.categories ?? [];
    categories = (Array.isArray(raw) ? raw : [raw]).filter((c) => c !== "");
  } else {
    if (data.categories !== undefined) throw new ContentError('projects use "category" (one slug), not "categories"');
    const c = str("category");
    categories = c ? [c] : [];
  }
  for (const c of categories) {
    if (typeof c !== "string" || !SLUG_RE.test(c)) {
      throw new ContentError(`category "${c}" must be a category slug`);
    }
  }

  const heroImage = data.hero_image ? await checkImage(data.hero_image, mdDir, "hero_image") : null;
  const shareImage = data.share_image ? await checkImage(data.share_image, mdDir, "share_image") : null;

  const inlineImages = [];
  for (const m of body.matchAll(INLINE_IMAGE_RE)) {
    const ref = m[2];
    if (!isLocalRef(ref)) continue;
    inlineImages.push(await checkImage(ref, mdDir, "image in the body"));
  }

  return {
    relPath,
    typeKey: kind.typeKey,
    type,
    slug,
    title,
    description,
    body,
    writer: str("writer"),
    categories,
    heroImage,
    heroImageAlt: str("hero_image_alt") ?? title,
    shareImage,
    seoTitle: str("seo_title") ?? title,
    seoDescription: str("seo_description") ?? description,
    draft: data.draft === true,
    inlineImages,
  };
}

async function listAllContentFiles() {
  const out = [];
  for (const typeKey of Object.keys(TYPES)) {
    const dir = path.join(CONTENT_ROOT, typeKey);
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (err.code === "ENOENT") continue;
      throw err;
    }
    for (const e of entries) {
      if (e.isFile() && e.name.endsWith(".md") && e.name.toLowerCase() !== "readme.md") {
        out.push(`content/${typeKey}/${e.name}`);
      } else if (e.isDirectory()) {
        try {
          await fs.access(path.join(dir, e.name, "index.md"));
          out.push(`content/${typeKey}/${e.name}/index.md`);
        } catch {
          // folder without an index.md (for example, only images)
        }
      }
    }
  }
  return out.sort();
}

// ---------------------------------------------------------------------------
// Strapi REST API

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function makeClient(baseUrl, token) {
  const base = baseUrl.replace(/\/+$/, "");
  const RETRY_DELAYS = [5, 10, 20, 30, 30, 30, 30].map((s) => s * 1000);

  async function request(method, pathAndQuery, { json, form } = {}) {
    const url = `${base}${pathAndQuery}`;
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
    let body;
    if (json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    } else if (form) {
      body = form;
    }

    for (let attempt = 0; ; attempt++) {
      let res;
      let networkError;
      try {
        res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(60_000) });
      } catch (err) {
        networkError = err;
      }
      const retryable = networkError || [502, 503, 504].includes(res.status);
      if (retryable && attempt < RETRY_DELAYS.length) {
        const why = networkError ? networkError.cause?.code || networkError.name : `HTTP ${res.status}`;
        console.log(`  Strapi didn't answer ${method} ${pathAndQuery.split("?")[0]} (${why}); retrying in ${RETRY_DELAYS[attempt] / 1000}s`);
        await sleep(RETRY_DELAYS[attempt]);
        continue;
      }
      if (networkError) {
        throw new Error(`can't reach Strapi at ${base}: ${networkError.cause?.code || networkError.message}`);
      }
      const text = await res.text();
      let parsed = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        // not JSON
      }
      if (!res.ok) {
        const msg = parsed?.error?.message || text.slice(0, 300) || res.statusText;
        const hint =
          res.status === 401 || res.status === 403
            ? " (check that the API token is valid and has the permissions listed in content/README.md)"
            : "";
        throw new Error(`${method} ${pathAndQuery.split("?")[0]} failed: HTTP ${res.status} ${msg}${hint}`);
      }
      return parsed;
    }
  }

  return {
    get: (p) => request("GET", p),
    post: (p, json) => request("POST", p, { json }),
    put: (p, json) => request("PUT", p, { json }),
    upload: (form) => request("POST", "/api/upload", { form }),
  };
}

function q(params) {
  return "?" + new URLSearchParams(params).toString();
}

async function findEntry(api, type, slug) {
  const res = await api.get(
    `/api/${type.collection}` +
      q({
        "filters[slug][$eq]": slug,
        status: "draft",
        "populate[hero][populate][0]": "image",
        "populate[seo][populate][0]": "shareImage",
        "pagination[pageSize]": "2",
      }),
  );
  const list = res?.data ?? [];
  if (list.length > 1) {
    throw new Error(`Strapi already has more than one ${type.label} with slug "${slug}"; remove the extra one first`);
  }
  return list[0] ?? null;
}

async function findWriter(api, name) {
  if (name) {
    const res = await api.get(`/api/writers` + q({ "filters[name][$eqi]": name, "pagination[pageSize]": "2" }));
    const list = res?.data ?? [];
    if (list.length === 0) throw new Error(`no writer named "${name}" in Strapi`);
    if (list.length > 1) throw new Error(`more than one writer is named "${name}" in Strapi`);
    return list[0].documentId;
  }
  const res = await api.get(`/api/writers` + q({ "pagination[pageSize]": "2" }));
  const list = res?.data ?? [];
  if (list.length === 1) return list[0].documentId;
  throw new Error(
    list.length === 0
      ? "Strapi has no writers; add one in the admin first"
      : 'Strapi has more than one writer, so add "writer: <name>" to the front matter',
  );
}

async function findCategory(api, slug) {
  const res = await api.get(`/api/categories` + q({ "filters[slug][$eq]": slug, "pagination[pageSize]": "1" }));
  const found = res?.data?.[0];
  if (!found) throw new Error(`no category with slug "${slug}" in Strapi; add it in the admin first`);
  return found.documentId;
}

async function ensureUpload(api, img, slug, alt) {
  const buf = await fs.readFile(img.abs);
  const hash = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 12);
  const base = path.basename(img.abs, path.extname(img.abs)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "image";
  const name = `${slug}-${base}-${hash}${img.ext}`;

  const existing = await api.get(`/api/upload/files` + q({ "filters[name][$eq]": name }));
  const match = Array.isArray(existing) ? existing[0] : existing?.data?.[0];
  if (match) return match;

  const form = new FormData();
  form.append("files", new Blob([buf], { type: IMAGE_TYPES[img.ext] }), name);
  form.append("fileInfo", JSON.stringify({ name, alternativeText: alt || "", caption: "" }));
  const uploaded = await api.upload(form);
  const file = Array.isArray(uploaded) ? uploaded[0] : uploaded;
  if (!file?.id) throw new Error(`upload of ${img.ref} returned no file id`);
  console.log(`  uploaded ${img.ref}`);
  return file;
}

async function publishOne(api, item) {
  const { type } = item;
  const existing = await findEntry(api, type, item.slug);

  // Body images: upload and point the Markdown at Strapi's /uploads/ URL.
  let content = item.body;
  const urlByRef = new Map();
  for (const img of item.inlineImages) {
    if (urlByRef.has(img.ref)) continue;
    const file = await ensureUpload(api, img, item.slug, "");
    urlByRef.set(img.ref, file.url);
  }
  content = content.replace(INLINE_IMAGE_RE, (whole, alt, ref, titlePart = "") =>
    urlByRef.has(ref) ? `![${alt}](${urlByRef.get(ref)}${titlePart})` : whole,
  );

  let heroImageId = existing?.hero?.image?.id ?? null;
  if (item.heroImage) heroImageId = (await ensureUpload(api, item.heroImage, item.slug, item.heroImageAlt)).id;
  let shareImageId = existing?.seo?.shareImage?.id ?? null;
  if (item.shareImage) shareImageId = (await ensureUpload(api, item.shareImage, item.slug, item.seoTitle)).id;
  else if (!shareImageId) shareImageId = heroImageId;

  const data = {
    slug: item.slug,
    description: item.description,
    content,
    hero: { title: item.title, image: heroImageId },
    seo: { metaTitle: item.seoTitle, metaDescription: item.seoDescription, shareImage: shareImageId },
  };

  // Writer: required by the site's pages. Keep the existing one unless the file names one.
  if (item.writer || !existing) data[type.writerField] = await findWriter(api, item.writer);

  if (item.categories.length > 0) {
    const ids = [];
    for (const c of item.categories) ids.push(await findCategory(api, c));
    data[type.categoryField] = type.multipleCategories ? ids : ids[0];
  }

  const status = item.draft ? "draft" : "published";
  if (existing) {
    await api.put(`/api/${type.collection}/${existing.documentId}` + q({ status }), { data });
  } else {
    await api.post(`/api/${type.collection}` + q({ status }), { data });
  }
  const verb = existing ? "updated" : "created";
  const state = item.draft ? "saved as a draft" : "published";
  console.log(`  ${verb} and ${state}: ${type.label} "${item.slug}"`);
}

// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const all = args.includes("--all");
  let files = [];

  const listIdx = args.indexOf("--list-file");
  if (listIdx !== -1) {
    const listPath = args[listIdx + 1];
    if (!listPath) throw new Error("--list-file needs a path");
    const text = await fs.readFile(listPath, "utf8");
    files.push(...text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  }
  files.push(
    ...args.filter((a, i) => !a.startsWith("--") && !(listIdx !== -1 && i === listIdx + 1)),
  );
  if (all) files = await listAllContentFiles();
  files = [...new Set(files.map((f) => f.replace(/\\/g, "/").replace(/^\.\//, "")))];

  if (files.length === 0) {
    console.log("No content files to process.");
    return;
  }

  // Load and check everything before touching Strapi.
  const items = [];
  const errors = [];
  for (const f of files) {
    try {
      items.push(await loadContentFile(f));
    } catch (err) {
      if (err instanceof ContentError || err.code === "ENOENT") {
        errors.push(`${f}: ${err.code === "ENOENT" ? "file not found" : err.message}`);
      } else {
        throw err;
      }
    }
  }

  // Slugs must be unique per type across the whole folder, not only this batch.
  const everyFile = await listAllContentFiles();
  const seen = new Map();
  for (const f of everyFile) {
    try {
      const it = await loadContentFile(f);
      const key = `${it.typeKey}/${it.slug}`;
      if (seen.has(key)) errors.push(`${f}: slug "${it.slug}" is also used by ${seen.get(key)}`);
      else seen.set(key, f);
    } catch {
      // reported above if it's in this batch
    }
  }

  if (errors.length) {
    for (const e of errors) console.log(`::error::${e}`);
    throw new Error(`${errors.length} content file(s) have problems`);
  }

  if (check) {
    for (const it of items) {
      console.log(`ok  ${it.relPath} -> ${it.type.label} "${it.slug}"${it.draft ? " (draft)" : ""}`);
    }
    return;
  }

  const baseUrl = process.env.STRAPI_URL;
  const token = process.env.STRAPI_API_TOKEN;
  if (!baseUrl) throw new Error("STRAPI_URL is not set");
  if (!token) throw new Error("STRAPI_API_TOKEN is not set");
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsed.hostname)) {
    throw new Error("STRAPI_URL must use https");
  }

  const api = makeClient(baseUrl, token);
  let failed = 0;
  for (const it of items) {
    console.log(`${it.relPath}`);
    try {
      await publishOne(api, it);
    } catch (err) {
      failed++;
      console.log(`::error file=${it.relPath}::${err.message}`);
    }
  }
  if (failed) throw new Error(`${failed} of ${items.length} file(s) failed to publish`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
