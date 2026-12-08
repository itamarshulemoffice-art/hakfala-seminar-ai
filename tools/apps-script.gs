// סמינר "מנגנוני הכפלה עסקית בעידן ה-AI" · הכפלה עסקית
// סקריפט בחשבון Google של איתמר. שלושה תפקידים:
//   1. הרשמה מהאתר (token): רושם שורה בגיליון ושולח מייל תודה למי ששילם.
//   2. הדשבורד (key): רשימת הנרשמים, סימון "רכש", סטטוס, סל מחזור, הוספה ידנית.
//   3. תוכן האתר: טקסטים שנערכו בדשבורד וסגירת ההרשמה, בגיליון "תוכן האתר".
// פרסום: Deploy > Manage deployments > עריכה > גרסה חדשה. הכתובת נשארת אותה כתובת (config.js: mailEndpoint).

const TOKEN = 'D4Goxp3JWXCmTCgk_BYIE1IE';      // האתר שולח אותו עם כל הרשמה
const ADMIN_KEY = 'ADMIN_KEY_HERE';            // מפתח הניהול שמקלידים בדשבורד. הערך האמיתי נמצא רק בסקריפט הפרוס בחשבון Google, לא בקוד הציבורי.
const SHEET_NAME = 'נרשמים סמינר 3.12';
const CONTENT_SHEET = 'תוכן האתר';
const SITE = 'https://itamarshulem.co.il/seminar/';
const SENDER_NAME = 'איתמר שולם · הכפלה עסקית';
const PHONE = '053-331-5315';
const HEADERS = ['זמן', 'שם', 'טלפון', 'אימייל', 'מקומות', 'תשלום', 'למה מגיע', 'אישור דיוור', 'מקור', 'הערה', 'רכש', 'סטטוס', 'נמחק', 'מזהה'];

