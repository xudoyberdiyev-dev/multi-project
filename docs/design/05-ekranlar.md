# Ekranlar xaritasi va navigatsiya

Dec 9, 2026 · @Azizbee

## Xulosa

Tizim 47 ekrandan iborat: 44 tasi mobil va web'da bir xil ishlaydi, 2 tasi faqat web'da (import, audit), 1 tasi faqat mobilda (PIN / barmoq izi). Har bir ekran va har bir tugma 31 ta ruxsat kodidan biriga bog'langan.

| Ko'rsatkich | Qiymat |
| --- | --- |
| Ekranlar | 47 (mobil 45, web 46) |
| Ruxsat kodlari | 31 — bazadagi `Permission` jadvaliga yoziladi |
| FRD qamrovi | 91 talabdan 79 tasi ekranlarda, 10 tasi faqat backend'da, 2 tasi tasdiqlanmagan taklif |
| Avtomatik tekshiruv | 0 xato: ekransiz talab yo'q, noma'lum yoki ishlatilmagan ruxsat yo'q |

**Asosiy qarorlar (egasi 2026-12-09 da tasdiqlagan):** web panelda mobil bilan bir xil barcha ishlar bajariladi; savdoda tovar nomi/artikuli bo'yicha qidiriladi yoki kategoriya bo'yicha tanlanadi.

**Dizayn takliflari ham tasdiqlangan (2026-12-09):** navigatsiya tuzilmasi (mobil 5 tab, web chap menyu) va bosh sahifa tarkibi.

## Navigatsiya

Mobilda eng ko'p ishlatiladigan to'rt bo'lim pastki tablarda, qolganlari "Menyu" ichida. Web'da chap menyu xuddi shu bo'limlarni ochiq ko'rsatadi va Import, Audit qo'shiladi. Egasi 2026-12-09 da tasdiqlagan.

*Diagram: Mobilda 5 ta asosiy bo'lim; web menyusi xuddi shu tuzilmada (mobil navigatsiya · 5 tab, 47 ekran)*

Tab yoki menyu bandi foydalanuvchida kerakli ruxsat bo'lmasa ko'rinmaydi. MVP'da egasi hamma bandni ko'radi.

## Ruxsatlar katalogi

31 ta ruxsat kodi PRD'dagi rollar matritsasining har bir bandini aniq amalga bo'ladi (ADR-014). MVP'da "Egasi" roli hammasiga ega; V2'da egasi xodimga ulardan istalganini beradi.

**Ekranda ko'rinish qoidalari**

1. Ekranning asosiy ruxsati bo'lmasa, u menyuda ko'rinmaydi; to'g'ridan-to'g'ri havola bilan ochilsa, "Ruxsat yo'q" holati chiqadi.
2. Qo'shimcha ruxsat bo'lmasa, tegishli tugma yoki ustun yashiriladi (masalan, `discount.give` bo'lmasa chegirma maydoni yo'q).
3. `cost.view` bo'lmasa, barcha ekranlarda tannarx, partiya narxi va foyda ustunlari ko'rinmaydi, API ham ularni qaytarmaydi.
4. Backend har bir so'rovda ruxsatni qayta tekshiradi — ekrandagi yashirish faqat qulaylik, himoya emas.

