// THE SECRET ACADEMY · hlavná aplikácia
import { NEW_COURSES, BOOKS, SPECIALISTS, FOCUS_AREAS, CATEGORY_ORDER, BOOK_CATEGORIES } from './data/catalog.js';
import { icon } from './icons.js';
import * as offline from './offline.js';
import * as zodiac from './zodiac.js';

const STORE_KEY = 'tsa_academy_v2';
const LOGO = 'src/images/academy-emblem.svg';
const onlineAvailable = () => offline.getState().onlineAvailable;
const TABS = [
  { id: 'dnes', label: 'Dnes', icon: 'home' },
  { id: 'kniznica', label: 'Knižnica', icon: 'book' },
  { id: 'kurzy', label: 'Kurzy', icon: 'courses' },
  { id: 'institut', label: 'Inštitút', icon: 'brain' },
  { id: 'znamenia', label: 'Znamenia', icon: 'sparkles' },
  { id: 'plan', label: 'Môj plán', icon: 'chart' }
];

const defaultState = () => ({
  completed: {},
  bookmarks: {},
  activePlan: null,
  query: '',
  bookCat: 'Všetky',
  courseCat: 'Všetky',
  courseStatus: 'Všetky',
  courseLevel: 'Všetky',
  courseSort: 'odporucane',
  sequential: false,
  notes: {},
  lastLesson: {},
  feedback: {},
  inst: { consent: false, cases: [], goals: {}, sessions: {}, selectedCase: null, selectedSpecialists: [] },
  zodiac: {}
});
let state = defaultState();
try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  if (saved && typeof saved === 'object') state = { ...defaultState(), ...saved, inst: { ...defaultState().inst, ...(saved.inst || {}) }, zodiac: { ...defaultState().zodiac, ...(saved.zodiac || {}) } };
} catch { /* pokračovať s predvoleným stavom */ }
const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* kvóta */ } };

const lessonCache = new Map();
const loadedCourses = new Map();