// ---------- כניסות ----------
function doPost(e) {
  try {
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (p.action) return admin(p);
    if (p.token !== TOKEN) return out({ ok: false, error: 'token' });
    const lead = {
      name: p.name, phone: p.phone, email: p.email, seats: p.seats, service: p.service, reason: p.reason,
      newsletter: Boolean(p.newsletter), source: p.source || 'אתר', message: p.message,
      paid: p.paid === true || p.paid === '1' || p.source === 'לאחר תשלום', status: 'חדש'
    };
    const saved = withLock(() => appendLead(lead));
    let mailed = false;
    if (lead.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email) && lead.source === 'לאחר תשלום') {
      sendThanks(lead);
      mailed = true;
    }
    return out({ ok: true, mailed: mailed, id: saved.id });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  try {
    const q = (e && e.parameter) || {};
    if (q.action === 'content') return out({ ok: true, content: readContent() });
    if (q.action === 'hit') return out(logHit(q.g, q.t));
    if (q.action === 'clicks') {
      if (q.key !== ADMIN_KEY) return out({ ok: false, error: 'key' });
      return out({ ok: true, clicks: countClicks() });
    }
    if (q.action === 'list') {
      if (q.key !== ADMIN_KEY) return out({ ok: false, error: 'key' });
      return out({ ok: true, leads: listLeads() });
    }
    return out({ ok: true, service: 'hakfala-seminar-ai' });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

// פעולות הדשבורד. כולן דורשות את מפתח הניהול.
function admin(p) {
  if (p.key !== ADMIN_KEY) return out({ ok: false, error: 'key' });
  return withLock(() => {
    if (p.action === 'list') return out({ ok: true, leads: listLeads() });
    if (p.action === 'add') {
      const lead = p.lead || {};
      if (!lead.name) return out({ ok: false, error: 'name' });
      lead.source = lead.source || 'ידני';
      lead.status = lead.status || 'חדש';
      return out({ ok: true, lead: appendLead(lead) });
    }
    if (p.action === 'update') {
      const sh = getSheet();
      const r = findRow(sh, p.id);
      if (!r) return out({ ok: false, error: 'notfound' });
      const patch = p.patch || {};
      if ('paid' in patch) sh.getRange(r, 11).setValue(patch.paid ? 'כן' : 'לא');
      if ('status' in patch) sh.getRange(r, 12).setValue(String(patch.status || 'חדש'));
      if ('deleted_at' in patch) sh.getRange(r, 13).setValue(patch.deleted_at ? String(patch.deleted_at) : '');
      return out({ ok: true });
    }
    if (p.action === 'purge') {
      const sh = getSheet();
      const r = findRow(sh, p.id);
      if (r) sh.deleteRow(r);
      return out({ ok: true });
    }
    if (p.action === 'setContent') {
      writeContent(p.map || {});
      return out({ ok: true });
    }
    return out({ ok: false, error: 'action' });
  });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ---------- הגיליון ----------
function spreadsheet() {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const id = props.getProperty('sheetId');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(SHEET_NAME);
    props.setProperty('sheetId', ss.getId());
  }
  return ss;
}

function getSheet() {
  const sh = spreadsheet().getSheets()[0];
  // כותרות: משלימים עמודות שחסרות (הגיליון נוצר בגרסה קודמת עם 10 עמודות)
  const have = sh.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  HEADERS.forEach((h, i) => { if (!have[i]) sh.getRange(1, i + 1).setValue(h); });
  if (!sh._ready) {
    sh.setFrozenRows(1);
    sh.setRightToLeft(true);
    // טלפון, "נמחק" ו"מזהה" נשמרים כטקסט, כדי שלא יאבדו את האפס בהתחלה
    sh.getRange('C:C').setNumberFormat('@');
    sh.getRange('M:N').setNumberFormat('@');
    sh._ready = true;
  }
  return sh;
}

function newId() {
  return Utilities.getUuid().slice(0, 8);
}

function rowOf(lead, id) {
  return [
    new Date(), lead.name || '', String(lead.phone || ''), lead.email || '',
    Math.min(20, Math.max(1, parseInt(lead.seats, 10) || 1)), lead.service || '', lead.reason || '',
    lead.newsletter ? 'כן' : 'לא', lead.source || '', lead.message || '',
    lead.paid ? 'כן' : 'לא', lead.status || 'חדש', '', id
  ];
}

function appendLead(lead) {
  const sh = getSheet();
  const id = newId();
  const row = rowOf(lead, id);
  const r = sh.getLastRow() + 1;
  sh.getRange(r, 1, 1, row.length).setValues([row]);
  return fromRow(row);
}

function findRow(sh, id) {
  if (!id) return 0;
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const ids = sh.getRange(2, 14, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}

function listLeads() {
  const sh = getSheet();
  const last = sh.getLastRow();
  if (last < 2) return [];
  const values = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  const leads = [];
  values.forEach((row, i) => {
    if (!row[1] && !row[2]) return; // שורה ריקה
    if (!row[13]) { row[13] = newId(); sh.getRange(i + 2, 14).setValue(row[13]); }
    leads.push(fromRow(row));
  });
  leads.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return leads;
}

function toIso(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? String(v) : d.toISOString();
}

function fromRow(row) {
  let phone = String(row[2] || '');
  if (/^\d{8,9}$/.test(phone) && phone[0] !== '0') phone = '0' + phone; // האפס נעלם כשהגיליון שמר מספר
  return {
    id: String(row[13]),
    created_at: toIso(row[0]) || new Date().toISOString(),
    name: String(row[1] || ''),
    phone: phone,
    email: row[3] ? String(row[3]) : null,
    seats: Math.max(1, parseInt(row[4], 10) || 1),
    service: row[5] ? String(row[5]) : null,
    reason: row[6] ? String(row[6]) : null,
    newsletter: String(row[7]) === 'כן',
    source: String(row[8] || ''),
    message: row[9] ? String(row[9]) : null,
    paid: String(row[10]) === 'כן',
    status: String(row[11] || 'חדש'),
    deleted_at: row[12] ? toIso(row[12]) : null
  };
}

// ---------- קליקים מקבוצות הוואטסאפ (go.html) ----------
// כל לחיצה על קישור של קבוצה נרשמת בגיליון "קליקים": זמן, קבוצה, יעד (s = דף, w = וואטסאפ).
const CLICKS_SHEET = 'קליקים';
function clicksSheet() {
  const ss = spreadsheet();
  let sh = ss.getSheetByName(CLICKS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CLICKS_SHEET);
    sh.getRange('B:C').setNumberFormat('@');
    sh.appendRow(['זמן', 'קבוצה', 'יעד']);
    sh.setFrozenRows(1);
    sh.setRightToLeft(true);
  }
  return sh;
}
function logHit(g, t) {
  g = String(g || '');
  t = String(t || '');
  if (!/^\d{1,3}$/.test(g) || (t !== 's' && t !== 'w')) return { ok: false, error: 'bad' };
  withLock(() => clicksSheet().appendRow([new Date(), g, t]));
  return { ok: true };
}
function countClicks() {
  const sh = clicksSheet();
  const last = sh.getLastRow();
  const res = {};
  if (last < 2) return res;
  sh.getRange(2, 2, last - 1, 2).getValues().forEach(([g, t]) => {
    g = String(g); t = String(t);
    if (!res[g]) res[g] = { s: 0, w: 0 };
    if (t === 's' || t === 'w') res[g][t]++;
  });
  return res;
}

// ---------- תוכן האתר (טקסטים שנערכו בדשבורד, סגירת ההרשמה) ----------
function contentSheet() {
  const ss = spreadsheet();
  let sh = ss.getSheetByName(CONTENT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CONTENT_SHEET);
    sh.getRange('A:B').setNumberFormat('@');
    sh.appendRow(['מפתח', 'ערך']);
    sh.setFrozenRows(1);
    sh.setRightToLeft(true);
  }
  return sh;
}

function readContent() {
  const sh = contentSheet();
  const last = sh.getLastRow();
  if (last < 2) return {};
  const map = {};
  sh.getRange(2, 1, last - 1, 2).getValues().forEach(([k, v]) => { if (k) map[String(k)] = String(v); });
  return map;
}

function writeContent(patch) {
  const map = readContent();
  Object.keys(patch).forEach(k => {
    const v = patch[k];
    if (v === null || v === undefined) { delete map[k]; return; }
    const s = String(v);
    if (s.length > 45000) throw new Error('הערך ארוך מדי לגיליון: ' + k);
    map[k] = s;
  });
  const sh = contentSheet();
  const rows = Object.keys(map).sort().map(k => [k, map[k]]);
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, 2).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 2).setValues(rows);
}

