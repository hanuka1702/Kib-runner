# קיבוצניק RUN — Telegram Mini App

אב-טיפוס מלא למשחק ריצה אינסופי בסגנון Chrome Dino, מותאם לטלגרם.

## מה יש בפנים
- בחירה בין חקלאי 👨🏻‍🌾 לחקלאית 👩🏻‍🌾
- קפיצה + החלקה
- מכשולים בסגנון צמחי חווה/עלים
- איסוף עלי קנאביס 🍃
- Power-ups: מגנט 🧲, ציפור/תעופה 🐦, מגן 🛡️
- מוזיקת רקע שנוצרת בדפדפן ללא קובץ MP3
- אותיות שבועיות המרכיבות "קיבוצניק"
- בונוס 50 נקודות בהשלמת המילה
- ניקוד מצטבר שבועי
- Leaderboard
- שבוע חדש מתחיל בשבת לפי Asia/Jerusalem
- זיהוי מאובטח של משתמש Telegram דרך initData
- Demo Mode עם הזנת username מחוץ לטלגרם

## הרצה מקומית
```bash
npm install
BOT_TOKEN="123456:ABC..." npm start
```
פתח:
http://localhost:3000

בלי BOT_TOKEN אפשר לשחק ב-Demo Mode באמצעות username.

## חיבור לטלגרם
1. צור Bot דרך BotFather.
2. העלה את הפרויקט לשרת HTTPS ציבורי (Render / Railway / Fly.io / VPS וכו').
3. הגדר משתנה סביבה `BOT_TOKEN`.
4. ב-BotFather הגדר Mini App / Menu Button ל-URL הציבורי.
5. פתח את המשחק מתוך הבוט.

## לפרודקשן
מומלץ להוסיף:
- Rate limiting
- חתימת run / anti-cheat רצינית יותר
- PostgreSQL במקום SQLite אם יש הרבה שחקנים
- גיבוי מסד נתונים
- endpoint אדמין ליצוא דירוגי שבוע
- בוט ששולח בכל שבת תוצאות לערוץ/לקבוצה