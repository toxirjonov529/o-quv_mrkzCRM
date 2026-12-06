# O'quv Markaz — Telegram bot

Bot nima qiladi
- 📝 O'quvchi Telegramda guruhi uchun testlarni yechadi (A/B/C), natija CRM ga qaytadi
- 💳 Qarzdorlarga eslatma yuboradi (CRM tugmasi, `/eslatma` yoki har kuni avtomatik)
- 🏅 Sertifikatni o'quvchiga yuboradi (o'quvchi o'zi so'raydi yoki CRM dagi "📨 Botga" tugmasi)

## Ishga tushirish
1. Telegramda **@BotFather** → `/newbot` → token oling.
2. Kompyuterda **Node.js 18+** o'rnatilgan bo'lsin (`node -v`). Boshqa hech narsa o'rnatish shart emas.
3. `.env.example` ni `.env` deb nusxalang, `BOT_TOKEN` va `API_KEY` ni yozing.
4. `node server.js` ni ishga tushiring. "🤖 Bot ishga tushdi" chiqishi kerak.
5. CRM da **🤖 Telegram bot** bo'limi → server manzili (`http://localhost:3000`) va `API_KEY` ni kiriting → **🔄 Sinxronlash**.

## O'quvchi qanday ulanadi
Botga `/start` yozadi → "📱 Raqamni yuborish" tugmasini bosadi. Raqam CRM dagi o'quvchi telefoni bilan mos kelsa, ulanadi (faqat o'z raqamini yuborishi mumkin).

## Admin buyruqlari
`.env` dagi `ADMIN_IDS` ga o'z ID ngizni yozing (botga `/id` yuboring). Keyin: `/qarzdorlar`, `/eslatma`, `/stat`.

## Muhim
- CRM ma'lumotlari brauzerda turadi. Bot yangi ma'lumotni **Sinxronlash** bosilganda oladi (qarz, test, sertifikat o'zgarsa qayta sinxronlang).
- Bot 24/7 ishlashi uchun serverda (VPS, Railway, Render va h.k.) ishlatiladi. Serverni internetga ochsangiz `API_KEY` murakkab bo'lsin.
- CRM `https` saytda ochilsa, server ham `https` bo'lishi kerak (brauzer aralash so'rovni bloklaydi).
