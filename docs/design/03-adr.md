# Arxitektura qarorlari (ADR)

Dec 8, 2026 · @Azizbee

## ADR ro'yxati

19 ta qarorning hammasi qabul qilingan: 15 tasini egasi 2026-12-08..09 da tasdiqladi, 4 tasi tasdiqlangan biznes talablaridan to'g'ridan-to'g'ri kelib chiqadi. 2026-12-15 da egasi mobil ilova uchun Flutter o'rniga React Native'ni tanladi: ADR-001 va ADR-008 o'rniga ADR-020 amal qiladi.

| ADR | Qaror | Holat | Asos |
| --- | --- | --- | --- |
| ADR-001 | ~~Mobil ilova — Flutter~~ | O'zgartirildi (ADR-020) | Egasi tasdiqladi; 2026-12-15 egasi React Native'ni tanladi |
| ADR-002 | Web panel — React / Next.js | Qabul qilingan | Egasi tasdiqladi |
| ADR-003 | Backend — NestJS (TypeScript) | Qabul qilingan | Egasi tasdiqladi |
| ADR-004 | Baza — PostgreSQL, ORM — Prisma | Qabul qilingan | Egasi tasdiqladi |
| ADR-005 | Multi-tenant — bitta baza, company\_id + RLS | Qabul qilingan | Egasi tasdiqladi |
| ADR-006 | Hosting — Railway (backend, baza) + Vercel (web) | Qabul qilingan | Egasi tasdiqladi |
| ADR-007 | Monorepo | Qabul qilingan | Egasi tasdiqladi |
| ADR-008 | ~~Flutter holat boshqaruvi — Riverpod~~ | O'zgartirildi (ADR-020) | Egasi tasdiqladi; 2026-12-15 egasi React Native'ni tanladi |
| ADR-009 | SMS — Eskiz.uz | Qabul qilingan | Egasi tasdiqladi |
| ADR-010 | Faqat onlayn ishlash | Qabul qilingan | Egasi tasdiqladi (Bosqich 0) |
| ADR-011 | Hujjatga asoslangan hisob, o'chirmasdan bekor qilish | Qabul qilingan | Biznes talabi (FR-OMB-03, FR-TIZ-05) |
| ADR-012 | FIFO partiya tannarxi | Qabul qilingan | Biznes talabi (FR-SAV-11) |
| ADR-013 | Har hujjatda valyuta va kurs, CBU kursi | Qabul qilingan | Biznes talabi (FR-HIS-01..04) |
| ADR-014 | Ruxsatga asoslangan kirish nazorati (RBAC) | Qabul qilingan | Biznes talabi (V2 rollar) |
| ADR-015 | Pul — NUMERIC(18,2); kurs va birlik tannarxi — NUMERIC(18,4) | Qabul qilingan | Egasi tasdiqladi (2026-12-08, o'zgarish 2026-12-09) |
| ADR-016 | Qoldiq qatorini bloklash (SELECT FOR UPDATE) | Qabul qilingan | Egasi tasdiqladi |
| ADR-017 | Access 15 daq. + refresh 30 kun, bcrypt | Qabul qilingan | Egasi tasdiqladi |
| ADR-018 | Railway bucket + ikki qatlamli zaxira | Qabul qilingan | Egasi tasdiqladi |
| ADR-019 | API konvensiyalari: REST/JSON, pul satr, RFC 9457, Idempotency-Key | Qabul qilingan | Egasi tasdiqladi (2026-12-09) |
| ADR-020 | Mobil ilova — React Native (Expo) | Qabul qilingan | Egasi tasdiqladi (2026-12-15) |

## Texnologiya va infratuzilma

Barcha texnologik qarorlar loyihani bitta dasturchi AI yordamida yozishiga moslab tanlandi: imkon qadar bitta til (TypeScript), keng tarqalgan kutubxonalar va boshqariladigan hosting.

### ADR-001 Mobil ilova — Flutter

- **O'zgartirildi: 2026-12-15 egasi React Native'ni tanladi** — amaldagi qaror: [ADR-020](#adr-020-mobil-ilova--react-native-expo).
- **Kontekst:** Android va iOS kerak (PRD), yakka dasturchi.
- **Qaror:** Flutter, bitta kod bazasi.
- **Variantlar:** React Native, native Kotlin + Swift.
- **Oqibat:** Ikki platforma bitta kod bilan. Termo-printer va biometrik kirish uchun Flutter plaginlari Bosqich 2 da tekshiriladi.

### ADR-002 Web panel — React / Next.js

- **Kontekst:** Katta jadvallar, import, hisobotlar (FR-HIS, FR-TIZ-09).
- **Qaror:** React / Next.js, TypeScript.
- **Variantlar:** Flutter Web, Vue / Nuxt.
- **Oqibat:** Backend bilan umumiy til va turlar (monorepo orqali).

### ADR-003 Backend — NestJS

- **Kontekst:** Barcha biznes qoidalari bitta joyda bo'lishi kerak (onlayn tizim).
- **Qaror:** NestJS (Node.js, TypeScript), modul tuzilmasi.
- **Variantlar:** Laravel, Django, Go.
- **Oqibat:** Har biznes modul (katalog, ombor, savdo...) alohida NestJS moduli bo'ladi.

### ADR-004 Baza — PostgreSQL, ORM — Prisma

- **Kontekst:** Moliyaviy tranzaksiyalar, FIFO, murakkab hisobotlar; ER diagramma schema bilan 100% mos bo'lishi shart.
- **Qaror:** PostgreSQL + Prisma. Prisma schema yagona manba: migratsiyalar va ER diagramma shu fayldan avtomatik chiqariladi.
- **Variantlar:** MySQL; TypeORM, Drizzle.
- **Oqibat:** ER diagrammani qo'lda chizish yo'q — nomuvofiqlik imkoni yo'q.

### ADR-005 Multi-tenant — bitta baza, company\_id + RLS

- **Kontekst:** Kelajakda SaaS (PRD).
- **Qaror:** Har biznes jadvalda `company_id`. PostgreSQL Row Level Security qo'shimcha himoya sifatida.
- **Variantlar:** har kompaniyaga schema yoki alohida baza.
- **Oqibat:** MVP'da bitta kompaniya, SaaS'ga o'tishda schema o'zgarmaydi.

### ADR-006 Hosting — Railway + Vercel

- **Kontekst:** Xorijiy bulut tanlandi; dasturchi server boshqarmasligi kerak.
- **Qaror:** Backend va PostgreSQL — Railway; web panel — Vercel.
- **Variantlar:** Hetzner VPS, DigitalOcean, AWS, O'zbekiston data-markazi.
- **Huquqiy eslatma:** 2026-yil martdagi o'zgarishdan keyin O'zbekistonda mahalliy saqlash majburiyati asosan biometrik va genetik ma'lumotlar hamda telekom abonent ma'lumotlariga taalluqli ([manba](https://kun.uz/en/news/2026/08/04/uzbekistan-approves-49-countries-for-simplified-personal-data-transfers)). Tizim biometrikani serverda saqlamaydi (barmoq izi faqat telefonda). Yakuniy xulosani yurist tasdiqlashi tavsiya etiladi.

### ADR-007 Monorepo

- **Qaror:** backend, web va mobil bitta repoda; umumiy API turlari bitta paketda.
- **Oqibat:** AI bilan ishlashda butun loyiha bir kontekstda.

### ADR-008 Flutter — Riverpod

- **O'zgartirildi: 2026-12-15 egasi React Native'ni tanladi** — holat boshqaruvi endi TanStack Query + React kontekst ([ADR-020](#adr-020-mobil-ilova--react-native-expo)).
- **Qaror:** holat boshqaruvi Riverpod. **Variant:** Bloc.

### ADR-009 SMS — Eskiz.uz

- **Qaror:** Eskiz.uz. SMS yuborish alohida interfeys orqali, provayderni keyin almashtirsa bo'ladi.

### ADR-010 Faqat onlayn

- **Qaror:** lokal baza va sinxronlash yo'q. Har amal darhol serverga yoziladi.
- **Oqibat:** arxitektura soddalashdi; internet uzilsa ilova aniq xabar beradi (NFR-09). Oflayn — V2 nomzodi.

## Biznes talablaridan kelib chiqqan domen qarorlari

Bu to'rt qaror yangi tanlov emas: ular tasdiqlangan biznes qoidalarini texnik tilga o'giradi. Har biri qaysi talabga tayanishi ko'rsatilgan.

### ADR-011 Hujjatga asoslangan hisob

- **Talab:** hujjat o'chirilmaydi, xato bekor qilish va qayta kiritish bilan tuzatiladi (FR-TIZ-05); qoldiq va qarz qo'lda o'zgartirilmaydi (FR-OMB-03, FR-MIJ-07).
- **Qaror:** har bir amal — hujjat (kirim, savdo, to'lov...). Tasdiqlangan hujjat o'zgarmaydi. Har hujjat qoldiq harakati, qarz harakati va pul harakati yozuvlarini yaratadi. Bekor qilish — teskari yozuvlar bilan yangi hujjat.
- **Oqibat:** qoldiq, qarz va pul har doim harakatlar yig'indisidan tekshirilishi mumkin. Tezlik uchun joriy qoldiq alohida jadvalda ham saqlanadi va har harakat bilan bitta tranzaksiyada yangilanadi.

### ADR-012 FIFO partiya tannarxi

- **Talab:** har partiya o'z narxida, FIFO (FR-SAV-11, FR-OMB-08, FR-OMB-09).
- **Qaror:** har kirim qatori — partiya (xarid narxi, valyuta, kurs). Qoldiq partiya darajasida yuritiladi. Sotuvda eng eski partiyadan chiqariladi va har savdo qatorida qaysi partiyadan qancha olingani yoziladi.
- **Oqibat:** qaytarishda tovar aynan o'z partiyasiga qaytadi (FR-QAY-03); foyda aniq hisoblanadi.

### ADR-013 Valyuta va kurs

- **Talab:** so'm va dollar, CBU kursi avtomatik, foyda sotuv kunidagi kursda (FR-HIS-01..05).
- **Qaror:** har hujjat va har pul harakatida valyuta kodi va o'sha kungi kurs saqlanadi. Kurslar jadvali kunlik to'ldiriladi. Qarz va avans har valyutada alohida hisobda.
- **Oqibat:** eski hisobotlar kurs o'zgarsa ham o'zgarmaydi.

### ADR-014 Ruxsatga asoslangan kirish nazorati

- **Talab:** MVP'da bitta rol; V2'da egasi har xodimga ruxsat belgilaydi (rollar matritsasi).
- **Qaror:** backend har amalni rol nomi bilan emas, ruxsat kodi bilan tekshiradi (masalan, `sale.create`, `cost.view`). MVP'da "Egasi" roli barcha ruxsatlarga ega.
- **Oqibat:** V2'da rol qo'shish faqat ma'lumot qo'shish, kod o'zgarmaydi. Ekranlar ham ruxsatga qarab element ko'rsatadi.

## Texnik qarorlar (ADR-015..018)

Bu to'rt qaror taklif sifatida yozilgan va egasi tomonidan 2026-12-08 da tasdiqlangan.

### ADR-015 Pul summalarini saqlash

- **Muammo:** so'm va dollar summalari, kurslar yaxlitlash xatosiz saqlanishi kerak.
- **Taklif:** summalar `NUMERIC(18,2)`, kurslar `NUMERIC(18,4)`, miqdorlar butun son. 2026-12-09 o'zgarishi: birlik tannarxi (juft yoki dona) ham 4 xonali — qadoq narxini juftlar soniga bo'lishda yaxlitlash xatosi bo'lmasligi uchun (100 000 / 15 = 6 666,6667). Kasr sonlar (float) ishlatilmaydi.
- **Variant:** summalarni eng kichik birlikda (tiyin, sent) butun son sifatida saqlash.
- **Aniqlandi:** dollar narxlarida sentlar ishlatiladi (12,50 $) — NUMERIC(18,2) yetarli.

### ADR-016 Qoldiqni bir vaqtda yozish

- **Muammo:** ikki qurilmadan bir vaqtda oxirgi qadoq sotilsa, qoldiq minusga tushmasligi kerak (NFR-06, T-12).
- **Taklif:** har hujjat bitta baza tranzaksiyasida yoziladi; tegishli qoldiq qatorlari yozish paytida bloklanadi (`SELECT ... FOR UPDATE`), qoldiq tekshiriladi, keyin kamaytiriladi.
- **Variant:** versiya raqami bilan optimistik tekshiruv va qayta urinish.

### ADR-017 Autentifikatsiya

- **Talab:** telefon + parol, PIN yoki barmoq izi (FR-TIZ-01..03).
- **Taklif:** parol bcrypt bilan xeshlanadi; qisqa muddatli access token (15 daqiqa) va uzoq muddatli refresh token (30 kun, bekor qilsa bo'ladi). PIN va barmoq izi faqat telefonda tekshiriladi va serverga yuborilmaydi.
- **Variant:** server sessiyalari (cookie) — web uchun qulay, mobil uchun noqulay.

### ADR-018 Fayllar va zaxira

- **Talab:** logotip, tovar rasmi, chek PDF; kunlik zaxira (FR-TIZ-07).
- **Taklif:** fayllar Railway'ning S3-mos bucket xizmatida. Zaxira ikki qatlamli: Railway'ning rejalashtirilgan backup'lari + har kuni `pg_dump` alohida bucket'ga, 30 kun saqlanadi.
- **Tekshirish kerak:** Railway backup'larining saqlash muddati va tiklash tartibi joriy tarifda qanday — sozlashdan oldin hujjatlaridan aniqlanadi.

## API qarorlari

### ADR-019 API konvensiyalari

- **Holat:** qabul qilingan, egasi 2026-12-09 da tasdiqladi.
- **Qaror:** REST + JSON, `/api/v1`; Bearer token; pul summalari JSON'da satr; xatolar RFC 9457, biznes rad etishi — 409 va aniq kod; hujjat yaratadigan `POST` lar `Idempotency-Key` talab qiladi; kursor bilan sahifalash; `cost.view` bo'lmasa tannarx maydonlari javobdan olib tashlanadi; savdodan oldin `/sales/preview`.
- **Qo'shimcha:** takroriy telefon — 409 ogohlantirish, `confirmDuplicate: true` bilan saqlanadi (FR-MIJ-01, FR-XAR-01).
- **Batafsil:** [API spetsifikatsiyasi](https://claude.ai/artifact/Hxo8TqAM5poNU2N6zPwUTB).

## Mobil ilova (qayta ko'rib chiqilgan)

### ADR-020 Mobil ilova — React Native (Expo)

- **Holat:** qabul qilingan, egasi 2026-12-15 da tasdiqladi. ADR-001 (Flutter) va ADR-008 (Riverpod) o'rnini bosadi.
- **Kontekst:** Backend (NestJS) va web panel (Next.js) TypeScript'da yozildi; web panelda pul, xato (RFC 9457), i18n (lotin/kirill) va savat hisob-kitobi uchun tayyor, sinovdan o'tgan kod bor. Flutter (Dart) bu kodni qayta yozishni talab qiladi; yakka dasturchi va AI uchun bitta til (ADR-002, ADR-007 asosi) afzal.
- **Qaror:** React Native, Expo (SDK 58, managed workflow), TypeScript strict. Navigatsiya — React Navigation 7 (pastki tablar + stack); server holati — TanStack Query; formalar — react-hook-form + zod; pul — decimal.js. Framework'siz umumiy kod `packages/shared` (`@multishop/shared`) da: API turlari, pul, xatolar, transliteratsiya, idempotency, savat — web va mobil bir xil manbadan foydalanadi. Tokenlar `expo-secure-store` da, PIN va biometrika `expo-local-authentication` bilan (FR-TIZ-03).
- **Variantlar:** Flutter (avvalgi qaror), Expo Router (fayl asosidagi navigatsiya), native Kotlin + Swift.
- **Oqibat:** Bitta til va umumiy paket — biznes qoidalari (pul yaxlitlash, xato matnlari, kirill) web va mobilda bir xil. Expo Go va EAS bilan tez sinov va yig'ish. Termo-printer (Bluetooth/USB ESC/POS) uchun native modul kerak — Expo dev build (config plugin) bilan Bosqich 2 da tekshiriladi; Expo Go'da ishlamaydi. Tafsilotlar: [docs/mobile.md](../mobile.md).

## QA review: ADR bosqichi

ADR'lar PRD, FRD va jarayonlar hujjatiga zid emas. Uchta texnik xavf va bitta yangi savol aniqlandi; ular keyingi qadamlardan oldin yopilishi kerak.

**Muvofiqlik tekshiruvi**

| Tekshiruv | Natija |
| --- | --- |
| Har qabul qilingan ADR egasi tasdig'i yoki FRD talabiga tayanadi | O'tdi |
| Tasdiqlanmagan qarorlar alohida belgilangan (ADR-015..018) | O'tdi |
| Faqat onlayn qarori FRD va NFR bilan mos (NFR-09) | O'tdi |
| Sessiya muddati: NFR-07 (30 kun) = ADR-017 refresh token (30 kun) | O'tdi |
| Zaxira: FR-TIZ-07 (kunlik, 30 kun) = ADR-018 | O'tdi |
| Biometrik ma'lumot serverga chiqmaydi (FR-TIZ-03, ADR-006) | O'tdi |
| Multi-tenant: FR-TIZ-10 = ADR-005 | O'tdi |
| Loyiha rejasidagi arxitektura bo'limi ADR bilan mos | Yangilanishi kerak — u yerda texnologiyalar hali "taklif" deb turibdi |

**Aniqlangan xavflar**

| Xavf | Nima qilinadi |
| --- | --- |
| Termo-printer modeli noma'lum; React Native (Expo dev build) moduli printerni qo'llab-quvvatlamasligi mumkin (2026-12-15 gacha: Flutter plagini) | Ulanish turlari aniqlandi: Bluetooth, USB va Wi-Fi. Model hali tanlanmagan; ESC/POS buyruqlarini qo'llaydigan printer talab qilish taklif etiladi (tasdiqlanmagan). Model tanlangach, uch ulanish turi sinab ko'riladi |
| Eskiz.uz jo'natuvchi nomi va SMS shablonlarini oldindan tasdiqlashni talab qilishi mumkin | Eskiz shartlari ishlab chiqishdan oldin tekshiriladi |
| CBU kurs xizmati xorijiy serverdan ishlamay qolishi mumkin | Ulanish Railway'dan sinab ko'riladi; ishlamasa, oxirgi kurs qoidasi (FR-HIS-02) qo'llanadi |

**Taqdim etish**

ADR bosqichi egasi tomonidan 2026-12-08 da to'liq tasdiqlandi. Ochiq qolgan yagona masala — printer modeli; u ma'lumotlar bazasiga ta'sir qilmaydi. Keyingi qadam — modullar xaritasi va ma'lumotlar bazasi modeli.
