const DEN = [2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
const K = d => Math.round(d * 100); // працюємо в копійках, без помилок з float
const fmt = n => n.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const $ = id => document.getElementById(id);
const label = d => (d === 0.5 ? '0.50' : String(d));

const inBody = $('inputTable').querySelector('tbody');
const keepBody = $('keepTable').querySelector('tbody');
const incBody = $('incTable').querySelector('tbody');
const control = $('control'), keepInput = $('keep');
const inputs = [];

// ---- побудова таблиць ----
DEN.forEach((d, i) => {
  const tr = document.createElement('tr');
  tr.innerHTML = `<td><span class="pill">${label(d)}</span></td><td><input type="text" inputmode="numeric" autocomplete="off"></td><td class="sum">0</td>`;
  inBody.appendChild(tr);
  inputs.push(tr.querySelector('input'));
  keepBody.insertAdjacentHTML('beforeend', `<tr><td><span class="pill">${label(d)}</span></td><td class="zero">–</td><td class="zero">0</td></tr>`);
  incBody.insertAdjacentHTML('beforeend', `<tr><td><span class="pill">${label(d)}</span></td><td class="zero">–</td><td class="zero">0</td></tr>`);
});

const parseMoney = s => {
  const n = parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
};
const getCounts = () => inputs.map(inp => parseInt(inp.value, 10) || 0);

// ---- рендер ----
function renderOut(body, totalEl, counts, cls) {
  let total = 0;
  [...body.rows].forEach((tr, i) => {
    const c = counts[i] || 0, sum = c * DEN[i];
    total += sum;
    tr.cells[1].textContent = c ? c : '–';
    tr.cells[2].textContent = c ? fmt(sum) : '0';
    tr.cells[1].className = tr.cells[2].className = c ? 'has' : 'zero';
  });
  totalEl.textContent = fmt(total);
}

function clearOutputs() {
  renderOut(keepBody, $('totalKeep'), [], '');
  renderOut(incBody, $('totalInc'), [], '');
  $('msg').textContent = '';
}

function recalc() {
  const counts = getCounts();
  let total = 0;
  [...inBody.rows].forEach((tr, i) => {
    const s = counts[i] * DEN[i];
    total += s;
    tr.querySelector('.sum').textContent = s ? fmt(s) : '0';
  });
  $('totalIn').textContent = fmt(total);

  const diff = $('diff');
  if (control.value.trim() === '') { diff.textContent = ''; diff.className = 'diff'; return; }
  const delta = Math.round((total - parseMoney(control.value)) * 100) / 100;
  if (delta === 0) { diff.textContent = 'Збігається ✓'; diff.className = 'diff pos'; }
  else { diff.textContent = (delta > 0 ? '+' : '') + fmt(delta); diff.className = 'diff ' + (delta > 0 ? 'pos' : 'neg'); }
}

// ---- логіка розміну ----
// Шукаємо точну суму з дрібних купюр (найбільші номінали в пріоритеті).
function findExact(items, target) {
  // items: [{i, d(копійки), cnt}] за спаданням номіналу
  const n = items.length, suffix = new Array(n + 1).fill(0);
  for (let j = n - 1; j >= 0; j--) suffix[j] = suffix[j + 1] + items[j].d * items[j].cnt;
  const dead = new Set();
  const take = new Array(n).fill(0);
  (function go(j, rem) {
    if (rem === 0) return true;
    if (j === n || suffix[j] < rem) return false;
    const key = j + ':' + rem;
    if (dead.has(key)) return false;
    for (let c = Math.min(items[j].cnt, Math.floor(rem / items[j].d)); c >= 0; c--) {
      take[j] = c;
      if (go(j + 1, rem - c * items[j].d)) return true;
    }
    take[j] = 0; dead.add(key); return false;
  })(0, target) || take.fill(-1);
  return take[0] === -1 ? null : take;
}

// Набираємо суму найменшою кількістю різних номіналів (більші номінали в пріоритеті)
function findFewest(items, target) {
  const n = items.length;
  for (let k = 1; k <= n; k++) {
    let found = null;
    (function comb(start, chosen) {
      if (found) return;
      if (chosen.length === k) {
        const sub = chosen.map(j => items[j]);
        const t = findExact(sub, target);
        if (t) found = { items: sub, t };
        return;
      }
      for (let j = start; j < n; j++) {
        chosen.push(j); comb(j + 1, chosen); chosen.pop();
        if (found) return;
      }
    })(0, []);
    if (found) return found;
  }
  return null;
}

function split() {
  const counts = getCounts();
  const target = K(parseMoney(keepInput.value) || 1000);
  const small = 5000; // купюри ≤ 50 грн — дрібні, йдуть у касу в першу чергу
  const order = DEN.map((d, i) => i); // від великих до малих
  let limit = small, res = null, items = [];

  // якщо дрібних не вистачає — поступово підключаємо більші номінали
  const bigs = [...new Set(DEN.map(K))].filter(k => k > small).sort((a, b) => a - b);
  for (;;) {
    items = order.filter(i => K(DEN[i]) <= limit && counts[i] > 0)
                 .map(i => ({ i, d: K(DEN[i]), cnt: counts[i] }));
    const have = items.reduce((s, x) => s + x.d * x.cnt, 0);
    if (have >= target) {
      const r = findFewest(items, target);
      if (r) { res = r; break; }
    }
    const next = bigs.find(k => k > limit);
    if (!next) break;
    limit = next;
  }

  const keep = new Array(DEN.length).fill(0);
  let msg = '';
  if (res) {
    res.items.forEach((x, j) => (keep[x.i] = res.t[j]));
    if (limit > small) msg = 'Дрібних не вистачило — довелося взяти і більші купюри.';
  } else {
    // точно набрати неможливо — беремо жадібно максимум, що не перевищує суму
    let rem = target;
    DEN.forEach((d, i) => {
      if (K(d) > small) return;
      const c = Math.min(counts[i], Math.floor(rem / K(d)));
      keep[i] = c; rem -= c * K(d);
    });
    msg = rem > 0
      ? `Не вдалося набрати рівно ${fmt(target / 100)}. Не вистачає ${fmt(rem / 100)} грн.`
      : 'Точну суму набрати не вийшло, зібрав найближчу.';
  }
  const inc = counts.map((c, i) => c - keep[i]);
  renderOut(keepBody, $('totalKeep'), keep);
  renderOut(incBody, $('totalInc'), inc);
  $('msg').textContent = msg;
}

// ---- події ----
const syncKeepLabel = () => {
  const v = parseMoney(keepInput.value) || 1000;
  $('keepLabel').textContent = $('keepTitle').textContent = $('navKeep').textContent = v;
};

inputs.forEach(inp => inp.addEventListener('input', () => {
  inp.value = inp.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  recalc(); clearOutputs();
}));
control.addEventListener('input', () => { recalc(); });
keepInput.addEventListener('input', () => { syncKeepLabel(); clearOutputs(); });

$('splitBtn').addEventListener('click', split);
$('clearBtn').addEventListener('click', () => {
  inputs.forEach(i => (i.value = ''));
  control.value = '';
  recalc(); clearOutputs(); control.focus();
});

// навігація клавішами
const nav = [control, ...inputs];
nav.forEach((el, idx) => {
  el.addEventListener('focus', () => el.select());
  el.addEventListener('keydown', e => {
    let to = null;
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) to = idx + 1;
    else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) to = idx - 1;
    else return;
    e.preventDefault();
    if (to >= nav.length) $('splitBtn').focus();
    else if (to >= 0) nav[to].focus();
  });
});

// ---- збереження налаштувань, тема, віконце розміну ----
const store = {
  get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }
};

const root = document.documentElement;
function setTheme(t) {
  root.dataset.theme = t;
  store.set('kupur_theme', t);
  document.querySelectorAll('[data-theme-btn]').forEach(b => b.classList.toggle('active', b.dataset.themeBtn === t));
}
document.querySelectorAll('[data-theme-btn]').forEach(b => b.addEventListener('click', () => setTheme(b.dataset.themeBtn)));
setTheme(store.get('kupur_theme') || 'light');

const savedKeep = store.get('kupur_keep');
if (savedKeep) keepInput.value = savedKeep;
keepInput.addEventListener('input', () => store.set('kupur_keep', keepInput.value));
syncKeepLabel();

const modal = $('keepModal');
const openModal = () => { modal.hidden = false; keepInput.focus(); keepInput.select(); };
const closeModal = () => { modal.hidden = true; $('keepOpen').focus(); };
$('keepOpen').addEventListener('click', openModal);
$('keepOk').addEventListener('click', closeModal);
modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });
keepInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); closeModal(); } });
modal.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => {
  keepInput.value = b.dataset.v;
  keepInput.dispatchEvent(new Event('input'));
}));

recalc();
