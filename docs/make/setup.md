# חיבור פושטקים ל־Grow דרך Make

התרחישים מיועדים ל־Sandbox. הסליקה החדשה כבויה כברירת מחדל. מספיק חיבור Grow הרשמי ב־Make עם מזהה העסק, טלפון ו־OTP. את ה־OTP מזינים בחלון Grow. אין צורך לרכוש Light API, להזין userId או pageCode, או להשתמש ב־Make an API Call.

כתובת היעד של תרחיש ההתראות בענף הבדיקה היא `https://puhtakim-site-git-codex-grow-make-pushtakim.vercel.app/api/payments/make/notify`. ערך MAKE_RETURN_ORIGIN הוא `https://puhtakim-site-git-codex-grow-make-pushtakim.vercel.app`. שתי כתובות הקליטה ב־Make נוצרות בחשבון שלך בעת יצירת ה־webhooks.

## 1. פתיחת החיבור והכנת התרחישים

ב־Make פתחו Scenarios → Create a new scenario. בתפריט של עורך התרחיש בחרו Import Blueprint. ייבאו את create-link-starter.json לתרחיש ראשון ואת notify-starter.json לתרחיש שני. אלה שלדים חלקיים, לא יצוא מחשבון מחובר. הייבוא טרם נבדק בחשבון עסקי. אם גרסת העורך אינה מקבלת שלד, אפשר להוסיף ידנית את המודולים שלהלן. השאירו Scheduling כבוי בזמן ההקמה. שמרו סודות בחיבורי Make ובכספת Vercel. השתמשו בנתונים בדויים והגדירו Data is confidential בתרחישים.

בתרחיש השני הוסיפו כטריגר Grow → Notify URL Webhook. צרו webhook בחשבון הבדיקות והעתיקו את הכתובת שהוקצתה ל־Notify URL של התרחיש הראשון. במודול Grow הראשון שמבקש חיבור לחצו Create a connection → Grow Sandbox. הזינו את מזהה העסק ואת הטלפון המקושר, לחצו Save והשלימו OTP. בחרו באותו חיבור בכל מודולי Grow. אם חשבון הבדיקות אינו זמין בחיבור הזה, בקשו מ־Grow לאפשר Grow Sandbox דרך Make.

## 2. תרחיש יצירת קישור

1. ב־Webhooks → Custom webhook לחצו Add, הפעילו API key authentication ושמרו את מפתח ה־webhook. העתיקו את כתובת ה־HTTPS ואת המפתח לשדות Vercel בטבלה בהמשך. לפושטקים יש חוזה JSON משלו. הדוגמה הבאה מתארת את בקשת האתר, ולא שמות שדות פנימיים של Grow.
2. בין הטריגר לתגובה הוסיפו Grow → Create Payment Link. הגדירו Sending Mode = none, Charge Type = regular charge, Payment Type = payments ותשלום יחיד. הגדירו Notify URL לכתובת הטריגר בתרחיש השני. הגדירו Success URL מתוך successUrl.
3. מפו Full Name ל־payer.fullName ו־Phone ל־payer.phone. Grow דורשת שם פרטי ומשפחה באורך שני תווים לפחות לכל אחד. אל תמפו הצהרה רפואית, תאריך לידה, טופס, הערות או פרטי כרטיס. Title מקבל title. ל־Custom Field 1 מפו orderId.
4. תחת Products הוסיפו פריט אחד. Product Name מקבל title, Price מקבל unitPrice, Quantity מקבל quantity. בחרו VAT Type לפי העסק. בדקו בסל הבדיקות שהמחיר הסופי כולל כל מס ושכמות וסכום לא ניתנים לשינוי. בתשלום יחסי יש פריט חבילה אחד עם מחיר סופי, ומספר המפגשים בתיאור.
5. הפעילו Run once עם קלט בדיקה. פתחו את בועת הפלט של Create Payment Link ובחרו באמצעות בורר המיפוי את כתובת התשלום ואת המזהה היציב של הקישור בפועל. שמרו דוגמת פלט מושחרת ללא טוקנים. ב־Webhooks → Webhook response בחרו 200, כותרת Content-Type בערך application/json, ומפו אל החוזה של האתר: orderId מהבקשה, paymentUrl ו־linkId מהפלט. linkId חייב להיות מחרוזת. החליפו את תגובת ה־503 שבשלד רק לאחר המיפוי. אם המודול נכשל או מחזיר פלט חסר, החזירו שגיאה. אין להריץ שוב אוטומטית את Create Payment Link אחרי timeout לא ברור.

