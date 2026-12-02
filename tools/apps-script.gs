// סמינר "מנגנוני הכפלה עסקית בעידן ה-AI" · הכפלה עסקית
// סקריפט בחשבון Google של איתמר: מקבל הרשמה מהאתר, רושם אותה בגיליון, ושולח מייל תודה מהמייל של איתמר.
// פרסום: Deploy > New deployment > Web app > Execute as: Me · Who has access: Anyone.
// הכתובת שמתקבלת נכנסת ל-config.js של האתר (mailEndpoint), יחד עם ה-TOKEN.

const TOKEN = 'D4Goxp3JWXCmTCgk_BYIE1IE';
const SHEET_NAME = 'נרשמים סמינר 3.12';
const SITE = 'https://itamarshulemoffice-art.github.io/hakfala-seminar-ai/';
const SENDER_NAME = 'איתמר שולם · הכפלה עסקית';
const PHONE = '053-331-5315';

function doPost(e) {
  try {
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (p.token !== TOKEN) return out({ ok: false, error: 'token' });
    const row = [new Date(), p.name || '', p.phone || '', p.email || '', p.seats || 1, p.service || '', p.reason || '', p.newsletter ? 'כן' : 'לא', p.source || '', p.message || ''];
    getSheet().appendRow(row);
    let mailed = false;
    if (p.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email) && p.source === 'לאחר תשלום') {
      sendThanks(p);
      mailed = true;
    }
    return out({ ok: true, mailed: mailed });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function doGet() {
  return out({ ok: true, service: 'hakfala-seminar-ai' });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function getSheet() {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const id = props.getProperty('sheetId');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(SHEET_NAME);
    props.setProperty('sheetId', ss.getId());
    const sh = ss.getActiveSheet();
    sh.appendRow(['זמן', 'שם', 'טלפון', 'אימייל', 'מקומות', 'תשלום', 'למה מגיע', 'אישור דיוור', 'מקור', 'הערה']);
    sh.setFrozenRows(1);
    sh.setRightToLeft(true);
  }
  return ss.getActiveSheet();
}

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
