# Biznes jarayonlarining to'liq tavsifi

Dec 8, 2026 · @Azizbee

## Asosiy tushunchalar va ishtirokchilar

Tizim bitta egasi (CEO) tomonidan boshqariladi, tovar ikki joyda turadi va har bir harakat hujjat sifatida yoziladi. Quyidagi atamalar barcha hujjatlarda bir xil ma'noda ishlatiladi.

**Ishtirokchilar**

| Ishtirokchi | Tizimdagi o'rni |
| --- | --- |
| Egasi (CEO) | MVP'dagi yagona foydalanuvchi. Barcha amallarni bajaradi, chegirma beradi |
| Ulgurji mijoz | Ro'yxatda bo'ladi, nasiya oladi, qarzi so'm va dollarda alohida |
| Chakana xaridor | Ism va telefon ixtiyoriy. Nasiya olsa, ma'lumoti majburiy |
| Yetkazib beruvchi | Tovar sotadi, unga qarz yoki darhol to'lov bo'ladi |

**Joylar**

| Joy | Vazifasi |
| --- | --- |
| Asosiy ombor | Kirim, ulgurji savdo, do'konga ko'chirish |
| Do'kon | Chakana savdo, kam hollarda ulgurji. Kelajakda bir nechta bo'lishi mumkin |

**Tovar holatlari**

