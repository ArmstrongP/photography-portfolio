// Builds the photo stream for armstrongpeterson.com.
//
//   photos/pinned/  -> shown first, in filename order (01-, 02-, ...)
//   photos/stream/  -> everything else. Each build RENUMBERS these files
//                      photo-01, photo-02, ... newest capture date first,
//                      and the site shows them in that number order.
//                      Photos with no capture date go after all dated ones,
//                      keeping their existing number order.
//
// For every photo this makes small/medium/large AVIF + WebP copies in img/
// and rewrites index.html. You never edit index.html by hand.
//
// Run locally:  npm ci --prefix build && npm run build --prefix build
// On GitHub this runs automatically whenever something in photos/ changes.

import { readdir, stat, mkdir, readFile, writeFile, unlink, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import exifr from 'exifr';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PINNED = path.join(ROOT, 'photos', 'pinned');
const STREAM = path.join(ROOT, 'photos', 'stream');
const OUT = path.join(ROOT, 'img');
const TEMPLATE = path.join(ROOT, 'build', 'template.html');

const WIDTHS = [400, 800, 1200, 2000];   // sizes generated for the web
const MAX_EDGE = 3200;                    // originals bigger than this get shrunk
const MAX_BYTES = 12 * 1024 * 1024;       // ...or heavier than this (Cloudflare caps files at 25 MB)
const IMAGE_RE = /\.(jpe?g|png|webp|tiff?)$/i;

// Display column width in CSS px, used so phones download the right size.
const SIZES = '(max-width: 599px) calc(100vw - 20px), (max-width: 899px) calc(50vw - 29px), 330px';

async function list(dir) {
  if (!existsSync(dir)) return [];
  return (await readdir(dir))
    .filter((f) => IMAGE_RE.test(f) && !f.startsWith('.'))
    .map((f) => path.join(dir, f));
}

// Very large exports are replaced with a 3200px high-quality JPEG so the repo
// stays small and every file fits under Cloudflare's per-file limit.
async function shrinkIfHuge(file) {
  const meta = await sharp(file).metadata();
  const { size } = await stat(file);
  if (Math.max(meta.width, meta.height) <= MAX_EDGE && size <= MAX_BYTES) return file;

  let target = file.replace(/\.[^.]+$/, '.jpg');
  if (target !== file && existsSync(target)) target = file.replace(/\.[^.]+$/, '-web.jpg');
  const buf = await sharp(file)
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .keepExif()
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
  await writeFile(target, buf);
  if (target !== file) await unlink(file);
  console.log(`  shrunk ${path.basename(file)} -> ${path.basename(target)}`);
  return target;
}

// Capture date recorded by the camera (EXIF), or null if the file has none.
async function captureDate(file) {
  try {
    const e = await exifr.parse(file, ['DateTimeOriginal', 'CreateDate']);
    const d = e?.DateTimeOriginal || e?.CreateDate;
    if (d instanceof Date && !isNaN(d)) return d.getTime();
  } catch {}
  return null;
}

const NUM_RE = /^photo-(\d+)\./i;

// Renames stream photos to photo-01, photo-02, ... in display order:
// newest capture date first; photos without a date after those, in their
// current number order (un-numbered ones first among them).
async function renumberStream(files) {
  const items = [];
  for (const file of files) {
    const base = path.basename(file);
    const m = base.match(NUM_RE);
    items.push({ file, base, date: await captureDate(file), num: m ? Number(m[1]) : null });
  }
  items.sort((a, b) => {
    if (a.date !== null && b.date !== null) return b.date - a.date || a.base.localeCompare(b.base);
    if (a.date !== null) return -1;
    if (b.date !== null) return 1;
    if (a.num !== null && b.num !== null) return a.num - b.num;
    if (a.num !== null) return 1;
    if (b.num !== null) return -1;
    return a.base.localeCompare(b.base);
  });
  const pad = Math.max(2, String(items.length).length);
  items.forEach((it, i) => {
    const ext = path.extname(it.file).toLowerCase().replace('.jpeg', '.jpg');
    it.target = path.join(path.dirname(it.file), `photo-${String(i + 1).padStart(pad, '0')}${ext}`);
  });
  // Two steps so files can trade names without overwriting each other.
  // Temp names keep an image extension, so an interrupted run is picked up next time.
  const moving = items.filter((it) => it.file !== it.target);
  for (const [k, it] of moving.entries()) {
    it.tmp = path.join(path.dirname(it.file), `renumber-tmp-${k}${path.extname(it.file)}`);
    await rename(it.file, it.tmp);
  }
  for (const it of moving) await rename(it.tmp, it.target);
  if (moving.length) console.log(`  renumbered ${moving.length} photo(s)`);
  return items.map((it) => it.target);
}

async function processPhoto(file) {
  const buf = await readFile(file);
  const hash = createHash('sha1').update(buf).digest('hex').slice(0, 10);
  const meta = await sharp(buf).metadata();
  let w = meta.width, h = meta.height;
  if ((meta.orientation || 1) >= 5) [w, h] = [h, w];

  const top = Math.min(w, WIDTHS.at(-1));
  const widths = [...new Set([...WIDTHS.filter((x) => x < top), top])];

  for (const width of widths) {
    for (const fmt of ['avif', 'webp']) {
      const out = path.join(OUT, `${hash}-${width}.${fmt}`);
      if (existsSync(out)) continue;
      const pipe = sharp(buf).rotate().resize({ width });
      if (fmt === 'avif') await pipe.avif({ quality: 52, effort: 4 }).toFile(out);
      else await pipe.webp({ quality: 80 }).toFile(out);
    }
  }
  return { name: path.basename(file), hash, w, h, widths };
}

const srcset = (p, fmt) => p.widths.map((x) => `img/${p.hash}-${x}.${fmt} ${x}w`).join(', ');

function tile(p, i) {
  const big = p.widths.at(-1);
  const fallback = p.widths.find((x) => x >= 800) ?? big;
  const lazy = i < 6 ? '' : ' loading="lazy"';
  const prio = i < 2 ? ' fetchpriority="high"' : '';
  return `<a class="ph" href="img/${p.hash}-${big}.webp" data-ar="${(p.w / p.h).toFixed(4)}" style="aspect-ratio:${p.w}/${p.h}"><picture>` +
    `<source type="image/avif" srcset="${srcset(p, 'avif')}" sizes="${SIZES}">` +
    `<source type="image/webp" srcset="${srcset(p, 'webp')}" sizes="${SIZES}">` +
    `<img src="img/${p.hash}-${fallback}.webp" width="${p.w}" height="${p.h}" alt="Photograph by Armstrong Peterson"${lazy} decoding="async"${prio}>` +
    `</picture></a>`;
}

async function main() {
  await mkdir(OUT, { recursive: true });

  const pinnedFiles = [];
  for (const f of await list(PINNED)) pinnedFiles.push(await shrinkIfHuge(f));
  const streamFiles = [];
  for (const f of await list(STREAM)) streamFiles.push(await shrinkIfHuge(f));

  const pinned = [];
  for (const f of pinnedFiles.sort()) { pinned.push(await processPhoto(f)); process.stdout.write('.'); }
  const stream = [];
  for (const f of await renumberStream(streamFiles)) { stream.push(await processPhoto(f)); process.stdout.write('.'); }
  console.log();
  const photos = [...pinned, ...stream];

  // Remove generated files for photos that were deleted or replaced.
  const keep = new Set(photos.flatMap((p) => p.widths.flatMap((x) => [`${p.hash}-${x}.avif`, `${p.hash}-${x}.webp`])));
  for (const f of await readdir(OUT)) if (!keep.has(f)) await unlink(path.join(OUT, f));

  const og = photos[0] ? `img/${photos[0].hash}-${photos[0].widths.find((x) => x >= 1200) ?? photos[0].widths.at(-1)}.webp` : '';
  // Version stamps so browsers fetch style.css / viewer.js again whenever they change
  // (Cloudflare lets browsers cache them for hours otherwise).
  const ver = async (f) => createHash('sha1').update(await readFile(path.join(ROOT, f))).digest('hex').slice(0, 8);
  const html = (await readFile(TEMPLATE, 'utf8'))
    .replace('{{CSS_V}}', await ver('style.css'))
    .replace('{{JS_V}}', await ver('viewer.js'))
    .replace('{{PHOTOS}}', photos.map(tile).join('\n'))
    .replaceAll('{{OG_IMAGE}}', og)
    .replace('{{YEAR}}', String(new Date().getFullYear()));
  await writeFile(path.join(ROOT, 'index.html'), html);

  console.log(`Built ${photos.length} photos (${pinned.length} pinned, ${stream.length} in stream).`);
}

main().catch((err) => { console.error(err); process.exit(1); });
