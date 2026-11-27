// links-raw.txt → 각 링크의 og:image / 제목 / 설명을 수집 → data/links.json + public/thumbs/*
// 실행: node scripts/build-data.mjs   (이미 처리된 링크는 건너뜀. 전부 다시 하려면 --force)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'data/links-raw.txt');
const OUT = path.join(ROOT, 'data/links.json');
const THUMBS = path.join(ROOT, 'public/thumbs');
const FORCE = process.argv.includes('--force');
fs.mkdirSync(THUMBS, { recursive: true });

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';

// ---------- 1. 원문 파싱: URL 줄 앞에 있는 줄들을 메모로 간주 ----------
function parseRaw() {
  const lines = fs.readFileSync(RAW, 'utf8').split('\n');
  const items = [];
  let note = [];
  for (const l of lines) {
    const t = l.trim();
    if (!t) { note = []; continue; }
    if (/^https?:\/\//i.test(t)) {
      items.push({ url: t, note: note.join(' ').trim() });
      note = [];
    } else note.push(t);
  }
  // 중복 URL 합치기
  const map = new Map();
  for (const it of items) {
    const key = it.url.replace(/\/$/, '');
    if (map.has(key)) {
      const prev = map.get(key);
      if (it.note && !prev.note.includes(it.note)) prev.note = [prev.note, it.note].filter(Boolean).join(' / ');
    } else map.set(key, { ...it });
  }
  return [...map.values()];
}

const idOf = (url) => crypto.createHash('md5').update(url).digest('hex').slice(0, 10);

// ---------- 2. HTML 메타 추출 ----------
function meta(html, names) {
  for (const n of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)["']`, 'i');
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${n}["']`, 'i');
    const m = html.match(re1) || html.match(re2);
    if (m && m[1].trim()) return decode(m[1].trim());
  }
  return '';
}
const decode = (s) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function fetchT(url, ms = 12000, opts = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': UA, Accept: '*/*' }, ...opts });
  } finally {
    clearTimeout(timer);
  }
}

async function getMeta(url) {
  const res = await fetchT(url);
  const buf = Buffer.from(await res.arrayBuffer());
  let html = buf.toString('utf8').slice(0, 400000);
  // EUC-KR 등 비 UTF-8 대응
  const cs = (res.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1] || html.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  if (cs && !/utf-?8/i.test(cs)) {
    try { html = new TextDecoder(cs).decode(buf).slice(0, 400000); } catch {}
  }
  const base = res.url || url;
  const abs = (u) => { try { return u ? new URL(u, base).href : ''; } catch { return ''; } };
  const title = meta(html, ['og:title', 'twitter:title']) || decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim());
  const description = meta(html, ['og:description', 'twitter:description', 'description']);
  let image = abs(meta(html, ['og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']));
  const icon = abs(html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+)["']/i)?.[1] || '/favicon.ico');
  return { title: title.replace(/\s+/g, ' ').slice(0, 140), description: description.replace(/\s+/g, ' ').slice(0, 300), image, icon, status: res.status };
}

// ---------- 3. 이미지 저장 (+ macOS sips로 가로 640px JPEG로 축소) ----------
async function saveImage(imgUrl, id) {
  if (!imgUrl) return '';
  const res = await fetchT(imgUrl, 15000);
  if (!res.ok) return '';
  const type = res.headers.get('content-type') || '';
  if (type && !type.startsWith('image/')) return '';
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 500 || buf.length > 15_000_000) return '';
  const tmp = path.join(THUMBS, `${id}.tmp`);
  const dest = path.join(THUMBS, `${id}.jpg`);
  fs.writeFileSync(tmp, buf);
  try {
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '78', '--resampleWidth', '640', tmp, '--out', dest], { stdio: 'ignore' });
    fs.rmSync(tmp, { force: true });
  } catch {
    // sips가 못 읽는 포맷(svg/ico 등)이면 포기
    fs.rmSync(tmp, { force: true });
    return '';
  }
  return `thumbs/${id}.jpg`;
}

// ---------- 4. 실행 ----------
const prevList = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : [];
const prev = new Map(prevList.map((p) => [p.url, p]));
const items = parseRaw();
console.log(`링크 ${items.length}개 처리 시작`);

async function work(it, i) {
  const id = idOf(it.url);
  const old = prev.get(it.url);
  if (old && !FORCE && old.fetched) return old;
  const rec = {
    id,
    url: it.url,
    domain: (() => { try { return new URL(it.url).hostname.replace(/^www\./, ''); } catch { return it.url; } })(),
    note: it.note,
    title: '', description: '', thumb: '', caption: old?.caption || '', tags: old?.tags || [], favorite: old?.favorite || false,
    addedAt: old?.addedAt || new Date().toISOString(), fetched: true, error: '',
  };
  try {
    const m = await getMeta(it.url);
    rec.title = m.title; rec.description = m.description;
    if (m.status >= 400) rec.error = `HTTP ${m.status}`;
    rec.thumb = await saveImage(m.image, id).catch(() => '');
  } catch (e) {
    rec.error = String(e.name === 'AbortError' ? 'timeout' : e.message || e).slice(0, 80);
  }
  console.log(`[${i + 1}/${items.length}] ${rec.thumb ? '🖼 ' : '·  '}${rec.domain} ${rec.error ? '(' + rec.error + ')' : ''}`);
  return rec;
}

const results = new Array(items.length);
let cursor = 0;
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await work(items[i], i);
    }
  })
);

fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
const withThumb = results.filter((r) => r.thumb).length;
console.log(`\n완료: ${results.length}개 중 미리보기 이미지 ${withThumb}개 / 없음 ${results.length - withThumb}개`);