| Kod | Guruh | Nimaga ruxsat beradi |
| --- | --- | --- |
| `dashboard.view` | Bosh sahifa | Bosh sahifani ko'rish |
| `cost.view` | Tannarx va foyda | Tannarx, partiya narxi va foydani ko'rish |
| `catalog.view` | Katalog | Modellar va konfiguratsiyalarni ko'rish |
| `catalog.manage` | Katalog | Kategoriya, belgi, brend, konfiguratsiya, model yaratish va tahrirlash |
| `price.manage` | Narxlar | Sotuv narxlarini o'zgartirish |
| `stock.view` | Ombor | Qoldiqni ko'rish |
| `purchase.create` | Ombor | Kirim kiritish |
| `purchase.return` | Ombor | Yetkazib beruvchiga qaytarish |
| `transfer.create` | Ombor | Ko'chirish |
| `pack.open` | Ombor | Qadoqni ochish |
| `writeoff.create` | Ombor | Brak va yo'qotish |
| `expense.create` | Ombor | Tovarga oid xarajat kiritish |
| `sale.view` | Savdo | Savdolarni ko'rish, chekni qayta chiqarish |
| `sale.create` | Savdo | Savdo kiritish |
| `discount.give` | Savdo | Chegirma berish |
| `return.create` | Savdo | Qaytarish va almashtirish |
| `document.view` | Hujjatlar | Hujjatlar jurnalini ko'rish |
| `document.cancel` | Hujjatlar | Hujjatni bekor qilish (teskari hujjat) |
| `customer.view` | Mijozlar | Mijozlar va qarzlarni ko'rish |
| `customer.manage` | Mijozlar | Mijoz qo'shish va tahrirlash |
| `payment.receive` | Mijozlar | Mijozdan to'lov qabul qilish |
| `debt.adjust` | Mijozlar | Qarz tuzatish hujjati |
| `sms.send` | Mijozlar | Mijozga SMS yuborish |
| `supplier.view` | Yetkazib beruvchilar | Ro'yxat va qarzimizni ko'rish |
| `supplier.manage` | Yetkazib beruvchilar | Qo'shish va tahrirlash |
| `supplier.pay` | Yetkazib beruvchilar | Yetkazib beruvchiga to'lov |
| `report.view` | Hisobotlar | Hisobotlarni ko'rish |
| `notification.view` | Xabarnomalar | Eslatmalarni ko'rish |
| `settings.manage` | Sozlamalar | Kompaniya, joylar, chek, SMS shabloni |
| `import.run` | Sozlamalar | Boshlang'ich qoldiq importi |
| `audit.view` | Sozlamalar | Audit jurnalini ko'rish |

## Ekranlar katalogi

Har ekranning asosiy ruxsati uni ochishga, qo'shimcha ruxsatlari esa undagi tugma va ustunlarni ko'rsatishga javob beradi. Jadval `screens.py` manbasidan generatsiya qilingan va avtomatik tekshirilgan.

