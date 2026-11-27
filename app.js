const $ = (s) => document.querySelector(s);
let data = [];
let categories = ['개인웹', '기업·단체웹', '스프레드시트', '핀터레스트', '인스타그램', 'p5·코드', '도구·AI', '폰트', '전시·아카이브', '디자인 밖', '기타'];
let editable = false;
const state = { q: '', cat: '', sort: 'added', view: localStorage.getItem('ref-archive:view') || 'grid' };
let editing = null; // 수정 중인 링크 (null이면 추가)

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, opts = {}) {
  const res = await fetch(path, opts);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || res.statusText), { status: res.status, body });
  return body;
}

async function load() {
  try {
    const r = await api('/api/links');
    data = r.links; categories = r.categories; editable = true;
  } catch {
    data = window.LINKS || []; editable = false; // 더블클릭으로 연 경우: 읽기 전용
  }
  $('#add').hidden = !editable;
  $('#ro').hidden = editable;
  render();
  const add = new URLSearchParams(location.search).get('add'); // 북마클릿/단축어: /?add=링크
  if (add && editable) openDialog(null, add);
}

function renderTabs() {
  const n = (c) => data.filter((l) => l.category === c).length;
  const favN = data.filter((l) => l.favorite).length;
  const tab = (key, label, count, cls = '') => `<button class="tag ${state.cat === key ? 'on' : ''} ${cls}" data-cat="${esc(key)}">${esc(label)}<small>${count}</small></button>`;
  $('#tags').innerHTML = tab('', '전체', data.length) + tab('★', '★ 즐겨찾기', favN) +
    categories.map((c) => tab(c, c, n(c), n(c) ? '' : 'none')).join('');
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = data.filter((l) => {
    if (state.cat === '★' && !l.favorite) return false;
    if (state.cat && state.cat !== '★' && l.category !== state.cat) return false;
    if (!q) return true;
    return [l.title, l.caption, l.note, l.domain, l.description, l.category, (l.tags || []).join(' ')].join(' ').toLowerCase().includes(q);
  });
  if (state.sort === 'new') list = [...list].sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
  if (state.sort === 'domain') list = [...list].sort((a, b) => a.domain.localeCompare(b.domain));
  return list;
}

function card(l) {
  const title = l.title || l.note || l.domain;
  const img = l.thumb ? `<img src="public/${esc(l.thumb)}${l.thumbV ? '?v=' + l.thumbV : ''}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : '';
  return `<article class="card">
    <a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(title)}">
      <div class="shot"><div class="noimg mono">${esc(l.domain)}</div>${img}</div>
      <div class="body">
        <div class="domain mono">${esc(l.domain)}</div>
        <div class="title">${esc(title)}</div>
        <div class="caption">${esc(l.caption)}</div>
        <div class="meta"><span>${esc(l.category || '')}</span></div>
      </div>
    </a>
    ${editable ? `<button class="edit" data-edit="${l.id}">수정</button><button class="fav ${l.favorite ? 'on' : ''}" data-id="${l.id}" title="즐겨찾기">★</button>` : ''}
  </article>`;
}

function render() {
  const list = filtered();
  $('#grid').dataset.view = state.view;
  $('#grid').innerHTML = list.map(card).join('');
  $('#empty').hidden = list.length > 0;
  $('#count').textContent = `${list.length} / ${data.length}`;
  renderTabs();
  document.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
}

/* ---------- 이벤트 ---------- */
$('#q').addEventListener('input', (e) => { state.q = e.target.value; render(); });
$('#sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
$('#tags').addEventListener('click', (e) => {
  const b = e.target.closest('.tag'); if (!b) return;
  state.cat = b.dataset.cat === state.cat ? '' : b.dataset.cat; render();
});
document.querySelector('.seg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  state.view = b.dataset.view; localStorage.setItem('ref-archive:view', state.view); render();
});
$('#grid').addEventListener('click', async (e) => {
  const ed = e.target.closest('.edit');
  if (ed) { openDialog(data.find((l) => l.id === ed.dataset.edit)); return; }
  const b = e.target.closest('.fav'); if (!b) return;
  const l = data.find((x) => x.id === b.dataset.id);
  l.favorite = !l.favorite; render();
  api(`/api/links/${l.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ favorite: l.favorite }) }).catch(() => {});
});

/* ---------- 추가 / 수정 창 ---------- */
const dlg = $('#dlg');
function openDialog(item, prefillUrl = '') {
  editing = item;
  $('#dlgTitle').textContent = item ? '링크 수정' : '링크 추가';
  $('#fUrl').value = item ? item.url : prefillUrl;
  $('#fUrl').disabled = !!item;
  $('#fTitle').value = item ? item.title || '' : '';
  $('#fCaption').value = item ? item.caption || '' : '';
  $('#fCat').innerHTML = (item ? '' : '<option value="">자동 분류</option>') + categories.map((c) => `<option ${item && item.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('');
  $('#fImg').value = '';
  $('#lImg').hidden = !item;
  $('#lTitle').hidden = !item;
  $('#fDel').hidden = !item;
  $('#fMsg').textContent = ''; $('#fMsg').className = 'msg';
  $('#fSave').disabled = false; $('#fSave').textContent = '저장';
  dlg.showModal();
  if (!item) $('#fUrl').focus();
}
$('#add').addEventListener('click', () => openDialog(null));
$('#fCancel').addEventListener('click', () => dlg.close());

$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = (t, ok) => { $('#fMsg').textContent = t; $('#fMsg').className = 'msg' + (ok ? ' ok' : ''); };
  const btn = $('#fSave'); btn.disabled = true;
  try {
    if (editing) {
      const body = { title: $('#fTitle').value, caption: $('#fCaption').value, category: $('#fCat').value };
      let item = await api(`/api/links/${editing.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const f = $('#fImg').files[0];
      if (f) {
        msg('이미지 저장 중…', true);
        item = await api(`/api/links/${editing.id}/thumb`, { method: 'PUT', body: f });
      }
      data[data.findIndex((l) => l.id === editing.id)] = item;
    } else {
      btn.textContent = '저장 중…'; msg('미리보기를 가져오는 중이에요. 10초쯤 걸릴 수 있어요.', true);
      const item = await api('/api/links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: $('#fUrl').value, caption: $('#fCaption').value, category: $('#fCat').value }) });
      data.unshift(item); state.cat = ''; state.q = ''; $('#q').value = '';
    }
    dlg.close(); render();
  } catch (err) {
    msg(err.message, false); btn.disabled = false; btn.textContent = '저장';
  }
});

$('#fDel').addEventListener('click', async () => {
  if (!editing || !confirm('이 링크를 삭제할까요? 미리보기 이미지도 함께 지워져요.')) return;
  try {
    await api(`/api/links/${editing.id}`, { method: 'DELETE' });
    data = data.filter((l) => l.id !== editing.id); dlg.close(); render();
  } catch (err) { $('#fMsg').textContent = err.message; }
});

load();