| Atama | Ma'nosi |
| --- | --- |
| Model | Tovar turi: artikul, brend, kategoriya, rang |
| Qadoq konfiguratsiyasi | Qadoq ichidagi o'lcham va juftlar soni shabloni. Bir nechta modelga biriktiriladi |
| To'liq qadoq | Ochilmagan qadoq, konfiguratsiyaga to'liq mos |
| Ochiq qadoq | Ochilgan qadoq. Ichidagi qolgan juftlar o'lcham bo'yicha ko'rinadi |
| Juft (dona) | Sotuvning eng kichik birligi. Taglikda — dona |
| Partiya | Bitta kirimda kelgan tovar. O'z xarid narxi va valyutasi bor (FIFO uchun) |
| Dona tovar | Qadoqsiz tovar (masalan, ko'rpa). Faqat dona hisobida |

**Hujjatlar**

Kirim, ko'chirish, qadoq ochish, sotuv, to'lov, qaytarish, brak, xarajat va boshlang'ich qoldiq. Har bir hujjat o'chirilmaydi: xato bo'lsa, bekor qilish (teskari) hujjati yoziladi.

## Umumiy oqim: tovar va pul harakati

Tovar yetkazib beruvchidan omborga keladi, ombordan ulgurji mijozga yoki do'konga, do'kondan chakana xaridorga ketadi. Pul teskari yo'nalishda harakatlanadi.

*Diagram: Tovar ombordan mijozga, pul mijozdan kassaga va yetkazib beruvchiga boradi (tovar va pul oqimi · 2 joy, 3 tomon, kassa)*

Kam hollarda do'kondan ham ulgurji savdo qilinadi. Har bir strelka tizimda alohida hujjat: kirim, ko'chirish, savdo yoki to'lov.

## Katalog va qadoq konfiguratsiyasi

Tovar sotilishidan oldin uning modeli va (qadoqli bo'lsa) qadoq konfiguratsiyasi yaratiladi. Konfiguratsiya bir marta yaratiladi va ko'p modelga biriktiriladi.

**Jarayon**

1. Egasi kategoriya tanlaydi yoki yaratadi (oyoq kiyim, ko'rpa, taglik, kiyim-kechak, boshqa).
2. Kategoriya uchun belgilar ro'yxati sozlanadi: o'lcham, rang, brend va kerak bo'lsa boshqa belgilar.
3. Qadoqli kategoriya uchun konfiguratsiya yaratiladi: nomi, o'lchamlar va har o'lchamdan nechta juft. Masalan, "Ayollar 36–40": 36×3, 37×3, 38×3, 39×3, 40×3 = 15 juft.
4. Model yaratiladi: artikul, nomi, brend, rang, kategoriya, bitta rasm (ixtiyoriy), minimal qoldiq chegarasi (ixtiyoriy).
5. Qadoqli modelga konfiguratsiya biriktiriladi. Dona tovarga konfiguratsiya kerak emas.
6. Narxlar kiritiladi: ulgurji qadoq narxi, chakana juft narxi, valyuta. Ulgurji juft narxi avtomatik hisoblanadi.

**Qoidalar**

- Ulgurji juft narxi = ulgurji qadoq narxi / konfiguratsiyadagi juftlar soni.
- Chakana juft narxi alohida kiritiladi va hisoblanmaydi.
- Taglik xaltasi ham konfiguratsiya: dona soni har model uchun belgilanadi.
- Ishlatilayotgan konfiguratsiyani o'zgartirib bo'lmaydi, chunki eski qadoqlar hisobi buziladi. Kerak bo'lsa, yangi konfiguratsiya yaratiladi.
- Model o'chirilmaydi, faqat "sotuvdan chiqarilgan" holatiga o'tkaziladi.

## Xarid va kirim

Har bir kirim yangi partiya yaratadi: tovar omborga tushadi, yetkazib beruvchiga qarz yoki to'lov yoziladi. Tovarni asosan egasi o'zi olib keladi, ba'zan yetkazib beruvchi yetkazib beradi.

**Jarayon**

1. Egasi "Kirim" hujjatini ochadi: yetkazib beruvchi, joy (odatda ombor), sana, valyuta (so'm yoki dollar).
2. Tovarlar qo'shiladi: model, rang, nechta to'liq qadoq yoki nechta dona, bir qadoq (dona) xarid narxi.
3. Tizim jami summani hisoblaydi.
4. To'lov turi tanlanadi: darhol to'liq, qisman yoki to'liq nasiya.
5. Yo'l haqi bo'lsa, alohida xarajat sifatida shu kirimga bog'lab yoziladi.
6. Hujjat tasdiqlanadi.

**Natija**

| Nima o'zgaradi | Qanday |
| --- | --- |
| Ombor qoldig'i | + to'liq qadoqlar yoki donalar |
| Partiya | Yangi partiya: xarid narxi, valyuta, sana |
| Yetkazib beruvchi qarzi | + to'lanmagan qism, kirim valyutasida |
| Pul qoldig'i | − darhol to'langan qism, to'lov turi bo'yicha |
| Xarajatlar | + yo'l haqi (tannarxga qo'shilmaydi) |

**Qoidalar**

- Bitta model turli kirimlarda turli narxda kelishi mumkin. Har biri alohida partiya.
- Kirimda xalta yoki qadoq standartdan farqli miqdorda kelsa, egasi miqdorni qo'lda tuzatadi.
- Tasdiqlangan kirim o'zgartirilmaydi. Xato bo'lsa, kirim bekor qilinadi va qaytadan kiritiladi. Bekor qilish faqat shu partiyadan hali hech narsa sotilmagan bo'lsa mumkin.

## Ichki ko'chirish va qadoqni ochish

Tovar ombordan do'konga butun qadoq holida o'tadi va do'konda ochiladi. Do'kondan omborga qaytarish ham mumkin. Qadoq ochish alohida amal sifatida yoziladi.

**Ko'chirish jarayoni**

1. Egasi "Ko'chirish" hujjatini ochadi: qayerdan, qayerga.
2. Tovarlar qo'shiladi. Ombordan do'konga faqat to'liq qadoq; do'kondan omborga to'liq qadoq, ochiq qadoq yoki dona.
3. Tizim manba joyda yetarli qoldiq borligini tekshiradi.
4. Hujjat tasdiqlanadi: manba joy qoldig'i kamayadi, qabul qiluvchi joy qoldig'i oshadi.

Ko'chirish pul yoki tannarxga ta'sir qilmaydi: tovar o'z partiyasi va xarid narxi bilan ko'chadi.

**Qadoqni ochish jarayoni**

1. Egasi joy va modelni tanlab, "Qadoqni ochish" amalini bajaradi. Yoki juft sotuvida kerakli o'lcham yetmasa, tizim ochishni o'zi taklif qiladi.
2. To'liq qadoqlar soni 1 taga kamayadi.
3. Bitta ochiq qadoq paydo bo'ladi: ichida konfiguratsiyadagi barcha juftlar, o'lcham bo'yicha.
4. Har juft tannarxi = qadoq tannarxi / juftlar soni (o'sha partiya bo'yicha).

**Qoidalar**

- Ochiq qadoq qaytadan to'liq qadoqqa aylanmaydi.
- Ochiq qadoqdagi barcha juftlar sotilgach, u avtomatik yopiladi (bo'sh).
- Bir model uchun bir joyda bir nechta ochiq qadoq bo'lishi mumkin. Juft sotuvida avval eng eski ochiq qadoqdan olinadi (FIFO).

## Savdo: ulgurji va chakana

Savdo bitta hujjatda yoziladi: joy, mijoz, tovarlar, chegirma va to'lov. Ulgurji savdo asosan ombordan, chakana savdo do'kondan bo'ladi.

**Jarayon**

1. Egasi savdo turini tanlaydi: ulgurji yoki chakana. Joy avtomatik tanlanadi (ulgurji — ombor, chakana — do'kon), lekin o'zgartirish mumkin.
2. Mijoz tanlanadi. Ulgurjida majburiy; chakanada ixtiyoriy, faqat nasiya bo'lsa majburiy.
3. Tovarlar qo'shiladi, sotish usuli bilan (quyidagi jadval).
4. Kerak bo'lsa, egasi chegirma beradi: qator yoki butun savdo bo'yicha, summada.
5. To'lov kiritiladi: bir yoki bir nechta usulda (naqd, karta, Click/Payme). To'lanmagan qism qarzga yoziladi.
6. Savdo tasdiqlanadi, chek termo-printerdan chiqariladi yoki PDF Telegram orqali yuboriladi. Chekda do'kon nomi va logotipi, telefon, manzil va mijozning umumiy qarzi bo'ladi.

**Sotish usullari**

| Usul | Qoldiqqa ta'siri | Narx |
| --- | --- | --- |
| Butun qadoq | − 1 to'liq qadoq | Ulgurji qadoq narxi |
| Yarim qadoq | Qadoq ochiladi, xaridor tanlagan juftlar chiqadi | Tanlangan juftlar × ulgurji juft narxi |
| Juft (ulgurji) | Ochiq qadoqdan juftlar chiqadi | Ulgurji juft narxi |
| Juft (chakana) | Ochiq qadoqdan juftlar chiqadi | Chakana juft narxi |
| Dona tovar | − dona | Ulgurji yoki chakana dona narxi |

**Natija**

- Qoldiq kamayadi, FIFO bo'yicha eng eski partiyadan.
- Har qator uchun tannarx yoziladi, shu bilan foyda hisoblanadi.
- Pul qoldig'i to'lov turi bo'yicha oshadi, to'lanmagan qism mijoz qarziga qo'shiladi.

**Chegirma qoidalari**

- Chegirmani faqat egasi beradi (MVP'da yagona foydalanuvchi).
- Yoziladi: boshlang'ich narx, chegirma summasi, yakuniy narx, kim bergani, sana.
- Yakuniy narx tannarxdan past bo'lsa, tizim ogohlantiradi, lekin taqiqlamaydi.

**Bekor qilish**

Tasdiqlangan savdo o'chirilmaydi. Bekor qilinsa, qoldiq, qarz va pul teskari hujjat bilan qaytariladi.

## Nasiya, to'lov va avans

Mijoz qarzi so'mda va dollarda ikki alohida hisobda yuritiladi. To'lov qismlab qilinishi mumkin, ortiqcha to'lov avans bo'lib qoladi.

**Nasiya savdo**

1. Savdoda to'lanmagan qism mijoz qarziga savdo valyutasida qo'shiladi.
2. Egasi xohlasa, qaytarish muddatini belgilaydi. Muddat ayrim mijozlarga qo'yiladi, ayrimlariga yo'q.
3. Muddat o'tsa, egasiga eslatma chiqadi va mijozga SMS yuborilishi mumkin.

**To'lov qabul qilish**

1. Egasi mijozni tanlaydi va "To'lov" hujjatini ochadi.
2. Summa, valyuta va to'lov usuli kiritiladi.
3. To'lov shu valyutadagi qarzni kamaytiradi, eng eski nasiya savdodan boshlab.
4. Qarzdan ortiq qism avans bo'lib qoladi va keyingi savdoda avtomatik ishlatiladi.

**Mijoz kartochkasida ko'rinadi**

| Ko'rsatkich | Izoh |
| --- | --- |
| Joriy qarz | So'mda va dollarda alohida |
| Avans | So'mda va dollarda alohida |
| Muddati o'tgan qarz | Summa va necha kun o'tgani |
| Jami xaridlar | Davr bo'yicha |
| Foyda | Shu mijoz savdolaridan |
| Tarix | Savdolar, to'lovlar, qaytarishlar — bitta lentada |

**Qoidalar**

- Qarz summasini qo'lda o'zgartirib bo'lmaydi. Qarz faqat savdo, to'lov, qaytarish yoki tuzatish hujjati orqali o'zgaradi.
- To'lovni bekor qilish teskari hujjat bilan bo'ladi.
- Mijoz qarzni boshqa valyutada to'lashi mumkin: to'lov kunidagi kurs bo'yicha qarz valyutasiga o'giriladi.

## Qaytarish, almashtirish, brak va yo'qotish

Qaytarilgan tovar asosan bir xil narxdagi boshqa tovarga almashtiriladi, ba'zan qarzdan ayiriladi. Qaytgan tovar avtomatik qoldiqqa qaytadi.

**Qaytarish jarayoni**

1. Egasi mijozni va asl savdoni tanlaydi.
2. Qaytayotgan tovar belgilanadi: butun qadoq yoki alohida juftlar (o'lcham bilan).
3. Hisob-kitob usuli tanlanadi: almashtirish yoki qarzdan ayirish.
4. Hujjat tasdiqlanadi.

**Natija**

| Qaytgan narsa | Qoldiqqa ta'siri | Tannarx |
| --- | --- | --- |
| Butun qadoq | + 1 to'liq qadoq | Asl savdodagi partiya tannarxi |
| Alohida juft | Ochiq qadoqqa qo'shiladi | Asl savdodagi juft tannarxi |

**Almashtirish**

- Faqat bir xil narxdagi tovarga almashtiriladi.
- Bitta hujjatda ikki harakat: qaytgan tovar qoldiqqa kiradi, yangi tovar qoldiqdan chiqadi.
- Pul va qarz o'zgarmaydi.

**Qarzdan ayirish**

- Qaytgan tovar summasi (sotilgan narxda, chegirma bilan) mijoz qarzidan ayiriladi.
- Qarz bo'lmasa yoki summa qarzdan katta bo'lsa, farq avansga o'tadi.

**Brak va yo'qotish**

1. Egasi joy, tovar va miqdorni tanlaydi, sababini yozadi (brak, yo'qolgan, boshqa).
2. Qoldiq kamayadi, tannarx summasi "yo'qotishlar" sifatida hisobotda ko'rinadi.
3. Qaytarilgan tovar brak bo'lsa, avval qaytarish, keyin brak hujjati yoziladi.

## Yetkazib beruvchi bilan hisob-kitob

Yetkazib beruvchi hisobi mijoz hisobining aksi: kirim qarzimizni oshiradi, to'lov kamaytiradi. Qarz so'mda va dollarda alohida yuritiladi.

**To'lov jarayoni**

1. Egasi yetkazib beruvchini tanlaydi va "Yetkazib beruvchiga to'lov" hujjatini ochadi.
2. Summa, valyuta va to'lov usuli kiritiladi. Qismlab to'lash mumkin.
3. To'lov shu valyutadagi qarzni eng eski kirimdan boshlab kamaytiradi.
4. Pul qoldig'i to'lov turi bo'yicha kamayadi.

**Yetkazib beruvchi kartochkasida ko'rinadi**

- Joriy qarzimiz (so'm va dollarda alohida)
- Barcha kirimlar va to'lovlar tarixi
- Davr bo'yicha jami xarid summasi

**Qoidalar**

- Yetkazib beruvchiga ortiqcha to'lov bo'lmaydi: to'lov summasi qarzdan oshsa, tizim ruxsat bermaydi.
- Yetkazib beruvchiga tovar qaytariladi (brak yoki ortiqcha tovar): "Yetkazib beruvchiga qaytarish" hujjati qoldiqni va unga bo'lgan qarzimizni partiya xarid narxida kamaytiradi.

## Valyuta, hisobotlar va xabarnomalar

Dollar kursi har kuni Markaziy bankdan avtomatik olinadi va har bir hujjatga o'sha kungi kurs yoziladi. Hisobotlar so'mda yoki dollarda ko'rsatiladi.

**Valyuta qoidalari**

- Har bir hujjat o'z valyutasida saqlanadi va unga o'sha kungi kurs biriktiriladi.
- Foyda = sotuv summasi − tannarx. Ikkalasi sotuv kunidagi kurs bo'yicha bitta valyutaga o'giriladi.
- Hisobotda tanlangan valyutaga har bir hujjat o'z kursi bilan o'giriladi.
- Kurs olinmay qolsa, oxirgi olingan kurs ishlatiladi va egasiga ko'rsatiladi.

**MVP hisobotlari**

| Hisobot | Nimani ko'rsatadi | Kesim |
| --- | --- | --- |
| Savdo | Savdo summasi, chegirma, foyda | Kun, hafta, oy; ulgurji va chakana |
| Qoldiq | To'liq qadoq, ochiq qadoq va juftlar, tannarx summasi | Joy, model, o'lcham |
| Tovar harakati | Kirim, sotuv, ko'chirish, qaytarish, brak | Davr, model |
| Mahsulot foydasi | Har model bo'yicha sotuv, tannarx, foyda | Davr |
| Qarzdorlar | Mijoz qarzlari, muddati o'tganlar | So'm va dollar alohida |
| Top mijozlar | Xarid hajmi va foyda bo'yicha reyting | Davr |
| Yetkazib beruvchilar | Ularga qarzimiz | So'm va dollar alohida |
| Pul qoldig'i | Naqd, karta, Click/Payme bo'yicha | Valyuta |
| Xarajatlar va yo'qotishlar | Yo'l haqi, brak | Davr |

**Xabarnomalar**

- Egasiga: muddati o'tgan qarzlar va minimal chegaradan kam qolgan tovarlar, ilova ichida har kuni.
- Mijozga: qarz haqida SMS. Egasi qo'lda yuboradi yoki muddat o'tganda avtomatik yuboriladi.
- SMS matni shablon: mijoz ismi, qarz summasi va valyutasi, muddati.

## Boshlang'ich ma'lumotlar importi

Ishga tushirish kunidagi holat eski dastur backup'idan bitta "Boshlang'ich qoldiq" hujjati sifatida yuklanadi. Eski savdolar tarixi ko'chirilmaydi.

**Nima yuklanadi**

| Ma'lumot | Tarkibi |
| --- | --- |
| Katalog | Kategoriya, model, brend, rang, o'lchamlar, narxlar, qadoq konfiguratsiyasi |
| Qoldiq | Har joyda to'liq qadoqlar, ochiq qadoqlardagi juftlar, donalar, xarid narxi |
| Mijozlar | Ism, telefon, turi, qarz (so'm va dollar), avans, muddat |
| Yetkazib beruvchilar | Ism, telefon, ularga qarzimiz (so'm va dollar) |

**Jarayon**

1. Mijoz eski dastur backup'ini beradi.
2. Backup tuzilmasi tahlil qilinadi va tizim maydonlariga moslashtiriladi.
3. Ma'lumot web panelda yuklanadi, tizim har qatorni tekshiradi va xatolarni ko'rsatadi.
4. Egasi natijani ko'radi (jami tovar, qadoq, qarz) va tasdiqlaydi.
5. Xato chiqsa, hujjat to'liq bekor qilinib, qaytadan yuklanadi.
6. 1–2 hafta eski dastur bilan parallel ishlab, qoldiq va qarzlar solishtiriladi.

**Qoidalar**

- Import qilingan qoldiq FIFO bo'yicha eng birinchi partiya hisoblanadi.
- Xarid narxi bo'lmagan qator qabul qilinmaydi, aks holda foyda noto'g'ri chiqadi.
- Backup'dan yuklab bo'lmasa, Excel shablon zaxira yo'l sifatida ishlatiladi.

## Ochiq savollar

Jarayonlar bo'yicha barcha savollar 2026-12-08 da yopildi. Yagona kutilayotgan narsa — eski dastur backup'i; u import ishiga ta'sir qiladi, jarayonlarga emas.

| # | Savol | Qaror |
| --- | --- | --- |
| 1 | Qarzni boshqa valyutada to'lash | Mumkin, to'lov kunidagi kurs bo'yicha |
| 2 | Foyda qaysi kurs bilan | Sotuv kunidagi kurs bo'yicha |
| 3 | Narx tannarxdan past | Ogohlantirish chiqadi, savdoga ruxsat beriladi |
| 4 | Yetkazib beruvchiga qaytarish | Bor, alohida hujjat bilan |
| 5 | Yetkazib beruvchiga ortiqcha to'lov | Bo'lmaydi |
| 6 | Qarz SMS'i | Egasi har mijoz uchun tanlaydi: qo'lda yoki avtomatik |
| 7 | Eski dastur backup'i | Kutilmoqda, keyin muhokama qilinadi |
