# Savdo va ombor tizimi — to'liq loyiha rejasi

Dec 8, 2026 · @Azizbee

## Hozirgi holat: talablar aniqlandi

Talablarni aniqlash bosqichi yakunlandi. 11 ta so'rovnoma qismi orqali biznesning barcha asosiy jarayonlari bo'yicha javob olindi. Keyingi qadam — hujjatlarni rasmiylashtirish va dizayn.

| Bo'lim | Qaror |
| --- | --- |
| Joylashuvlar | 1 ombor + 1 do'kon. Do'konlar keyin ko'payishi mumkin. Tovar ikki tomonga ko'chadi |
| Qadoq | Oyoq kiyim va tagliklar qadoqda (xaltada) keladi. Ochilgan qadoq "ochiq qadoq" holatiga o'tadi. Butun, yarim yoki juftlab sotiladi. Xaltadagi taglik soni har model uchun sozlanadi. Yarim qadoqda o'lchamni xaridor tanlaydi |
| Ko'chirish | Ombordan do'konga butun qadoq holida o'tadi, do'konda ochiladi |
| Tovar belgilari | Model, rang, o'lcham, brend + tovar turiga qarab qo'shimcha belgilar. Shtrix-kod — V2 |
| Tannarx | Har partiya o'z narxida (FIFO). Yo'l haqi tannarxga qo'shilmaydi, alohida xarajat |
| Narx | Ulgurji narx qadoq uchun, juft ulgurji narxi = qadoq narxi / juftlar soni. Chakana juft narxi alohida |
| Valyuta | Xarid va sotuv so'mda ham, dollarda ham. Kurs avtomatik olinadi. Hisobot valyutasi tanlanadi |
| Savdo joyi | Ulgurji asosan ombordan, kam hollarda do'kondan |
| Chegirma | Faqat egasi beradi. Summa, yakuniy narx va kim bergani yoziladi |
| To'lov | Naqd, karta, Click/Payme. Qisman to'lov mumkin |
| Nasiya | Muddat mijozga qarab. Qarz so'mda va dollarda alohida. Ortiqcha to'lov avans bo'ladi |
| Yetkazib beruvchi | Darhol yoki nasiyaga qismlab to'lanadi |
| Qaytarish | Asosan bir xil narxdagi tovarga almashtiriladi, ba'zan qarzdan ayiriladi. Butun qadoq yoki alohida juft |
| Mijozlar | Ulgurji mijoz ro'yxatda. Chakana xaridor ma'lumoti ixtiyoriy |
| Foydalanuvchilar | MVP: faqat egasi (CEO). Xodim, rol va ruxsatlar — V2 |
| Platforma | Android, iOS va web panel (kompyuter) |
| Oflayn | Faqat onlayn ishlaydi, oflayn rejim olib tashlandi |
| Import | Eski dastur backup'idan boshlang'ich qoldiqlar; zaxira yo'l — Excel/CSV shablon |
| Hisobotlar | Savdo, ombor qoldig'i va harakati, mahsulot foydasi, qarzdorlar va top mijozlar |
| Qo'shimcha | Chek/nakladnoy, qarz eslatmasi, mijozga SMS, avtomatik zaxira, brak va yo'qotish |
| Til | O'zbek (lotin va kirill) |

## Qadoq va ombor hisobining asosiy qoidalari

