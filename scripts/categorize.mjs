// 모든 링크에 매체별 분류(category) 부여. 사람이 직접 바꾼 건(categoryBy:'me') 보존.
import fs from 'node:fs';
import path from 'node:path';
import { categoryOf } from './category.mjs';
const FILE = path.resolve(import.meta.dirname, '../data/links.json');
const list = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const count = {};
for (const l of list) {
  if (l.categoryBy !== 'me') l.category = categoryOf(l.url);
  count[l.category] = (count[l.category] || 0) + 1;
}
fs.writeFileSync(FILE, JSON.stringify(list, null, 1));
console.log(count);