דוגמת קלט של האתר לשלב זיהוי המבנה (successUrl בבדיקה חייב להצביע על ה־Preview האמיתי):

```json
{"orderId":"PT-DUBNOV-00000000000000000000000000000000","groupId":"dubnov-kids","product":"single","title":"שלושה אימונים באוקטובר","quantity":3,"unitPrice":90,"total":270,"currency":"ILS","payer":{"fullName":"ישראל בדיקה","phone":"0500000000"},"successUrl":"https://preview.example.test/classes/dubnov-kids/quick-payment/complete"}
```

## 3. תרחיש התראה ואישור

1. ב־Run once תעדו את שמות השדות המדויקים ב־Notify URL Webhook לאחר עסקת כרטיס בדיקה. דוגמאות Grow ל־webhooks של דפים קבועים, מנויים וחשבוניות הן חוזים שונים. אין להעתיק מהן שמות שדות כאילו אומתו במודול הזה.
2. בקשו מ־Grow לאשר כיצד הטריגר מאמת שההודעה אכן מגיעה מ־Grow. אם נדרש בירור נוסף, בדקו את Grow → Get Payment Link Info בחיבור ה־Sandbox לגבי אותו קישור. ודאו שיש ראיה מוסמכת לעסקה ששולמה המשייכת אותה לאותו חשבון, קישור והזמנה, כולל המטבע, הסכום ומזהה העסקה. חתימה או סוד של Make כלפי האתר מאמתים רק את Make. אם המקור או אחד מנתוני העסקה אינם בני אימות, השאירו את עדכון התשלום מושבת. אל תקבעו מטבע, סכום או סטטוס מתוך בקשת האתר או כקבועים במקום ראיה מהספק.
3. חברו HTTP → Make a request. כתובת היעד היא כתובת ה־Preview המוגן בצירוף `/api/payments/make/notify`. בחרו POST, application/json, והגדירו Authorization בערך Bearer ואחריו סוד ההתראות הפרטי. הפעילו טיפול בשגיאות HTTP ואל תעקבו אחרי הפניות למסך כניסה. נדרש נתיב מורשה לתעבורת שרת־לשרת השומר על הגנות ה־Preview. בדקו את הגישה מול Vercel לפני העסקה. כתובת URL זמנית לשיתוף Preview אינה אישור לשרת Make.
4. מפו את שדות הפלט שאומתו אל JSON של האתר. orderId הוא Custom Field 1 שהוחזר עבור העסקה, linkId הוא אותו מזהה קישור שהוחזר ביצירה, status הוא paid רק עבור סטטוס סופי ששולם, transactionId הוא מזהה העסקה, currency הוא קוד המטבע המאומת, amountAgorot הוא סכום העסקה באגורות כמספר שלם. receiptNumber הוא שדה אופציונלי ממסמך מאומת הקשור לאותה עסקה. אל תשלחו את כל פלט Grow. מסמכי העסק מוגדרים ב־Grow. אם הטריגר אינו נותן מספר קבלה, השאירו אותו חסר ובדקו בנפרד את המסמך שהופק.
   בנו את הגוף עם מבנה JSON מטופס כדי לשמור על טיפוסים ולצטט טקסט נכון. אם מתקבל סטטוס ספק מאומת של ביטול או כישלון, אפשר למפות cancelled או failed עם אותם מזהים וסכום. האתר שומר את האירוע לבירור וממתין לאישור סופי לפני הקניית אימונים. סגירת דפדפן אינה אירוע ספק.