Har bir joyda (ombor, do'kon) tovar ikki holatda turadi: **yopiq qadoq** va **ochiq qadoq**. Qadoq ochilganda to'liq qadoqlardan chiqib, ochiq qadoqqa o'tadi va ichidagi juftlar o'lcham bo'yicha ko'rinadi. Bitta juft bir vaqtda faqat bitta holatda bo'ladi, shuning uchun ikki marta hisoblanmaydi.

**Asosiy tushunchalar**

- **Qadoq konfiguratsiyasi** — modeldan alohida shablon: qaysi o'lchamdan nechta juft. Masalan, "Ayollar 36–40, 15 juft". Bir konfiguratsiya ko'p modelga biriktiriladi.
- **Qoldiq birligi** = joy + model + rang + o'lcham + partiya. Partiya FIFO tannarx uchun kerak.
- **Umumiy juft qoldig'i** = yopiq qadoqlar × qadoqdagi juftlar + ochiq qadoqlarda qolgan juftlar.

**Har bir amal qoldiqqa ta'siri**

| Amal | Yopiq qadoq | Ochiq qadoq (juftlar) |
| --- | --- | --- |
| Kirim (xarid) | + kelgan qadoqlar | + dona kelgan bo'lsa |
| Butun qadoq sotuvi | − 1 | o'zgarmaydi |
| Qadoqni ochish | − 1 | + 1 ochiq qadoq, barcha juftlari bilan |
| Juft sotuvi | o'zgarmaydi | − sotilgan juftlar |
| Yarim qadoq sotuvi | avtomatik ochiladi (− 1) | + barcha juftlar, keyin − tanlanganlari |
| Ko'chirish ombor → do'kon | ombor −, do'kon + | o'zgarmaydi |
| Ko'chirish do'kon → ombor | do'kon −, ombor + | ochiq qadoqlar ham ko'chishi mumkin |
| Butun qadoq qaytishi | + 1 | o'zgarmaydi |
| Juft qaytishi | o'zgarmaydi | + qaytgan juftlar |
| Brak / yo'qotish | − | − |

**Qat'iy qoidalar**

1. Ochilgan qadoq qayta yopiq qadoqqa aylanmaydi. Qaytgan juftlar doim ochiq qadoq qoldig'iga qo'shiladi.
2. Juft sotishda ochiq qadoqda kerakli o'lcham yetmasa, tizim qadoqni ochishni taklif qiladi. Qadoq jimgina ochilmaydi, har bir ochish alohida yoziladi.
3. Qoldiq minusga tushmaydi. Tizim onlayn ishlagani uchun har sotuv serverda qoldiq tekshirilgandan keyin yoziladi.
4. Ochilgan qadoqdagi har juft tannarxi = qadoq tannarxi / juftlar soni (o'sha partiya bo'yicha).
5. Har bir amal o'zgarmas yozuv (harakat jurnali) sifatida saqlanadi. Qoldiq shu jurnaldan hisoblanadi, xatoni tuzatish uchun teskari yozuv qilinadi.
6. Tagliklar ham shu modelda ishlaydi: xalta = qadoq, dona = juft. Xaltadagi dona soni har model uchun konfiguratsiyada belgilanadi, kirimda boshqacha miqdor kelsa qo'lda tuzatiladi.

## Bosqichlar doirasi: MVP, V2, SaaS

MVP bitta egasi uchun to'liq kundalik ishni yopadi. V2 jamoa va qulayliklarni qo'shadi, SaaS bosqichi tizimni boshqa korxonalarga sotishga tayyorlaydi.

**MVP — mijoz ishga tushiradigan birinchi versiya**

- Katalog: kategoriyalar, modellar, ranglar, o'lchamlar, brendlar, tovarga qarab qo'shimcha belgilar, qadoq konfiguratsiyalari
- Ombor: 1 ombor + 1 do'kon (ko'p joy qo'llab-quvvatlanadi), qadoq/juft hisobi, ochish, ko'chirish, brak va yo'qotish, harakat jurnali
- Xarid: yetkazib beruvchilar, kirim, FIFO partiyalar, yo'l haqi va tovarga oid xarajatlar, yetkazib beruvchiga qarz va qismlab to'lov
- Savdo: ulgurji va chakana, butun/yarim qadoq va juft sotuvi, egasi chegirmasi, naqd/karta/Click/Payme, qisman to'lov
- Mijozlar: ro'yxat, nasiya (muddatli yoki muddatsiz), so'm va dollardagi qarz alohida, avans, to'lovlar tarixi
- Qaytarish: butun qadoq yoki juft, bir xil narxdagi tovarga almashtirish, qarzdan ayirish
- Valyuta: Markaziy bank kursi avtomatik olinadi, hisobotda valyuta tanlanadi
- Hisobotlar: savdo (kun/hafta/oy), qoldiq va harakat, mahsulot foydasi, qarzdorlar, top mijozlar, to'lov turi bo'yicha pul qoldig'i
- Hujjatlar: chek va nakladnoy (PDF, chop etish)
- Xabarlar: egasiga qarz eslatmasi, mijozga SMS
- Texnik: Android + iOS + web panel (faqat onlayn), avtomatik zaxira, eski dastur backup'idan import, o'zbek lotin va kirill

**V2 — jamoa va qulayliklar**

- Xodimlar, rollar va ruxsatlar matritsasi (egasi har xodimga belgilaydi)
- Sotuvchilarga chegirma chegarasi, savdoni bekor qilish huquqlari
- Shtrix-kod: generatsiya, yorliq chop etish, skaner bilan sotuv
- Inventarizatsiya (sanoq va farqni yozish)
- Kassa: joy bo'yicha kassalar, smena yopish, inkassatsiya
- Xodimlar kesimida hisobotlar, Telegram xabarlar, eski tarix importi
- Rus tili va oflayn rejim (kerak bo'lsa)

**SaaS — boshqa korxonalar uchun**

- Ko'p kompaniya (multi-tenant) ro'yxatdan o'tish va onboarding
- Tariflar, obuna to'lovi, sinov muddati
- Kompaniya sozlamalari: tovar turlari, belgilar, valyutalar
- Superadmin paneli, monitoring, qo'llab-quvvatlash

## Qolgan ishlar: bosqichma-bosqich reja

Oltita bosqich qoldi. Har bosqich oldingisi mijoz tomonidan tasdiqlangandan keyin boshlanadi.

**Bosqich 0 — Yakuniy tasdiqlash**

- [x] Oflayn rejim: olib tashlandi, tizim faqat onlayn ishlaydi
- [x] Qadoq ochish: to'liq qadoqdan chiqib, ochiq qadoqqa o'tadi
- [x] Tagliklar: xaltadagi dona soni har model uchun sozlanadi
- [ ] Mijozdan eski dastur backup'ini olish (keyinga qoldirildi)
- [ ] Backup tuzilmasini tahlil qilib, import rejasini tuzish
- [ ] Mijoz bilan talablar xulosasini yakuniy tasdiqlash

**Bosqich 1 — Talablar hujjatlari**

- [x] Biznes jarayonlarining to'liq tavsifi — [hujjat](https://claude.ai/artifact/ELwtrwyj9nx8bj2jdaJ85J)
- [x] FRD — 91 ta funksional va 9 ta nofunksional talab, qabul mezonlari bilan — [hujjat](https://claude.ai/artifact/WL53VYLYCLthURjPdoHkpa)
- [x] PRD — maqsad, muvaffaqiyat mezonlari, MVP chegarasi (shu hujjatda)
- [x] Tovar, qadoq va ombor hisobi modeli (jarayonlar hujjati va FRD ombor bo'limi)
- [x] Savdo, nasiya, qaytarish va to'lov biznes qoidalari (jarayonlar hujjati)
- [x] Rollar va ruxsatlar matritsasi (MVP'da 1 rol, V2 uchun tayyor tuzilma)
- [x] Qabul qilish mezonlari va 13 test ssenariysi

**Bosqich 2 — Dizayn va texnik loyiha**

- [x] Ma'lumotlar bazasi modeli va ER diagramma — [hujjat](https://claude.ai/artifact/V3w5dKJktQP7FL2wHL5Y4c)
- [x] Mobil ilova va web panel ekranlari, navigatsiya xaritasi — [hujjat](https://claude.ai/artifact/RRqA4gBguY8oV2jzr5cd31)
- [ ] UI dizayn (asosiy ekranlar maketi), mijoz bilan ko'rib chiqish
- [x] Backend va mobil arxitektura — [ADR-001..019](https://claude.ai/artifact/Ez5swCem278HaqL9EAx6d4)
- [x] API spetsifikatsiyasi — [hujjat](https://claude.ai/artifact/Hxo8TqAM5poNU2N6zPwUTB)
- [x] Bosqich 2 yakuniy QA — 5 ta avtomatik tekshiruv, 0 xato (2026-12-09)

**Bosqich 3 — MVP ishlab chiqish (sprintlar)**

- [ ] Sprint 1: infratuzilma, kirish (login), katalog, qadoq konfiguratsiyalari
- [ ] Sprint 2: omborlar, kirim, FIFO partiyalar, ko'chirish, qadoq ochish, brak
- [ ] Sprint 3: ulgurji va chakana savdo, chegirma, to'lovlar, valyuta kursi
- [ ] Sprint 4: mijozlar, nasiya, avans, qaytarish, yetkazib beruvchi hisob-kitobi
- [ ] Sprint 5: hisobotlar, chek va nakladnoy, SMS, backup'dan import, web panel yakuni, zaxira, ikki yozuvda til

**Bosqich 4 — Test va qabul**

- [ ] Qadoq/juft qoldig'i bo'yicha maxsus testlar (ikki marta hisoblanmaslik)
- [ ] Ikki qurilmadan bir vaqtda ishlash testlari (qoldiq to'g'riligi)
- [ ] Mijoz bilan real ma'lumotda qabul testi

**Bosqich 5 — Ishga tushirish**

- [ ] Eski dastur backup'idan boshlang'ich qoldiqlar, mijoz va yetkazib beruvchi qarzlarini import qilish
- [ ] Egasini o'qitish, qisqa qo'llanma
- [ ] 1–2 hafta eski dastur bilan parallel ishlash va solishtirish
- [ ] App Store va Google Play'ga chiqarish

**Bosqich 6 — Qo'llab-quvvatlash va V2**

- [ ] Birinchi oy xatolarni tuzatish
- [ ] V2 talablarini mijoz bilan muhokama qilish (xodimlar, shtrix-kod, kassa)

## Texnik arxitektura

Tasdiqlangan: bitta NestJS backend, React Native (Expo) mobil ilova va Next.js web panel, hammasi onlayn; Railway + Vercel'da. Barcha qarorlar va asoslari — \[Arxitektura qarorlari (ADR)\](https://claude.ai/artifact/Ez5swCem278HaqL9EAx6d4).

*Diagram: Ikkala ilova bitta backendga onlayn ulanadi (arxitektura · 2 ilova, 1 backend, 4 xizmat)*

Mobil ilova va web panel har amalni darhol serverga yuboradi, shuning uchun hamma qurilmada bir xil ma'lumot ko'rinadi. Qoldiq va qarzni server harakat jurnalidan hisoblaydi.

| Qatlam | Taklif | Sabab |
| --- | --- | --- |
| Mobil | React Native (Expo) — 2026-12-15 egasi Flutter o'rniga tanladi (ADR-020) | Android va iOS bitta kod bazasida; backend va web bilan bitta til (TypeScript), umumiy `packages/shared` |
| Web panel | React | Katta jadvallar, import va hisobotlar uchun qulay |
| Backend | Node.js (NestJS) | Bitta API ikkala mijoz uchun, barcha biznes qoidalari shu yerda |
| Baza | PostgreSQL | Moliyaviy hisob uchun ishonchli tranzaksiyalar |
| SaaS'ga tayyorlik | Har jadvalda kompaniya ID | Keyin boshqa korxonalarni qo'shish uchun qayta yozish kerak bo'lmaydi |

## Taxminiy vaqt jadvali

MVP loyiha boshidan taxminan 20 hafta (5 oyga yaqin) o'tib ishga tushadi. Eng uzun qism — 5 ta ikki haftalik sprintdan iborat ishlab chiqish; oflayn rejim olib tashlangani bitta sprintni qisqartirdi.

*Chart: MVP taxminan 20-hafta oxirida ishga tushadi (vaqt jadvali · 6 bosqich, haftalarda)*

Muddat jamoa hajmiga bog'liq: bitta dasturchi bo'lsa, ishlab chiqish taxminan ikki barobar cho'ziladi. Jamoa tarkibi va boshlanish sanasi aniqlangach, jadval real sanalarga o'tkaziladi.

## Xavflar va keyingi qadamlar

Eng katta xavf — qadoq hisobining murakkabligi va internetga bog'liqlik. Ikkalasi ham dizayn bosqichida alohida ko'rib chiqiladi.

| Xavf | Ta'siri | Chora |
| --- | --- | --- |
| Do'konda internet uziladi | Savdoni yozib bo'lmaydi | Zaxira mobil internet; muammo tez-tez bo'lsa, V2'da oflayn rejim |
| Qadoq va juft ikki marta hisoblanadi | Noto'g'ri qoldiq va foyda | Har amal uchun qat'iy qoida, avtomatik testlar |
| Ikki valyuta va FIFO birga | Foyda xato hisoblanadi | Har partiya o'z valyutasi va kursi bilan saqlanadi |
| Eski dasturdan ma'lumot sifatsiz | Boshlang'ich qoldiq xato | Import tekshiruvi, parallel ishlash davri |
| Talablar ishlab chiqish vaqtida o'zgaradi | Muddat cho'ziladi | Har o'zgarish yozma ravishda, MVP chegarasidan tashqarisi V2'ga |
| SMS xizmati xarajati | Doimiy to'lov | Mijoz bilan SMS provayder va tarifni oldindan kelishish |

**Keyingi 3 qadam**

1. Mijozdan eski dastur backup'ini olib, tuzilmasini tahlil qilish.
2. Biznes jarayonlari tavsifi va FRD'ni yozish.
3. Qadoq/ombor modeli va ER diagrammani tayyorlab, mijoz bilan misollar ustida tekshirish.
