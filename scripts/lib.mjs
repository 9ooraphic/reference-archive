// 링크 1개를 받아 제목·설명·미리보기 이미지를 만들어 주는 공용 모듈 (server.mjs 에서 사용)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { categoryOf } from './category.mjs';
const run = promisify(execFile);

export const ROOT = path.resolve(import.meta.dirname, '..');
export const THUMBS = path.join(ROOT, 'public/thumbs');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
fs.mkdirSync(THUMBS, { recursive: true });

export const idOf = (url) => crypto.createHash('md5').update(url).digest('hex').slice(0, 10);
const decode = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function meta(html, names) {
  for (const n of names) {
    const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']*)["']`, 'i'));
    const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${n}["']`, 'i'));
    const m = a || b;
    if (m && m[1].trim()) return decode(m[1].trim());
  }
  return '';
}

async function fetchT(url, ms = 12000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': UA, Accept: '*/*' } }); }
  finally { clearTimeout(t); }
}

// Chrome 으로 렌더링한 뒤의 HTML (JS 로 그려지는 사이트용)
async function renderedHtml(url, budget = 10000) {
  const profile = fs.mkdtempSync('/tmp/chr-');
  try {
    const { stdout } = await run(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, `--virtual-time-budget=${budget}`, '--dump-dom', url], { timeout: 40000, maxBuffer: 30_000_000 });
    return stdout;
  } finally { fs.rmSync(profile, { recursive: true, force: true }); }
}

export async function getMeta(url) {
  const isPin = /pinterest\./.test(url);
  let html = '', base = url, status = 0;
  if (!isPin) {
    try {
      const res = await fetchT(url);
      status = res.status; base = res.url || url;
      const buf = Buffer.from(await res.arrayBuffer());
      html = buf.toString('utf8').slice(0, 400000);
      const cs = (res.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1] || html.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
      if (cs && !/utf-?8/i.test(cs)) { try { html = new TextDecoder(cs).decode(buf).slice(0, 400000); } catch {} }
    } catch {}
  }
  const abs = (u) => { try { return u ? new URL(u, base).href : ''; } catch { return ''; } };
  let title = meta(html, ['og:title', 'twitter:title']) || decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim());
  let description = meta(html, ['og:description', 'twitter:description', 'description']);
  let image = abs(meta(html, ['og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']));

  // 핀터레스트 등 JS 렌더링 사이트: Chrome 으로 다시 읽기
  if (isPin || (!title && !image && status !== 404)) {
    try {
      html = await renderedHtml(url);
      title = meta(html, ['og:title']) || decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim()) || title;
      description = meta(html, ['og:description']) || description;
      image = meta(html, ['og:image']) || image;
      if (isPin && /\/pin\//.test(url)) {
        // 개별 핀: og:image 가 그 핀의 이미지 → 크기만 736px 로
        image = image.replace(/\/(?:\d+x(?:\d+)?|originals)\//, '/736x/').replace('/custom_covers/', '/736x/');
      } else if (isPin) {
        // 보드 커버는 200px 로 너무 작음 → 화면 속 첫 핀 이미지를 736px 로
        const pin = html.match(/https:\/\/i\.pinimg\.com\/(?:236x|474x|564x|736x)\/[^"' )]+/);
        if (pin) image = pin[0].replace(/\/(?:236x|474x|564x)\//, '/736x/');
      }
    } catch {}
  }
  return { title: title.replace(/\s+/g, ' ').slice(0, 140), description: description.replace(/\s+/g, ' ').slice(0, 300), image, status };
}

function toJpeg(src, dest) {
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '78', '--resampleWidth', '640', src, '--out', dest], { stdio: 'ignore' });
}

export async function saveImage(imgUrl, id) {
  if (!imgUrl) return '';
  const res = await fetchT(imgUrl, 15000);
  if (!res.ok) return '';
  const type = res.headers.get('content-type') || '';
  if (type && !type.startsWith('image/')) return '';
  return saveBuffer(Buffer.from(await res.arrayBuffer()), id);
}

// 업로드/다운로드 한 이미지 바이트를 640px JPEG 로 저장
export function saveBuffer(buf, id) {
  if (buf.length < 500 || buf.length > 30_000_000) return '';
  const tmp = path.join(THUMBS, `${id}.tmp`);
  const dest = path.join(THUMBS, `${id}.jpg`);
  fs.writeFileSync(tmp, buf);
  try { toJpeg(tmp, dest); return `thumbs/${id}.jpg`; }
  catch { return ''; }
  finally { fs.rmSync(tmp, { force: true }); }
}

export async function screenshot(url, id, budget = 8000) {
  const png = path.join(THUMBS, `${id}.shot.png`);
  const profile = fs.mkdtempSync('/tmp/chr-');
  try {
    await run(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${profile}`, '--window-size=1280,800', '--force-device-scale-factor=1', `--virtual-time-budget=${budget}`, `--screenshot=${png}`, url], { timeout: 40000 });
    if (fs.existsSync(png) && fs.statSync(png).size > 3000) { toJpeg(png, path.join(THUMBS, `${id}.jpg`)); return `thumbs/${id}.jpg`; }
  } catch {}
  finally { fs.rmSync(png, { force: true }); fs.rmSync(profile, { recursive: true, force: true }); }
  return '';
}

// 새 링크 1개 완성: 메타 → 이미지(og → 스크린샷)
export async function buildItem(url, { caption = '', category = '', title = '' } = {}) {
  const id = idOf(url);
  let domain = url;
  try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch {}
  const rec = {
    id, url, domain, note: '', title: title || '', description: '', thumb: '',
    caption, tags: [], category: category || categoryOf(url), categoryBy: category ? 'me' : 'auto',
    captionBy: caption ? 'me' : '', favorite: false, addedAt: new Date().toISOString(), fetched: true, error: '',
  };
  try {
    const m = await getMeta(url);
    if (!rec.title) rec.title = m.title;
    rec.description = m.description;
    if (m.status >= 400) rec.error = `HTTP ${m.status}`;
    rec.thumb = await saveImage(m.image, id).catch(() => '');
  } catch (e) { rec.error = String(e.message || e).slice(0, 80); }
  // MyFonts 서체 페이지: 서체 이름 + 샘플 문구 영역을 캡처해 미리보기로 사용
  if (/myfonts\.com\/products\//.test(url)) {
    if (!category) { rec.category = '폰트'; rec.categoryBy = 'auto'; }
    const { captureSpecimen } = await import('./specimen.mjs');
    const t = await captureSpecimen(url, id);
    if (t) { rec.thumb = t; rec.thumbSource = 'specimen'; }
  }
  // 로그인 벽이 있는 핀터레스트/인스타는 스크린샷이 의미 없으므로 제외
  if (!rec.thumb && !/pinterest\.|instagram\.com/.test(url) && rec.error === '') {
    rec.thumb = await screenshot(url, id);
    if (rec.thumb) rec.thumbSource = 'screenshot';
  }
  return rec;
}