5. לאחר HTTP 200 ותשובה `{"result":"recorded"}` בלבד הפעילו Grow → Approve Transaction. מפו את הפרטים הדרושים מתוך פלט הטריגר לפי העורך. החזירו הודעה כפולה לאותו נתיב. הוא מתיר אישור חוזר לאותה עסקה בלי להוסיף זכויות. אם אישור Grow נכשל, נסו שוב את שלב האישור על אותה עסקה, בלי ליצור קישור נוסף. Grow מתעדת ניסיונות מסירה נוספים אחרי כ־10, 20 ו־30 דקות.
6. במקרה של 409 או 422 שמרו את ההרצה לבירור לפי מזהי הזמנה ועסקה בלבד. בדקו הזמנה, מטבע, סכום ובעלות על הקישור לפני ניסיון נוסף. אם ההתראה הגיעה לפני שתשובת יצירת הקישור נשמרה, נסו שוב אותה הודעה לאחר שמירת המזהה. כאשר קרדיטי Make נגמרים בדקו Incomplete executions, מצב התרחישים ויתרת הקרדיטים. השלימו בירור מול Grow לפני יצירת קישור חלופי.

## 4. הגדרות ב־Vercel

ב־Project → Settings → Environment Variables בחרו **Preview** והענף **codex/grow-make** בלבד.

| משתנה | ערך |
|---|---|
| MAKE_CREATE_WEBHOOK_URL | הכתובת שהוקצתה ל־Custom webhook בתרחיש הראשון, כסוד |
| MAKE_CREATE_API_KEY | מפתח אותו webhook, כסוד |
| MAKE_NOTIFY_SECRET | סוד אקראי נפרד באורך 32 תווים לפחות, תואם לכותרת Authorization בתרחיש השני |
| MAKE_RETURN_ORIGIN | מקור ה־HTTPS של ה־Preview שבו פותחים את ההזמנה, ללא נתיב או לוכסן סופי |
| GROW_PAYMENT_MODE | sandbox |
| MAKE_CHECKOUT_ENABLED | true רק לאחר חיבור מסד בדיקות מבודד ומיפוי יצירת הקישור |
| MAKE_NOTIFY_VERIFIED | false עד אימות מקור ההודעה והחוזה בפועל. לאחר מכן true ב־Preview בלבד |
| KV_REST_API_URL, KV_REST_API_TOKEN | חיבור למסד בדיקות ריק והרשאת כתיבה לאותו מסד |
| ADMIN_USERNAME, ADMIN_PASSWORD | חשבון מנהל בדיקה בענף |
| DUBNOV_SESSION_DATES | רשימת תאריכי אימון בפורמט YYYY-MM-DD, מופרדים בפסיקים. נדרש לוח עדכני לחישוב מחזור חדש |

בצעו Redeploy ל־Preview לאחר שינוי משתנים. השלימו רישום בדוי, פתחו את מסלול האימונים הבודדים, בחרו 3 אימונים ואמתו 270 ₪ גם ב־Grow. השתמשו בכרטיס הבדיקה הרגיל שבתיעוד. ארנקים חיצוניים עלולים לחייב גם ב־Sandbox. השוו קבלה, מזהה עסקה, סטטוס ושורה אחת בלוח הניהול. בדקו גם ביטול, התראה מאוחרת וכפולה, רישום משולם שכבר ניסה לרכוש ניסיון ומחיר יחסי. זמן שמירת כתובת בצד האתר אינו מוכיח שקישור Grow פקע. בדקו ב־Grow שקישור שכבר שולם אינו מאפשר חיוב נוסף.

## מקורות

- https://developers.grow.business/docs/grow-app-for-make
- https://www.make.com/en/integrations/grow
- https://developers.grow.business/docs/webhooks
