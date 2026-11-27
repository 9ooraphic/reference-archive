// 내 맥에서 돌리는 작은 서버. 외부 패키지 필요 없음.
//   node server.mjs            → http://localhost:3000   (이 맥에서만 접속)
//   node server.mjs --lan      → 같은 와이파이의 아이폰에서도 접속 가능 (주의: 같은 와이파이 사람은 누구나 접속)
// 하는 일: 사이트 보여주기 + 링크 추가/수정/삭제 + 미리보기 이미지 저장 (data/links.json, public/thumbs)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ROOT, THUMBS, buildItem, saveBuffer, idOf } from './scripts/lib.mjs';
import { CATEGORIES } from './scripts/category.mjs';

const PORT = Number(process.env.PORT || 3000);
const LAN = process.argv.includes('--lan');
const HOST = LAN ? '0.0.0.0' : '127.0.0.1';
const JSON_FILE = path.join(ROOT, 'data/links.json');
const JS_FILE = path.join(ROOT, 'data/links.js');

// 캡션/제목에 "디자인 밖" 이라고 쓰면 그 분류로 자동 이동
const KEYWORD = '디자인 밖';
const hasKeyword = (...t) => t.some((x) => String(x || '').includes(KEYWORD));

let list = JSON.parse(fs.readFileSync(JSON_FILE, 'utf8'));
function save() {
  fs.writeFileSync(JSON_FILE, JSON.stringify(list, null, 1));
  fs.writeFileSync(JS_FILE, 'window.LINKS = ' + JSON.stringify(list) + ';\n');
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const readBody = (req, limit = 30_000_000) => new Promise((ok, no) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > limit) { no(new Error('too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => ok(Buffer.concat(chunks)));
  req.on('error', no);
});
const readJson = async (req) => { const b = await readBody(req, 1_000_000); return b.length ? JSON.parse(b.toString('utf8')) : {}; };

// 다른 사이트(브라우저의 악성 페이지)가 내 서버에 몰래 요청하지 못하도록 Origin 확인
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = decodeURIComponent(url.pathname);

    if (p.startsWith('/api/')) {
      if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden' });
      if (p === '/api/links' && req.method === 'GET') return send(res, 200, { links: list, categories: CATEGORIES });

      if (p === '/api/links' && req.method === 'POST') {
        const b = await readJson(req);
        let u = String(b.url || '').trim().split(/\s+/)[0];
        if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
        try { if (!/^https?:$/.test(new URL(u).protocol)) throw 0; } catch { return send(res, 400, { error: '올바른 링크가 아니에요' }); }
        const dup = list.find((l) => l.url.replace(/\/$/, '') === u.replace(/\/$/, ''));
        if (dup) return send(res, 409, { error: '이미 저장된 링크예요', item: dup });
        const caption = String(b.caption || '').trim();
        const chosen = CATEGORIES.includes(b.category) ? b.category : '';
        const item = await buildItem(u, { caption, category: chosen || (hasKeyword(caption, b.title) ? KEYWORD : ''), title: String(b.title || '').trim() });
        if (list.find((l) => l.id === item.id)) return send(res, 409, { error: '이미 저장된 링크예요' });
        list.unshift(item); // 새 링크는 맨 앞
        save();
        return send(res, 201, item);
      }

      const m = p.match(/^\/api\/links\/([0-9a-f]{10})(\/thumb)?$/);
      if (m) {
        const i = list.findIndex((l) => l.id === m[1]);
        if (i < 0) return send(res, 404, { error: 'not found' });
        const item = list[i];

        if (m[2] && req.method === 'PUT') { // 이미지 직접 올리기
          const thumb = saveBuffer(await readBody(req), item.id);
          if (!thumb) return send(res, 400, { error: '이미지를 읽을 수 없어요' });
          item.thumb = thumb; item.thumbSource = 'upload'; item.thumbV = Date.now();
          save(); return send(res, 200, item);
        }
        if (!m[2] && req.method === 'PATCH') {
          const b = await readJson(req);
          for (const k of ['title', 'caption']) if (typeof b[k] === 'string') { item[k] = b[k].trim(); if (k === 'caption') item.captionBy = 'me'; }
          const wasCat = item.category;
          if (CATEGORIES.includes(b.category)) { item.category = b.category; item.categoryBy = 'me'; }
          // 분류를 직접 바꾸지 않았는데 캡션/제목에 키워드가 있으면 자동 이동
          if (b.category === wasCat && hasKeyword(item.caption, item.title)) { item.category = KEYWORD; item.categoryBy = 'me'; }
          if (typeof b.favorite === 'boolean') item.favorite = b.favorite;
          if (Array.isArray(b.tags)) item.tags = b.tags.map(String);
          save(); return send(res, 200, item);
        }
        if (!m[2] && req.method === 'DELETE') {
          list.splice(i, 1);
          if (item.thumb) fs.rmSync(path.join(ROOT, 'public', item.thumb), { force: true });
          save(); return send(res, 200, { ok: true });
        }
      }
      return send(res, 404, { error: 'not found' });
    }

    // 정적 파일
    const rel = p === '/' ? '/index.html' : p;
    const file = path.resolve(ROOT, '.' + rel);
    const allowed = ['index.html', 'style.css', 'app.js', 'data/links.js'].includes(path.relative(ROOT, file)) || file.startsWith(path.join(ROOT, 'public') + path.sep);
    if (!allowed || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'not found', 'text/plain');
    return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  Reference Archive 실행 중\n  → http://localhost:${PORT}`);
  if (LAN) {
    const ip = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal)?.address;
    if (ip) console.log(`  → 아이폰(같은 와이파이): http://${ip}:${PORT}`);
  }
  console.log('  끄려면 Ctrl+C\n');
});
