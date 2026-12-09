// MyFonts 서체 페이지에서 "서체 이름 + 샘플 문구" 영역만 캡처해 미리보기(thumbs/<id>.jpg)로 저장.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { THUMBS } from './lib.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function captureOnce(url, id) {
  const port = 9300 + Math.floor(Math.random() * 500);
  const profile = fs.mkdtempSync('/tmp/chr-');
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--window-size=1400,1000', '--force-device-scale-factor=2', 'about:blank'], { stdio: 'ignore' });
  try {
    let page;
    for (let i = 0; i < 40 && !page; i++) {
      await sleep(250);
      try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
    }
    if (!page) return '';
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    let n = 0; const pending = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
    const send = (method, params = {}) => new Promise((ok) => { const i = ++n; pending.set(i, ok); ws.send(JSON.stringify({ id: i, method, params })); });
    const evalJs = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;

    await send('Page.enable');
    await send('Page.navigate', { url });
    // 샘플 영역이 렌더링될 때까지 대기 (서체 이미지는 JS 로 늦게 그려짐)
    const rectJs = `(() => {
      const box = document.querySelector('.variant_rendered_image'); if (!box) return null;
      const title = document.querySelector('.listing_data .pro-title') || box;
      const a = title.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (b.height < 20 || b.width < 100) return null;
      return { x: Math.max(0, Math.min(a.left, b.left) - 24), y: Math.max(0, a.top + scrollY - 24), w: Math.max(a.right, b.right) - Math.min(a.left, b.left) + 48, h: (b.bottom - a.top) + 48 };
    })()`;
    let r = null;
    for (let i = 0; i < 40 && !r; i++) { await sleep(500); r = await evalJs(rectJs); }
    if (!r) return '';
    // 가격·구매 버튼은 숨기고 서체 이름 + 샘플만 남김
    await evalJs(`(() => { const st = document.createElement('style'); st.textContent = '.listing_data .button_cover, .listing_data .psale_pprice, .listing_data p:has(.psale_pprice) { display: none !important; }'; document.head.appendChild(st); })()`);
    await evalJs('document.querySelector(".variant_rendered_image").scrollIntoView({block:"center"})');
    await sleep(2500); // 서체 이미지 로딩 여유
    const r2 = await evalJs(`(() => { const t=document.querySelector('.listing_data .pro-title'), b=document.querySelector('.variant_rendered_image'); const a=t.getBoundingClientRect(), c=b.getBoundingClientRect(); return {x:Math.max(0,Math.min(a.left,c.left)-24), y:Math.max(0,a.top+scrollY-24), w:Math.max(a.right,c.right)-Math.min(a.left,c.left)+48, h:(c.bottom-a.top)+48}; })()`);
    const txt = await evalJs(`(() => { const f = document.querySelector('font-preview'); const t = (f && f.shadowRoot ? f.shadowRoot.textContent : '') + ' ' + document.querySelector('.variant_rendered_image').innerText; return t; })()`);
    if (/Unable to generate/i.test(txt || '')) return 'RETRY';
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: r2.x, y: r2.y, width: Math.min(r2.w, 1400), height: r2.h, scale: 1 }, captureBeyondViewport: true });
    const png = path.join(THUMBS, `${id}.spec.png`);
    fs.writeFileSync(png, Buffer.from(shot.result.data, 'base64'));
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '85', '--resampleWidth', '960', png, '--out', path.join(THUMBS, `${id}.jpg`)], { stdio: 'ignore' });
    fs.rmSync(png, { force: true });
    ws.close();
    return `thumbs/${id}.jpg`;
  } catch (e) { return ''; }
  finally {
    chrome.kill();
    await sleep(1500);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch {}
  }
}

export async function captureSpecimen(url, id, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const r = await captureOnce(url, id);
    if (r && r !== 'RETRY') return r;
    await sleep(4000 * (i + 1)); // 서버가 잠시 막혔을 때를 위해 간격을 늘려 재시도
  }
  return '';
}
