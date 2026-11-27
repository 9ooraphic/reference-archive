// 미리보기 이미지가 없는 링크를 로컬 Chrome(headless)으로 스크린샷 → public/thumbs
// 실행: node scripts/screenshots.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile);

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'data/links.json');
const THUMBS = path.join(ROOT, 'public/thumbs');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const list = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const BUDGET = Number(process.argv.find((a) => a.startsWith('--budget='))?.split('=')[1] || 6000);
const todo = list.filter((l) => !l.thumb && !/vizcom|makeall|pinterest|instagram/.test(l.url));
console.log(`스크린샷 대상 ${todo.length}개`);

async function shot(l, i) {
  const png = path.join(THUMBS, `${l.id}.shot.png`);
  const dest = path.join(THUMBS, `${l.id}.jpg`);
  const profile = fs.mkdtempSync('/tmp/chr-');
  try {
    await run(
      CHROME,
      [
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
        `--user-data-dir=${profile}`, '--window-size=1280,800', '--force-device-scale-factor=1',
        `--virtual-time-budget=${BUDGET}`, `--screenshot=${png}`, l.url,
      ],
      { timeout: 30000 }
    );
    if (fs.existsSync(png) && fs.statSync(png).size > 3000) {
      execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '78', '--resampleWidth', '640', png, '--out', dest], { stdio: 'ignore' });
      l.thumb = `thumbs/${l.id}.jpg`;
      l.thumbSource = 'screenshot';
    }
  } catch {}
  fs.rmSync(png, { force: true });
  fs.rmSync(profile, { recursive: true, force: true });
  console.log(`[${i + 1}/${todo.length}] ${l.thumb ? '📸' : '·  '} ${l.domain}`);
}

let cursor = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (cursor < todo.length) {
      const i = cursor++;
      await shot(todo[i], i);
    }
  })
);
fs.writeFileSync(DATA, JSON.stringify(list, null, 1));
console.log(`\n최종: 이미지 있음 ${list.filter((l) => l.thumb).length} / 전체 ${list.length}`);