// ---------- מייל תודה ----------
function sendThanks(p) {
  const first = String(p.name || '').trim().split(/\s+/)[0] || 'היי';
  const seats = Number(p.seats) > 1 ? ' (' + p.seats + ' מקומות)' : '';
  const subject = 'רשום. נתראה ביום חמישי ב-9:00 בדיוק · סמינר מנגנוני הכפלה עסקית';
  const gcal = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('סמינר מנגנוני הכפלה עסקית בעידן ה-AI · איתמר שולם') +
    '&dates=20261203T070000Z/20261203T140000Z&details=' + encodeURIComponent('יום שלם עם איתמר שולם והצוות. 9:00 עד 16:00. חניה לאורך פארק איילון. ' + SITE + 'register.html') +
    '&location=' + encodeURIComponent("בית גוטפלוס, נחל גילה 4, רמת בית שמש א'") + '&ctz=Asia/Jerusalem';
  const waze = 'https://waze.com/ul?q=' + encodeURIComponent('נחל גילה 4 בית שמש') + '&navigate=yes';

  const html = `
<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#000;max-width:600px;margin:0 auto">
  <div style="background:#000;color:#fff;padding:28px 24px;border-radius:16px 16px 0 0">
    <div style="font-size:13px;color:#E6CB72;font-weight:bold">אישור הרשמה · יום חמישי 3.12</div>
    <div style="font-size:30px;font-weight:900;margin-top:6px">${esc(first)}, אתה רשום${seats}.</div>
    <div style="color:#ddd;margin-top:6px">תודה על התשלום. עכשיו רק להגיע בזמן.</div>
  </div>
  <div style="border:2px solid #E6CB72;border-top:0;padding:24px;border-radius:0 0 16px 16px">
    <div style="background:#000;color:#fff;padding:16px 18px;border-radius:12px;margin-bottom:20px">
      <span style="font-size:28px;font-weight:900;color:#E6CB72">9:00</span>
      <b style="font-size:18px;margin-right:10px">האירוע מתחיל ב-9:00 בדיוק. לא לאחר.</b>
      <div style="color:#ddd;font-size:14px;margin-top:4px">הגיעו 10 דקות לפני: חניה, הליכה קצרה, קפה. מי שמאחר מפספס את הפתיחה.</div>
    </div>

    <p style="margin:0 0 6px"><b>מתי:</b> יום חמישי 3.12.2026, 9:00 עד 16:00</p>
    <p style="margin:0 0 6px"><b>איפה:</b> בית גוטפלוס, נחל גילה 4, רמת בית שמש א'. הכניסה בסוף החניה.</p>
    <p style="margin:0 0 6px"><b>חניה:</b> לאורך פארק איילון (רחוב נחל איילון), והליכה של כ-3 דקות. לא חונים בחניה הצמודה למתחם.</p>
    <p style="margin:0 0 16px"><b>אוכל:</b> יש. אוכל וכיבוד לאורך כל היום.</p>

    <p style="margin:0 0 6px"><b>בתחבורה ציבורית</b></p>
    <ul style="margin:0 0 16px;padding-right:20px">
      <li><b>מירושלים:</b> קו 617 עד "איילון" ואז 11/14/15 · קו 600 עד נחל איילון ואז 3/13/17/23/4א · קו 618 עד נחל רביבים ואז 3/13/17.</li>
      <li><b>מביתר עילית:</b> קווים 128 או 148 עד נחל איילון, והליכה של כ-5 דקות.</li>
      <li><b>מתוך בית שמש:</b> קווים 14/15/25 עד נחל לוז.</li>
    </ul>

    <p style="margin:0 0 20px">
      <a href="${waze}" style="display:inline-block;background:#E6CB72;color:#000;font-weight:bold;padding:10px 18px;border-radius:999px;text-decoration:none;margin:0 0 8px 8px">נווט ב-Waze</a>
      <a href="${gcal}" style="display:inline-block;background:#000;color:#fff;font-weight:bold;padding:10px 18px;border-radius:999px;text-decoration:none;margin:0 0 8px 8px">הוסף ליומן Google</a>
      <a href="${SITE}register.html#arrive" style="display:inline-block;border:2px solid #000;color:#000;font-weight:bold;padding:8px 18px;border-radius:999px;text-decoration:none;margin:0 0 8px 8px">מפה ופרטי הגעה</a>
    </p>

    <p style="margin:0 0 6px;color:#444;font-size:14px">שאלות? וואטסאפ: <a href="https://wa.me/972533315315" style="color:#000;font-weight:bold">${PHONE}</a></p>
    <p style="margin:18px 0 0;font-weight:900;font-size:18px">לא משחקים בעסק. מנצחים.<br><span style="font-weight:normal;font-size:15px;color:#444">איתמר שולם · הכפלה עסקית</span></p>
  </div>
</div>`;

  const plain = `${first}, אתה רשום${seats}.
האירוע מתחיל ב-9:00 בדיוק, לא לאחר. הגיעו 10 דקות לפני.
מתי: יום חמישי 3.12.2026, 9:00 עד 16:00
איפה: בית גוטפלוס, נחל גילה 4, רמת בית שמש א'. הכניסה בסוף החניה.
חניה: לאורך פארק איילון, לא בחניה הצמודה למתחם.
מירושלים: קו 617 (ואז 11/14/15), קו 600 (ואז 3/13/17/23/4א), קו 618 (ואז 3/13/17). מביתר: 128/148. בבית שמש: 14/15/25.
מפה, יומן ופרטי הגעה: ${SITE}register.html#arrive
שאלות: ${PHONE}
איתמר שולם · הכפלה עסקית`;

  GmailApp.sendEmail(p.email, subject, plain, { htmlBody: html, name: SENDER_NAME });
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// להרצה ידנית פעם אחת מהעורך, כדי לאשר את ההרשאות ולבדוק: שולח מייל בדיקה לכתובת של החשבון.
function testThanks() {
  const me = Session.getActiveUser().getEmail();
  sendThanks({ name: 'בדיקה', email: me, seats: 1, source: 'לאחר תשלום' });
  getSheet();
}
