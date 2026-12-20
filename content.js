// תוכן שניתן לעריכה, טופס פניות, וטעינה של אזור הניהול.
// כל טקסט באתר שמסומן ב-data-edit, כל תמונה שמסומנת ב-data-edit-img וכל תגית meta שמסומנת ב-data-edit-meta
// אפשר לשנות מאזור הניהול. התוכן המקורי כתוב בדף עצמו, כך שהאתר עובד גם בלי חיבור.
(function () {
  const CFG = window.SITE_CONFIG || {};
  const LIVE = Boolean(CFG.supabaseUrl && CFG.supabaseKey);
  // בלי Supabase, הגיליון של Google (דרך Apps Script) הוא המקור המשותף: נרשמים, טקסטים וסגירת ההרשמה
  const SHEET = !LIVE && Boolean(CFG.mailEndpoint);
  const STORE = { content: 'seminar-ai-content', leads: 'seminar-ai-leads', seeded: 'seminar-ai-seeded' };
  const THEME_VARS = { 'theme.ink': '--ink', 'theme.blue': '--blue', 'theme.yellow': '--yellow', 'theme.teal': '--teal' };

  const readJSON = (key, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  };
  const writeJSON = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  };

  // טלפונים: "050-123-4567" הופך ל-972501234567
  const digits = s => String(s || '').replace(/\D/g, '');
  const intl = s => {
    let d = digits(s);
    if (d.startsWith('972')) return d;
    if (d.startsWith('0')) d = d.slice(1);
    return '972' + d;
  };

  const defaults = {};
  const state = {};
  const sel = (attr, key) => document.querySelectorAll(`[${attr}="${CSS.escape(key)}"]`);
  const inAdmin = el => Boolean(el.closest('.adm'));

  // שומרים את התוכן המקורי של הדף, לפני כל שינוי
  function collectDefaults() {
    document.querySelectorAll('[data-edit]').forEach(el => {
      const k = el.dataset.edit;
      if (k in defaults || inAdmin(el)) return;
      defaults[k] = el.dataset.type === 'list'
        ? [...el.children].map(li => li.textContent.trim()).join(', ')
        : el.textContent.trim();
    });
    document.querySelectorAll('[data-edit-meta]').forEach(el => {
      defaults[el.dataset.editMeta] = el.getAttribute('content') || '';
    });
    document.querySelectorAll('[data-edit-img]').forEach(el => {
      const k = el.dataset.editImg;
      if (!(k in defaults)) defaults[k] = el.getAttribute('src') || '';
    });
    const css = getComputedStyle(document.documentElement);
    for (const [k, v] of Object.entries(THEME_VARS)) defaults[k] = css.getPropertyValue(v).trim();
  }

  const current = k => (k in state ? state[k] : defaults[k]);
  const safeImage = v => v === '' || /^(https:\/\/|data:image\/|assets\/)/.test(v);

  // מחילים שינויים על הדף
  function apply(map) {
    for (const [k, raw] of Object.entries(map || {})) {
      const v = raw ?? defaults[k] ?? '';
      if (k in THEME_VARS) {
        if (/^#[0-9a-f]{3,8}$/i.test(v)) document.documentElement.style.setProperty(THEME_VARS[k], v);
        continue;
      }
      sel('data-edit', k).forEach(el => {
        if (inAdmin(el)) return;
        if (el.dataset.type === 'list') {
          el.replaceChildren(...String(v).split(',').map(s => s.trim()).filter(Boolean).map(t => {
            const li = document.createElement('li');
            li.textContent = t;
            return li;
          }));
        } else {
          el.textContent = v;
        }
      });
      sel('data-edit-meta', k).forEach(el => el.setAttribute('content', v));
      sel('data-edit-img', k).forEach(el => {
        if (!safeImage(v)) return;
        if (v) { el.src = v; el.hidden = false; } else { el.removeAttribute('src'); el.hidden = el.classList.contains('logo__img'); }
        const logo = el.closest('.logo');
        if (logo && el.classList.contains('logo__img')) logo.classList.toggle('logo--has-img', Boolean(v));
      });
    }
    // קישורי טלפון ווואטסאפ נבנים מהמספרים שבתוכן
    const phone = current('contact.phone');
    const wa = current('contact.whatsapp') || phone;
    const msg = current('contact.wa_message3');
    document.querySelectorAll('[data-edit-tel]').forEach(a => { a.href = 'tel:+' + intl(phone); });
    document.querySelectorAll('[data-edit-wa]').forEach(a => {
      a.href = 'https://wa.me/' + intl(wa) + (msg ? '?text=' + encodeURIComponent(msg) : '');
    });
  }

  // שינוי זמני לתצוגה (מאזור הניהול), לפני שמירה
  function preview(key, value) {
    if (value === null) delete state[key]; else state[key] = value;
    apply({ [key]: value });
  }

  // ---------- שמירה: Supabase או מצב הדגמה ----------
  const headers = () => ({ apikey: CFG.supabaseKey, 'Content-Type': 'application/json' });

  async function loadContent() {
    if (SHEET) {
      // תמונות שהועלו בדשבורד נשמרות רק בדפדפן; הטקסטים מגיעים מהגיליון
      const local = Object.fromEntries(Object.entries(readJSON(STORE.content, {})).filter(([, v]) => typeof v === 'string' && v.startsWith('data:')));
      const res = await fetch(`${CFG.mailEndpoint}?action=content`);
      if (!res.ok) throw new Error('content ' + res.status);
      const data = await res.json();
      return { ...local, ...(data.content || {}) };
    }
    if (!LIVE) return readJSON(STORE.content, {});
    const res = await fetch(`${CFG.supabaseUrl}/rest/v1/site_content?select=key,value`, { headers: headers() });
    if (!res.ok) throw new Error('content ' + res.status);
    const rows = await res.json();
    return Object.fromEntries(rows.map(r => [r.key, r.value]));
  }

  // ---------- שחזור: הרשמות שנשמרו רק בדפדפן (לפני החיבור לגיליון, או כשהשליחה נכשלה) ----------
  // בכל כניסה לדף, הדפדפן של הנרשם שולח לגיליון כל הרשמה שעוד לא הגיעה. כך אף נרשם לא הולך לאיבוד.
  const PENDING = 'seminar-ai-pending';
  function queueLead(lead) {
    const q = readJSON(PENDING, []);
    q.push({ ...lead, queued_at: new Date().toISOString() });
    writeJSON(PENDING, q);
  }
  async function postSheet(lead) {
    const res = await fetch(CFG.mailEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ ...lead, token: CFG.mailToken || '', page: location.pathname })
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) throw new Error('sheet ' + (data.error || res.status));
  }
  async function flushPending() {
    if (!SHEET || new URLSearchParams(location.search).has('admin')) return;
    // הרשמות מתקופת "מצב הדגמה" (בלי נתוני הדוגמה של הדשבורד)
    const old = readJSON(STORE.leads, []).filter(l => l && l.name && !String(l.id || '').startsWith('demo-') && !l.synced);
    const pend = readJSON(PENDING, []);
    if (!old.length && !pend.length) return;
    const all = [...old, ...pend];
    const failed = [];
    for (const l of all) {
      const lead = {
        name: l.name, phone: l.phone, email: l.email || null, seats: l.seats, service: l.service || null,
        reason: l.reason || null, newsletter: Boolean(l.newsletter), paid: Boolean(l.paid),
        source: l.source || 'אתר',
        message: ['שוחזר מהדפדפן', l.created_at || l.queued_at || '', l.message || ''].filter(Boolean).join(' · ')
      };
      try { await postSheet(lead); } catch { failed.push(l); }
    }
    writeJSON(STORE.leads, readJSON(STORE.leads, []).map(l => (old.includes(l) || old.some(o => o.id === l.id)) && !failed.some(f => f.id === l.id) ? { ...l, synced: true } : l));
    writeJSON(PENDING, failed.filter(f => pend.includes(f)));
  }

  async function addLead(lead) {
    if (SHEET) {
      try { return await postSheet(lead); } catch (err) {
        // לא מאבדים את הנרשם: נשמר בדפדפן ויישלח שוב בכניסה הבאה, והוואטסאפ עם הפרטים כבר נפתח
        queueLead(lead);
        throw err;
      }
    }
    if (!LIVE) {
      const leads = readJSON(STORE.leads, []);
      leads.unshift({ id: String(Date.now()), created_at: new Date().toISOString(), status: 'חדש', paid: false, ...lead });
      if (!writeJSON(STORE.leads, leads)) throw new Error('storage');
      return;
    }
    const res = await fetch(`${CFG.supabaseUrl}/rest/v1/leads`, {
      method: 'POST',
      headers: { ...headers(), Prefer: 'return=minimal' },
      body: JSON.stringify(lead)
    });
    if (!res.ok) throw new Error('lead ' + res.status);
  }

  // ---------- מייל תודה וגיליון: הסקריפט בחשבון Google של בעל העסק (config.js: mailEndpoint, mailToken) ----------
  function notifyMail(lead) {
    if (!CFG.mailEndpoint || SHEET) return; // במצב גיליון addLead כבר שלח
    try {
      fetch(CFG.mailEndpoint, {
        method: 'POST', mode: 'no-cors', keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ ...lead, token: CFG.mailToken || '', page: location.pathname })
      }).catch(() => {});
    } catch (e) { /* לא עוצרים את ההרשמה בגלל המייל */ }
  }

  // ---------- טופס הפניות ----------
  function setupForm() {
    const form = document.getElementById('lead-form');
    if (!form) return;
    const field = n => form.querySelector(`[name="${n}"]`);
    const msg = form.querySelector('.lead__msg');
    const button = form.querySelector('.lead__submit');
    const say = (text, bad) => { msg.textContent = text; msg.classList.toggle('lead__msg--bad', Boolean(bad)); };

    // CRM (Itamar 8.12): every registration is also saved as a lead in the office CRM. Seminar 3 (28.12, Beit Shemesh): source seminar-28-12
    const sendToCrm = lead => {
      try {
        const q = new URLSearchParams(location.search);
        const body = new URLSearchParams({ name: lead.name, phone: digits(lead.phone), email: lead.email || '',
          note: 'נרשם לסמינר 28.12 בבית שמש (' + lead.source + ')' + (lead.seats ? ', מקומות: ' + lead.seats : '') + (lead.newsletter ? ', אישר דיוור' : '') });
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(k => { const v = q.get(k); if (v) body.set(k, v); });
        const url = 'https://hakfala-leads.vercel.app/api/lead?k=hk7Qp2vR9sK4&src=' + encodeURIComponent(q.get('src') === 'bit' ? 'seminar-28-12-bit' : 'seminar-28-12');
        const data = body.toString();
        if (navigator.sendBeacon) navigator.sendBeacon(url, new Blob([data], { type: 'application/x-www-form-urlencoded' }));
        else fetch(url, { method: 'POST', keepalive: true, mode: 'no-cors', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: data }).catch(() => {});
      } catch { /* the CRM copy never blocks registration */ }
    };

    // Responder (request 40, 9.12): every registrant with an email joins the seminar lists; Responder sends the domain confirmation email
    const sendToResponder = lead => {
      if (!CFG.responderEndpoint || !lead.email) return;
      fetch(CFG.responderEndpoint, {
        method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ kind: 'seminar', name: lead.name, email: lead.email, phone: lead.phone })
      }).catch(err => console.warn('responder', err));
    };

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (field('company').value) return; // מלכודת לרובוטים
      const name = field('name').value.trim();
      const phone = field('phone').value.trim();
      if (!name) { say('איך קוראים לך?', true); field('name').focus(); return; }
      if (digits(phone).length < 9) { say('חסר מספר טלפון תקין', true); field('phone').focus(); return; }
      const payUrl = form.dataset.pay || '';
      if (payUrl && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field('email').value.trim())) { say('חסרה כתובת מייל תקינה', true); field('email').focus(); return; }
      const nl = form.querySelector('#lead-newsletter');
      if (nl && nl.required && !nl.checked) { say('כדי להירשם יש לסמן אישור קבלת עדכונים', true); nl.closest('.lead__check').classList.add('lead__check--bad'); nl.focus(); return; }
      if (nl) nl.closest('.lead__check').classList.remove('lead__check--bad');
      const lead = {
        name: name.slice(0, 80),
        phone: phone.slice(0, 20),
        service: (field('service') && field('service').value.slice(0, 60)) || null,
        message: (field('message') && field('message').value.trim().slice(0, 1000)) || null,
        email: (field('email') && field('email').value.trim().slice(0, 120)) || null,
        newsletter: Boolean(field('newsletter') && field('newsletter').checked),
        source: (field('source') && field('source').value.slice(0, 30)) || 'אתר'
      };
      if (field('seats')) lead.seats = Math.min(20, Math.max(1, parseInt(field('seats').value, 10) || 1));
      if (field('reason')) lead.reason = field('reason').value.trim().slice(0, 500) || null;
      if (field('paid') && field('paid').value === '1') lead.paid = true;
      sendToCrm(lead);
      sendToResponder(lead);
      button.disabled = true;
      say(payUrl ? 'שומר את הפרטים...' : 'שולח...');
      try {
        await addLead(lead);
        notifyMail(lead);
        form.querySelectorAll('.lead__field, .lead__check, .lead__submit, .lead__msg').forEach(el => { el.hidden = true; });
        form.querySelector('.lead__done').hidden = false;
        if (payUrl) location.href = payUrl; // הפרטים נשמרו, ממשיכים לדף התשלום
      } catch {
        // גם כשהשמירה נכשלה לא עוצרים את הנרשם: הפרטים בתור לשליחה חוזרת, והוא ממשיך לתשלום
        if (payUrl) { say('מעבירים אותך לתשלום...'); location.href = payUrl; return; }
        button.disabled = false;
        say('משהו השתבש. אפשר להתקשר או לשלוח וואטסאפ, ונחזור אליכם.', true);
      }
    });
  }

  // ---------- טעינה ----------
  async function init() {
    collectDefaults();
    try { Object.assign(state, await loadContent()); } catch { /* נשארים עם התוכן המקורי */ }
    apply(state);
    setupForm();
    flushPending().catch(() => {});

    if (new URLSearchParams(location.search).has('admin')) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'admin/admin.css';
      document.head.append(css);
      const js = document.createElement('script');
      js.src = 'admin/admin.js';
      document.body.append(js);
    }
  }

  window.LazySite = {
    CFG, LIVE, SHEET, STORE, THEME_VARS, defaults, state, current, apply, preview, intl, digits,
    demo: {
      getContent: () => readJSON(STORE.content, {}),
      setContent: c => writeJSON(STORE.content, c),
      getLeads: () => readJSON(STORE.leads, []),
      setLeads: l => writeJSON(STORE.leads, l),
      isSeeded: () => readJSON(STORE.seeded, false),
      markSeeded: () => writeJSON(STORE.seeded, true)
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
