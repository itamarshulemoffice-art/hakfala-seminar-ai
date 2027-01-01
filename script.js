// הופעה עדינה בגלילה, ספירה לאחור ליום הסמינר, והעתקת המספר לביט.
// המחלקה js נוספת כבר בראש העמוד. בלי JavaScript, הכל מוצג כרגיל.
document.addEventListener('DOMContentLoaded', () => {
  // ---------- הופעה בגלילה, פעם אחת בלבד ----------
  const items = document.querySelectorAll('.rv');
  if (!('IntersectionObserver' in window)) {
    items.forEach(el => el.classList.add('in'));
  } else {
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
    items.forEach(el => io.observe(el));
  }

  // ---------- ספירה לאחור עד תחילת הסמינר (data-target) ----------
  const count = document.getElementById('countdown');
  if (count) {
    const start = new Date(count.dataset.target).getTime();
    const end = new Date(count.dataset.end).getTime();
    const units = {};
    count.querySelectorAll('[data-unit]').forEach(el => { units[el.dataset.unit] = el; });
    const two = n => String(n).padStart(2, '0');
    let timer = 0;
    const tick = () => {
      const now = Date.now();
      if (now >= end) { count.classList.add('count--over'); clearInterval(timer); return; }
      if (now >= start) { count.classList.add('count--live'); clearInterval(timer); return; }
      let left = Math.floor((start - now) / 1000);
      const d = Math.floor(left / 86400); left -= d * 86400;
      const h = Math.floor(left / 3600); left -= h * 3600;
      const m = Math.floor(left / 60); left -= m * 60;
      units.days.textContent = d;
      units.hours.textContent = two(h);
      units.minutes.textContent = two(m);
      units.seconds.textContent = two(left);
    };
    tick();
    timer = setInterval(tick, 1000);
  }

  // ---------- הטופס: עד שיש ענן, כל הרשמה נפתחת גם כהודעת וואטסאפ מוכנה לאיתמר ----------
  const form = document.getElementById('lead-form');
  if (form) {
    form.addEventListener('submit', () => {
      const v = n => (form.elements[n] && form.elements[n].value || '').trim();
      if (form.dataset.pay) return; // בדף הראשי ממשיכים ישר לתשלום, בלי וואטסאפ
      if (!v('name') || !v('phone')) return;
      const meta = document.querySelector('meta[name="lazy:whatsapp"]');
      const digits = ((meta && meta.getAttribute('content')) || '053-331-5315').replace(/\D/g, '');
      const intl = digits.startsWith('972') ? digits : '972' + digits.replace(/^0/, '');
      const text = ['היי איתמר, אני נרשם לסמינר של יום רביעי 6.1 בבית שמש.', 'שם: ' + v('name'), 'טלפון: ' + v('phone'), 'תשלום: ' + v('service'), v('email') ? 'אימייל: ' + v('email') : '', v('seats') ? 'מקומות: ' + v('seats') : '', v('reason') ? 'למה אני מגיע: ' + v('reason') : '', 'אישור דיוור: ' + (form.elements.newsletter && form.elements.newsletter.checked ? 'כן' : 'לא'), v('message') ? 'תחום: ' + v('message') : ''].filter(Boolean).join('\n');
      window.open('https://wa.me/' + intl + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
    });
  }

  // ---------- הרשמה סגורה: מאזור הניהול כותבים "סגור" ----------
  const regStatus = document.querySelector('.reg-status');
  const applyRegStatus = () => document.body.classList.toggle('reg-closed', (regStatus && regStatus.textContent.trim()) === 'סגור');
  if (regStatus) {
    applyRegStatus();
    new MutationObserver(applyRegStatus).observe(regStatus, { childList: true, characterData: true, subtree: true });
  }

  // ---------- הגיע מקבוצת וואטסאפ (go.html?g=N): המקור נשמר עם ההרשמה ----------
  try {
    const gq = new URLSearchParams(location.search).get('g');
    if (gq) sessionStorage.setItem('seminar-group', gq);
    const gid = gq || sessionStorage.getItem('seminar-group');
    const grp = (window.SEMINAR_GROUPS || []).find(x => x.id === gid);
    const srcField = form && form.elements.source;
    if (grp && srcField && /סמינר 4/.test(srcField.value)) srcField.value = ('סמינר 4 · ' + grp.name).slice(0, 30);
  } catch (e) { /* לא עוצרים את הדף */ }

  // ---------- קישור הרשמה למי ששילם בביט: ?src=bit ----------
  const src = new URLSearchParams(location.search).get('src');
  if (src === 'bit' && form) {
    if (form.elements.service) form.elements.service.value = 'שילמתי בביט';
    if (form.elements.source) form.elements.source.value = 'קישור ביט';
    const note = document.querySelector('.bit-note');
    if (note) note.hidden = false;
    setTimeout(() => { const el = document.getElementById('register'); if (el) el.scrollIntoView(); }, 300);
  }

  // ---------- העתקת המספר לביט ----------
  document.querySelectorAll('[data-copy-phone]').forEach(btn => {
    const label = btn.querySelector('span');
    const original = label ? label.textContent : '';
    btn.addEventListener('click', async () => {
      const phone = (document.querySelector('.move__phone') || {}).textContent || '';
      const digits = phone.replace(/\D/g, '');
      try {
        await navigator.clipboard.writeText(digits);
        if (label) label.textContent = 'הועתק: ' + phone.trim();
        btn.classList.add('is-done');
      } catch {
        if (label) label.textContent = phone.trim();
      }
      setTimeout(() => { if (label) label.textContent = original; btn.classList.remove('is-done'); }, 2600);
    });
  });

  // ---------- הסרטון: כשמנגנים, הקול נכנס ----------
  const video = document.querySelector('.phone__video');
  if (video) video.addEventListener('play', () => { video.muted = false; }, { once: true });

  // ---------- כל כפתורי ההרשמה מובילים לטופס הפרטים, ומשם לתשלום ----------
  document.querySelectorAll('[data-go-form]').forEach(btn => btn.addEventListener('click', e => {
    const f = document.getElementById('lead-form');
    if (!f) return;
    e.preventDefault();
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const first = f.elements.name;
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 450);
  }));

  // ---------- הכפתור הצף יורד כשהטופס על המסך, כדי לא להסתיר את כפתור השליחה ----------
  const sticky = document.querySelector('.sticky-cta');
  const regBox = document.getElementById('lead-form') || document.querySelector('.price'); // בלי טופס: הכפתור הצף יורד ליד כרטיס המחיר
  if (sticky && regBox && 'IntersectionObserver' in window) {
    new IntersectionObserver(es => es.forEach(en => sticky.classList.toggle('is-off', en.isIntersecting)), { threshold: 0.05 }).observe(regBox);
  }

  // ---------- סרטוני העדויות: לחיצה על התמונה מנגנת, ורק סרטון אחד מתנגן בכל רגע ----------
  const allVideos = Array.from(document.querySelectorAll('video'));
  document.querySelectorAll('.tcard__poster').forEach(btn => {
    btn.addEventListener('click', () => {
      const box = btn.parentElement;
      const yt = box.dataset.yt;
      if (yt) {
        // מנגנים מיוטיוב: נטען רק בלחיצה, כדי שהדף יישאר מהיר
        allVideos.forEach(o => { if (!o.paused) o.pause(); });
        box.innerHTML = '<iframe src="https://www.youtube.com/embed/' + yt + '?autoplay=1&playsinline=1&rel=0&modestbranding=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="עדות"></iframe>';
        return;
      }
      if (box.dataset.mp4) {
        // קובץ וידאו ישיר: נטען רק בלחיצה
        allVideos.forEach(o => { if (!o.paused) o.pause(); });
        const nv = document.createElement('video');
        nv.src = box.dataset.mp4; nv.controls = true; nv.playsInline = true;
        nv.setAttribute('controlslist', 'nodownload');
        box.replaceChildren(nv);
        allVideos.push(nv);
        nv.addEventListener('play', () => { allVideos.forEach(o => { if (o !== nv && !o.paused) o.pause(); }); });
        const pr = nv.play(); if (pr && pr.catch) pr.catch(() => {});
        return;
      }
      const v = box.querySelector('video');
      btn.hidden = true;
      if (v) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
    });
  });
  allVideos.forEach(v => v.addEventListener('play', () => {
    allVideos.forEach(o => { if (o !== v && !o.paused) o.pause(); });
  }));
});