function allCourses() {
  if (!loadedCourses.size) {
    for (const c of NEW_COURSES) loadedCourses.set(c.id, c);
  }
  return [...loadedCourses.values()];
}
function registerOriginalCourses(list) {
  for (const c of list) loadedCourses.set(c.id, c);
  render();
}
async function getLessons(course) {
  if (course.lessons) return course.lessons;
  if (lessonCache.has(course.id)) return lessonCache.get(course.id);
  const res = await fetch(`src/data/lessons/${course.id}.json`);
  if (!res.ok) throw new Error('Lekcie sa nepodarilo načítať.');
  const data = await res.json();
  lessonCache.set(course.id, data);
  return data;
}
const bookChapterCache = new Map();
async function getBookChapters(book) {
  if (!book) return [];
  if (bookChapterCache.has(book.id)) return bookChapterCache.get(book.id);
  let url = null;
  if (book.isOriginalBook) url = `src/data/lessons/${book.courseId}.json`;
  else if (book.bookFile) url = `src/data/books/${book.id}.json`;
  else if (book.courseId) {
    const c = allCourses().find(x => x.id === book.courseId);
    if (c?.lessons) { const list = [...c.lessons].sort((a,b) => (a.lesson_order??0)-(b.lesson_order??0)); bookChapterCache.set(book.id, list); return list; }
    url = `src/data/lessons/${book.courseId}.json`;
  }
  if (!url) return [];
  const res = await fetch(url);
  if (!res.ok) throw new Error('Text knihy sa nepodarilo načítať.');
  const data = await res.json();
  const list = (Array.isArray(data) ? data : (data.chapters || [])).slice().sort((a,b) => (a.lesson_order??0)-(b.lesson_order??0));
  bookChapterCache.set(book.id, list);
  return list;
}
function readingProgressKey(bookId) { return 'tsa_read_' + bookId; }
function getReadPage(bookId) { try { return Math.max(0, Number(localStorage.getItem(readingProgressKey(bookId))) || 0); } catch { return 0; } }
function saveReadPage(bookId, page) { try { localStorage.setItem(readingProgressKey(bookId), String(page)); } catch {} }
function lessonKey(courseId, index) { return `${courseId}::${index}`; }
function isDone(courseId, index) { return !!state.completed[lessonKey(courseId, index)]; }
function courseProgress(course) {
  const list = course.lessons || null;
  const total = course.lesson_count || list?.length || 0;
  let done = 0;
  if (list) done = list.filter((_, i) => isDone(course.id, i)).length;
  else {
    for (const k of Object.keys(state.completed)) {
      if (k.startsWith(course.id + '::') && state.completed[k]) done++;
    }
  }
  return { done, total, pct: total ? Math.round(done / total * 100) : 0 };
}
function courseLevel(c) {
  return (!c.level || c.level === 'Všetky') ? 'Všetky úrovne' : c.level;
}
function courseStats() {
  const all = allCourses();
  const totalLessons = all.reduce((a, c) => a + (c.lesson_count || c.lessons?.length || 0), 0);
  const doneLessons = Object.values(state.completed).filter(Boolean).length;
  const finished = all.filter(c => { const p = courseProgress(c); return p.total > 0 && p.done >= p.total; }).length;
  const started = all.filter(c => courseProgress(c).done > 0).length;
  return { courses: all.length, totalLessons, doneLessons, finished, started };
}
function nextLessonIndex(c, lessons) {
  if (!lessons || !lessons.length) return 0;
  for (let i = 0; i < lessons.length; i++) if (!isDone(c.id, i)) return i;
  return lessons.length - 1;
}
function lessonState(c, i, lessons) {
  const done = isDone(c.id, i);
  if (done) return 'done';
  const next = nextLessonIndex(c, lessons);
  if (state.sequential && i > next) return 'locked';
  if (i === next) return 'current';
  return 'ready';
}
function confetti() {
  const colors = ['#e2c178', '#8b6cf6', '#5eead4', '#f2b8a2', '#ffffff'];
  const layer = document.createElement('div');
  layer.className = 'confetti-layer';
  for (let i = 0; i < 44; i++) {
    const p = document.createElement('i');
    p.style.left = (Math.random() * 100) + '%';
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = (Math.random() * .35) + 's';
    p.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 2600);
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function md(text) {
  let s = esc(text || '');
  const lines = s.split('\n');
  let out = '', inTable = false, inList = false;
  const closeList = () => { if (inList) { out += '</ul>'; inList = false; } };
  const closeTable = () => { if (inTable) { out += '</tbody></table>'; inTable = false; } };
  for (let line of lines) {
    const t = line.trim();
    if (t.startsWith('|') && t.endsWith('|')) {
      closeList();
      const cells = t.slice(1, -1).split('|').map(x => x.trim());
      if (cells.every(c => /^[-: ]+$/.test(c))) continue;
      if (!inTable) { out += '<table><thead><tr>' + cells.map(c => `<th>${fmt(c)}</th>`).join('') + '</tr></thead><tbody>'; inTable = true; }
      else out += '<tr>' + cells.map(c => `<td>${fmt(c)}</td>`).join('') + '</tr>';
      continue;
    }
    closeTable();
    if (/^!\[[^\]]*\]\([^)]+\)$/.test(t)) {
      closeList();
      out += mdImages(t);
      continue;
    }
    if (!t) { closeList(); continue; }
    if (/^#{1,4} /.test(t)) { closeList(); const lvl = t.match(/^#+/)[0].length; out += `<h${Math.min(lvl + 1, 4)}>${fmt(t.replace(/^#+ /, ''))}</h${Math.min(lvl + 1, 4)}>`; continue; }
    if (/^&gt; ?/.test(t)) { closeList(); out += `<blockquote>${fmt(t.replace(/^&gt; ?/, ''))}</blockquote>`; continue; }
    if (/^[-*] /.test(t)) { if (!inList) { out += '<ul>'; inList = true; } out += `<li>${fmt(t.slice(2))}</li>`; continue; }
    if (/^\d+\. /.test(t)) { closeList(); out += `<p style="margin:6px 0">${fmt(t)}</p>`; continue; }
    closeList();
    out += `<p>${fmt(t)}</p>`;
  }
  closeList(); closeTable();
  return out;
}
function fmt(s) {
  return s
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer" style="color:var(--gold);text-decoration:underline">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}
function mdImages(text) {
  return String(text || '').replace(/!\[([^\]]*)\]\(([^)]+)\)/g,
    (_, alt, url) => {
      const dim = /src\/images\/pc\//.test(url) ? ' width="597" height="896"' : '';
      return `\n<figure class="reader-fig"><img src="${esc(url)}" alt="${esc(alt)}"${dim} decoding="async" onerror="this.classList.add('img-fail')"></figure>\n`;
    });
}
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}
function bookCover(book, extraClass = '') {
  const initials = book.title.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  if (book.cover_image_url) {
    return `<div class="book-cover tone-${book.tone || 'violet'} ${extraClass} has-cover">
      <img src="${esc(book.cover_image_url)}" alt="Obálka knihy ${esc(book.title)}" loading="lazy" onerror="this.closest('.book-cover').classList.remove('has-cover');this.remove()">
      <div class="bc-overlay"><span class="bc-top"><span>THE SECRET ACADEMY</span><span>${esc(book.year || '')}</span></div>
      <div><div class="bc-title">${esc(book.title)}</div><div class="bc-author" style="margin-top:8px">${esc(book.author)}</div></div>
      <div class="bc-top" style="opacity:.7"><span>${esc(book.category)}</span><span>${esc(initials)}</span></div></div>
    </div>`;
  }
  return `<div class="book-cover tone-${book.tone || 'violet'} ${extraClass}">
    <div class="bc-top"><span>THE SECRET ACADEMY</span><span>${esc(book.year || '')}</span></div>
    <div><div class="bc-title">${esc(book.title)}</div><div class="bc-author" style="margin-top:8px">${esc(book.author)}</div></div>
    <div class="bc-top" style="opacity:.7"><span>${esc(book.category)}</span><span>${esc(initials)}</span></div>
  </div>`;
}
function courseThumb(course) {
  return `<div class="course-thumb">
    ${course.cover_image_url ? `<img src="${esc(course.cover_image_url)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
    <div class="thumb-grad"></div>
    ${course.isNew ? '<span class="pill new thumb-badge">NOVÝ KURZ</span>' : ''}
    <span class="thumb-cat">${esc(course.category)}</span>
  </div>`;
}

/* ================= ROUTER ================= */
let route = { tab: 'dnes', view: null };
function parseHash() {
  const parts = (location.hash || '#/dnes').replace(/^#\/?/, '').split('/').filter(Boolean);
  const tab = TABS.some(t => t.id === parts[0]) ? parts[0] : 'dnes';
  return { tab, view: parts.slice(1) };
}
function go(path) {
  location.hash = '#/' + path;
}
function render() {
  route = parseHash();
  state.tab = route.tab;
  const app = document.getElementById('app');
  const v = route.view;
  let body = '';
  let asyncView = null;
  if (v[0] === 'kniha' && v[1]) {
    const book = BOOKS.find(b => b.id === v[1]);
    if (v[2] === 'citacka' || v[2] === 'kapitola') {
      if (v[2] === 'citacka' && !v[3]) asyncView = () => renderBookReader(book, getReadPage(book.id), true);
      else asyncView = () => renderBookReader(book, Number(v[3]) || 0, false);
    } else body = renderBookDetail(book);
  }
  else if (v[0] === 'kurz' && v[1]) {
    const c = allCourses().find(x => x.id === v[1]);
    if (v[2] === 'lekcia') asyncView = () => renderLesson(c, Number(v[3]) || 0);
    else asyncView = () => renderCourseDetail(c);
  }
  else if (state.tab === 'dnes') body = renderHome();
  else if (state.tab === 'kniznica') body = renderLibrary();
  else if (state.tab === 'kurzy') body = renderCourses();
  else if (state.tab === 'institut') body = renderInstitute();
  else if (state.tab === 'znamenia') body = zodiac.renderSection(state, { esc, icon });
  else body = renderPlan();
  app.innerHTML = renderShell(body);
  applyOfflineState();
  if (asyncView) asyncView();
  if (state.tab === 'institut' && !v[0]) bindInstitute();
  renderAudioDock();
  const crumb = TABS.find(t => t.id === state.tab)?.label || 'Dnes';
  document.getElementById('crumbEl').textContent = crumb;
  document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.tab === state.tab));
  document.getElementById('searchInput').value = state.query;
}

function renderShell(body) {
  const counts = { kniznica: BOOKS.length, kurzy: allCourses().length };
  const nav = (item, mobile = false) => `<button class="nav-item ${state.tab === item.id ? 'active' : ''}" data-act="nav" data-tab="${item.id}" ${mobile ? '' : `title="${item.label}"`}>
    ${icon(item.icon, 19)}<span>${item.label}</span>${!mobile && counts[item.id] ? `<span class="nav-count">${counts[item.id]}</span>` : ''}
  </button>`;
  const done = Object.values(state.completed).filter(Boolean).length;
  return `<div class="app-shell">
    <aside class="sidebar">
      <div class="brand" data-act="nav" data-tab="dnes" style="cursor:pointer">
        <img class="brand-logo" src="${LOGO}" alt="THE SECRET ACADEMY">
        <div class="brand-name">THE SECRET<br>ACADEMY<span>PRIESTOR PRE RAST</span></div>
      </div>
      <div class="side-label">Navigácia</div>
      <nav class="nav-list">${TABS.map(t => nav(t)).join('')}</nav>
      <div class="side-foot">
        <div class="mini-stat">${icon('sparkles', 15)} ${done} dokončených lekcií</div>
        <p>Vzdelávanie v oblasti vzťahov, komunikácie a psychológie v dôkladnej slovenčine.</p>
      </div>
    </aside>
    <div class="main-wrap">
      <header class="topbar">
        <div class="mobile-brand"><img class="brand-logo sm" src="${LOGO}" alt="THE SECRET ACADEMY"><div class="brand-name" style="font-size:10px">THE SECRET<br>ACADEMY</div></div>
        <div class="crumb" id="crumbEl">Dnes</div>
        <div class="search-box">${icon('search', 16)}<input id="searchInput" type="search" placeholder="Hľadať knihy, kurzy, špecialistov…" autocomplete="off" aria-label="Hľadať"></div>
        ${offlineButtonHTML(offline.getState())}
        <button class="icon-btn" data-act="nav" data-tab="institut" title="Inštitút psychológie">${icon('brain', 18)}</button>
      </header>
      <div id="offlineBannerSlot">${offlineBannerHTML(offline.getState())}</div>
      <div id="audioSlot"></div>
      <main class="content">${body}</main>
    </div>
    <nav class="bottom-nav">${TABS.map(t => nav(t, true)).join('')}</nav>
  </div>`;
}

/* ================= OFFLINE REŽIM (UI) ================= */
function offPct(s) {
  return s.progress.total ? Math.min(100, Math.round(s.progress.done / s.progress.total * 100)) : 0;
}
function offlineButtonHTML(s) {
  let cls = 'offline-btn', ico = 'cloudDownload', label = 'Stiahnuť offline', title = 'Uložiť akadémiu na používanie bez internetu';
  if (s.progress.active) { cls += ' is-downloading'; ico = 'cloudDownload'; label = `Sťahujem ${offPct(s)} %`; }
  else if (s.offline) { cls += ' is-offline'; ico = 'wifiOff'; label = 'Offline režim'; title = 'Otvoriť nastavenia offline režimu'; }
  else if (s.ready) { cls += ' is-ready'; ico = 'cloudCheck'; label = 'Offline pripravené'; title = 'Celý obsah je uložený v tomto zariadení'; }
  return `<button id="offlineBtn" class="${cls}" data-act="offline-panel" title="${title}">${icon(ico, 16)}<span class="offline-btn-label">${label}</span><i class="offline-dot"></i></button>`;
}
function offlineBannerHTML(s) {
  if (s.offline) {
    return `<div class="offline-banner is-offline">${icon('wifiOff', 17)}
      <div><strong>Offline režim</strong> <span>· Knižnica, kurzy, lekcie, ilustrácie, poznámky a pokrok fungujú bez internetu. AI konzultácia a audio knihy potrebujú pripojenie.</span></div>
      <button class="btn" data-act="offline-panel">Správa offline</button>
      ${s.manual ? `<button class="btn" data-act="offline-toggle">Prepnúť online</button>` : ''}
    </div>`;
  }
  if (!s.nativeOnline) {
    return `<div class="offline-banner is-warn">${icon('alert', 17)}
      <div><strong>Internet nie je dostupný</strong> <span>· ${s.ready ? 'Môžete prejsť do offline režimu a používať uložený obsah.' : 'Obsah ešte nie je uložený v zariadení; pripojte sa a stiahnite ho.'}</span></div>
      <button class="btn" data-act="offline-toggle">Prejsť do offline režimu</button>
    </div>`;
  }
  if (s.progress.error && !s.panelOpen) {
    return `<div class="offline-banner is-error">${icon('alert', 17)}<div><strong>${esc(s.progress.error)}</strong></div><button class="banner-x" data-act="offline-dismiss" title="Zavrieť">${icon('x', 15)}</button></div>`;
  }
  if (!s.ready && !s.promptDismissed && !s.progress.active) {
    return `<div class="offline-banner is-info">${icon('cloudDownload', 17)}
      <div><strong>Používanie aj bez internetu</strong> <span>· Stiahnite celú akadémiu (${offline.formatBytes(s.totalBytes || 34 * 1048576)}) do zariadenia.</span></div>
      <button class="btn" data-act="offline-download">Stiahnuť na offline</button>
      <button class="banner-x" data-act="offline-dismiss" title="Skryť">${icon('x', 15)}</button>
    </div>`;
  }
  return '';
}
function offlineModalHTML(s) {
  const pct = offPct(s);
  const p = s.progress;
  const statusText = !s.supported ? 'Prehliadač nepodporuje offline ukladanie.'
    : s.ready ? `Obsah je uložený v zariadení (${s.cachedCount} z ${s.count} súborov, ${offline.formatBytes(s.cachedBytes)}).`
    : s.cachedCount > 0 ? `Čiastočne uložené: ${s.cachedCount} z ${s.count} súborov. Dokončite stiahnutie pre plný offline režim.`
    : 'Zatiaľ nič nie je uložené. Stiahnutím uložíte všetky knihy, kurzy a ilustrácie do tohto zariadenia.';
  const statusIcon = s.ready ? 'cloudCheck' : s.offline ? 'wifiOff' : 'cloudDownload';
  return `<div class="offline-card" role="dialog" aria-modal="true" aria-label="Offline režim">
    <div class="offline-card-head">
      <div class="off-ico">${icon(s.offline ? 'wifiOff' : 'cloudDownload', 22)}</div>
      <div><div class="eyebrow">PRÍSTUP BEZ INTERNETU</div><h2>Offline režim</h2><p>Celá knižnica a kurzy priamo v zariadení, bez potreby pripojenia.</p></div>
      <button class="icon-btn" data-act="offline-close" title="Zavrieť">${icon('x', 16)}</button>
    </div>

    <div class="offline-row">
      <div><strong>${s.offline ? 'Offline režim je zapnutý' : 'Prepnúť do offline režimu'}</strong>
        <small>Používať iba uložený obsah, aj keď je internet dostupný. AI konzultácie a audio knihy sa vypnú.</small></div>
      <button class="switch" data-act="offline-toggle" aria-pressed="${s.offline ? 'true' : 'false'}" aria-label="Prepnúť offline režim"></button>
    </div>

    <div class="offline-row">
      <div><strong>Automaticky pri výpadku internetu</strong><small>Keď sa spojenie stratí, appka sa sama prepne na uložený obsah.</small></div>
      <label class="offline-check"><input type="checkbox" data-act="offline-auto" ${s.auto ? 'checked' : ''}></label>
    </div>

    <div class="offline-status-card">
      <div class="offline-status-top">${icon(statusIcon, 17)}<span>${s.ready ? 'Pripravené na offline používanie' : s.cachedCount ? 'Čiastočne stiahnuté' : 'Obsah nie je stiahnutý'}</span>
        <span class="pill ${s.ready ? 'emerald' : ''}" style="margin-left:auto">${offline.formatBytes(s.totalBytes || 34 * 1048576)}</span></div>
      <p>${esc(statusText)}</p>
      ${s.downloadedAt ? `<p style="margin-top:4px">Naposledy stiahnuté: ${new Date(s.downloadedAt).toLocaleString('sk-SK')}</p>` : ''}
      ${p.active ? `<div class="offline-progress"><i style="width:${pct}%"></i></div>
        <p>Sťahujem… ${pct} % · ${p.done} / ${p.total} súborov · ${offline.formatBytes(p.bytes)}</p>` : ''}
      ${p.error ? `<p style="color:var(--rose);margin-top:8px">${esc(p.error)}</p>` : ''}
    </div>

    <div class="offline-actions">
      ${p.active
        ? `<button class="btn" data-act="offline-cancel">${icon('x', 15)} Zrušiť sťahovanie</button>`
        : `<button class="btn btn-gold" data-act="offline-download">${icon(s.ready ? 'cloudDownload' : 'cloudDownload', 15)} ${s.ready ? 'Aktualizovať offline dáta' : 'Stiahnuť na offline'}</button>`}
      <button class="btn" data-act="offline-test">${icon(s.offline ? 'wifi' : 'wifiOff', 15)} ${s.offline ? 'Vyskúšať online režim' : 'Vyskúšať offline režim'}</button>
      ${s.cachedCount > 0 ? `<button class="btn btn-ghost" data-act="offline-clear">${icon('trash', 15)} Odstrániť offline dáta</button>` : ''}
    </div>

    <div class="offline-columns">
      <div class="offline-col"><h3>Funguje offline</h3><ul>
        <li>Všetkých 33 kníh a čítačka</li><li>35 kurzov a 434 lekcií</li><li>Všetky ilustrácie a obaly</li>
        <li>Poznámky, záložky a pokrok</li><li>Prípady, ciele a história Inštitútu</li><li>Export lekcie do PDF</li>
      </ul></div>
      <div class="offline-col is-online"><h3>Vyžaduje internet</h3><ul>
        <li>AI konzultácie Inštitútu</li><li>Audio knihy (ľudský hlas)</li>
      </ul></div>
    </div>
    <p class="offline-note">Obsah sa ukladá do pamäte prehliadača iba na tomto zariadení a nikam sa neodosiela. Uvoľnite miesto vo zariadení pred stiahnutím (odporúčané aspoň ${offline.formatBytes(Math.ceil((s.totalBytes || 34 * 1048576) * 1.4))}). Po aktualizácii aplikácie znova stiahnite obsah.</p>
  </div>`;
}
function syncOfflineUI() {
  const s = offline.getState();
  applyOfflineBodyClass(s);
  const btn = document.getElementById('offlineBtn');
  if (btn) {
    const fresh = offlineButtonHTML(s);
    const tmp = document.createElement('div');
    tmp.innerHTML = fresh;
    const nb = tmp.firstElementChild;
    btn.className = nb.className;
    btn.title = nb.title;
    btn.innerHTML = nb.innerHTML;
  }
  const slot = document.getElementById('offlineBannerSlot');
  if (slot) slot.innerHTML = offlineBannerHTML(s);
  let modal = document.getElementById('offlineModal');
  if (s.panelOpen) {
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'offlineModal';
      modal.className = 'offline-modal';
      modal.addEventListener('click', e => { if (e.target === modal) offline.setPanel(false); });
      document.body.appendChild(modal);
    }
    modal.innerHTML = offlineModalHTML(s);
  } else if (modal) modal.remove();
}
function applyOfflineBodyClass(s = offline.getState()) {
  document.body.classList.toggle('is-offline', !s.onlineAvailable);
}
let offlineSyncQueued = false;
function queueOfflineSync() {
  if (offlineSyncQueued) return;
  offlineSyncQueued = true;
  requestAnimationFrame(() => { offlineSyncQueued = false; syncOfflineUI(); });
}
function applyOfflineState() { syncOfflineUI(); }

/* ================= SEKCIA: DNES ================= */
function renderHome() {
  const courses = allCourses();
  const totalLessons = courses.reduce((a, c) => a + (c.lesson_count || c.lessons?.length || 0), 0);
  const doneLessons = Object.values(state.completed).filter(Boolean).length;
  const featured = BOOKS.find(b => b.id === 'power-code');
  const pcCourse = courses.find(c => c.id === 'pc-kurzova-verzia');
  return `
  <div class="hero-card">
    <div>
      <div class="eyebrow">PRIESTOR PRE RAST A POZNANIE</div>
      <h1>Vzťahy, komunikácia<br>a psychológia v jednom mieste</h1>
      <p>Profesionálna vzdelávacia platforma s knižnicou, kurzami, audio knihami a podporným Inštitútom psychológie. Všetko v dôkladnej slovenčine.</p>
      <div class="hero-actions">
        <button class="btn btn-primary" data-act="nav" data-tab="kurzy">${icon('courses', 16)} Preskúmať kurzy</button>
        <button class="btn btn-gold" data-act="nav" data-tab="kniznica">${icon('book', 16)} Otvoriť knižnicu</button>
      </div>
      <div class="hero-meta">
        <div><strong>${BOOKS.length}</strong><span>Kníh v knižnici</span></div>
        <div><strong>${courses.length}</strong><span>Kurzov</span></div>
        <div><strong>${totalLessons}</strong><span>Lekcií</span></div>
      </div>
    </div>
    <img class="hero-emblem" src="${LOGO}" alt="Emblém THE SECRET ACADEMY">
  </div>

  ${zodiac.renderHomeCard(state)}

  <button class="institute-feature" data-act="nav" data-tab="institut">
    <span class="inst-icon-box">${icon('brain', 26)}</span>
    <span class="inst-copy">
      <span class="eyebrow" style="color:var(--violet)">ODBORNÉ PRACOVISKO · AI PODPORA</span>
      <strong style="margin-top:3px">Inštitút psychológie a duševného zdravia</strong>
      <small>Súkromný priestor pre podporné konzultácie, odborný tím špecialistov, ciele a krízové informácie.</small>
      <span class="inst-tags">
        <span class="pill violet">${SPECIALISTS.length} špecialistov</span>
        <span class="pill emerald">Dostupné 24/7</span>
        <span class="pill">Bez diagnóz a predpisov</span>
      </span>
    </span>
    <span class="inst-arrow">${icon('arrowRight', 22)}</span>
  </button>

  <div class="stat-row">
    <div class="stat-card"><div class="k">Môj postup</div><div class="v">${doneLessons}</div><div class="d">dokončených lekcií celkom</div></div>
    <div class="stat-card"><div class="k">Knižnica</div><div class="v">${BOOKS.length}</div><div class="d">kníh a odborných štúdií</div></div>
    <div class="stat-card"><div class="k">Audio knihy</div><div class="v">${BOOKS.filter(b => b.courseId).length}+</div><div class="d">titulov na počúvanie</div></div>
    <div class="stat-card"><div class="k">Vzťahové kurzy</div><div class="v">${NEW_COURSES.length}</div><div class="d">nových praktických programov</div></div>
  </div>

  <section class="section-block">
    <div class="section-head"><h2>Nové vzťahové a komunikačné kurzy</h2><button class="btn btn-sm btn-ghost" data-act="nav" data-tab="kurzy">Všetky kurzy ${icon('arrowRight', 14)}</button></div>
    <div class="card-grid">${NEW_COURSES.slice(0, 4).map(courseCard).join('')}</div>
  </section>

  <section class="section-block">
    <div class="section-head"><h2>Vybrané knihy pre dnešok</h2><button class="btn btn-sm btn-ghost" data-act="nav" data-tab="kniznica">Celá knižnica ${icon('arrowRight', 14)}</button></div>
    <div class="card-grid">${BOOKS.slice(5, 9).map(b => bookCard(b)).join('')}</div>
  </section>

  ${featured ? `<section class="section-block">
    <div class="section-head"><h2>The Power Code · dve samostatné verzie</h2><small>Originálna kniha aj osobitný kurz</small></div>
    <div class="pc-versions">
      <div class="pc-version pc-version-original">
        <div class="eyebrow">VERZIA 1 · ORIGINÁLNA KNIHA Z APLIKÁCIE</div>
        <h3>${esc(featured.title)}</h3>
        <p>Pôvodný, nezmenený text všetkých 61 kapitol v pôvodnom poradí vrátane ilustrácií. 90-dňový program čítania aj počúvania.</p>
        <div class="action-row">
          <button class="btn btn-gold" data-act="open-reader" data-id="${featured.id}">${icon('book', 16)} Čítať celú knihu</button>
        </div>
      </div>
      <div class="pc-version pc-version-course">
        <div class="eyebrow">VERZIA 2 · OSOBITNÝ KURZ</div>
        <h3>${esc(pcCourse?.title || 'The Power Code – kurzová verzia')}</h3>
        <p>Samostatné, inak spracované vzdelávacie dielo: 8 tematických modulov s cvičeniami, denníkom, kontrolnými bodmi a osobnou doktrínou.</p>
        <div class="action-row">
          <button class="btn btn-primary" data-act="open-course" data-id="${pcCourse?.id || 'pc-kurzova-verzia'}">${icon('courses', 16)} Otvoriť kurz</button>
        </div>
      </div>
    </div>
  </section>` : ''}
  `;
}

/* ================= SEKCIA: KNIŽNICA (samostatná) ================= */
function bookCard(b, showAudio = false) {
  const p = state.bookmarks[b.id];
  return `<article class="book-card">
    <div style="padding:14px 14px 0">
      ${bookCover(b)}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
        <span class="pill gold">${esc(b.category)}</span>
        ${b.badge ? `<span class="pill ${b.original ? 'violet' : ''}">${esc(b.badge)}</span>` : ''}
      </div>
      <h3>${esc(b.title)}</h3>
      <p class="sub">${esc(b.author)}${b.year ? ' · ' + esc(b.year) : ''}</p>
      <p class="desc">${esc(b.description)}</p>
    </div>
    <div class="card-foot" style="margin:0 14px 14px">
      ${showAudio ? `<button class="play-mini" data-act="audio-book" data-id="${b.id}" data-online-only title="Audio kniha vyžaduje internet">${icon('headphone', 13)} Audio kniha</button>` : '<span></span>'}
      <div style="display:flex;align-items:center;gap:6px">
        <button class="play-mini" data-act="bookmark" data-id="${b.id}" title="Uložiť">${icon('star', 14)}</button>
        <button class="play-mini" data-act="open-reader" data-id="${b.id}">${icon('book', 13)} Čítať</button>
        <button class="play-mini" data-act="open-book" data-id="${b.id}" title="Detail knihy">${icon('chevronRight', 13)}</button>
      </div>
    </div>
    ${p ? '<span class="pill gold" style="position:absolute;top:20px;right:20px">Uložené</span>' : ''}
  </article>`;
}
function renderLibrary() {
  const q = state.query.trim().toLowerCase();
  const list = BOOKS.filter(b => (state.bookCat === 'Všetky' || b.category === state.bookCat) &&
    (!q || (b.title + ' ' + b.author + ' ' + b.description + ' ' + b.category).toLowerCase().includes(q)));
  return `<div class="page-head">
    <div><div class="eyebrow">SAMOSTATNÁ SEKCIA</div><h1>Knižnica</h1><p>Knihy o vzťahovej psychológii, komunikácii, hraniciach a liečení. Ku každému titulu si môžete nechať prečítať audio sprievodcu alebo celú audio knihu.</p></div>
    <span class="pill gold">${list.length} z ${BOOKS.length} titulov</span>
  </div>
  <div class="chip-row">${BOOK_CATEGORIES.map(c => `<button class="chip ${state.bookCat === c ? 'active' : ''}" data-act="book-cat" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
  ${list.length ? `<div class="card-grid">${list.map(b => bookCard(b, true)).join('')}</div>` : `<div class="empty-state">${icon('book', 30)}<h3>Žiadny titul nezodpovedá hľadaniu</h3><p>Skúste iné slovo alebo zrušte filtráciu kategórie.</p></div>`}`;
}
function renderBookDetail(b) {
  if (!b) return `<div class="empty-state"><h3>Kniha sa nenašla</h3></div>`;
  const linked = b.courseId ? allCourses().find(c => c.id === b.courseId) : null;
  const adaptation = b.adaptationCourseId ? allCourses().find(c => c.id === b.adaptationCourseId) : null;
  const readPage = getReadPage(b.id);
  const chapters = b.chapter_count || (b.isOriginalBook ? 61 : null);
  const originNote = b.isOriginalBook
    ? 'Pôvodný, nezmenený text knihy z pôvodnej aplikácie (61 kapitol vrátane ilustrácií).'
    : b.original
      ? 'Pôvodný titul knižnice; online čítanie je vlastné úplné slovenské spracovanie tém diela s odkazom na pôvodný zdroj.'
      : 'Úplná slovenská kniha akadémie – vlastné autorské spracovanie tém diela, nie doslovný preklad chráneného textu. Na pôvodné vydanie nájdete odkaz nižšie.';
  return `<div class="back-row"><button class="btn btn-sm" data-act="nav" data-tab="kniznica">${icon('arrowLeft', 15)} Späť do knižnice</button></div>
  <div class="detail-hero">
    ${bookCover(b, 'big-cover')}
    <div>
      <div class="eyebrow">${esc(b.category)} · ${esc(b.badge || 'Úplná kniha')}</div>
      <h1>${esc(b.title)}</h1>
      <p class="sub" style="color:var(--gold);font-weight:700;margin:0 0 10px">${esc(b.author)}${b.year ? ' · ' + esc(b.year) : ''}</p>
      <div class="meta-row"><span class="pill">${esc(b.detail)}</span>${chapters ? `<span class="pill gold">${chapters} kapitol</span>` : ''}${b.isOriginalBook ? '<span class="pill violet">ORIGINÁL Z APLIKÁCIE</span>' : '<span class="pill emerald">ÚPLNÁ KNIHA</span>'}</div>
      <p>${esc(b.description)}</p>
      <div class="action-row">
        <button class="btn btn-primary" data-act="open-reader" data-id="${b.id}">${icon('book', 16)} ${readPage > 0 ? 'Pokračovať v čítaní' : 'Čítať celú knihu'}</button>
        <button class="btn btn-gold" data-act="audio-book" data-id="${b.id}" data-online-only>${icon('headphone', 16)} Nechať si prečítať (audio kniha)</button>
        ${adaptation ? `<button class="btn" data-act="open-course" data-id="${adaptation.id}">${icon('courses', 16)} Otvoriť kurzovú verziu</button>` : ''}
        ${linked && linked.id !== adaptation?.id ? `<button class="btn btn-gold" data-act="open-course" data-id="${linked.id}">${icon('courses', 16)} Sprievodný kurz</button>` : ''}
        ${b.url ? `<a class="btn" href="${esc(b.url)}" target="_blank" rel="noreferrer">${icon('fileText', 16)} Originálny článok PDF ${icon('external', 14)}</a>` : ''}
        ${b.link ? `<a class="btn" href="${esc(b.link)}" target="_blank" rel="noreferrer">${icon('external', 16)} ${esc(b.linkLabel || 'O knihe')}</a>` : ''}
        <button class="btn btn-ghost" data-act="bookmark" data-id="${b.id}">${icon('star', 15)} ${state.bookmarks[b.id] ? 'Uložené' : 'Uložiť'}</button>
      </div>
      <p class="privacy-note" style="margin-top:12px">${originNote} Čítanie zabezpečuje ľudský neurálny hlas v slovenčine (Google Translate TTS cez proxy Perchance); text kapitol sa pri prehrávaní odosiela tejto službe.</p>
    </div>
  </div>
  <div class="info-grid">
    <div class="info-card"><h3>${icon('sparkles', 15)} Čo v knihe nájdete</h3><ul>${b.takeaways.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
    <div class="info-card" data-online-only><h3>${icon('headphone', 15)} Čítanie aj počúvanie</h3>
      <p style="font-size:13px;color:var(--muted);margin:0 0 12px">Knižná čítačka ponúka obsah kapitol, postupné listovanie a uloženie miesta. Audio kniha prečíta celý text príjemným ženským slovenským hlasom s voľbou rýchlosti, skokom medzi kapitolami a časovačom spánku.</p>
      <div class="action-row"><button class="btn btn-sm btn-gold" data-act="audio-book" data-id="${b.id}">${icon('play', 14)} Spustiť audio knihu</button><button class="btn btn-sm" data-act="open-reader" data-id="${b.id}">${icon('book', 14)} Otvoriť čítačku</button></div>
    </div>
    <div class="offline-disabled-note" data-offline-only style="margin:0">${icon('wifiOff', 17)}<span>Audio kniha potrebuje internet (ľudský hlas sa generuje online). Text knihy si môžete ďalej čítať v čítačke bez pripojenia.</span></div>
  </div>`;
}

/* ================= ČÍTAČKA KNÍH (pôvodná kniha aj úplné knihy akadémie) ================= */
let tocOpen = false;
async function renderBookReader(book, page = 0, restore = false) {
  if (!book) { go('kniznica'); return; }
  const main = document.querySelector('.content');
  main.innerHTML = `<div class="empty-state"><span class="spinner"></span><p style="margin-top:10px">Načítavam text knihy…</p></div>`;
  let chapters = [];
  try { chapters = await getBookChapters(book); }
  catch { main.innerHTML = `<div class="empty-state"><h3>Text knihy sa nepodarilo načítať</h3><button class="btn" data-act="open-book" data-id="${book.id}">Späť na detail</button></div>`; return; }
  if (!chapters.length) { main.innerHTML = `<div class="empty-state"><h3>Text knihy zatiaľ nie je k dispozícii</h3></div>`; return; }
  const maxPage = chapters.length; // page 0 = cover, 1..N = chapters
  if (restore) page = getReadPage(book.id);
  page = Math.max(0, Math.min(page, maxPage));
  saveReadPage(book.id, page);
  const chIdx = page - 1;
  const ch = chIdx >= 0 ? chapters[chIdx] : null;
  const chapterNo = ch?.lesson_order ?? chIdx + 1;
  const pct = Math.round(page / maxPage * 100);
  const readDone = (idx) => !!state.completed['book::' + book.id + '::' + idx];
  main.innerHTML = `<div class="reader-shell book-reader">
    <div class="reader-top">
      <button class="btn btn-sm" data-act="open-book" data-id="${book.id}">${icon('arrowLeft', 15)} Detail knihy</button>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${ch ? `<button class="btn btn-sm btn-primary" data-act="audio-book-chapter" data-id="${book.id}" data-i="${chIdx}" data-online-only>${icon('headphone', 15)} Čítať odtiaľto</button>` : `<button class="btn btn-sm btn-primary" data-act="audio-book" data-id="${book.id}" data-online-only>${icon('headphone', 15)} Celá audio kniha</button>`}
        <button class="btn btn-sm btn-gold" data-act="toggle-toc">${icon('list', 15)} Obsah (${chapters.length})</button>
      </div>
    </div>
    <div class="reader-progress book-progress">
      <div class="reader-track"><div class="reader-fill" style="width:${pct}%"></div></div>
      <span>${ch ? `Kapitola ${chapterNo} z ${chapters.length}` : 'Obálka'} · ${pct} %</span>
    </div>
    ${tocOpen ? `<div class="book-toc">
      <div class="book-toc-head"><strong>Obsah knihy · ${esc(book.title)}</strong><button class="icon-btn" data-act="toggle-toc" title="Zavrieť obsah">${icon('x', 15)}</button></div>
      <div class="book-toc-list">${chapters.map((c, i) => `<button class="book-toc-row ${i === chIdx ? 'active' : ''} ${readDone(i) ? 'read' : ''}" data-act="reader-page" data-id="${book.id}" data-p="${i + 1}">
        <span class="toc-num">${c.lesson_order ?? i + 1}</span><span>${esc(c.title)}</span>${readDone(i) ? icon('check', 13) : ''}
      </button>`).join('')}</div>
    </div>` : ''}
    ${ch ? `<article class="reader-paper book-sheet">
      <div class="eyebrow">${book.isOriginalBook ? 'ORIGINÁLNA KNIHA · NEZMENENÝ TEXT' : 'ÚPLNÁ KNIHA AKADÉMIE'} · KAPITOLA ${chapterNo} Z ${chapters.length}</div>
      <h1>${esc(ch.title)}</h1>
      ${ch.summary ? `<p class="book-sheet-summary">${esc(ch.summary)}</p>` : ''}
      <div class="book-sheet-divider"></div>
      ${md(ch.content_markdown)}
    </article>` : `<div class="book-cover-page">
      ${bookCover(book, 'big-cover')}
      <div><div class="eyebrow">${book.isOriginalBook ? 'ORIGINÁL Z PÔVODNEJ APLIKÁCIE' : 'ÚPLNÉ SLOVENSKÉ SPRACOVANIE'}</div>
        <h1>${esc(book.title)}</h1><p>${esc(book.description)}</p>
        <p class="privacy-note">${chapters.length} kapitol · ${book.isOriginalBook ? 'pôvodný text vrátane ilustrácií' : 'vlastná autorská kniha akadémie, nie doslovný preklad chráneného diela'}</p>
        <button class="btn btn-gold" data-act="reader-page" data-id="${book.id}" data-p="1">${icon('chevronRight', 16)} Začať čítať prvú kapitolu</button>
      </div>
    </div>`}
    <div class="reader-bottom">
      ${page > 0 ? `<button class="btn" data-act="reader-page" data-id="${book.id}" data-p="${page - 1}">${icon('chevronLeft', 15)} ${page === 1 ? 'Obálka' : 'Predchádzajúca kapitola'}</button>` : '<span></span>'}
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${ch ? `<button class="btn btn-sm ${readDone(chIdx) ? 'btn-ghost' : 'btn-primary'}" data-act="mark-book-chapter" data-id="${book.id}" data-i="${chIdx}">${icon('check', 15)} ${readDone(chIdx) ? 'Prečítané' : 'Označiť ako prečítané'}</button>` : ''}
        ${page < maxPage ? `<button class="btn btn-gold" data-act="reader-page" data-id="${book.id}" data-p="${page + 1}">${page === 0 ? 'Prvá kapitola' : 'Ďalšia kapitola'} ${icon('chevronRight', 15)}</button>` : `<button class="btn btn-gold" data-act="open-book" data-id="${book.id}">Koniec knihy ${icon('check', 15)}</button>`}
      </div>
    </div>
    <p class="privacy-note" style="text-align:center;margin-top:14px">Text kapitol sa pri čítaní odosiela službe Google Translate TTS (cez proxy Perchance) iba vtedy, keď spustíte audio knihu.</p>
  </div>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ================= SEKCIA: KURZY (samostatná, plný chod ako akadémia) ================= */
function nextLessonSync(c) {
  const total = c.lesson_count || c.lessons?.length || 0;
  for (let i = 0; i < total; i++) if (!isDone(c.id, i)) return i;
  return Math.max(0, total - 1);
}
function activeLearningCourse() {
  const all = allCourses();
  const active = state.activePlan ? all.find(c => c.id === state.activePlan) : null;
  const started = all.filter(c => courseProgress(c).done > 0 && courseProgress(c).pct < 100)
    .sort((a, b) => courseProgress(b).done - courseProgress(a).done);
  const finished = all.filter(c => { const p = courseProgress(c); return p.total > 0 && p.done >= p.total; });
  const focus = (active && courseProgress(active).pct < 100) ? active : (started[0] || (active && finished.includes(active) ? active : null));
  if (!focus) return null;
  const p = courseProgress(focus);
  return { course: focus, p, idx: nextLessonSync(focus), finished: p.total > 0 && p.done >= p.total };
}
function courseCard(c) {
  const p = courseProgress(c);
  const total = p.total || c.lessons?.length || 0;
  const complete = total > 0 && p.done >= total;
  const inProgress = p.done > 0 && !complete;
  const badge = complete ? '<span class="pill emerald">Dokončené</span>'
    : inProgress ? '<span class="pill gold">Rozpracované</span>'
    : c.isNew ? '<span class="pill new">NOVÝ KURZ</span>' : '<span class="pill">Pripravené</span>';
  return `<article class="course-card">
    ${courseThumb(c)}
    <div class="card-body">
      <div class="course-badges">${badge}<span class="course-level">${esc(courseLevel(c))}</span></div>
      <h3>${esc(c.title)}</h3>
      <p class="sub">${esc(c.category)} · ${c.duration_minutes || 0} min · ${total || '…'} lekcií</p>
      <p class="desc">${esc(c.description)}</p>
      <div class="card-foot">
        <span>${p.total ? `${p.done}/${p.total} lekcií · ${p.pct}%` : 'Obsah kurzu'}</span>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="play-mini" data-act="open-course" data-id="${c.id}">${complete ? 'Zopakovať' : inProgress ? 'Pokračovať' : 'Začať'} ${icon('chevronRight', 13)}</button>
        </div>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${p.pct}%"></div></div>
    </div>
  </article>`;
}
function renderCourses() {
  const q = state.query.trim().toLowerCase();
  const all = allCourses();
  const stats = courseStats();
  const focus = activeLearningCourse();
  const cats = ['Všetky', ...CATEGORY_ORDER.filter(c => all.some(x => x.category === c)), ...new Set(all.map(x => x.category))];
  const uniqCats = [...new Set(cats)];
  const levels = ['Všetky', ...new Set(all.map(courseLevel))];
  const statuses = ['Všetky', 'Rozpracované', 'Dokončené', 'Nové'];
  let list = all.filter(c => {
    if (state.courseCat !== 'Všetky' && c.category !== state.courseCat) return false;
    if (state.courseLevel !== 'Všetky' && courseLevel(c) !== state.courseLevel) return false;
    const p = courseProgress(c), total = p.total || 0;
    if (state.courseStatus === 'Rozpracované' && !(p.done > 0 && p.done < total)) return false;
    if (state.courseStatus === 'Dokončené' && !(total > 0 && p.done >= total)) return false;
    if (state.courseStatus === 'Nové' && !c.isNew) return false;
    return !q || (c.title + ' ' + c.description + ' ' + c.category + ' ' + courseLevel(c)).toLowerCase().includes(q);
  });
  if (state.courseSort === 'nazov') list = list.sort((a, b) => a.title.localeCompare(b.title, 'sk'));
  else if (state.courseSort === 'postup') list = list.sort((a, b) => courseProgress(b).pct - courseProgress(a).pct);
  else list = list.sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) || (a.sort_order ?? 999) - (b.sort_order ?? 999));

  return `<div class="page-head">
    <div><div class="eyebrow">SAMOSTATNÁ SEKCIA · VZDELÁVACÍ PLÁN</div><h1>Kurzy a vzdelávacie programy</h1><p>Štruktúrované kurzy vzťahovej psychológie, komunikácie a osobného rastu. Postupujte lekciu po lekcii, robte si poznámky a sťahujte lekcie ako PDF. Audio knihy sú dostupné v samostatnej sekcii Knižnica.</p></div>
    <span class="pill gold">${stats.courses} kurzov · ${stats.totalLessons} lekcií</span>
  </div>

  ${focus ? `<div class="continue-banner">
    <div class="continue-copy">
      <div class="eyebrow">POKRAČOVAŤ V UČENÍ${focus.p.pct === 100 ? ' · DOKONČENÉ' : ''}</div>
      <h2>${esc(focus.course.title)}</h2>
      <p>${focus.p.done} z ${focus.p.total || '…'} lekcií · ${focus.p.pct}% dokončené${focus.finished ? ' · Všetko máš dokončené' : ''}</p>
      <div class="progress-track"><div class="progress-fill" style="width:${focus.p.pct}%"></div></div>
    </div>
    <div class="continue-actions">
      <button class="btn btn-gold" data-act="open-lesson" data-id="${focus.course.id}" data-i="${focus.idx}">${icon('play', 15)} ${focus.finished ? 'Zopakovať kurz' : 'Ísť na ďalšiu lekciu'}</button>
      <button class="btn btn-sm" data-act="open-course" data-id="${focus.course.id}">Obsah kurzu</button>
    </div>
  </div>` : ''}

  <section class="section-block">
    <div class="section-head"><h2>Váš aktuálny plán</h2><small>${state.activePlan ? 'Aktivovaný' : 'Voliteľný'}</small></div>
    ${state.activePlan && all.find(c => c.id === state.activePlan)
      ? (() => { const c = all.find(x => x.id === state.activePlan), p = courseProgress(c); return `<div class="plan-card">
          <div><div class="eyebrow">${esc(c.category)} · AKTÍVNY PLÁN</div><h3>${esc(c.title)}</h3>
            <div class="progress-track"><div class="progress-fill" style="width:${p.pct}%"></div></div>
            <small style="color:var(--soft)">${p.done} / ${p.total || '…'} lekcií · ${p.pct} %</small></div>
          <div class="action-row"><button class="btn btn-gold" data-act="open-lesson" data-id="${c.id}" data-i="${nextLessonSync(c)}">Pokračovať v učení</button><button class="btn btn-sm" data-act="set-plan" data-id="${c.id}">Zrušiť plán</button></div>
        </div>`; })()
      : `<div class="plan-card plan-empty"><div><h3>Aktivujte si študijný plán</h3><p>Vyberte si kurz, ktorý chcete mať stále po ruke, a pokračujte v ňom kedykoľvek z úvodnej stránky aj z Môjho plánu.</p></div>${focus ? `<button class="btn btn-gold" data-act="set-plan" data-id="${focus.course.id}">${icon('sparkles', 15)} Aktivovať plán: ${esc(focus.course.title.slice(0, 38))}${focus.course.title.length > 38 ? '…' : ''}</button>` : ''}</div>`}
  </section>

  <div class="course-filters">
    <div class="chip-row">${uniqCats.map(c => `<button class="chip ${state.courseCat === c ? 'active' : ''}" data-act="course-cat" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="filter-row">
      <div class="filter-group"><span>Stav</span>${statuses.map(s => `<button class="chip sm ${state.courseStatus === s ? 'active' : ''}" data-act="course-status" data-val="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="filter-group"><span>Úroveň</span>${levels.map(s => `<button class="chip sm ${state.courseLevel === s ? 'active' : ''}" data-act="course-level" data-val="${esc(s)}">${esc(s)}</button>`).join('')}</div>
      <div class="filter-group"><span>Zoradiť</span><select class="sort-select" data-act="course-sort">${[['odporucane','Odporúčané'],['postup','Podľa postupu'],['nazov','Podľa názvu']].map(([v,l]) => `<option value="${v}" ${state.courseSort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>
  </div>

  <div class="section-head" style="margin-top:18px"><h2>Všetky kurzy</h2><small>${list.length} z ${all.length}</small></div>
  ${list.length ? `<div class="card-grid">${list.map(courseCard).join('')}</div>`
    : `<div class="empty-state">${icon('award', 30)}<h3>${state.courseStatus === 'Dokončené' ? 'Všetko máš dokončené' : 'Žiadny kurz nezodpovedá filtru'}</h3><p>${state.courseStatus === 'Dokončené' ? 'Vyber si niečo z Knižnice a pokračuj v učení.' : 'Zmeňte filtráciu alebo hľadaný výraz.'}</p><button class="btn btn-gold" style="margin-top:12px" data-act="reset-course-filters">Zobraziť všetky kurzy</button></div>`}`;
}
async function renderCourseDetail(c) {
  if (!c) { toast('Kurz sa nenašiel'); go('kurzy'); return; }
  const main = document.querySelector('.content');
  main.innerHTML = `<div class="empty-state"><span class="spinner"></span><p style="margin-top:10px">Načítavam obsah kurzu…</p></div>`;
  let lessons = [];
  try { lessons = await getLessons(c); } catch (e) { main.innerHTML = `<div class="empty-state"><h3>${esc(e.message)}</h3><button class="btn" data-act="nav" data-tab="kurzy">Späť na kurzy</button></div>`; return; }
  const p = courseProgress(c);
  const done = p.done;
  const next = nextLessonIndex(c, lessons);
  const complete = p.total > 0 && p.done >= p.total;
  const rows = lessons.map((l, i) => {
    const st = lessonState(c, i, lessons);
    const label = st === 'done' ? 'Dokončené' : st === 'current' ? (done > 0 ? 'Pokračovať' : 'Začať teraz') : st === 'locked' ? 'Zamknuté' : 'Pripravené';
    return `<button class="lesson-row ${st}" data-act="${st === 'locked' ? 'lesson-locked' : 'open-lesson'}" data-id="${c.id}" data-i="${i}">
      <span class="lesson-num">${st === 'done' ? icon('check', 15) : st === 'locked' ? icon('lock', 14) : i + 1}</span>
      <span class="lt"><strong>${esc(l.title)}</strong><small>${esc(l.summary || '')} · ${l.duration_minutes || 5} min</small></span>
      <span class="lesson-state">${label}</span>
      <span class="licon">${icon('chevronRight', 17)}</span>
    </button>`;
  }).join('');
  main.innerHTML = `<div class="back-row"><button class="btn btn-sm" data-act="nav" data-tab="kurzy">${icon('arrowLeft', 15)} Späť na kurzy</button></div>
  <div class="detail-hero">
    <div style="border-radius:16px;overflow:hidden;height:200px;background:#151230;position:relative">
      ${c.cover_image_url ? `<img src="${esc(c.cover_image_url)}" alt="" style="width:100%;height:100%;object-fit:cover">` : `<div class="book-cover tone-violet" style="height:100%;border:0;border-radius:0"><div class="bc-top">THE SECRET ACADEMY</div><div class="bc-title">${esc(c.title)}</div><div class="bc-author">${esc(c.category)}</div></div>`}
    </div>
    <div>
      <div class="eyebrow">${esc(c.category)} · ${esc(courseLevel(c))}</div>
      <h1>${esc(c.title)}</h1>
      <div class="meta-row"><span class="pill gold">${lessons.length} lekcií</span><span class="pill">${c.duration_minutes || 0} min</span>${c.isNew ? '<span class="pill new">NOVÝ KURZ</span>' : ''}${p.pct ? `<span class="pill emerald">${p.pct}% dokončené</span>` : ''}</div>
      <p>${esc(c.description)}</p>
      <div class="course-progress-box">
        <div class="progress-track"><div class="progress-fill" style="width:${p.pct}%"></div></div>
        <small>${complete ? 'Všetko máš dokončené' : `${p.done} z ${lessons.length} lekcií dokončených`} · ${p.pct} %</small>
      </div>
      <div class="action-row">
        <button class="btn btn-gold" data-act="open-lesson" data-id="${c.id}" data-i="${next}">${icon(complete ? 'award' : done > 0 ? 'play' : 'book', 16)} ${complete ? 'Zopakovať kurz' : done > 0 ? 'Ísť na ďalšiu lekciu' : 'Začať teraz'}</button>
        <button class="btn" data-act="set-plan" data-id="${c.id}">${icon('chart', 16)} ${state.activePlan === c.id ? 'Aktívny plán' : 'Aktivovať plán'}</button>
      </div>
    </div>
  </div>
  ${complete ? `<div class="completion-card">${icon('award', 26)}<div><strong>Všetko máš dokončené</strong><p>Vyber si niečo z Knižnice a pokračuj v učení.</p></div><button class="btn btn-gold btn-sm" data-act="nav" data-tab="kniznica">Otvoriť knižnicu</button></div>` : ''}
  <div class="info-grid">
    <div class="info-card"><h3>${icon('sparkles', 15)} Čo sa naučíte</h3>${(c.learning_outcomes || []).length ? `<ul>${c.learning_outcomes.map(o => `<li>${esc(o)}</li>`).join('')}</ul>` : '<p style="color:var(--muted);font-size:13px">Praktické lekcie, cvičenia a reflexia pre každodenný život.</p>'}</div>
    <div class="info-card"><h3>${icon('clipboard', 15)} Ako kurz funguje</h3><ul><li>Otvoríte lekciu, preštudujete ju a označíte ako dokončenú.</li><li>Priebežne si píšete vlastné poznámky ku každej lekcii.</li><li>Lekciu si môžete stiahnuť ako PDF pre ďalšie štúdium.</li><li>Aktiváciou plánu máte kurz stále po ruke v sekcii Môj plán.</li></ul></div>
  </div>
  <section class="section-block">
    <div class="section-head"><h2>Obsah kurzu</h2><div style="display:flex;align-items:center;gap:10px">
      <button class="btn btn-sm btn-ghost" data-act="toggle-sequential">${icon(state.sequential ? 'lock' : 'check', 14)} ${state.sequential ? 'Postupné odomykanie: ZAP' : 'Voľný prístup ku lekciám'}</button>
      <small>${lessons.length} lekcií</small>
    </div></div>
    <div class="lesson-list">${rows}</div>
  </section>`;
}
async function renderLesson(c, i) {
  if (!c) { go('kurzy'); return; }
  const main = document.querySelector('.content');
  main.innerHTML = `<div class="empty-state"><span class="spinner"></span><p style="margin-top:10px">Načítavam lekciu…</p></div>`;
  let lessons = [];
  try { lessons = await getLessons(c); } catch { main.innerHTML = `<div class="empty-state"><h3>Lekciu sa nepodarilo načítať</h3></div>`; return; }
  const idx = Math.max(0, Math.min(i, lessons.length - 1));
  const l = lessons[idx];
  const key = lessonKey(c.id, idx);
  const p = courseProgress(c);
  state.lastLesson[c.id] = idx; save();
  main.innerHTML = `<div class="reader-shell">
    <div class="reader-top">
      <button class="btn btn-sm" data-act="open-course" data-id="${c.id}">${icon('arrowLeft', 15)} Späť na obsah kurzu</button>
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        <button class="btn btn-sm" data-act="export-lesson-pdf" data-id="${c.id}" data-i="${idx}">${icon('download', 15)} Stiahnuť PDF</button>
        <button class="btn btn-sm btn-gold" data-act="complete-lesson" data-id="${c.id}" data-i="${idx}">${icon('check', 15)} ${isDone(c.id, idx) ? 'Dokončené' : 'Dokončiť lekciu'}</button>
      </div>
    </div>
    <div class="course-progress-box" style="margin-bottom:16px">
      <div class="progress-track"><div class="progress-fill" style="width:${p.pct}%"></div></div>
      <small>${esc(c.title)} · Lekcia ${idx + 1} z ${lessons.length} · ${p.pct} % kurzu</small>
    </div>
    <article class="reader-paper">
      <div class="eyebrow">LEKCIA ${idx + 1} Z ${lessons.length} · ${esc(c.category || c.level || 'THE SECRET ACADEMY')}</div>
      <h1>${esc(l.title)}</h1>
      ${l.summary ? `<p style="color:var(--muted);font-style:italic;margin-top:0">${esc(l.summary)}</p>` : ''}
      <div style="height:1px;background:var(--line);margin:18px 0"></div>
      ${md(l.content_markdown)}
    </article>
    <div class="notes-box">
      <label for="lessonNotes">${icon('fileText', 15)} Moje poznámky k lekcii <small id="notesSaved">${state.notes[key] ? 'Uložené v tomto prehliadači' : 'Píšte si vlastné poznámky, ukladajú sa automaticky'}</small></label>
      <textarea id="lessonNotes" data-act="lesson-note" data-id="${c.id}" data-i="${idx}" placeholder="Čo si z tejto lekcie odnášam do praxe?">${esc(state.notes[key] || '')}</textarea>
    </div>
    <div class="reader-bottom">
      ${idx > 0 ? `<button class="btn" data-act="open-lesson" data-id="${c.id}" data-i="${idx - 1}">${icon('chevronLeft', 15)} Predchádzajúca lekcia</button>` : '<span></span>'}
      ${idx < lessons.length - 1 ? `<button class="btn btn-gold" data-act="next-lesson" data-id="${c.id}" data-i="${idx + 1}">NASLEDUJÚCA LEKCIA ${icon('chevronRight', 15)}</button>` : `<button class="btn btn-gold" data-act="complete-lesson" data-id="${c.id}" data-i="${idx}">Dokončiť kurz ${icon('award', 15)}</button>`}
    </div>
  </div>`;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function exportLessonPdf(courseId, idx) {
  const c = allCourses().find(x => x.id === courseId);
  if (!c) return;
  const lessons = await getLessons(c);
  const l = lessons[idx];
  if (!l) return;
  toast('Pripravujem PDF…');
  try {
    const { jsPDF } = await import('./vendor/jspdf.esm.js');
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, margin = 18, maxW = W - margin * 2;
    const plain = String(l.content_markdown || '').replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/[#>*`|]/g, '');
    const wrapText = (text, font, size, widthMm) => {
      const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
      ctx.font = `${font} ${size}px "Segoe UI", Arial, sans-serif`;
      const maxPx = widthMm * 3.78;
      const out = [];
      for (const para of String(text).split('\n')) {
        if (!para.trim()) { out.push(''); continue; }
        let line = '';
        for (const word of para.split(/\s+/)) {
          const test = line ? line + ' ' + word : word;
          if (ctx.measureText(test).width > maxPx && line) { out.push(line); line = word; }
          else line = test;
        }
        if (line) out.push(line);
      }
      return out;
    };
    doc.setFillColor(20, 18, 44); doc.rect(0, 0, W, 38, 'F');
    doc.setTextColor(226, 193, 120); doc.setFontSize(11);
    doc.text('THE SECRET ACADEMY', margin, 16);
    doc.setTextColor(255, 255, 255); doc.setFontSize(16);
    doc.text(String(l.title).slice(0, 66), margin, 27);
    let y = 50;
    const metaLines = wrapText(`${c.title} · Lekcia ${idx + 1} z ${lessons.length}${l.summary ? ' — ' + l.summary : ''}`, 'normal', 13, maxW);
    doc.setFontSize(11); doc.setTextColor(90, 90, 110);
    for (const line of metaLines) { if (y > H - margin) { doc.addPage(); y = margin; } doc.text(line, margin, y); y += 6; }
    y += 4;
    const bodyLines = wrapText(plain, 'normal', 13, maxW);
    const lineH = 7.2;
    for (const line of bodyLines) {
      if (y + lineH > H - margin) { doc.addPage(); y = margin; }
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(maxW * 3.78); cv.height = 52;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#222233'; ctx.font = '13px "Segoe UI", Arial, sans-serif';
      ctx.fillText(line, 2, 36);
      doc.addImage(cv.toDataURL('image/jpeg', .9), 'JPEG', margin, y - 5, maxW, lineH);
      y += lineH;
    }
    if (state.notes[lessonKey(c.id, idx)]) {
      if (y + 20 > H - margin) { doc.addPage(); y = margin; }
      y += 8;
      doc.setTextColor(150, 110, 30); doc.setFontSize(11); doc.text('Moje poznámky', margin, y); y += 6;
      doc.setTextColor(40, 40, 55);
      for (const line of wrapText(state.notes[lessonKey(c.id, idx)], 'normal', 12, maxW)) {
        if (y > H - margin) { doc.addPage(); y = margin; }
        doc.text(line, margin, y); y += 5.5;
      }
    }
    doc.save(`TSA-${c.slug || c.id}-lekcia-${idx + 1}.pdf`);
    toast('PDF bolo stiahnuté');
  } catch (err) {
    console.warn('PDF export zlyhalo:', err);
    toast('PDF sa nepodarilo pripraviť, skúste znova');
  }
}
function showFeedbackModal(courseId, idx) {
  document.querySelector('.feedback-modal')?.remove();
  const opts = ['Nezaujímavé', 'Nie je pre mňa relevantné', 'Príliš dlhé', 'Len si prezerám kurz', 'To je v poriadku, spravím to neskôr'];
  const el = document.createElement('div');
  el.className = 'feedback-modal';
  el.innerHTML = `<div class="feedback-card"><div class="eyebrow">SPÄTNÁ VÄZBA</div><h3>Bola táto lekcia prínosná?</h3><p>Vaša odpoveď pomôže zlepšiť obsah akadémie.</p><div class="feedback-opts">${opts.map(o => `<button class="btn btn-sm" data-act="lesson-feedback" data-val="${esc(o)}" data-id="${courseId}" data-i="${idx}">${esc(o)}</button>`).join('')}</div></div>`;
  document.body.appendChild(el);
}


/* ================= SEKCIA: MÔJ PLÁN ================= */
function renderPlan() {
  const all = allCourses();
  const done = Object.values(state.completed).filter(Boolean).length;
  const active = all.find(c => c.id === state.activePlan);
  const started = all.filter(c => courseProgress(c).done > 0);
  const bookmarks = BOOKS.filter(b => state.bookmarks[b.id]);
  const noteKeys = Object.keys(state.notes || {}).filter(k => state.notes[k]?.trim());
  return `<div class="page-head">
    <div><div class="eyebrow">SAMOSTATNÁ SEKCIA</div><h1>Môj plán</h1><p>Váš postup v kurzoch, uložené knihy a nastavenia sa ukladajú lokálne v tomto prehliadači.</p></div>
    <span class="pill gold">${done} dokončených lekcií</span>
  </div>
  ${active ? `<section class="section-block"><div class="section-head"><h2>Aktuálny plán</h2></div>
    <div class="info-card" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between">
      <div style="flex:1;min-width:220px"><div class="eyebrow">${esc(active.category)}</div><h3 style="font-size:18px;margin:6px 0">${esc(active.title)}</h3>
        <div class="progress-track"><div class="progress-fill" style="width:${courseProgress(active).pct}%"></div></div>
        <small style="color:var(--soft)">${courseProgress(active).done} / ${courseProgress(active).total || '…'} lekcií · ${courseProgress(active).pct} %</small>
      </div>
      <div class="action-row"><button class="btn btn-gold" data-act="open-course" data-id="${active.id}">Pokračovať</button></div>
    </div>
  </section>` : ''}
  <section class="section-block"><div class="section-head"><h2>Rozpracované kurzy</h2><small>${started.length}</small></div>
    ${started.length ? `<div class="card-grid">${started.map(courseCard).join('')}</div>` : `<div class="empty-state">${icon('courses', 28)}<h3>Zatiaľ žiadny rozpracovaný kurz</h3><p>Vyberte si prvý kurz v sekcii Kurzy.</p><button class="btn btn-gold" style="margin-top:12px" data-act="nav" data-tab="kurzy">Prejsť na kurzy</button></div>`}
  </section>
  <section class="section-block"><div class="section-head"><h2>Uložené knihy</h2><small>${bookmarks.length}</small></div>
    ${bookmarks.length ? `<div class="card-grid">${bookmarks.map(bookCard).join('')}</div>` : `<div class="empty-state">${icon('book', 28)}<h3>Žiadne uložené knihy</h3><p>Kliknutím na hviezdičku v knižnici si knihu uložíte sem.</p></div>`}
  </section>
  <section class="section-block"><div class="section-head"><h2>Moje poznámky k lekciám</h2><small>${noteKeys.length}</small></div>
    <div class="info-card">
      ${noteKeys.length ? `<div style="display:grid;gap:10px">${noteKeys.slice(0, 6).map(k => { const [cid, i] = k.split('::'); const c = all.find(x => x.id === cid); return `<div style="border-top:1px solid var(--line);padding-top:9px"><strong style="font-size:12.5px;color:var(--gold)">${esc(c?.title || cid)} · lekcia ${Number(i) + 1}</strong><p style="font-size:12.5px;color:var(--muted);margin:4px 0 0;white-space:pre-wrap">${esc(state.notes[k]).slice(0, 400)}</p></div>`; }).join('')}</div>` : '<p style="font-size:12.5px;color:var(--muted);margin:0">Poznámky si môžete písať priamo pri každej lekcii.</p>'}
    </div>
  </section>
  <section class="section-block"><div class="section-head"><h2>Správa údajov</h2></div>
    <div class="info-card" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
      <div><p style="margin:0;color:var(--muted);font-size:13px">Postup, záložky a údaje Inštitútu sú uložené iba v tomto prehliadači. Môžete si ich exportovať alebo vymazať.</p></div>
      <div class="action-row"><button class="btn btn-sm" data-act="export-all">${icon('download', 15)} Exportovať údaje</button><button class="btn btn-sm" data-act="reset-all">${icon('trash', 15)} Vymazať miestny postup</button></div>
    </div>
  </section>`;
}

/* ================= SEKCIA: INŠTITÚT (opravené zobrazenie) ================= */
function currentCase() {
  return state.inst.cases.find(c => c.id === state.inst.selectedCase) || state.inst.cases[0] || null;
}
function currentSession() {
  const c = currentCase();
  if (!c) return null;
  return (state.inst.sessions[c.id] || []).find(s => s.active) || null;
}
function renderInstitute() {
  const inst = state.inst;
  const c = currentCase();
  const goals = c ? (inst.goals[c.id] || []) : [];
  const session = currentSession();
  const msgs = session?.messages || [];
  const query = state.query.trim().toLowerCase();
  const specs = SPECIALISTS.filter(s => !query || (s.name + ' ' + s.focus + ' ' + s.group).toLowerCase().includes(query));
  return `
  <div class="inst-banner">
    <img class="brand-logo" src="${LOGO}" alt="Emblém Inštitútu">
    <div style="min-width:0;flex:1">
      <div class="eyebrow" style="color:var(--violet)">ODBORNÉ PRACOVISKO · AI PODPORA</div>
      <h1>Inštitút psychológie a duševného zdravia</h1>
      <p>Súkromný priestor pre podporné AI konzultácie, odborné perspektívy, osobné ciele a krízové usmernenie.</p>
    </div>
    <div class="inst-status"><span class="status-dot" data-online-only>Dostupné 24/7</span><span class="pill gold" data-offline-only>Offline režim</span><span class="pill violet">${SPECIALISTS.length} špecialistov</span></div>
  </div>

  <div class="safety-banner">${icon('alert', 20)}
    <div><strong>Transparentnosť a limity služby:</strong> Ide o AI podporný systém, nie o skutočnú ambulanciu ani náhradu psychoterapie alebo psychiatrickej starostlivosti. AI neposkytuje diagnózy ani predpisy. Detské témy sú určené dospelému rodičovi alebo zákonnému zástupcovi. Pri bezprostrednom ohrození volajte <strong>112</strong> alebo <strong>155</strong>.</div>
  </div>

  ${!inst.consent ? `<div class="consent-card">
    <div class="eyebrow">PRED PRVOU KONZULTÁCIOU</div>
    <h2 style="margin:6px 0;font-size:19px">Súkromie a informovaný súhlas</h2>
    <p style="font-size:12.5px;color:var(--muted);margin:0">Konzultácie môžu obsahovať citlivé osobné informácie. Prípady, ciele a históriu ukladáme iba v tomto prehliadači (localStorage). Správy, ktoré odošlete do AI konzultácie, sa odosielajú AI službe Perchance na vygenerovanie odpovede.</p>
    <label><input type="checkbox" id="consentCheck"> Súhlasím so spracovaním mojich správ pomocou AI služby Perchance na účely podpornej konzultácie a rozumiem limitom služby.</label>
    <div class="action-row" style="margin-top:14px"><button class="btn btn-primary" data-act="accept-consent">Pokračovať do Inštitútu</button></div>
  </div>` : ''}

  <div class="inst-layout">
    <aside>
      <div class="inst-panel" style="margin-bottom:14px">
        <h2>Moje prípady <span class="pill">${inst.cases.length}</span></h2>
        ${inst.cases.map(x => `<button class="case-btn ${c?.id === x.id ? 'active' : ''}" data-act="select-case" data-id="${x.id}">
          <strong>${esc(x.title)}</strong><small>${esc(x.focus)}</small>
        </button>`).join('')}
        <form id="newCaseForm" style="display:flex;flex-direction:column;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
          <input class="field" name="title" maxlength="120" placeholder="Názov prípadu" required>
          <select class="field" name="focus">${FOCUS_AREAS.map(a => `<option>${esc(a)}</option>`).join('')}</select>
          <button class="btn btn-primary btn-sm" type="submit">${icon('plus', 14)} Vytvoriť prípad</button>
        </form>
      </div>
      ${c ? `<div class="inst-panel" style="margin-bottom:14px">
        <h2>Moje ciele <span class="pill">${goals.filter(g => g.done).length}/${goals.length}</span></h2>
        <form id="newGoalForm" style="display:flex;gap:6px">
          <input class="field" name="title" maxlength="180" placeholder="Malý dosiahnuteľný cieľ" required>
          <button class="btn btn-primary btn-sm" type="submit" title="Pridať cieľ">${icon('plus', 14)}</button>
        </form>
        <div style="margin-top:8px">${goals.map(g => `<div class="goal-row ${g.done ? 'done' : ''}">
          <button data-act="toggle-goal" data-id="${g.id}" title="Označiť ako splnené">${icon('check', 14)}</button><span>${esc(g.title)}</span>
          <button data-act="del-goal" data-id="${g.id}" title="Odstrániť">${icon('x', 13)}</button>
        </div>`).join('') || '<p class="privacy-note">Zatiaľ žiadne ciele.</p>'}</div>
      </div>
      <div class="inst-panel">
        <h2>Správa údajov</h2>
        <div class="inst-data-actions">
          <button class="btn btn-sm" data-act="export-inst">${icon('download', 14)} Exportovať</button>
          <button class="btn btn-sm" data-act="clear-inst">${icon('trash', 14)} Vymazať údaje</button>
        </div>
        <p class="privacy-note" style="margin-top:10px">Všetky záznamy Inštitútu sú len v tomto prehliadači.</p>
      </div>` : ''}
    </aside>

    <div style="min-width:0">
      <div class="inst-panel" style="margin-bottom:16px">
        <h2>Odborný tím špecialistov <small style="color:var(--soft);font-weight:500;text-transform:none;letter-spacing:0">Vyberte perspektívu pre konzultáciu</small></h2>
        <div class="specialist-grid">${specs.map(s => `<button class="spec-card ${inst.selectedSpecialists.includes(s.id) ? 'selected' : ''}" data-act="toggle-spec" data-id="${s.id}">
          <div class="spec-head"><span class="spec-avatar">${icon(s.icon, 17)}</span><div><strong>${esc(s.name)}</strong><small>${esc(s.group)}</small></div></div>
          <p>${esc(s.focus)}</p>
        </button>`).join('')}</div>
      </div>

      ${c ? `<div class="offline-disabled-note" data-offline-only>${icon('wifiOff', 18)}<div><strong>AI konzultácia je v offline režime nedostupná.</strong> Prípady, ciele a doterajšiu históriu konzultácií môžete ďalej prehliadať a upravovať. Po pripojení na internet ju znova otvoríte.</div></div>
        <div class="chat-box" data-online-only>
        <div class="chat-head">
          <div><div class="eyebrow">KONZULTÁCIA</div><strong>${esc(c.title)}</strong></div>
          <div style="display:flex;gap:8px;align-items:center">
            ${session ? `<span class="pill emerald">Aktívna</span><button class="btn btn-sm" data-act="end-session">Ukončiť</button>` : `<button class="btn btn-primary btn-sm" data-act="start-session">${icon('plus', 14)} Nová konzultácia</button>`}
          </div>
        </div>
        <div class="chat-messages" id="chatMessages">
          ${msgs.length === 0 ? `<div style="text-align:center;padding:28px 12px;color:var(--muted)">
            ${icon('sparkles', 32)}<p style="margin:10px 0 4px;color:var(--text);font-weight:700">Čo by ste dnes chceli prebrať?</p>
            <p style="margin:0;font-size:12px">Môžete začať vlastnými slovami. Vyberte hore jedného alebo viacerých špecialistov.</p>
          </div>` : msgs.map(m => `<div class="msg ${m.role}">
            <span class="who">${m.role === 'user' ? 'Vy' : esc(m.who || 'AI špecialista')}</span><p>${esc(m.content)}</p>
          </div>`).join('')}
          ${inst.typing ? `<div class="msg ai"><span class="who">Odborný tím</span><p><span class="spinner"></span> Pripravuje odpoveď…</p></div>` : ''}
          ${msgs.some(m => /samovražd|zabiť sa|ukončiť život|ublížiť si|nechcem žiť|bolestivejšie/i.test(m.content)) ? `<div class="safety-banner" style="margin:0">${icon('alert', 18)}<div>Ak máte myšlienky na ublíženie sebe alebo ste v bezprostrednom ohrození, kontaktujte prosím okamžite ľudskú pomoc: <strong>112</strong> (tiesňové volanie) alebo <strong>155</strong> (krízová linka).</div></div>` : ''}
        </div>
        ${session ? `<form id="chatForm" class="chat-form">
          <textarea class="field" name="message" maxlength="4000" rows="2" placeholder="Napíš, čo prežívaš alebo čo potrebuješ pochopiť…" required></textarea>
          <div class="chat-foot">
            <span class="privacy-note">Správy sa odosielajú AI službe Perchance na vygenerovanie odpovede. Záznamy ukladáme len v tomto prehliadači.</span>
            <button class="btn btn-primary btn-sm" type="submit">${icon('send', 14)} Odoslať</button>
          </div>
        </form>` : `<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">Pre začatie konzultácie kliknite na „Nová konzultácia“.</div>`}
      </div>` : `<div class="empty-state" style="margin-top:16px">${icon('heart', 32)}<h3>Začnite vytvorením svojho prípadu</h3><p>Prípady pomáhajú oddeliť jednotlivé životné témy a udržať konzultácie prehľadné.</p></div>`}

      <div class="crisis-strip">${icon('lifebuoy', 16)} <strong>Okamžitá pomoc:</strong> Tiesňové volanie <a href="tel:112">112</a> · Krízová linka <a href="tel:155">155</a> · Linka detskej pomoci <a href="tel:116111">116 111</a></div>
    </div>
  </div>`;
}
function bindInstitute() {
  document.getElementById('newCaseForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const id = 'case_' + Date.now();
    state.inst.cases.push({ id, title: String(f.get('title')).trim(), focus: String(f.get('focus')), created: new Date().toISOString() });
    state.inst.goals[id] = [];
    state.inst.sessions[id] = [];
    state.inst.selectedCase = id;
    save(); render(); toast('Prípad bol vytvorený');
  });
  document.getElementById('newGoalForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const c = currentCase(); if (!c) return;
    const f = new FormData(e.target);
    state.inst.goals[c.id].push({ id: 'g_' + Date.now(), title: String(f.get('title')).trim(), done: false });
    save(); render();
  });
  document.getElementById('chatForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!onlineAvailable()) { toast('AI konzultácia vyžaduje internet.'); return; }
    const f = new FormData(e.target);
    const text = String(f.get('message') || '').trim();
    const c = currentCase(), s = currentSession();
    if (!text || !c || !s) return;
    s.messages.push({ role: 'user', content: text, time: Date.now() });
    state.inst.typing = true; save(); render();
    const box = document.getElementById('chatMessages'); if (box) box.scrollTop = box.scrollHeight;
    const reply = await askInstituteAI(c, s);
    state.inst.typing = false;
    s.messages.push({ role: 'ai', who: specialistLabel(), content: reply, time: Date.now() });
    save(); render();
    const box2 = document.getElementById('chatMessages'); if (box2) box2.scrollTop = box2.scrollHeight;
  });
}
function specialistLabel() {
  const sel = SPECIALISTS.filter(s => state.inst.selectedSpecialists.includes(s.id));
  return sel.length ? sel.map(s => s.name).join(' · ') : 'Odborný tím Inštitútu';
}
const INST_SYSTEM = `Si podporný AI asistent Inštitútu psychológie a duševného zdravia v slovenskej vzdelávacej aplikácii THE SECRET ACADEMY. Odpovedáš vždy v dôkladnej, prirodzenej slovenčine, empaticicky, pokojne a bez hodnotenia.
DÔLEŽITÉ LIMITY: Nie si skutočný psychológ, psychoterapeut ani psychiater. Neposkytuješ klinické diagnózy, liečbu ani predpisy liekov. Nezastupuješ odbornú ani krízovú pomoc. Ak používateľ opisuje bezprostredné riziko ublíženia sebe alebo iným, alebo silnú krízu, jasne ho nasmeruj na okamžitú ľudskú pomoc (112, 155, dôveryhodná osoba, odborník) a neposkytuj len technickú odpoveď.
ŠTÝL: Krátke, zrozumiteľné odseky (zvyčajne 2–4), jedna alebo dve jemné otázky na doplnenie, prípadne jeden konkrétny malý krok na zamyslenie. Nepoužívajte príliš dlhé zoznamy ani odborný žargón bez vysvetlenia. Rešpektujte hranice a autonómiu používateľa.`;
async function askInstituteAI(caseObj, session) {
  if (!onlineAvailable()) return 'AI konzultácia vyžaduje internet. V offline režime môžete ďalej spravovať prípady, ciele a históriu konzultácií.';
  const crisis = /samovražd|zabiť sa|ukončiť život|ublížiť si|nechcem žiť/i.test(session.messages.at(-1)?.content || '');
  const sel = SPECIALISTS.filter(s => state.inst.selectedSpecialists.includes(s.id));
  const goals = (state.inst.goals[caseObj.id] || []).map(g => `${g.done ? '[splnené] ' : ''}${g.title}`).join('; ');
  const history = session.messages.slice(-10).map(m => `${m.role === 'user' ? 'Používateľ' : 'Asistent'}: ${m.content}`).join('\n');
  const prefix = INST_SYSTEM +
    `\n\nKONTEXT PRÍPADU: ${caseObj.title} (oblasť: ${caseObj.focus}).` +
    `\nCIELE: ${goals || 'žiadne zatiaľ'}.` +
    `\nVYBRANÉ PERSPEKTÍVY: ${sel.map(s => `${s.name} – ${s.focus}`).join(' | ') || 'všeobecná podpora'}.` +
    (crisis ? '\n\nPOZOR: Posledná správa naznačuje možné bezprostredné riziko. Najprv dôrazne odporúčaj okamžitú ľudskú pomoc (112/155) a nezačínaj teoretickú analýzu.' : '') +
    '\n\nROZHOVOR:\n';
  try {
    if (!root.generateText) return 'AI konzultácia nie je momentálne dostupná. Skúste to neskôr alebo vyhľadajte odbornú pomoc.';
    const out = await root.generateText({ instruction: prefix + history + '\nAsistent:' });
    return String(out || '').trim() || 'Nepodarilo sa vytvoriť odpoveď. Skúste znova.';
  } catch {
    return 'Spojenie s AI službou zatiaľ neodpovedalo. Skúste to znova o chvíľu; v naliehavom prípade volajte 112 alebo 155.';
  }
}

/* ================= AUDIO KNIHA (ľudský neurálny hlas, bez androidového TTS) ================= */
const audio = {
  open: false, playing: false, loading: false,
  title: '', subtitle: '', source: null,
  queue: [], index: 0, rate: 1, sleepAt: 0,
  cache: new Map(), currentAudio: null, seq: 0
};
const TTS_ENDPOINT = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=sk&q=';

function cleanForSpeech(text) {
  return String(text || '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/\|/g, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*>\s*/gm, '')
    .replace(/\*\*|__|\*|_|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function splitChunks(text, maxLen = 165) {
  const clean = cleanForSpeech(text);
  if (!clean) return [];
  const sentences = clean.match(/[^.!?;]+[.!?;]+|[^.!?;]+$/g) || [clean];
  const out = [];
  let buf = '';
  for (const s of sentences) {
    const piece = s.trim();
    if (!piece) continue;
    if ((buf + ' ' + piece).trim().length <= maxLen) buf = (buf + ' ' + piece).trim();
    else { if (buf) out.push(buf); buf = piece.length > maxLen ? piece.slice(0, maxLen) : piece; }
  }
  if (buf) out.push(buf);
  return out;
}
function buildAudiobookQueue(chapters) {
  const q = [];
  for (const ch of chapters) {
    for (const text of splitChunks(ch.text)) q.push({ text, chapter: ch.label, chapterIndex: ch.index });
  }
  return q;
}
async function fetchNeuralSpeech(text) {
  const key = text.slice(0, 180);
  if (audio.cache.has(key)) return audio.cache.get(key);
  const r = await root.superFetch(TTS_ENDPOINT + encodeURIComponent(key));
  if (!r.ok) throw new Error('TTS HTTP ' + r.status);
  const buf = await r.arrayBuffer();
  if (!buf || buf.byteLength < 400) throw new Error('Prázdny zvukový výstup');
  const url = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
  audio.cache.set(key, url);
  return url;
}
function stopAudio() {
  audio.seq++;
  audio.playing = false;
  if (audio.currentAudio) {
    try { audio.currentAudio.pause(); audio.currentAudio.onended = null; audio.currentAudio.src = ''; } catch {}
    audio.currentAudio = null;
  }
}
function startAudio({ title, subtitle, chapters, source }) {
  if (!onlineAvailable()) { toast('Audio kniha vyžaduje internet. Text si môžete čítať offline.'); return; }
  const queue = buildAudiobookQueue(chapters);
  if (!queue.length) { toast('Nie je čo prečítať.'); return; }
  stopAudio();
  audio.open = true;
  audio.title = title;
  audio.subtitle = subtitle;
  audio.source = source;
  audio.queue = queue;
  audio.index = 0;
  audio.sleepAt = 0;
  renderAudioDock();
  playCurrent();
}
async function playCurrent() {
  if (!audio.open) return;
  if (audio.index >= audio.queue.length) { stopAudio(); audio.playing = false; renderAudioDock(); return; }
  const chunk = audio.queue[audio.index];
  const seq = ++audio.seq;
  audio.loading = true;
  renderAudioDock();
  try {
    const url = await fetchNeuralSpeech(chunk.text);
    if (seq !== audio.seq) return;
    audio.loading = false;
    audio.playing = true;
    renderAudioDock();
    const el = new Audio(url);
    el.playbackRate = audio.rate;
    audio.currentAudio = el;
    el.onended = () => {
      if (seq !== audio.seq) return;
      audio.index++;
      saveAudioProgress();
      setTimeout(() => { if (seq === audio.seq) playCurrent(); }, 180);
    };
    el.onerror = () => {
      if (seq !== audio.seq) return;
      audio.playing = false; audio.loading = false; renderAudioDock();
      toast('Zvuk sa nepodarilo prehrať. Skúste znova.');
    };
    await el.play();
    const next = audio.queue[audio.index + 1];
    if (next && !audio.cache.has(next.text.slice(0, 180))) fetchNeuralSpeech(next.text).catch(() => {});
  } catch {
    if (seq !== audio.seq) return;
    audio.loading = false; audio.playing = false; renderAudioDock();
    toast('Ľudský hlas sa nepodarilo načítať. Skontrolujte pripojenie.');
  }
}
function saveAudioProgress() {
  if (!audio.source) return;
  try { localStorage.setItem('tsa_audio_' + audio.source.type + '_' + audio.source.id, String(audio.index)); } catch {}
}
function toggleAudio() {
  if (!audio.open) return;
  if (audio.playing) { stopAudio(); renderAudioDock(); }
  else { if (audio.index >= audio.queue.length) audio.index = 0; playCurrent(); }
}
function closeAudio() { stopAudio(); audio.open = false; renderAudioDock(); }
async function playBookAudio(bookId, startChapter = 0) {
  const b = BOOKS.find(x => x.id === bookId);
  if (!b) return;
  try {
    audio.loading = true; renderAudioDock();
    const chapters = await getBookChapters(b);
    const built = chapters.map((l, i) => ({
      label: `Kapitola ${l.lesson_order ?? i + 1} · ${l.title}`,
      index: i,
      text: `Kapitola ${l.lesson_order ?? i + 1}. ${l.title}. ${l.summary || ''}. ${l.content_markdown}`
    }));
    audio.loading = false;
    startAudio({ title: b.title, subtitle: b.isOriginalBook ? 'Originálna audio kniha · 61 kapitol' : 'Audio kniha · celý text', chapters: built, source: { type: 'book', id: b.id } });
    if (startChapter > 0) {
      const idx = built.findIndex(q => q.index === startChapter);
      if (idx >= 0) {
        const pos = audio.queue.findIndex(q => q.chapterIndex === startChapter);
        if (pos >= 0) { stopAudio(); audio.index = pos; saveAudioProgress(); playCurrent(); }
      }
    }
  } catch { audio.loading = false; renderAudioDock(); toast('Knihu sa nepodarilo načítať na počúvanie.'); }
}
function renderAudioDock() {
  const slot = document.getElementById('audioSlot');
  if (!slot) return;
  document.body.classList.toggle('has-audio', audio.open);
  if (!audio.open) { slot.innerHTML = ''; return; }
  const cur = audio.queue[audio.index] || {};
  const pct = audio.queue.length ? Math.round(audio.index / audio.queue.length * 100) : 0;
  slot.innerHTML = `<div class="audio-dock">
    <div class="audio-top">
      <div class="audio-emblem"><img src="${LOGO}" alt=""></div>
      <div class="audio-meta">
        <strong>${esc(audio.title)}</strong>
        <small>${audio.loading ? '<span class="spinner"></span> Pripravujem ľudský hlas…' : esc(cur.chapter || audio.subtitle)}</small>
      </div>
      <div class="audio-controls">
        <button class="icon-btn hide-sm" data-act="audio-skip" data-d="-1" title="O 15 s späť">${icon('back15', 17)}</button>
        <button class="icon-btn" data-act="audio-prev" title="Predchádzajúca kapitola">${icon('prev', 16)}</button>
        <button class="icon-btn audio-play" data-act="audio-toggle" title="${audio.playing ? 'Pozastaviť' : 'Prehrať'}">${icon(audio.playing ? 'pause' : 'play', 17)}</button>
        <button class="icon-btn" data-act="audio-next" title="Ďalšia kapitola">${icon('next', 16)}</button>
        <button class="icon-btn hide-sm" data-act="audio-skip" data-d="1" title="O 15 s dopredu">${icon('fwd15', 17)}</button>
        <button class="icon-btn" data-act="audio-close" title="Zavrieť prehrávač">${icon('x', 16)}</button>
      </div>
    </div>
    <div class="audio-progress">
      <span>${pct} %</span>
      <div class="audio-seek" data-act="audio-seek"><div class="audio-seek-fill" style="width:${pct}%"></div></div>
      <span>${audio.index + 1} / ${audio.queue.length || 1}</span>
    </div>
    <div class="audio-options">
      <span class="pill gold">${icon('sparkles', 12)} Ľudský neurálny hlas · žena (slovenčina)</span>
      <span>Rýchlosť:</span>
      ${[0.85, 1, 1.15, 1.3, 1.5].map(r => `<button class="chip ${audio.rate === r ? 'active' : ''}" data-act="audio-rate" data-r="${r}">${r}×</button>`).join('')}
      <span>Časovač:</span>
      ${[0, 15, 30, 60].map(m => `<button class="chip ${audio.sleepAt && Math.round((audio.sleepAt - Date.now()) / 60000) === m ? 'active' : ''}" data-act="audio-sleep" data-m="${m}">${m ? m + ' min' : 'Vypnutý'}</button>`).join('')}
      ${audio.sleepAt ? `<span class="pill emerald">Zastaví o ${Math.max(1, Math.ceil((audio.sleepAt - Date.now()) / 60000))} min</span>` : ''}
    </div>
    <div class="privacy-note" style="margin-top:6px">Text kapitol sa pri čítaní odosiela službe Google Translate TTS (cez proxy Perchance) na vygenerovanie ľudského hlasu; zvuk sa prehráva okamžite.</div>
  </div>`;
}
function jumpToChapter(delta) {
  const q = audio.queue;
  if (!q.length) return;
  const cur = q[audio.index]?.chapterIndex ?? 0;
  const chapters = [...new Set(q.map(x => x.chapterIndex))].sort((a, b) => a - b);
  const pos = chapters.indexOf(cur);
  const target = chapters[Math.max(0, Math.min(chapters.length - 1, pos + delta))];
  const idx = q.findIndex(x => x.chapterIndex === target);
  stopAudio();
  audio.index = Math.max(0, idx);
  playCurrent();
}
function skipAudio(delta) {
  stopAudio();
  audio.index = Math.max(0, Math.min(audio.queue.length - 1, audio.index + delta * 3));
  playCurrent();
}
setInterval(() => {
  if (audio.sleepAt && Date.now() >= audio.sleepAt) { audio.sleepAt = 0; closeAudio(); toast('Časovač spánku ukončil prehrávanie'); }
  else if (audio.open && audio.sleepAt) renderAudioDock();
}, 30000);

/* ================= EVENTY ================= */
document.addEventListener('click', async e => {
  const zt = e.target.closest('[data-zact]');
  if (zt) {
    if (zodiac.handleZodiacClick(zt.dataset.zact, zt, state, { save, render, toast })) return;
  }
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const a = t.dataset.act, id = t.dataset.id;
  if (a === 'offline-panel') { offline.setPanel(true); return; }
  if (a === 'offline-close') { offline.setPanel(false); return; }
  if (a === 'offline-dismiss') { offline.dismissPrompt(); return; }
  if (a === 'offline-download') {
    const ok = await offline.download();
    if (ok) toast('Akadémia je uložená na používanie bez internetu');
    else toast(offline.getState().progress.error || 'Stiahnutie sa nepodarilo');
    return;
  }
  if (a === 'offline-cancel') { offline.cancelDownload(); return; }
  if (a === 'offline-toggle' || a === 'offline-test') {
    const s = offline.getState();
    const ok = await offline.setManual(!s.manual);
    if (!ok) toast('Najprv pripojte internet a stiahnite obsah');
    else toast(s.manual ? 'Prepnuté späť na online režim' : 'Offline režim zapnutý');
    return;
  }
  if (a === 'offline-clear') {
    if (confirm('Odstrániť všetky stiahnuté offline dáta akadémie z tohto zariadenia?')) {
      await offline.clear();
      toast('Offline dáta boli odstránené');
    }
    return;
  }
  if (a === 'nav') { state.query = ''; go(t.dataset.tab); }
  else if (a === 'open-book') go(`kniznica/kniha/${id}`);
  else if (a === 'open-reader') tocOpen = false, go(`kniznica/kniha/${id}/citacka`);
  else if (a === 'reader-page') { saveReadPage(id, Number(t.dataset.p)); go(`kniznica/kniha/${id}/kapitola/${t.dataset.p}`); }
  else if (a === 'toggle-toc') { tocOpen = !tocOpen; render(); }
  else if (a === 'mark-book-chapter') { state.completed['book::' + id + '::' + t.dataset.i] = true; save(); render(); toast('Kapitola bola označená ako prečítaná'); }
  else if (a === 'open-course') go(`kurzy/kurz/${id}`);
  else if (a === 'open-lesson') { if (state.sequential) { const c = allCourses().find(x=>x.id===id); if (c) { const ls = await getLessons(c); if (lessonState(c, Number(t.dataset.i), ls) === 'locked') { toast('Lekcia je zamknutá — dokončite predchádzajúcu alebo vypnite postupné odomykanie'); return; } } } go(`kurzy/kurz/${id}/lekcia/${t.dataset.i}`); }
  else if (a === 'lesson-locked') toast('Lekcia je zamknutá — dokončite predchádzajúcu alebo vypnite postupné odomykanie');
  else if (a === 'next-lesson') {
    const c = allCourses().find(x => x.id === id);
    const lessons = await getLessons(c);
    const wasNew = !isDone(id, Number(t.dataset.i) - 1);
    markComplete(id, Number(t.dataset.i) - 1);
    if (wasNew) { confetti(); if (c && courseProgress(c).pct === 100) showFeedbackModal(id, Number(t.dataset.i) - 1); }
    else showFeedbackModal(id, Number(t.dataset.i) - 1);
    go(`kurzy/kurz/${id}/lekcia/${Number(t.dataset.i)}`);
  }
  else if (a === 'complete-lesson') {
    const c = allCourses().find(x => x.id === id);
    const wasNew = !isDone(id, Number(t.dataset.i));
    markComplete(id, Number(t.dataset.i));
    render();
    if (wasNew) { confetti(); showFeedbackModal(id, Number(t.dataset.i)); toast('Lekcia bola dokončená · pokračujte ďalej'); }
    else toast('Lekcia je už označená ako dokončená');
  }
  else if (a === 'export-lesson-pdf') { await exportLessonPdf(id, Number(t.dataset.i)); }
  else if (a === 'lesson-feedback') {
    state.feedback[lessonKey(id, Number(t.dataset.i))] = t.dataset.val;
    save(); document.querySelector('.feedback-modal')?.remove();
    toast('Ďakujeme za hodnotenie lekcie');
  }
  else if (a === 'course-status') { state.courseStatus = t.dataset.val; render(); }
  else if (a === 'course-level') { state.courseLevel = t.dataset.val; render(); }
  else if (a === 'reset-course-filters') { state.courseCat = 'Všetky'; state.courseStatus = 'Všetky'; state.courseLevel = 'Všetky'; state.query = ''; render(); }
  else if (a === 'toggle-sequential') { state.sequential = !state.sequential; save(); render(); toast(state.sequential ? 'Postupné odomykanie lekcií zapnuté' : 'Všetky lekcie sú voľne prístupné'); }
  else if (a === 'bookmark') { state.bookmarks[id] = !state.bookmarks[id]; save(); render(); toast(state.bookmarks[id] ? 'Kniha uložená do Môjho plánu' : 'Kniha odstránená z uložených'); }
  else if (a === 'set-plan') { state.activePlan = state.activePlan === id ? null : id; save(); render(); toast(state.activePlan ? 'Aktívny plán bol nastavený' : 'Aktívny plán bol zrušený'); }
  else if (a === 'book-cat') { state.bookCat = t.dataset.cat; render(); }
  else if (a === 'course-cat') { state.courseCat = t.dataset.cat; render(); }
  else if (a === 'audio-book') playBookAudio(id);
  else if (a === 'audio-book-chapter') playBookAudio(id, Number(t.dataset.i));
  else if (a === 'audio-toggle') toggleAudio();
  else if (a === 'audio-close') closeAudio();
  else if (a === 'audio-prev') jumpToChapter(-1);
  else if (a === 'audio-next') jumpToChapter(1);
  else if (a === 'audio-skip') skipAudio(Number(t.dataset.d));
  else if (a === 'audio-rate') { stopAudio(); audio.rate = Number(t.dataset.r); renderAudioDock(); playCurrent(); }
  else if (a === 'audio-sleep') { const m = Number(t.dataset.m); audio.sleepAt = m ? Date.now() + m * 60000 : 0; renderAudioDock(); toast(m ? `Časovač spánku: ${m} min` : 'Časovač spánku vypnutý'); }
  else if (a === 'audio-seek') {
    const r = t.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    stopAudio(); audio.index = Math.floor(pct * audio.queue.length); playCurrent();
  }
  else if (a === 'accept-consent') {
    if (!document.getElementById('consentCheck')?.checked) { toast('Pre pokračovanie zaškrtnite súhlas'); return; }
    state.inst.consent = true; save(); render(); toast('Súhlas bol uložený');
  }
  else if (a === 'select-case') { state.inst.selectedCase = id; save(); render(); }
  else if (a === 'toggle-spec') {
    const arr = state.inst.selectedSpecialists;
    const i = arr.indexOf(id);
    if (i >= 0) arr.splice(i, 1); else arr.push(id);
    save(); render();
  }
  else if (a === 'toggle-goal') {
    const c = currentCase(); const g = state.inst.goals[c.id]?.find(x => x.id === id);
    if (g) { g.done = !g.done; save(); render(); }
  }
  else if (a === 'del-goal') {
    const c = currentCase(); state.inst.goals[c.id] = (state.inst.goals[c.id] || []).filter(x => x.id !== id);
    save(); render();
  }
  else if (a === 'start-session') {
    const c = currentCase(); if (!c) return;
    state.inst.sessions[c.id] = state.inst.sessions[c.id] || [];
    state.inst.sessions[c.id].push({ id: 's_' + Date.now(), active: true, messages: [], started: new Date().toISOString() });
    save(); render();
  }
  else if (a === 'end-session') {
    const s = currentSession(); if (s) { s.active = false; save(); render(); toast('Konzultácia bola ukončená'); }
  }
  else if (a === 'export-inst') downloadJSON('institut-udaje.json', state.inst);
  else if (a === 'export-all') downloadJSON('the-secret-academy-udaje.json', state);
  else if (a === 'clear-inst') {
    if (confirm('Naozaj vymazať všetky prípady, ciele a konzultácie Inštitútu uložené v tomto prehliadači?')) {
      state.inst = defaultState().inst; save(); render(); toast('Údaje Inštitútu boli vymazané');
    }
  }
  else if (a === 'reset-all') {
    if (confirm('Naozaj vymazať miestny postup, záložky a údaje Inštitútu?')) {
      state = defaultState(); save(); render(); toast('Miestne údaje boli vymazané');
    }
  }
});
function markComplete(courseId, index) {
  if (index < 0) return;
  state.completed[lessonKey(courseId, index)] = true;
  save();
}
function downloadJSON(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
document.addEventListener('input', e => {
  if (e.target.dataset?.act === 'lesson-note') {
    const key = lessonKey(e.target.dataset.id, Number(e.target.dataset.i));
    state.notes[key] = e.target.value;
    save();
    const savedEl = document.getElementById('notesSaved');
    if (savedEl) savedEl.textContent = 'Uložené v tomto prehliadači';
    return;
  }
  if (e.target.id !== 'searchInput') return;
  state.query = e.target.value;
  if (route.view[0] && state.tab !== 'institut') return;
  render();
  const inp = document.getElementById('searchInput');
  if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
});
document.addEventListener('change', e => {
  if (zodiac.handleZodiacChange(e.target, state, { save, render, toast })) return;
  if (e.target.dataset?.act === 'offline-auto') { offline.setAuto(!!e.target.checked); return; }
  if (e.target.dataset?.act === 'course-sort') { state.courseSort = e.target.value; render(); }
});
document.addEventListener('submit', e => {
  const form = e.target.closest('[data-zform]');
  if (!form) return;
  e.preventDefault();
  if (zodiac.handleZodiacSubmit(form, state, { save, render, toast })) return;
});
window.addEventListener('hashchange', () => { tocOpen = false; render(); });
document.addEventListener('keydown', e => {
  if (route.view[0] !== 'kniha' || !['citacka', 'kapitola'].includes(route.view[2])) return;
  if (e.target.matches('input, textarea, select')) return;
  const book = BOOKS.find(b => b.id === route.view[1]);
  if (!book) return;
  const page = getReadPage(book.id);
  if (e.key === 'ArrowRight' && page < (book.chapter_count || 999)) go(`kniznica/kniha/${book.id}/kapitola/${page + 1}`);
  else if (e.key === 'ArrowLeft' && page > 0) go(`kniznica/kniha/${book.id}/kapitola/${page - 1}`);
});

/* ================= ŠTART ================= */
(async function boot() {
  render();
  let wasOnline = offline.getState().onlineAvailable;
  offline.subscribe(() => {
    const s = offline.getState();
    if (s.onlineAvailable !== wasOnline) {
      wasOnline = s.onlineAvailable;
      if (!s.onlineAvailable) { stopAudio(); audio.open = false; renderAudioDock(); }
      applyOfflineState();
    } else queueOfflineSync();
  });
  try { await offline.init(); applyOfflineState(); }
  catch (err) { console.warn('Offline inicializácia zlyhala:', err); }
  try {
    const res = await fetch('src/data/original-courses.json');
    if (res.ok) registerOriginalCourses(await res.json());
  } catch { /* nové kurzy sú dostupné aj bez pôvodného katalógu */ }
})();
