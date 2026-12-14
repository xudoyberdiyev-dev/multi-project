# PRD va FRD — MVP talablari

Dec 8, 2026 · @Azizbee

## Mahsulot maqsadi

Tizim oyoq kiyim va boshqa tovarlarning ulgurji va chakana savdosi bilan shug'ullanuvchi egasiga qarz, qoldiq va foydani bitta joyda aniq ko'rsatadi. Birinchi mijoz — 1 ombor va 1 do'konli korxona. Keyinchalik tizim boshqa korxonalar uchun SaaS bo'ladi.

**Hal qilinadigan muammolar**

- Qadoq va juftlar bilan qoldiq chalkashadi, real qoldiq noaniq.
- So'm va dollardagi qarzlarni qo'lda kuzatish qiyin.
- Har bir partiya tannarxi hisobga olinmaydi, shuning uchun real foyda ko'rinmaydi.
- Savdo va hisobga ko'p vaqt ketadi.

**Foydalanuvchi**

MVP'da yagona foydalanuvchi — egasi (CEO). U telefon va kompyuterdan barcha ishni o'zi bajaradi.

**Muvaffaqiyat mezonlari** (ishga tushgandan 1 oy o'tib tekshiriladi; raqamlar taklif, mijoz bilan tasdiqlanadi)

| Maqsad | Mezon |
| --- | --- |
| Qarzlarni aniq nazorat qilish | Har bir mijoz va yetkazib beruvchi qarzi tizimda, egasi tasdiqlagan solishtirishda farq yo'q |
| Qoldiq aniq bo'lishi | Tanlangan 20 model bo'yicha qo'lda sanoq tizim qoldig'i bilan mos |
| Real foydani ko'rish | Har savdo, model va oy bo'yicha foyda hisobotda ko'rinadi |
| Vaqtni tejash | Oddiy savdo 1 daqiqadan kam vaqtda kiritiladi |

## MVP chegarasi

MVP bitta egasi uchun kundalik ishni to'liq yopadi. Quyidagi ro'yxatdan tashqaridagi har qanday so'rov V2'ga yoziladi.

| Kiradi (MVP) | Kirmaydi (V2 va keyin) |
| --- | --- |
| Android, iOS va web panel, faqat onlayn | Oflayn rejim |
| Bitta foydalanuvchi — egasi | Xodimlar, rollar, ruxsatlar |
| Katalog, qadoq konfiguratsiyasi, bitta rasm, minimal qoldiq | Shtrix-kod va skaner |
| Ko'p joy (1 ombor + 1 do'kon, keyin ko'payadi) | Inventarizatsiya (sanoq) |
| Kirim, FIFO partiyalar, yetkazib beruvchiga qaytarish | Joy bo'yicha kassalar, smena yopish |
| Ulgurji va chakana savdo, butun/yarim qadoq va juft | Xodimlar kesimida hisobotlar |
| Nasiya, qismlab to'lov, avans, ikki valyuta | Telegram xabarlar, rus tili |
| Qaytarish, almashtirish, brak va yo'qotish | Eski savdolar tarixini ko'chirish |
| 9 ta hisobot, chek (termo-printer, PDF) | SaaS: ko'p kompaniya, tariflar |
| SMS, eslatmalar, zaxira, import, o'zbek lotin va kirill |  |

## Rollar va ruxsatlar

MVP'da bitta rol bor — Egasi, u barcha amallarni bajaradi. Shunga qaramay, tizim har bir amalni alohida ruxsat sifatida tekshiradi, shunda V2'da rol qo'shish qayta yozishni talab qilmaydi.

| Ruxsat guruhi | Ruxsatlar | Egasi (MVP) |
| --- | --- | --- |
| Katalog | Ko'rish, yaratish, tahrirlash, sotuvdan chiqarish | Ha |
| Narxlar | Ko'rish, o'zgartirish | Ha |
| Tannarx va foyda | Ko'rish | Ha |
| Ombor | Kirim, ko'chirish, qadoq ochish, brak | Ha |
| Savdo | Yaratish, bekor qilish | Ha |
| Chegirma | Berish | Ha |
| Mijozlar va qarz | Ko'rish, to'lov qabul qilish, tuzatish hujjati | Ha |
| Yetkazib beruvchilar | Ko'rish, to'lov, qaytarish | Ha |
| Hisobotlar | Ko'rish, eksport | Ha |
| Sozlamalar | Kompaniya, chek, SMS, import, zaxira | Ha |

V2'da egasi xodim qo'shib, har biriga shu ro'yxatdan ruxsatlarni belgilaydi.

## FRD: Katalog

Katalog barcha tovarlar, ularning belgilari, qadoq konfiguratsiyalari va narxlarini saqlaydi.

| ID | Talab | Qabul mezoni |
| --- | --- | --- |
| FR-KAT-01 | Kategoriya yaratish va tahrirlash | Egasi yangi kategoriya qo'sha oladi, nomi takrorlanmaydi |
| FR-KAT-02 | Kategoriya uchun belgilar ro'yxatini sozlash (o'lcham, rang, brend, boshqa) | Har kategoriyaga o'z belgilari biriktiriladi |
| FR-KAT-03 | Qadoq konfiguratsiyasi: nom, o'lchamlar, har o'lchamdan juft soni | Jami juftlar avtomatik hisoblanadi |
| FR-KAT-04 | Bitta konfiguratsiyani bir nechta modelga biriktirish | Konfiguratsiya sahifasida biriktirilgan modellar ko'rinadi |
| FR-KAT-05 | Ishlatilayotgan konfiguratsiyani o'zgartirishni taqiqlash | Qoldig'i bor konfiguratsiyada tahrirlash o'chiq |
| FR-KAT-06 | Model: artikul, nom, brend, rang, kategoriya, bitta rasm, minimal qoldiq | Artikul + rang kombinatsiyasi takrorlanmaydi |
| FR-KAT-07 | Narxlar: ulgurji qadoq narxi, chakana juft narxi, dona tovarda o'lcham bo'yicha ulgurji va chakana narx (masalan, ko'rpa 1,5 va 2 kishilik), valyuta | Ulgurji juft narxi = qadoq narxi / juftlar soni, avtomatik |
| FR-KAT-08 | Taglik xaltasi konfiguratsiya sifatida (dona soni har model uchun) | Xalta va dona narxi xuddi qadoqdagidek hisoblanadi |
| FR-KAT-09 | Modelni sotuvdan chiqarish (o'chirmasdan) | Chiqarilgan model savdoda tanlanmaydi, tarixda qoladi |
| FR-KAT-10 | Katalogdan qidirish: artikul, nom, brend bo'yicha | Natija 1 soniyada chiqadi |

## FRD: Ombor, qadoq va ko'chirish

Qoldiq har bir joyda uch holatda yuritiladi: to'liq qadoq, ochiq qadoq (ichidagi juftlar bilan) va dona tovar. Qoldiq faqat hujjatlardan hisoblanadi.

| ID | Talab | Qabul mezoni |
| --- | --- | --- |
| FR-OMB-01 | Joylar ro'yxati: ombor va do'kon, yangi joy qo'shish | 3-joy qo'shilganda barcha hujjatlarda tanlanadi |
| FR-OMB-02 | Qoldiq: joy × model × holat × o'lcham × partiya | Har model uchun to'liq qadoq, ochiq qadoqlar va juftlar o'lcham bo'yicha ko'rinadi |
| FR-OMB-03 | Qoldiq faqat hujjat orqali o'zgaradi | Qoldiqni qo'lda tahrirlash imkoni yo'q |
| FR-OMB-04 | Qoldiq minusga tushmaydi | Yetarli qoldiq bo'lmasa, hujjat tasdiqlanmaydi va sababi ko'rsatiladi |
| FR-OMB-05 | Qadoqni ochish hujjati | To'liq qadoq − 1, ochiq qadoq + 1 barcha juftlari bilan |
| FR-OMB-06 | Juft sotuvida o'lcham yetmasa, qadoq ochishni taklif qilish | Egasi tasdiqlamaguncha qadoq ochilmaydi |
| FR-OMB-07 | Ochiq qadoq qaytadan to'liq qadoq bo'lmaydi; bo'shagach avtomatik yopiladi | Bo'sh ochiq qadoq qoldiqda ko'rinmaydi |
| FR-OMB-08 | Juft ochiq qadoqlardan FIFO bo'yicha olinadi | Eng eski ochiq qadoq birinchi kamayadi |
| FR-OMB-09 | Ochilgan qadoqdagi juft tannarxi = qadoq tannarxi / juftlar soni | Hisobotdagi tannarx shu formulaga mos |
| FR-OMB-10 | Ko'chirish: ombor → do'kon faqat to'liq qadoq; do'kon → ombor istalgan holatda | Noto'g'ri holat tanlanmaydi |
| FR-OMB-11 | Ko'chirishda partiya va tannarx saqlanadi | Ko'chirilgan tovar foydasi asl partiyadan hisoblanadi |
| FR-OMB-12 | Kam qoldiq: minimal chegaradan kam bo'lsa belgi va eslatma | Ro'yxatda va bosh sahifada ko'rinadi |

## FRD: Xarid va yetkazib beruvchilar

Har bir kirim yangi partiya yaratadi va yetkazib beruvchi bilan hisob-kitobni o'zgartiradi.

| ID | Talab | Qabul mezoni |
| --- | --- | --- |
| FR-XAR-01 | Yetkazib beruvchilar ro'yxati: ism, telefon, izoh | Takroriy telefon raqami ogohlantiradi |
| FR-XAR-02 | Kirim hujjati: yetkazib beruvchi, joy, sana, valyuta, tovarlar | Jami summa avtomatik hisoblanadi |
| FR-XAR-03 | Kirimda qadoq yoki xalta miqdorini standartdan farqli kiritish | Farqli miqdor shu partiya uchun saqlanadi |
| FR-XAR-04 | Har kirim alohida partiya: xarid narxi, valyuta, kurs, sana | Partiyalar ro'yxatida ko'rinadi |
| FR-XAR-05 | Kirimda to'lov: to'liq, qisman yoki nasiya | To'lanmagan qism yetkazib beruvchi qarziga yoziladi |
| FR-XAR-06 | Yo'l haqi va boshqa tovarga oid xarajat kirimga bog'lab yoziladi | Xarajat hisobotida ko'rinadi, tannarxga qo'shilmaydi |
| FR-XAR-07 | Yetkazib beruvchiga to'lov: summa, valyuta, usul, qismlab | Qarz eng eski kirimdan boshlab kamayadi |
| FR-XAR-08 | Ortiqcha to'lovni taqiqlash | Summa qarzdan oshsa, hujjat tasdiqlanmaydi |
| FR-XAR-09 | Yetkazib beruvchiga qaytarish hujjati | Qoldiq va qarzimiz partiya xarid narxida kamayadi |
| FR-XAR-10 | Kirimni bekor qilish | Faqat partiyadan hech narsa sotilmagan bo'lsa mumkin |
| FR-XAR-11 | Yetkazib beruvchi kartochkasi: qarz (so'm, dollar), kirimlar, to'lovlar | Barcha harakatlar bitta lentada |

## FRD: Savdo

Savdo bitta hujjatda tovar, narx, chegirma, to'lov va qarzni birlashtiradi.

| ID | Talab | Qabul mezoni |
| --- | --- | --- |
| FR-SAV-01 | Savdo turi: ulgurji yoki chakana; joy avtomatik, o'zgartirsa bo'ladi | Ulgurji — ombor, chakana — do'kon odatiy |
| FR-SAV-02 | Mijoz: ulgurjida majburiy, chakanada ixtiyoriy, nasiyada majburiy | Nasiyada mijozsiz savdo tasdiqlanmaydi |
| FR-SAV-03 | Sotish usullari: butun qadoq, yarim qadoq, juft, dona | Har usul to'g'ri narx va qoldiq o'zgarishini beradi |
| FR-SAV-04 | Yarim qadoq: xaridor o'lchamlarni tanlaydi, narx = tanlangan juftlar × ulgurji juft narxi | Qadoq avtomatik ochiladi, qolgan juftlar ochiq qadoqda qoladi |
| FR-SAV-05 | Narx turi savdo turidan olinadi: ulgurji yoki chakana | Chakana juftda chakana narx, ulgurjida ulgurji narx |
| FR-SAV-06 | Savdo valyutasi: so'm yoki dollar | Qarz shu valyutada yoziladi |
| FR-SAV-07 | Chegirma: qator yoki butun savdoga, summada; faqat egasi | Boshlang'ich narx, chegirma, yakuniy narx, kim, qachon saqlanadi |
| FR-SAV-08 | Narx tannarxdan past bo'lsa ogohlantirish | Ogohlantirish chiqadi, savdo davom ettiriladi |
| FR-SAV-09 | To'lov bir nechta usulda: naqd, karta, Click/Payme | Usullar yig'indisi + qarz = savdo summasi |
| FR-SAV-10 | Mijozning avansi avtomatik ishlatiladi | Avans yetarli bo'lsa, qarz paydo bo'lmaydi |
| FR-SAV-11 | Qoldiq FIFO bo'yicha eng eski partiyadan chiqadi, tannarx har qatorda yoziladi | Foyda = summa − tannarx |
| FR-SAV-12 | Chek: termo-printer (58/80 mm) va PDF'ni Telegram orqali ulashish | Chekda do'kon nomi, logotip, telefon, manzil, mijoz qarzi |
| FR-SAV-13 | Savdoni bekor qilish | Qoldiq, qarz va pul teskari hujjat bilan qaytadi |
| FR-SAV-14 | Oddiy savdo tezkor kiritilishi | 3 tovarli savdo 1 daqiqadan kam vaqtda tasdiqlanadi |

## FRD: Mijozlar, nasiya va to'lov

Mijoz qarzi va avansi so'mda va dollarda ikki alohida hisobda yuritiladi va faqat hujjatlar orqali o'zgaradi.

| ID | Talab | Qabul mezoni |
| --- | --- | --- |
| FR-MIJ-01 | Mijoz: ism, telefon, turi (ulgurji/chakana), izoh, SMS rejimi | Telefon takrorlansa ogohlantiradi |
| FR-MIJ-02 | Nasiya muddati: ixtiyoriy, savdo yoki mijoz darajasida | Muddat o'tgan qarz alohida belgilanadi |
| FR-MIJ-03 | Qarz va avans har valyutada alohida | Kartochkada 4 ta raqam: qarz so'm/dollar, avans so'm/dollar |
| FR-MIJ-04 | To'lov qabul qilish: summa, valyuta, usul | Qarz eng eski nasiya savdodan boshlab kamayadi |
| FR-MIJ-05 | Boshqa valyutada to'lov: to'lov kunidagi kurs bo'yicha qarz valyutasiga o'girish | Kurs va o'girilgan summa hujjatda ko'rinadi |
| FR-MIJ-06 | Ortiqcha to'lov avansga o'tadi | Keyingi savdoda avtomatik ishlatiladi |
| FR-MIJ-07 | Qarzni qo'lda o'zgartirish yo'q, faqat tuzatish hujjati (sababi bilan) | Har tuzatish tarixda ko'rinadi |
| FR-MIJ-08 | To'lovni bekor qilish teskari hujjat bilan | Qarz va pul qoldig'i qaytadi |
| FR-MIJ-09 | Mijoz kartochkasi: jami xarid, foyda, tarix lentasi | Savdo, to'lov, qaytarish bitta lentada, sana bo'yicha |
| FR-MIJ-10 | Qarz SMS'i: egasi har mijoz uchun qo'lda yoki avtomatik rejimni tanlaydi | Avtomatik rejimda muddat o'tgan kuni SMS ketadi |
| FR-MIJ-11 | Taklif (tasdiqlanadi): mijozga qarz akt-sverkasini PDF qilib ulashish | Davr bo'yicha barcha harakatlar va qoldiq |

## FRD: Qaytarish va brak

Qaytarish asl savdoga bog'lanadi va tovarni o'z tannarxi bilan qoldiqqa qaytaradi.

| ID | Talab | Qabul mezoni |
| --- | --- | --- |
| FR-QAY-01 | Qaytarish asl savdo tanlanib qilinadi | Savdoda sotilganidan ko'p qaytarib bo'lmaydi |
| FR-QAY-02 | Butun qadoq yoki alohida juftlar (o'lcham bilan) qaytariladi | Butun qadoq → to'liq qadoq; juft → ochiq qadoq |
| FR-QAY-03 | Qaytgan tovar asl partiya tannarxi bilan qoldiqqa kiradi | Foyda hisobotida savdo foydasi kamayadi |
| FR-QAY-04 | Almashtirish: faqat bir xil narxdagi tovarga, bitta hujjatda | Narx farq qilsa, almashtirish tasdiqlanmaydi |
| FR-QAY-05 | Qarzdan ayirish: sotilgan narxda (chegirma bilan) | Qarzdan oshgan qism avansga o'tadi |
| FR-QAY-06 | Brak va yo'qotish hujjati: joy, tovar, miqdor, sabab | Qoldiq kamayadi, tannarx summasi yo'qotishlar hisobotida |
| FR-QAY-07 | Qaytgan tovar brak bo'lsa: avval qaytarish, keyin brak | Ikki hujjat bir-biriga bog'lanadi |

## FRD: Valyuta, hisobotlar va xabarnomalar

Har hujjat o'z kunidagi kurs bilan saqlanadi, hisobotlar tanlangan valyutada ko'rsatiladi.

| ID | Talab | Qabul mezoni |
| --- | --- | --- |
| FR-HIS-01 | Markaziy bank dollar kursini har kuni avtomatik olish | Kurs tarixi saqlanadi |
| FR-HIS-02 | Kurs olinmasa, oxirgi kurs ishlatiladi va egasiga ko'rsatiladi | Bosh sahifada "kurs eskirgan" belgisi |
| FR-HIS-03 | Har hujjatga o'sha kungi kurs biriktiriladi | Hujjatda kurs ko'rinadi |
| FR-HIS-04 | Foyda: sotuv va tannarx sotuv kunidagi kurs bo'yicha bir valyutaga o'giriladi | Test ssenariysidagi misol bilan mos |
| FR-HIS-05 | Hisobotda so'm yoki dollarni tanlash | Valyuta almashganda summalar qayta hisoblanadi |
| FR-HIS-06 | Savdo hisoboti: kun, hafta, oy; ulgurji/chakana; chegirma va foyda | Kunlik summa savdolar yig'indisiga teng |
| FR-HIS-07 | Qoldiq hisoboti: joy, model, holat, o'lcham, tannarx summasi | Qoldiq harakat jurnaliga mos |
| FR-HIS-08 | Tovar harakati: kirim, sotuv, ko'chirish, qaytarish, brak | Davr va model bo'yicha filtr |
| FR-HIS-09 | Mahsulot foydasi: model bo'yicha sotuv, tannarx, foyda | Davr bo'yicha |
| FR-HIS-10 | Qarzdorlar va muddati o'tganlar; top mijozlar (hajm va foyda) | So'm va dollar alohida |
| FR-HIS-11 | Yetkazib beruvchilarga qarz | So'm va dollar alohida |
| FR-HIS-12 | Pul qoldig'i: naqd, karta, Click/Payme, valyuta bo'yicha | Kirim-chiqim yig'indisiga teng |
| FR-HIS-13 | Xarajatlar va yo'qotishlar: yo'l haqi, brak | Davr bo'yicha |
| FR-HIS-14 | Taklif (tasdiqlanadi): hisobotni Excel'ga eksport qilish (web panel) | .xlsx fayl yuklab olinadi |
| FR-HIS-15 | Egasiga kunlik eslatmalar: muddati o'tgan qarz, kam qoldiq | Ilova ichida bildirishnoma |
| FR-HIS-16 | SMS shabloni: mijoz ismi, qarz, valyuta, muddat | Egasi matnni tahrirlay oladi |

## FRD: Kirish, xavfsizlik, zaxira, til va import

Tizimga telefon raqam va parol bilan kiriladi, mobil ilova esa PIN-kod yoki barmoq izi bilan himoyalanadi.

| ID | Talab | Qabul mezoni |
| --- | --- | --- |
| FR-TIZ-01 | Kirish: telefon raqam + parol (mobil va web) | Noto'g'ri parol 5 marta kiritilsa, 15 daqiqa bloklanadi |
| FR-TIZ-02 | Parolni tiklash SMS kod orqali | Kod 5 daqiqa amal qiladi |
| FR-TIZ-03 | Mobil ilovani PIN-kod yoki barmoq izi bilan ochish | Ilova fonga o'tib qaytganda so'raladi |
| FR-TIZ-04 | Kompaniya sozlamalari: nom, logotip, telefon, manzil (chek uchun) | O'zgarish keyingi chekda ko'rinadi |
| FR-TIZ-05 | Har bir hujjat o'chirilmaydi; xato bekor qilish va qayta kiritish orqali tuzatiladi | Bekor qilingan hujjat tarixda belgi bilan qoladi |
| FR-TIZ-06 | Har amal jurnalga yoziladi: kim, qachon, nima | Jurnal web panelda ko'rinadi |
| FR-TIZ-07 | Ma'lumotlar bazasi har kuni avtomatik zaxiralanadi, 30 kun saqlanadi | Zaxiradan tiklash sinovdan o'tgan |
| FR-TIZ-08 | Interfeys tili: o'zbek lotin va o'zbek kirill | Sozlamada almashtiriladi, barcha ekranlar tarjima qilingan |
| FR-TIZ-09 | Boshlang'ich qoldiq importi (backup yoki Excel shablon) | Tekshiruv, oldindan ko'rish, tasdiqlash, to'liq bekor qilish |
| FR-TIZ-10 | Har jadvalda kompaniya ID (SaaS'ga tayyorlik) | Ikki test kompaniya ma'lumotlari bir-birini ko'rmaydi |

## Nofunksional talablar

Bu talablar texnik standart sifatida taklif qilingan, mijoz alohida so'ramagan. Raqamlar Bosqich 2 da yakunlanadi.

| ID | Talab | Mezon |
| --- | --- | --- |
| NFR-01 | Platformalar | Android 8+, iOS 15+, web: Chrome, Edge, Safari oxirgi versiyalari |
| NFR-02 | Tezlik | Ekran ochilishi va savdoni tasdiqlash 2 soniyadan kam |
| NFR-03 | Hajm | 10 000 model, 100 000 hujjat bilan tezlik pasaymaydi |
| NFR-04 | Ishonchlilik | Server ish vaqti oyiga 99,5% |
| NFR-05 | Ma'lumot yaxlitligi | Qoldiq, qarz va pul tranzaksiyada yoziladi: yo hammasi, yo hech biri |
| NFR-06 | Bir vaqtda ishlash | Ikki qurilmadan bir vaqtda sotilganda qoldiq minusga tushmaydi |
| NFR-07 | Xavfsizlik | HTTPS, parollar xeshlangan, sessiya 30 kun |
| NFR-08 | Zaxira | Kunlik, 30 kun saqlanadi, tiklash 4 soatdan kam |
| NFR-09 | Internet uzilishi | Ilova aniq xabar ko'rsatadi, kiritilgan ma'lumot yo'qolmaydi (qayta yuborish) |

## Qabul qilish test ssenariylari

MVP mijozga topshirilishidan oldin quyidagi 13 ssenariy real ilovada xatosiz o'tishi kerak. Raqamlar test uchun misol; kurslar shartli.

**Boshlang'ich ma'lumot:** "Bolalar 36–39" konfiguratsiyasi, 12 juft (har o'lchamdan 3). Xarid narxi — qadoq uchun 120 000 so'm (juft tannarxi 10 000). Ulgurji qadoq narxi — 144 000 so'm (ulgurji juft 12 000). Chakana juft narxi — 15 000 so'm. Omborda 5 ta to'liq qadoq bor.

| # | Ssenariy | Kutilgan natija |
| --- | --- | --- |
| T-01 | Omborda 1 qadoq ulgurji sotiladi, to'liq naqd | To'liq qadoq 5 → 4; summa 144 000; foyda 24 000 |
| T-02 | 1 qadoq do'konga ko'chiriladi, ochiladi, 2 juft 37-o'lcham chakana sotiladi | Ochiq qadoqda 10 juft (37 dan 1 ta); summa 30 000; tannarx 20 000; foyda 10 000 |
| T-03 | Yarim qadoq: xaridor 6 juft tanlaydi (36×3, 38×3) | Qadoq ochiladi; summa 72 000; ochiq qadoqda 6 juft qoladi |
| T-04 | Ulgurji savdo 144 000, 100 000 naqd to'lanadi | Mijoz qarzi +44 000 so'm |
| T-05 | Mijozning 100 $ qarzi bor, 640 000 so'm to'laydi, kurs 12 800 | Dollardagi qarz 100 $ → 50 $ |
| T-06 | Qarzi 44 000 bo'lgan mijoz 50 000 to'laydi | Qarz 0; avans 6 000; keyingi savdoda avtomatik ishlatiladi |
| T-07 | T-02 dagi 1 juft qaytariladi, qarzdan ayiriladi | Ochiq qadoqqa +1 juft; summa qarzdan ayiriladi yoki avansga o'tadi |
| T-08 | 15 000 lik juftni 18 000 lik juftga almashtirish | Tizim rad etadi: narxlar teng emas |
| T-09 | Ikki partiya: 120 000 va 132 000. 1 qadoq sotiladi | Tannarx 120 000 (FIFO) |
| T-10 | Ochiq qadoqni ombordan do'konga ko'chirish | Tizim rad etadi: faqat to'liq qadoq |
| T-11 | Omborda 0 qadoq bo'lgan modelni sotish | Tizim rad etadi, sabab ko'rsatiladi |
| T-12 | Oxirgi qadoqni ikki qurilmadan bir vaqtda sotish | Bittasi o'tadi, ikkinchisi qoldiq yetmasligi sababli rad etiladi |
| T-13 | Partiya 10 $/qadoq (kurs 12 500), sotuv 150 000 so'm, sotuv kuni kurs 12 800 | Tannarx 128 000; foyda 22 000 |

Barcha ssenariylardan keyin qoldiq, qarz va pul hisobotlari harakat jurnali bilan mos kelishi tekshiriladi.
