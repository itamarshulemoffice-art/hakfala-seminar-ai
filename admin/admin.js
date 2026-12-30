// אזור הניהול: פניות, טקסטים, לוגו ותמונות, פרטי קשר וצבעים.
// נטען רק כשבכתובת יש ?admin. עם Supabase: כניסה במייל ושמירה בענן.
// עם גיליון Google (Apps Script): כניסה במפתח ניהול, הנרשמים והטקסטים בגיליון. אחרת: מצב הדגמה בדפדפן.
(async function () {
  const S = window.LazySite;
  if (!S || document.querySelector('.adm')) return;

  const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
  const STATUSES = ['חדש', 'בטיפול', 'נסגר'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brand = () => S.current('brand.name') || 'האתר שלי';

  const root = document.createElement('div');
  root.className = 'adm';
  root.dir = 'rtl';
  document.body.append(root);
  document.documentElement.classList.add('adm-open');

  let sb = null;
  const KEY_STORE = 'seminar-ai-adminkey';
  const adminKey = () => localStorage.getItem(KEY_STORE) || '';

  // ---------- חיבור ----------
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = reject;
      document.head.append(s);
    });
  }

  // מצב גיליון: כל פעולה עוברת דרך הסקריפט בחשבון Google של בעל העסק
  async function sheetCall(action, payload) {
    const res = await fetch(S.CFG.mailEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ action, key: adminKey(), ...payload })
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) {
      if (data.error === 'key') localStorage.removeItem(KEY_STORE);
      throw new Error(data.error === 'key' ? 'key' : (data.error || 'sheet'));
    }
    return data;
  }
  const sheetApi = {
    async listLeads() {
      const res = await fetch(`${S.CFG.mailEndpoint}?action=list&key=${encodeURIComponent(adminKey())}`);
      const data = await res.json().catch(() => ({}));
      if (!data.ok) {
        if (data.error === 'key') localStorage.removeItem(KEY_STORE);
        throw new Error(data.error === 'key' ? 'key' : (data.error || 'sheet'));
      }
      return data.leads || [];
    },
    async updateLead(id, patch) { await sheetCall('update', { id, patch }); },
    async addLead(lead) { return (await sheetCall('add', { lead })).lead; },
    async deleteLead(id) { await sheetCall('update', { id, patch: { deleted_at: new Date().toISOString() } }); },
    async restoreLead(id) { await sheetCall('update', { id, patch: { deleted_at: null } }); },
    async purgeLead(id) { await sheetCall('purge', { id }); },
    async saveContent(map) {
      // טקסטים לגיליון (לכל המכשירים); תמונות נשמרות רק בדפדפן הזה
      const remote = Object.fromEntries(Object.entries(map).filter(([, v]) => !(typeof v === 'string' && v.startsWith('data:'))));
      if (Object.keys(remote).length) await sheetCall('setContent', { map: remote });
      const content = S.demo.getContent();
      for (const [k, v] of Object.entries(map)) { if (typeof v === 'string' && v.startsWith('data:')) content[k] = v; else delete content[k]; }
      if (!S.demo.setContent(content)) throw new Error('הדפדפן לא הצליח לשמור. אולי התמונה גדולה מדי.');
    },
    async uploadImage(key, file) { return shrinkToDataUrl(file, key === 'brand.logo' ? 600 : 1400); }
  };

  const api = S.LIVE ? {
    async listLeads() {
      const { data, error } = await sb.from('leads').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    async updateLead(id, patch) {
      const { error } = await sb.from('leads').update(patch).eq('id', id);
      if (error) throw error;
    },
    async addLead(lead) {
      const { data, error } = await sb.from('leads').insert(lead).select().single();
      if (error) throw error;
      return data;
    },
    async deleteLead(id) {
      const { error } = await sb.from('leads').update({ deleted_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    },
    async restoreLead(id) {
      const { error } = await sb.from('leads').update({ deleted_at: null }).eq('id', id);
      if (error) throw error;
    },
    async purgeLead(id) {
      const { error } = await sb.from('leads').delete().eq('id', id);
      if (error) throw error;
    },
    async saveContent(map) {
      const now = new Date().toISOString();
      const upserts = Object.entries(map).filter(([, v]) => v !== null).map(([key, value]) => ({ key, value, updated_at: now }));
      const removals = Object.entries(map).filter(([, v]) => v === null).map(([k]) => k);
      if (upserts.length) {
        const { error } = await sb.from('site_content').upsert(upserts);
        if (error) throw error;
      }
      if (removals.length) {
        const { error } = await sb.from('site_content').delete().in('key', removals);
        if (error) throw error;
      }
    },
    async uploadImage(key, file) {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const path = `images/${key.replace(/[^a-z0-9]+/gi, '-')}-${Date.now()}.${ext}`;
      const { error } = await sb.storage.from('site').upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      return sb.storage.from('site').getPublicUrl(path).data.publicUrl;
    }
  } : S.SHEET ? sheetApi : {
    async listLeads() { return S.demo.getLeads(); },
    async updateLead(id, patch) {
      const leads = S.demo.getLeads();
      const lead = leads.find(l => l.id === id);
      if (lead) Object.assign(lead, patch);
      S.demo.setLeads(leads);
    },
    async addLead(lead) {
      const leads = S.demo.getLeads();
      const row = { id: String(Date.now()), created_at: new Date().toISOString(), ...lead };
      leads.unshift(row);
      S.demo.setLeads(leads);
      return row;
    },
    async deleteLead(id) { const leads = S.demo.getLeads(); const l = leads.find(x => x.id === id); if (l) l.deleted_at = new Date().toISOString(); S.demo.setLeads(leads); },
    async restoreLead(id) { const leads = S.demo.getLeads(); const l = leads.find(x => x.id === id); if (l) l.deleted_at = null; S.demo.setLeads(leads); },
    async purgeLead(id) { S.demo.setLeads(S.demo.getLeads().filter(l => l.id !== id)); },
    async saveContent(map) {
      const content = S.demo.getContent();
      for (const [k, v] of Object.entries(map)) { if (v === null) delete content[k]; else content[k] = v; }
      if (!S.demo.setContent(content)) throw new Error('הדפדפן לא הצליח לשמור. אולי התמונה גדולה מדי.');
    },
    async uploadImage(key, file) { return shrinkToDataUrl(file, key === 'brand.logo' ? 600 : 1400); }
  };

  // במצב הדגמה מקטינים תמונות כדי שייכנסו לזיכרון של הדפדפן
  function shrinkToDataUrl(file, max) {
    return new Promise((resolve, reject) => {
      if (file.type === 'image/svg+xml') {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        resolve(file.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  }

  // במצב הדגמה, פניות לדוגמה כדי שאזור הניהול לא יהיה ריק
  function seedDemo() {
    if (S.LIVE || S.SHEET || S.demo.isSeeded()) return;
    const ago = min => new Date(Date.now() - min * 60000).toISOString();
    const leads = S.demo.getLeads();
    leads.push(
      { id: 'demo-1', created_at: ago(25), name: 'רונית לוי (דוגמה)', phone: '050-1234567', email: 'ronit@example.com', newsletter: true, paid: true, source: 'אתר', service: 'שילמתי בביט', message: 'סטודיו לעיצוב, מגיעה עם שותפה', status: 'חדש' },
      { id: 'demo-2', created_at: ago(60 * 26), name: 'יוסי כהן (דוגמה)', phone: '052-7654321', newsletter: false, paid: false, source: 'ידני', service: 'רוצה העברה בנקאית', message: 'חברת שיפוצים', status: 'בטיפול' },
      { id: 'demo-3', created_at: ago(60 * 24 * 3), name: 'מיכל אברהם (דוגמה)', phone: '054-1112233', newsletter: true, paid: true, seats: 2, reason: 'המחזור תקוע שנתיים', source: 'לאחר תשלום', service: 'אעביר בביט היום', message: '', status: 'נסגר' }
    );
    S.demo.setLeads(leads);
    S.demo.markSeeded();
  }

  // ---------- כלים ----------
  let undoAction = null;
  function toastUndo(text, action) {
    undoAction = action;
    const t = root.querySelector('.adm-toast');
    t.innerHTML = `${esc(text)} <button class="adm-toast__undo" type="button" data-undo>בטל</button>`;
    t.classList.remove('adm-toast--bad');
    t.classList.add('adm-toast--on', 'adm-toast--undo');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.classList.remove('adm-toast--on', 'adm-toast--undo'); undoAction = null; }, 8000);
  }
  function toast(text, bad) {
    const t = root.querySelector('.adm-toast');
    t.classList.remove('adm-toast--undo');
    if (!t) return;
    t.textContent = text;
    t.classList.toggle('adm-toast--bad', Boolean(bad));
    t.classList.add('adm-toast--on');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('adm-toast--on'), 2600);
  }

  function timeAgo(iso) {
    const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 1) return 'עכשיו';
    if (min < 60) return min === 1 ? 'לפני דקה' : `לפני ${min} דקות`;
    const h = Math.round(min / 60);
    if (h < 24) return h === 1 ? 'לפני שעה' : h === 2 ? 'לפני שעתיים' : `לפני ${h} שעות`;
    const d = Math.round(h / 24);
    if (d === 1) return 'אתמול';
    if (d < 7) return `לפני ${d} ימים`;
    return new Date(iso).toLocaleDateString('he-IL');
  }

  // כל השדות שניתנים לעריכה, לפי הסימונים בדף
  function fields() {
    const map = new Map();
    const add = (key, el, type) => {
      if (!key || el.closest('.adm')) return;
      const f = map.get(key);
      if (f) { if (!f.labelled && el.dataset.label) { f.label = el.dataset.label; f.labelled = true; } return; }
      map.set(key, {
        key, type,
        label: el.dataset.label || key,
        labelled: Boolean(el.dataset.label),
        section: el.closest('[data-section]')?.dataset.section || (el.closest('head') ? 'גוגל ושיתוף' : 'תפריט')
      });
    };
    document.querySelectorAll('[data-edit]').forEach(el => add(el.dataset.edit, el, el.dataset.type || 'text'));
    document.querySelectorAll('[data-edit-meta]').forEach(el => add(el.dataset.editMeta, el, el.dataset.type || 'text'));
    document.querySelectorAll('[data-edit-img]').forEach(el => add(el.dataset.editImg, el, 'image'));
    return [...map.values()];
  }

  // ---------- מסך כניסה ----------
  function renderLogin(note) {
    root.innerHTML = `
      <div class="adm-login">
        <form class="adm-card adm-login__card">
          <span class="adm-badge">אזור ניהול</span>
          <h1>${esc(brand())}</h1>
          <p>נשלח לך למייל קישור כניסה. אין צורך בסיסמה.</p>
          <label class="adm-field"><span>המייל שלך</span><input type="email" name="email" required autocomplete="email" dir="ltr" placeholder="name@example.com"></label>
          <button class="adm-btn adm-btn--yellow adm-btn--wide" type="submit">שלחו לי קישור כניסה</button>
          <p class="adm-login__note" role="status">${esc(note || '')}</p>
          <a class="adm-link" href="index.html">חזרה לאתר</a>
        </form>
      </div>`;
    const form = root.querySelector('form');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const email = form.email.value.trim();
      const out = root.querySelector('.adm-login__note');
      out.textContent = 'שולח...';
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: location.href.split('#')[0] }
      });
      out.textContent = error
        ? 'המייל הזה לא רשום כמנהל של האתר.'
        : 'שלחנו לך קישור. פתחו את המייל ולחצו עליו, והכניסה תתבצע כאן.';
    });
  }

  // כניסה במצב גיליון: מפתח ניהול שנשמר בדפדפן הזה
  function renderKeyLogin(note) {
    root.innerHTML = `
      <div class="adm-login">
        <form class="adm-card adm-login__card">
          <span class="adm-badge">אזור ניהול</span>
          <h1>${esc(brand())}</h1>
          <p>הזינו את מפתח הניהול כדי לראות את כל הנרשמים.</p>
          <label class="adm-field"><span>מפתח ניהול</span><input type="password" name="key" required autocomplete="current-password" dir="ltr"></label>
          <button class="adm-btn adm-btn--yellow adm-btn--wide" type="submit">כניסה</button>
          <p class="adm-login__note" role="status">${esc(note || '')}</p>
          <a class="adm-link" href="index.html">חזרה לאתר</a>
        </form>
      </div>`;
    const form = root.querySelector('form');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const out = root.querySelector('.adm-login__note');
      localStorage.setItem(KEY_STORE, form.key.value.trim());
      out.textContent = 'בודק...';
      try { await sheetApi.listLeads(); renderApp(); }
      catch (err) { out.textContent = err.message === 'key' ? 'המפתח לא נכון.' : 'לא הצלחנו להתחבר. נסו שוב בעוד רגע.'; }
    });
  }

  // ---------- המסך הראשי ----------
  const TABS = [
    { id: 'leads', label: 'נרשמים' },
    { id: 'groups', label: 'קבוצות וואטסאפ' },
    { id: 'texts', label: 'טקסטים' },
    { id: 'images', label: 'לוגו ותמונות' },
    { id: 'settings', label: 'פרטי קשר וצבעים' }
  ];
  let tab = 'leads';
  let dirty = {};

  function renderApp() {
    root.innerHTML = `
      <header class="adm-top">
        <div class="adm-top__brand"><span class="adm-top__mark"></span><span>אזור ניהול</span><b>${esc(brand())}</b></div>
        <div class="adm-top__actions">
          <button class="adm-btn adm-btn--ghost adm-btn--sm" data-act="view">צפייה באתר</button>
          ${S.LIVE || S.SHEET ? '<button class="adm-btn adm-btn--ghost adm-btn--sm" data-act="logout">יציאה</button>' : ''}
        </div>
      </header>
      ${S.LIVE ? '' : S.SHEET ? '<p class="adm-demo"><b>מחובר לגיליון Google.</b> הנרשמים, הטקסטים וסגירת ההרשמה נשמרים בגיליון ומוצגים מכל מכשיר. תמונות שמעלים כאן נשמרות רק בדפדפן הזה.</p>' : '<p class="adm-demo"><b>מצב הדגמה.</b> הפניות והשינויים נשמרים רק בדפדפן הזה. אחרי חיבור ל-Supabase הכל נשמר בענן, ועובד מכל מכשיר.</p>'}
      <div class="adm-body">
        <nav class="adm-tabs" aria-label="לשוניות">
          ${TABS.map(t => `<button class="adm-tab" data-tab="${t.id}">${t.label}<span class="adm-tab__count" data-count="${t.id}"></span></button>`).join('')}
        </nav>
        <main class="adm-main"></main>
      </div>
      <div class="adm-save" hidden>
        <span>יש שינויים שעוד לא נשמרו</span>
        <div><button class="adm-btn adm-btn--ghost-dark adm-btn--sm" data-act="discard">ביטול</button><button class="adm-btn adm-btn--yellow" data-act="save">שמירה</button></div>
      </div>
      <div class="adm-toast" role="status" aria-live="polite"></div>`;

    root.querySelector('.adm-tabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]');
      if (b) show(b.dataset.tab);
    });
    root.addEventListener('click', async e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'view') closeAdmin();
      if (act === 'logout') { if (sb) await sb.auth.signOut(); else localStorage.removeItem(KEY_STORE); location.href = 'index.html'; }
      if (act === 'save') save();
      if (act === 'discard') { location.reload(); }
    });
    show(tab);
  }

  function closeAdmin() {
    if (Object.keys(dirty).length && !confirm('יש שינויים שלא נשמרו. לצאת בכל זאת?')) return;
    root.remove();
    document.documentElement.classList.remove('adm-open');
    history.replaceState(null, '', location.pathname);
  }

  function show(id) {
    tab = id;
    root.querySelectorAll('.adm-tab').forEach(b => b.classList.toggle('adm-tab--on', b.dataset.tab === id));
    const main = root.querySelector('.adm-main');
    ({ leads: viewLeads, groups: viewGroups, texts: viewTexts, images: viewImages, settings: viewSettings })[id](main);
  }

  function markDirty(key, value) {
    dirty[key] = value;
    S.preview(key, value);
    root.querySelector('.adm-save').hidden = false;
  }

  async function save() {
    const btn = root.querySelector('[data-act="save"]');
    btn.disabled = true;
    try {
      await api.saveContent(dirty);
      dirty = {};
      root.querySelector('.adm-save').hidden = true;
      toast('נשמר. השינויים כבר באתר.');
    } catch (err) {
      toast(err.message || 'השמירה נכשלה. נסו שוב.', true);
    }
    btn.disabled = false;
  }

  root.addEventListener('click', async e => {
    if (!e.target.closest('[data-undo]')) return;
    const t = root.querySelector('.adm-toast');
    const action = undoAction; undoAction = null;
    t.classList.remove('adm-toast--on', 'adm-toast--undo');
    if (action) { try { await action(); } catch { toast('הביטול נכשל', true); } }
  });

  // ---------- קבוצות וואטסאפ: קליקים, נרשמים ורוכשים לפי קבוצה ----------
  const MSG = (siteUrl, waUrl) => `🔥 *סמינר מנגנוני הכפלה עסקית בעידן ה-AI*

ב-3.12 בבית שמש האולם היה מלא.
תראו בעצמכם 👆
*אז עושים את זה שוב.*

🗓️ *יום רביעי 6.1* | 10:00-17:00
📍 *בית שמש*
💰 *39 ₪ בלבד*

──────────

*מה יוצאים עם זה?*
✅ תוכנית להכפלת העסק שלך
✅ כלים להכפלה בעידן ה-AI
✅ מהלך ראשון מוגדר ביד

_לא הרצאה. יום של עשייה על העסק שלך._

☕ בוקר קליל + ארוחת צהריים
👫 גברים ונשים בהפרדה, אפשר זוגי

──────────

⚠️ *30 מקומות בלבד. כשנגמר, נגמר.*

👉 *להרשמה:*
${siteUrl}

💬 *מתלבטים? כתבו לי:*
${waUrl}`;

  async function viewGroups(main) {
    const groups = window.SEMINAR_GROUPS || [];
    const goBase = window.SEMINAR_GO || '';
    main.innerHTML = '<p class="adm-empty">טוען נתונים...</p>';
    let leads = [], clicks = {}, clicksOk = true;
    try { leads = await api.listLeads(); }
    catch (err) {
      if (err && err.message === 'key') { renderKeyLogin('המפתח לא תקף. הזינו אותו שוב.'); return; }
    }
    try {
      const res = await fetch(`${S.CFG.mailEndpoint}?action=clicks&key=${encodeURIComponent(adminKey())}`);
      const data = await res.json();
      if (data.ok) clicks = data.clicks || {}; else clicksOk = false;
    } catch { clicksOk = false; }

    const live = leads.filter(l => !l.deleted_at);
    const rows = groups.map(g => {
      const mine = live.filter(l => (l.source || '') === ('סמינר 4 · ' + g.name).slice(0, 30));
      const c = clicks[g.id] || { s: 0, w: 0 };
      return { g, site: c.s, wa: c.w, reg: mine.length, paid: mine.filter(l => l.paid).length };
    });
    const sum = k => rows.reduce((n, r) => n + r[k], 0);
    const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';
    const link = (g, t) => `${goBase}?g=${g.id}&t=${t}`;

    main.innerHTML = `
      <div class="adm-head">
        <div><h2>קבוצות וואטסאפ · סמינר 6.1</h2><p>כמה לחצו על הקישור לדף ועל הוואטסאפ מכל קבוצה, כמה נרשמו וכמה רכשו. "רכשו" לפי הסימון בלשונית הנרשמים.</p></div>
        <button class="adm-btn adm-btn--ghost-dark adm-btn--sm" data-g-refresh>רענון</button>
      </div>
      ${clicksOk ? '' : '<p class="adm-demo"><b>הקליקים עוד לא נספרים.</b> צריך לעדכן את הסקריפט בחשבון Google (Deploy > Manage deployments > גרסה חדשה) לפי tools/apps-script.gs.</p>'}
      <div class="adm-stats adm-stats--4">
        <div class="adm-stat"><b>${sum('site')}</b><span>כניסות לדף</span></div>
        <div class="adm-stat adm-stat--2"><b>${sum('wa')}</b><span>פתחו וואטסאפ</span></div>
        <div class="adm-stat adm-stat--1"><b>${sum('reg')}</b><span>נרשמו</span></div>
        <div class="adm-stat adm-stat--paid"><b>${sum('paid')}</b><span>רכשו</span></div>
      </div>
      <div class="adm-card" style="padding:6px 14px;overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:15px;text-align:center">
          <thead><tr style="color:var(--a-muted);font-size:13px"><th style="text-align:right;padding:10px 4px">#</th><th style="text-align:right">קבוצה</th><th>לדף</th><th>לוואטסאפ</th><th>נרשמו</th><th>רכשו</th><th>המרה</th><th></th></tr></thead>
          <tbody>
          ${rows.sort((a, b) => b.paid - a.paid || b.reg - a.reg || b.site - a.site).map(r => `
            <tr style="border-top:1px solid #eee">
              <td style="text-align:right;padding:12px 4px">${esc(r.g.id)}</td>
              <td style="text-align:right;font-weight:800">${esc(r.g.name)}</td>
              <td><b>${r.site}</b></td>
              <td><b>${r.wa}</b></td>
              <td><b>${r.reg}</b></td>
              <td><b style="color:#1A7F37">${r.paid}</b></td>
              <td title="רכשו מתוך כניסות לדף">${pct(r.paid, r.site)}</td>
              <td><button class="adm-btn adm-btn--yellow adm-btn--sm" data-g-copy="${esc(r.g.id)}">העתק הודעה</button></td>
            </tr>
            <tr><td></td><td colspan="7" style="text-align:right;font-size:13px;color:var(--a-muted);padding:0 4px 12px">פתיחה בוואטסאפ: "${esc(r.g.wa)}"</td></tr>`).join('')}
          </tbody>
        </table>
      </div>`;

    main.querySelector('[data-g-refresh]').onclick = () => viewGroups(main);
    main.querySelectorAll('[data-g-copy]').forEach(b => {
      b.onclick = async () => {
        const g = groups.find(x => x.id === b.dataset.gCopy);
        const text = MSG(link(g, 's'), link(g, 'w'));
        try { await navigator.clipboard.writeText(text); toast('ההודעה של ' + g.name + ' הועתקה'); }
        catch { prompt('העתיקו את ההודעה:', text); }
      };
    });
  }

  // ---------- פניות ----------
  let leadFilter = 'הכל';

  async function viewLeads(main) {
    main.innerHTML = '<p class="adm-empty">טוען נרשמים...</p>';
    let leads;
    try { leads = await api.listLeads(); }
    catch (err) {
      if (err && err.message === 'key') { renderKeyLogin('המפתח לא תקף. הזינו אותו שוב.'); return; }
      main.innerHTML = '<p class="adm-empty">לא הצלחנו לטעון את הנרשמים. בדקו את החיבור לאינטרנט ונסו שוב.</p>';
      return;
    }

    const FILTERS = ['הכל', 'רכשו', 'נרשמו ולא רכשו', 'אישרו דיוור'];
    const TRASH = 'סל המחזור';
    // ארבעה סמינרים באותו אזור ניהול: סמינר 1 (3.12, בית שמש), סמינר 2 (13.12, בני ברק), סמינר 3 (28.12, בית שמש), סמינר 4 (6.1.2027, בית שמש).
    // כל מי שנרשם מ-4.12 שייך לסמינר 2, וכל מי שנרשם מ-14.12 (או שהמקור שלו "סמינר 3") שייך לסמינר 3. מ-29.12 (או "סמינר 4"): סמינר 4.
    const SEMINARS = { '4': 'סמינר 4 · 6.1 בית שמש', '3': 'סמינר 3 · 28.12 בית שמש', '2': 'סמינר 2 · 13.12 בני ברק', '1': 'סמינר 1 · 3.12 בית שמש' };
    const SEM2_FROM = new Date('2026-12-04T00:00:00+02:00').getTime();
    const SEM3_FROM = new Date('2026-12-14T00:00:00+02:00').getTime();
    const SEM4_FROM = new Date('2026-12-29T00:00:00+02:00').getTime();
    let seminar = '4';
    const semOf = l => {
      const src = l.source || '', t = new Date(l.created_at).getTime();
      if (/סמינר 4/.test(src)) return '4';
      if (/סמינר 3/.test(src)) return '3';
      if (/סמינר 2/.test(src)) return '2';
      if (t >= SEM4_FROM) return '4';
      if (t >= SEM3_FROM) return '3';
      return t >= SEM2_FROM ? '2' : '1';
    };
    const alive = () => leads.filter(l => !l.deleted_at && semOf(l) === seminar);
    const trashed = () => leads.filter(l => l.deleted_at && semOf(l) === seminar);
    const paid = l => Boolean(l.paid);
    const seatsOf = l => Math.max(1, parseInt(l.seats, 10) || 1);
    const match = l => leadFilter === 'רכשו' ? paid(l) : leadFilter === 'נרשמו ולא רכשו' ? !paid(l) : leadFilter === 'אישרו דיוור' ? Boolean(l.newsletter) : true;
    const when = iso => new Date(iso).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
    const sameDay = (iso, d) => new Date(iso).toDateString() === d.toDateString();
    const regLink = () => location.origin + location.pathname.replace(/[^/]*$/, '') + 'register.html';
    let adding = false;

    const draw = () => {
      const live = alive();
      const bought = live.filter(paid).length;
      const seatsTaken = live.filter(paid).reduce((n, l) => n + seatsOf(l), 0);
      const pending = live.length - bought;
      const consent = live.filter(l => l.newsletter).length;
      const today = new Date(); const yday = new Date(Date.now() - 864e5);
      const nToday = live.filter(l => sameDay(l.created_at, today)).length;
      const nYday = live.filter(l => sameDay(l.created_at, yday)).length;
      const inTrash = leadFilter === TRASH;
      const closed = (S.current('reg4.status') || '').trim() === 'סגור';
      root.querySelector('[data-count="leads"]').textContent = pending || '';
      const list = inTrash ? trashed() : live.filter(match);
      main.innerHTML = `
        <div class="adm-head">
          <div><div class="adm-filters" style="margin:0 0 10px">${Object.entries(SEMINARS).map(([k, t]) => `<button class="adm-chip ${k === seminar ? 'adm-chip--on' : ''}" data-seminar="${k}">${t}</button>`).join('')}</div><h2>נרשמים: ${SEMINARS[seminar]}</h2><p>${live.length ? `סה"כ ${live.length}. היום נרשמו ${nToday}, אתמול ${nYday}. מי ששילם בביט או במזומן מסמנים כאן כ"רכש".` : 'כל מי שנרשם באתר, בקישור הביט או ידנית יופיע כאן.'}</p></div>
          <button class="adm-btn adm-btn--ghost-dark adm-btn--sm" data-csv ${live.length ? '' : 'disabled'}>הורדה לאקסל</button>
        </div>
        <div class="adm-stats adm-stats--4">
          <div class="adm-stat adm-stat--paid"><b>${bought}</b><span>רכשו</span></div>
          <div class="adm-stat adm-stat--0"><b>${pending}</b><span>נרשמו ולא רכשו</span></div>
          <div class="adm-stat adm-stat--2"><b>${consent}</b><span>אישרו דיוור</span></div>
          <div class="adm-stat"><b>${30 - seatsTaken > 0 ? 30 - seatsTaken : 0}</b><span>מקומות שנשארו מ-30 (${seatsTaken} נתפסו)</span></div>
        </div>
        <div class="adm-tools">
          <button class="adm-btn adm-btn--yellow adm-btn--sm" data-add-toggle>${adding ? 'סגור את הטופס' : '+ הוסף נרשם ידנית'}</button>
          <button class="adm-btn adm-btn--ghost-dark adm-btn--sm" data-copy-link>העתק קישור לדף אישור הרשמה (למי ששילם)</button>
          <button class="adm-btn adm-btn--sm ${closed ? 'adm-btn--wa' : 'adm-btn--danger'}" data-reg-toggle>${closed ? 'ההרשמה סגורה. לפתוח מחדש' : 'נגמרו המקומות: סגור הרשמה'}</button>
        </div>
        ${adding ? `
        <form class="adm-card adm-add" id="adm-add-form">
          <h3>נרשם חדש</h3>
          <div class="adm-add__grid">
            <label class="adm-field"><span>שם מלא</span><input name="name" required maxlength="80" placeholder="איך קוראים לו?"></label>
            <label class="adm-field"><span>טלפון</span><input name="phone" required maxlength="20" inputmode="tel" dir="ltr" placeholder="050-0000000"></label>
            <label class="adm-field"><span>אימייל (לא חובה)</span><input name="email" type="email" maxlength="120" dir="ltr" placeholder="name@example.com"></label>
            <label class="adm-field"><span>כמה מקומות</span><input name="seats" type="number" min="1" max="20" value="1" inputmode="numeric" dir="ltr"></label>
            <label class="adm-field"><span>איך שילם</span><select class="adm-select adm-select--wide" name="service"><option>שילם בביט</option><option>שילם באשראי</option><option>שילם במזומן / העברה</option><option>עוד לא שילם</option></select></label>
            <label class="adm-field adm-field--span"><span>למה הוא מגיע (לא חובה)</span><input name="reason" maxlength="500" placeholder="מה הוא אמר שחשוב לו לקבל מהיום"></label>
            <label class="adm-field adm-field--span"><span>הערה (לא חובה)</span><input name="message" maxlength="1000" placeholder="למשל: פנה בוואטסאפ ב-1.12, מגיע עם שותף"></label>
          </div>
          <div class="adm-add__checks">
            <label><input type="checkbox" name="paid" checked> כבר שילם (ייספר כ"רכש")</label>
            <label><input type="checkbox" name="newsletter"> אישר לקבל דיוור</label>
          </div>
          <div class="adm-add__foot">
            <button class="adm-btn adm-btn--yellow" type="submit">שמור נרשם</button>
            <span class="adm-add__msg"></span>
          </div>
        </form>` : ''}
        <div class="adm-filters">
          ${FILTERS.map(s => `<button class="adm-chip ${s === leadFilter ? 'adm-chip--on' : ''}" data-filter="${s}">${s}</button>`).join('')}
          <button class="adm-chip adm-chip--trash ${inTrash ? 'adm-chip--on' : ''}" data-filter="${TRASH}">סל המחזור (${trashed().length})</button>
          <button class="adm-chip adm-chip--action" data-copy-list ${consent ? '' : 'disabled'}>העתק טלפונים לדיוור (${consent})</button>
        </div>
        <div class="adm-leads">
          ${list.length ? list.map(l => `
            <article class="adm-card adm-lead ${paid(l) ? 'adm-lead--paid' : 'adm-lead--0'}">
              <div class="adm-lead__head">
                <b>${esc(l.name)}</b>
                ${paid(l) ? '<span class="adm-pill adm-pill--paid">רכש</span>' : '<span class="adm-pill adm-pill--open">עוד לא רכש</span>'}
                ${seatsOf(l) > 1 ? `<span class="adm-pill adm-pill--seats">${seatsOf(l)} מקומות</span>` : ''}
                ${l.service ? `<span class="adm-pill">${esc(l.service)}</span>` : ''}
                ${l.newsletter ? '<span class="adm-pill adm-pill--consent">אישר דיוור</span>' : ''}
                ${l.source && l.source !== 'אתר' ? `<span class="adm-pill adm-pill--src">${esc(l.source)}</span>` : ''}
                <time title="${esc(timeAgo(l.created_at))}">${esc(when(l.created_at))}</time>
              </div>
              ${l.email ? `<p class="adm-lead__msg" dir="ltr" style="text-align:end">${esc(l.email)}</p>` : ''}
              ${l.reason ? `<p class="adm-lead__msg adm-lead__reason"><b>למה מגיע:</b> ${esc(l.reason)}</p>` : ''}
              ${l.message ? `<p class="adm-lead__msg">${esc(l.message)}</p>` : ''}
              ${l.deleted_at ? `<div class="adm-lead__foot">
                <button class="adm-btn adm-btn--yellow adm-btn--sm" data-restore="${esc(l.id)}">שחזר את הנרשם</button>
                <a class="adm-btn adm-btn--blue adm-btn--sm" href="tel:+${S.intl(l.phone)}" dir="ltr">${esc(l.phone)}</a>
                <button class="adm-link adm-link--danger" data-purge="${esc(l.id)}">מחק לצמיתות</button>
              </div>` : `<div class="adm-lead__foot">
                <button class="adm-btn adm-btn--sm ${paid(l) ? 'adm-btn--ghost-dark' : 'adm-btn--yellow'}" data-paid="${esc(l.id)}" data-value="${paid(l) ? '0' : '1'}">${paid(l) ? 'בטל סימון רכישה' : 'סמן כרכש'}</button>
                <a class="adm-btn adm-btn--blue adm-btn--sm" href="tel:+${S.intl(l.phone)}" dir="ltr">${esc(l.phone)}</a>
                <a class="adm-btn adm-btn--wa adm-btn--sm" href="https://wa.me/${S.intl(l.phone)}" target="_blank" rel="noopener">וואטסאפ</a>
                ${paid(l) ? '' : `<a class="adm-link" href="https://wa.me/${S.intl(l.phone)}?text=${encodeURIComponent('היי ' + l.name + ', אחרי התשלום, רק להשאיר פרטים כאן ואתה רשום לסמינר של יום רביעי 6.1: ' + regLink())}" target="_blank" rel="noopener">שלח לו את דף האישור</a>`}
                <select class="adm-select" data-status="${esc(l.id)}" aria-label="סטטוס">
                  ${STATUSES.map(s => `<option ${s === l.status ? 'selected' : ''}>${s}</option>`).join('')}
                </select>
                <button class="adm-link adm-link--danger" data-del="${esc(l.id)}">מחיקה</button>
              </div>`}
            </article>`).join('') : `<p class="adm-empty">${inTrash ? 'סל המחזור ריק.' : live.length ? 'אין נרשמים בסינון הזה.' : 'עוד אין נרשמים. כשמישהו ימלא את הטופס באתר, הוא יופיע כאן.'}</p>`}
        </div>`;
      const addForm = main.querySelector('#adm-add-form');
      if (addForm) {
        addForm.onsubmit = async e => {
          e.preventDefault();
          const f = addForm.elements;
          const msg = addForm.querySelector('.adm-add__msg');
          if (!f.name.value.trim() || S.digits(f.phone.value).length < 9) { msg.textContent = 'צריך שם וטלפון תקין.'; return; }
          const lead = {
            name: f.name.value.trim().slice(0, 80), phone: f.phone.value.trim().slice(0, 20),
            email: f.email.value.trim().slice(0, 120) || null, service: f.service.value,
            message: f.message.value.trim().slice(0, 1000) || null,
            seats: Math.min(20, Math.max(1, parseInt(f.seats.value, 10) || 1)),
            reason: f.reason.value.trim().slice(0, 500) || null,
            paid: f.paid.checked, newsletter: f.newsletter.checked, source: seminar === '4' ? 'סמינר 4 · ידני' : seminar === '3' ? 'סמינר 3 · ידני' : seminar === '2' ? 'סמינר 2 · ידני' : 'ידני', status: 'חדש'
          };
          try {
            const row = await api.addLead(lead);
            leads.unshift(row || lead);
            adding = false; leadFilter = 'הכל';
            draw();
            toast('הנרשם נוסף');
          } catch (err) { msg.textContent = 'השמירה נכשלה. ' + (err.message || ''); }
        };
        addForm.querySelector('[name="name"]').focus();
      }
    };
    draw();

    main.onclick = async e => {
      const f = e.target.closest('[data-filter]');
const sm = e.target.closest('[data-seminar]');
      if (sm) { seminar = sm.dataset.seminar; leadFilter = 'הכל'; draw(); return; }
      if (f) { leadFilter = f.dataset.filter; draw(); return; }
      if (e.target.closest('[data-add-toggle]')) { adding = !adding; draw(); return; }
      if (e.target.closest('[data-copy-link]')) {
        try { await navigator.clipboard.writeText(regLink()); toast('הקישור הועתק. שלחו אותו למי ששילם בביט.'); }
        catch { prompt('העתיקו את הקישור:', regLink()); }
        return;
      }
      if (e.target.closest('[data-reg-toggle]')) {
        const closed = (S.current('reg4.status') || '').trim() === 'סגור';
        const next = closed ? 'פתוח' : 'סגור';
        if (!closed && !confirm('לסגור את ההרשמה? כפתורי התשלום והטופס יירדו מהדף מיד.')) return;
        try {
          await api.saveContent({ 'reg4.status': next });
          S.preview('reg4.status', next);
          draw();
          toast(next === 'סגור' ? 'ההרשמה נסגרה. הדף מציג "נגמרו המקומות".' : 'ההרשמה פתוחה שוב.');
        } catch { toast('לא הצלחנו לשנות את מצב ההרשמה', true); }
        return;
      }
      const p = e.target.closest('[data-paid]');
      if (p) {
        const value = p.dataset.value === '1';
        try {
          await api.updateLead(p.dataset.paid, { paid: value });
          const lead = leads.find(l => l.id === p.dataset.paid);
          if (lead) lead.paid = value;
          draw();
          toast(value ? 'סומן כרכש' : 'הסימון בוטל');
        } catch { toast('העדכון נכשל', true); }
        return;
      }
      if (e.target.closest('[data-copy-list]')) {
        const phones = leads.filter(l => l.newsletter).map(l => l.phone).join('\n');
        try { await navigator.clipboard.writeText(phones); toast('הטלפונים הועתקו'); }
        catch { prompt('העתיקו את הרשימה:', phones.replace(/\n/g, ', ')); }
        return;
      }
      const del = e.target.closest('[data-del]');
      if (del) {
        const id = del.dataset.del;
        const lead = leads.find(l => l.id === id);
        try {
          await api.deleteLead(id);
          if (lead) lead.deleted_at = new Date().toISOString();
          draw();
          toastUndo(`${lead ? lead.name : 'הנרשם'} הועבר לסל המחזור.`, async () => {
            await api.restoreLead(id);
            if (lead) lead.deleted_at = null;
            draw();
            toast('שוחזר');
          });
        } catch { toast('המחיקה נכשלה', true); }
        return;
      }
      const rs = e.target.closest('[data-restore]');
      if (rs) {
        try { await api.restoreLead(rs.dataset.restore); const lead = leads.find(l => l.id === rs.dataset.restore); if (lead) lead.deleted_at = null; draw(); toast('הנרשם שוחזר'); }
        catch { toast('השחזור נכשל', true); }
        return;
      }
      const pg = e.target.closest('[data-purge]');
      if (pg && confirm('למחוק לצמיתות? אי אפשר לשחזר אחרי זה.')) {
        try { await api.purgeLead(pg.dataset.purge); leads = leads.filter(l => l.id !== pg.dataset.purge); draw(); toast('נמחק לצמיתות'); }
        catch { toast('המחיקה נכשלה', true); }
        return;
      }
      if (e.target.closest('[data-csv]')) downloadCsv(alive());
    };
    main.onchange = async e => {
      const s = e.target.closest('[data-status]');
      if (!s) return;
      try {
        await api.updateLead(s.dataset.status, { status: s.value });
        const lead = leads.find(l => l.id === s.dataset.status);
        if (lead) lead.status = s.value;
        draw();
        toast('הסטטוס עודכן');
      } catch { toast('העדכון נכשל', true); }
    };
  }

  function downloadCsv(leads) {
    const cols = [['created_at', 'תאריך'], ['name', 'שם'], ['phone', 'טלפון'], ['email', 'אימייל'], ['paid', 'רכש'], ['newsletter', 'אישור דיוור'], ['seats', 'מקומות'], ['service', 'תשלום'], ['source', 'מקור'], ['reason', 'למה מגיע'], ['message', 'הודעה'], ['status', 'סטטוס']];
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [cols.map(c => cell(c[1])).join(','), ...leads.map(l => cols.map(([k]) => cell(k === 'created_at' ? new Date(l[k]).toLocaleString('he-IL') : (k === 'paid' || k === 'newsletter') ? (l[k] ? 'כן' : 'לא') : l[k])).join(','))];
    const blob = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `נרשמים-סמינר-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ---------- טקסטים ----------
  const isSetting = k => k.startsWith('contact.') || k.startsWith('seo.') || k.startsWith('theme.') || k.startsWith('brand.');

  function fieldHtml(f) {
    const value = f.key in dirty ? (dirty[f.key] ?? S.defaults[f.key]) : S.current(f.key);
    const long = f.type === 'long' || f.type === 'list' || String(value).length > 70;
    const input = long
      ? `<textarea data-key="${esc(f.key)}" rows="${f.type === 'list' ? 3 : 2}">${esc(value)}</textarea>`
      : `<input data-key="${esc(f.key)}" value="${esc(value)}">`;
    const changed = S.current(f.key) !== S.defaults[f.key];
    return `<label class="adm-field"><span>${esc(f.label)}${changed ? ' <i class="adm-dot" title="שונה מהמקור"></i>' : ''}</span>
      <div class="adm-field__row">${input}<button type="button" class="adm-reset" data-reset="${esc(f.key)}" title="חזרה לטקסט המקורי" aria-label="חזרה לטקסט המקורי">↺</button></div></label>`;
  }

  function bindFields(main) {
    main.oninput = e => {
      const el = e.target.closest('[data-key]');
      if (el) markDirty(el.dataset.key, el.value);
    };
    main.onclick = e => {
      const r = e.target.closest('[data-reset]');
      if (!r) return;
      const key = r.dataset.reset;
      const el = main.querySelector(`[data-key="${CSS.escape(key)}"]`);
      if (el) el.value = S.defaults[key] ?? '';
      markDirty(key, null);
    };
  }

  function viewTexts(main) {
    const groups = new Map();
    fields().filter(f => f.type !== 'image' && !isSetting(f.key)).forEach(f => {
      if (!groups.has(f.section)) groups.set(f.section, []);
      groups.get(f.section).push(f);
    });
    main.innerHTML = `
      <div class="adm-head"><div><h2>טקסטים</h2><p>כל טקסט באתר. משנים, רואים את השינוי באתר מאחור, ושומרים.</p></div></div>
      ${[...groups].map(([section, list], i) => `
        <details class="adm-card adm-group" ${i === 0 ? 'open' : ''}>
          <summary><b>${esc(section)}</b><span>${list.length} שדות</span></summary>
          <div class="adm-group__body">${list.map(fieldHtml).join('')}</div>
        </details>`).join('')}`;
    bindFields(main);
  }

  // ---------- לוגו ותמונות ----------
  function viewImages(main) {
    const list = fields().filter(f => f.type === 'image');
    const tips = { 'brand.logo': 'עדיף קובץ PNG עם רקע שקוף, ברוחב של 400 פיקסלים לפחות.', 'hero.image': 'תמונה ריבועית, ברוחב של 1200 פיקסלים לפחות.' };
    main.innerHTML = `
      <div class="adm-head"><div><h2>לוגו ותמונות</h2><p>מחליפים בלחיצה, והאתר מתעדכן מיד.</p></div></div>
      <div class="adm-images">
        ${list.map(f => {
          const src = S.current(f.key);
          return `<div class="adm-card adm-image">
            <div class="adm-image__preview ${f.key === 'brand.logo' ? 'adm-image__preview--logo' : ''}">${src ? `<img src="${esc(src)}" alt="">` : '<span>עוד אין תמונה</span>'}</div>
            <b>${esc(f.label)}</b>
            <p>${esc(tips[f.key] || '')}</p>
            <div class="adm-image__actions">
              <label class="adm-btn adm-btn--yellow adm-btn--sm">העלאת תמונה<input type="file" accept="image/*" data-upload="${esc(f.key)}" hidden></label>
              <button class="adm-link" data-img-reset="${esc(f.key)}">חזרה למקור</button>
            </div>
          </div>`;
        }).join('')}
      </div>`;

    main.onchange = async e => {
      const input = e.target.closest('[data-upload]');
      if (!input || !input.files[0]) return;
      const file = input.files[0];
      if (!file.type.startsWith('image/')) { toast('זה לא קובץ תמונה', true); return; }
      if (file.size > 8 * 1024 * 1024) { toast('התמונה גדולה מ-8MB. נסו תמונה קטנה יותר.', true); return; }
      toast('מעלה...');
      try {
        const url = await api.uploadImage(input.dataset.upload, file);
        await api.saveContent({ [input.dataset.upload]: url });
        S.preview(input.dataset.upload, url);
        viewImages(main);
        toast('התמונה הוחלפה');
      } catch (err) { toast(err.message || 'ההעלאה נכשלה', true); }
    };
    main.onclick = async e => {
      const r = e.target.closest('[data-img-reset]');
      if (!r) return;
      try {
        await api.saveContent({ [r.dataset.imgReset]: null });
        S.preview(r.dataset.imgReset, null);
        viewImages(main);
        toast('חזרנו לתמונה המקורית');
      } catch { toast('לא הצלחנו לשמור', true); }
    };
  }

  // ---------- פרטי קשר וצבעים ----------
  function viewSettings(main) {
    const all = fields();
    const pick = keys => keys.map(k => all.find(f => f.key === k)).filter(Boolean);
    const contact = pick(['brand.name', 'brand.tagline', 'contact.phone', 'contact.whatsapp', 'contact.wa_message3']);
    const seo = pick(['seo.title', 'seo.description']);
    const colors = [['theme.ink', 'צבע כהה (רקעים וכותרות)'], ['theme.blue', 'צבע משני'], ['theme.yellow', 'צבע הדגשה (כפתורים)'], ['theme.teal', 'צבע הדגשה משני']];
    main.innerHTML = `
      <div class="adm-head"><div><h2>פרטי קשר וצבעים</h2><p>הטלפון והוואטסאפ מתעדכנים בכל הכפתורים באתר.</p></div></div>
      <section class="adm-card adm-group adm-group--flat"><h3>פרטי העסק</h3>${contact.map(fieldHtml).join('')}</section>
      <section class="adm-card adm-group adm-group--flat"><h3>גוגל ושיתוף</h3>${seo.map(fieldHtml).join('')}</section>
      <section class="adm-card adm-group adm-group--flat"><h3>צבעים</h3>
        <div class="adm-colors">
          ${colors.map(([k, label]) => `<label class="adm-color"><input type="color" data-key="${k}" value="${esc(S.current(k) || '#000000')}"><span>${label}</span><button type="button" class="adm-reset" data-reset="${k}" title="חזרה לצבע המקורי" aria-label="חזרה לצבע המקורי">↺</button></label>`).join('')}
        </div>
      </section>`;
    bindFields(main);
  }

  // ---------- הפעלה ----------
  if (!S.LIVE) {
    if (S.SHEET) { if (adminKey()) renderApp(); else renderKeyLogin(); return; }
    seedDemo();
    renderApp();
    return;
  }
  root.innerHTML = '<div class="adm-login"><p class="adm-empty">טוען...</p></div>';
  try {
    await loadScript(SUPABASE_JS);
    sb = window.supabase.createClient(S.CFG.supabaseUrl, S.CFG.supabaseKey);
  } catch {
    root.innerHTML = '<div class="adm-login"><p class="adm-empty">לא הצלחנו להתחבר. בדקו את החיבור לאינטרנט ונסו שוב.</p></div>';
    return;
  }
  const { data } = await sb.auth.getSession();
  if (data.session) renderApp(); else renderLogin();
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session && !root.querySelector('.adm-top')) renderApp();
  });
})();