| ID | Bo'lim | Ekran | Platforma | Asosiy ruxsat | Qo'shimcha ruxsatlar | FR |
| --- | --- | --- | --- | --- | --- | --- |
| S-01 | Kirish | Kirish (telefon + parol) | Mobil, Web | ochiq (kirishdan oldin) | — | FR-TIZ-01 |
| S-02 | Kirish | Parolni tiklash (SMS kod) | Mobil, Web | ochiq (kirishdan oldin) | — | FR-TIZ-02 |
| S-03 | Kirish | PIN-kod / barmoq izi | Mobil | kirgan har kim | — | FR-TIZ-03 |
| S-10 | Bosh sahifa | Bosh sahifa | Mobil, Web | `dashboard.view` | `cost.view` | FR-HIS-02, FR-OMB-12 |
| S-11 | Bosh sahifa | Xabarnomalar | Mobil, Web | `notification.view` | — | FR-HIS-15 |
| S-20 | Savdo | Savdolar ro'yxati | Mobil, Web | `sale.view` | — | — |
| S-21 | Savdo | Yangi savdo: tur, joy, mijoz, valyuta | Mobil, Web | `sale.create` | — | FR-SAV-01, FR-SAV-02, FR-SAV-06 |
| S-22 | Savdo | Tovar tanlash: qidiruv va kategoriya | Mobil, Web | `sale.create` | — | FR-KAT-10 |
| S-23 | Savdo | Tovar qo'shish: usul, o'lcham, qadoq ochish taklifi | Mobil, Web | `sale.create` | `pack.open` | FR-SAV-03, FR-SAV-04, FR-SAV-05, FR-OMB-06 |
| S-24 | Savdo | Savat va chegirma | Mobil, Web | `sale.create` | `discount.give`, `cost.view` | FR-SAV-07, FR-SAV-08, FR-SAV-14 |
| S-25 | Savdo | To'lov: usullar, qarz, muddat, avans | Mobil, Web | `sale.create` | — | FR-SAV-09, FR-SAV-10, FR-MIJ-02 |
| S-26 | Savdo | Chek: printer, PDF, Telegram | Mobil, Web | `sale.view` | — | FR-SAV-12 |
| S-27 | Savdo | Savdo tafsiloti | Mobil, Web | `sale.view` | `cost.view`, `document.cancel`, `return.create` | FR-SAV-13 |
| S-28 | Savdo | Qaytarish | Mobil, Web | `return.create` | — | FR-QAY-01, FR-QAY-02, FR-QAY-03, FR-QAY-05 |
| S-29 | Savdo | Almashtirish | Mobil, Web | `return.create` | — | FR-QAY-04 |
| S-30 | Ombor | Qoldiq ro'yxati | Mobil, Web | `stock.view` | `cost.view` | FR-OMB-02, FR-OMB-12 |
| S-31 | Ombor | Model qoldig'i: to'liq, ochiq qadoqlar, partiyalar | Mobil, Web | `stock.view` | `cost.view`, `pack.open` | FR-OMB-02, FR-OMB-07 |
| S-32 | Ombor | Kirim | Mobil, Web | `purchase.create` | `expense.create` | FR-XAR-02, FR-XAR-03, FR-XAR-04, FR-XAR-05 |
| S-33 | Ombor | Ko'chirish | Mobil, Web | `transfer.create` | — | FR-OMB-10 |
| S-34 | Ombor | Qadoqni ochish | Mobil, Web | `pack.open` | — | FR-OMB-05 |
| S-35 | Ombor | Brak va yo'qotish | Mobil, Web | `writeoff.create` | — | FR-QAY-06, FR-QAY-07 |
| S-36 | Ombor | Joylar (ombor, do'kon) | Mobil, Web | `settings.manage` | — | FR-OMB-01 |
| S-37 | Hujjatlar | Hujjatlar jurnali va bekor qilish | Mobil, Web | `document.view` | `document.cancel`, `cost.view` | FR-TIZ-05, FR-XAR-10, FR-OMB-03 |
| S-40 | Mijozlar | Mijozlar ro'yxati | Mobil, Web | `customer.view` | — | FR-MIJ-01 |
| S-41 | Mijozlar | Mijoz kartochkasi | Mobil, Web | `customer.view` | `cost.view`, `payment.receive`, `sms.send` | FR-MIJ-03, FR-MIJ-09 |
| S-42 | Mijozlar | Mijoz qo'shish va tahrirlash | Mobil, Web | `customer.manage` | — | FR-MIJ-01, FR-MIJ-02, FR-MIJ-10 |
| S-43 | Mijozlar | To'lov qabul qilish | Mobil, Web | `payment.receive` | — | FR-MIJ-04, FR-MIJ-05, FR-MIJ-06, FR-MIJ-08 |
| S-44 | Mijozlar | Qarz tuzatish | Mobil, Web | `debt.adjust` | — | FR-MIJ-07 |
| S-45 | Mijozlar | SMS yuborish | Mobil, Web | `sms.send` | — | FR-MIJ-10 |
| S-50 | Yetkazib beruvchilar | Yetkazib beruvchilar ro'yxati | Mobil, Web | `supplier.view` | — | FR-XAR-01 |
| S-51 | Yetkazib beruvchilar | Yetkazib beruvchi kartochkasi | Mobil, Web | `supplier.view` | `supplier.pay`, `purchase.return` | FR-XAR-11 |
| S-52 | Yetkazib beruvchilar | Qo'shish va tahrirlash | Mobil, Web | `supplier.manage` | — | FR-XAR-01 |
| S-53 | Yetkazib beruvchilar | Yetkazib beruvchiga to'lov | Mobil, Web | `supplier.pay` | — | FR-XAR-07, FR-XAR-08 |
| S-54 | Yetkazib beruvchilar | Yetkazib beruvchiga qaytarish | Mobil, Web | `purchase.return` | — | FR-XAR-09 |
| S-55 | Yetkazib beruvchilar | Xarajat (yo'l haqi) | Mobil, Web | `expense.create` | — | FR-XAR-06 |
| S-60 | Katalog | Modellar ro'yxati | Mobil, Web | `catalog.view` | — | FR-KAT-09, FR-KAT-10 |
| S-61 | Katalog | Model kartochkasi: rasm, narx, o'lchamlar | Mobil, Web | `catalog.manage` | `price.manage`, `cost.view` | FR-KAT-06, FR-KAT-07, FR-KAT-09 |
| S-62 | Katalog | Kategoriyalar va belgilar | Mobil, Web | `catalog.manage` | — | FR-KAT-01, FR-KAT-02 |
| S-63 | Katalog | Brendlar | Mobil, Web | `catalog.manage` | — | — |
| S-64 | Katalog | Qadoq konfiguratsiyalari | Mobil, Web | `catalog.manage` | — | FR-KAT-03, FR-KAT-04, FR-KAT-05, FR-KAT-08 |
| S-70 | Hisobotlar | Hisobotlar (9 ta, filtr, valyuta) | Mobil, Web | `report.view` | `cost.view` | FR-HIS-05, FR-HIS-06, FR-HIS-07, FR-HIS-08, FR-HIS-09, FR-HIS-10, FR-HIS-11, FR-HIS-12, FR-HIS-13 |
| S-80 | Sozlamalar | Kompaniya: nom, logotip, telefon, manzil | Mobil, Web | `settings.manage` | — | FR-TIZ-04 |
| S-81 | Sozlamalar | Chek va printer | Mobil, Web | `settings.manage` | — | FR-SAV-12 |
| S-82 | Sozlamalar | SMS shabloni | Mobil, Web | `settings.manage` | — | FR-HIS-16 |
| S-83 | Sozlamalar | Profil: til, parol, PIN | Mobil, Web | kirgan har kim | — | FR-TIZ-08, FR-TIZ-03 |
| S-90 | Sozlamalar | Import | Web | `import.run` | — | FR-TIZ-09 |
| S-91 | Sozlamalar | Audit jurnali | Web | `audit.view` | — | FR-TIZ-06 |

S-20 (savdolar ro'yxati) va S-63 (brendlar) FR raqamiga bog'lanmagan: ular boshqa ekranlarga kirish nuqtasi yoki ma'lumotnoma sifatida kerak (S-27, S-61).

## Asosiy oqim: savdo

Savdo eng ko'p ishlatiladigan oqim va FR-SAV-14 bo'yicha 3 tovarli savdo 1 daqiqadan kam vaqt olishi kerak. Oqim 5 ekrandan o'tadi va oxirida bitta hujjat tasdiqlanadi.

1. **S-21 Yangi savdo.** Tur tanlanadi (ulgurji yoki chakana); joy avtomatik qo'yiladi, o'zgartirsa bo'ladi. Mijoz tanlanadi yoki yangi qo'shiladi (ulgurjida majburiy). Valyuta tanlanadi.
2. **S-22 Tovar tanlash.** Nom yoki artikul bo'yicha qidiriladi, yoki kategoriya ochib tanlanadi. Har tovar yonida shu joydagi qoldiq ko'rinadi.
3. **S-23 Tovar qo'shish.** Sotish usuli tanlanadi:
   - butun qadoq — qadoqlar soni;
   - yarim qadoq — xaridor tanlagan o'lchamlar va juftlar;
   - juft — o'lcham va soni; kerakli o'lcham ochiq qadoqda yetmasa, "Qadoqni ochish" taklifi chiqadi (`pack.open` kerak);
   - dona — o'lcham (bo'lsa) va soni.
4. **S-24 Savat.** Qatorlar, yakuniy summa. Chegirma qator yoki butun savdoga (`discount.give`). Narx tannarxdan past bo'lsa, ogohlantirish chiqadi (`cost.view` bo'lmasa ham ogohlantirish chiqadi, tannarxning o'zi ko'rinmaydi).
5. **S-25 To'lov.** Bir yoki bir nechta usulda summa; mijoz avansi avtomatik ishlatiladi; qolgan qism qarzga yoziladi, muddat ixtiyoriy. Nasiya bo'lsa va mijoz tanlanmagan bo'lsa, tizim mijoz tanlashni talab qiladi.
6. **Tasdiqlash.** Server qoldiqni tekshiradi va hujjatni bitta tranzaksiyada yozadi. Qoldiq yetmasa, qaysi tovar yetmasligi ko'rsatiladi va savat saqlanib qoladi.
7. **S-26 Chek.** Termo-printerga chiqarish yoki PDF'ni Telegram orqali ulashish.

Qolgan oqimlar (kirim, ko'chirish, to'lov, qaytarish) xuddi shu tuzilishda: sarlavha → qatorlar → tekshirish → tasdiqlash → natija.

## Umumiy holatlar

Barcha ekranlar bir xil to'rt holatni bir xil ko'rinishda ko'rsatadi, shuning uchun ular har ekranda alohida loyihalanmaydi.

| Holat | Qachon | Foydalanuvchi ko'radi | Talab |
| --- | --- | --- | --- |
| Internet yo'q | So'rov serverga yetmadi | Ekran tepasida doimiy belgi; kiritilgan ma'lumot o'chmaydi; "Qayta yuborish" tugmasi | NFR-09, ADR-010 |
| Ruxsat yo'q | Ruxsatsiz ekran havola bilan ochildi yoki server 403 qaytardi | "Bu amal uchun ruxsat yo'q" va orqaga qaytish | ADR-014 |
| Bo'sh ro'yxat | Hali ma'lumot yo'q | Tushuntirish va asosiy amal tugmasi (masalan, "Birinchi mijozni qo'shing") | — |
| Biznes xatosi | Server qoidani rad etdi (qoldiq yetmaydi, narxlar teng emas, ortiqcha to'lov) | Aniq sabab va qaysi qator; ma'lumot saqlanib qoladi | FR-OMB-04, FR-QAY-04, FR-XAR-08 |

**Qaytarib bo'lmaydigan amallar oldidan tasdiqlash oynasi chiqadi:** hujjatni bekor qilish, qadoqni ochish, qarz tuzatish, importni qo'llash. Oynada nima o'zgarishi aniq yoziladi (masalan, "Qoldiq: to'liq qadoq 5 → 4, ochiq qadoq +1").

**Kurs eskirgan:** CBU kursi olinmagan kuni bosh sahifada va valyutali hujjatlarda "Kurs eskirgan: \<sana>" belgisi chiqadi (FR-HIS-02).

## QA review va tasdiqlash

Ekranlar katalogi FRD, ruxsatlar matritsasi va ma'lumotlar bazasi bilan to'liq mos. QA bitta kamchilikni tuzatdi va bitta texnik xavfni qayd etdi; ikki dizayn taklifi egasi tomonidan tasdiqlandi.

**Avtomatik tekshiruv (`screens.py`)**

| Tekshiruv | Natija |
| --- | --- |
| Har bir FR ekranga, backend'ga yoki taklifga bog'langan | O'tdi: 79 + 10 + 2 = 91 |
| Tasdiqlanmagan takliflar (FR-MIJ-11, FR-HIS-14) ekranga kirmagan | O'tdi (8-qoida) |
| Har ekranda ma'lum ruxsat kodi | O'tdi; ruxsatsiz faqat S-01, S-02, S-03, S-83 |
| Har ruxsat kodi kamida bitta ekranda ishlatiladi | O'tdi: 31/31 |
| Takroriy ekran ID yo'q | O'tdi |

**Qo'lda tekshiruv**

| Tekshiruv | Natija |
| --- | --- |
| Ruxsat kodlari bazadagi `Permission` jadvaliga mos (ADR-014) | O'tdi — 31 kod seed ma'lumot sifatida yoziladi |
| Ekranlar ishlatadigan ma'lumot bazada bor (`OpenPack`, `ProductSize`, `DebtAllocation`, `ExchangeRate`) | O'tdi |
| S-01, S-02 ruxsati "kirgan har kim" deb noto'g'ri yozilgan edi | Tuzatildi: "ochiq (kirishdan oldin)" |
| Web'da termo-printerga chiqarish (USB yoki tarmoq orqali) | Xavf: brauzerdan to'g'ridan-to'g'ri chop etish printer modeliga bog'liq. Model tanlangach sinab ko'riladi; ishlamasa, web'da PDF chop etish dialogi ishlatiladi |

**Tasdiqlangan dizayn qarorlari (2026-12-09)**

1. **Navigatsiya (yuqoridagi diagramma).** Mobil: pastki 5 tab — Bosh sahifa, Savdo, Ombor, Mijozlar, Menyu (yetkazib beruvchilar, katalog, hisobotlar, hujjatlar, sozlamalar). Web: chap menyuda o'sha bo'limlar alohida, qo'shimcha Import va Audit.
2. **Bosh sahifa tarkibi.** Bugungi savdo summasi (so'm va dollar), bugungi foyda (`cost.view`), to'lov turi bo'yicha pul qoldig'i, muddati o'tgan qarzlar (soni va summasi), kam qolgan tovarlar soni, dollar kursi va tezkor tugmalar: Yangi savdo, Kirim, To'lov qabul qilish.
