// חיבור ל-Supabase.
// כל עוד השדות ריקים, האתר עובד ב"מצב הדגמה": הפניות והשינויים נשמרים רק בדפדפן הזה.
// אחרי שמחברים פרויקט Supabase, ממלאים כאן את כתובת הפרויקט ואת המפתח הציבורי (publishable / anon).
// המפתח הציבורי מיועד להיות גלוי באתר. אף פעם לא שמים כאן את המפתח הסודי (service_role / secret).
window.SITE_CONFIG = {
  supabaseUrl: '',
  supabaseKey: '',
  // מייל תודה וגיליון נרשמים: כתובת ה-Web app של הסקריפט בחשבון Google של איתמר (Apps Script), והמפתח שמופיע בתוכו.
  // רב מסר (בקשה 40, 9.12.2026): כל נרשם שהשאיר מייל נשלח לכאן, ורב מסר שולח לו את מייל אישור ההרשמה מכתובת הדומיין.
  responderEndpoint: 'https://itamarshulem.co.il/seker/api',
  mailEndpoint: 'https://script.google.com/macros/s/AKfycbzhOnbxIvgNnCUzyqSHXINhRYNnOxnfCKs3Dp6gyXIaAYSUGGXJAUagr2L-tBoQJ2-dOw/exec',
  mailToken: 'D4Goxp3JWXCmTCgk_BYIE1IE'
};
