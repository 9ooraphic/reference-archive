// data/links.json → data/links.js (더블클릭으로 index.html을 열어도 동작하도록)
import fs from 'node:fs';
import path from 'node:path';
const D = path.resolve(import.meta.dirname, '../data');
const list = JSON.parse(fs.readFileSync(path.join(D, 'links.json'), 'utf8'));
fs.writeFileSync(path.join(D, 'links.js'), 'window.LINKS = ' + JSON.stringify(list) + ';\n');
console.log('links.js 생성:', list.length);
