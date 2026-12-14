# Zaxira nusxa va tiklash (FR-TIZ-07, NFR-08, ADR-018)

Talab: ma'lumotlar bazasi **har kuni** avtomatik zaxiralanadi, **30 kun** saqlanadi, tiklash
**4 soatdan kam** vaqt oladi, tiklash sinovdan o'tgan bo'lishi kerak.

ADR-018 bo'yicha zaxira **ikki qatlamli**:

1. **Railway'ning o'z backup'lari** (Postgres xizmati volume'i uchun rejalashtirilgan nusxalar).
2. **Har kuni `pg_dump`** — `scripts/backup.sh` alohida bucket'ga yuklaydi va 30 kundan eskisini o'chiradi.

Ikkinchi qatlam Railway loyihasi yoki xizmati o'chirilsa ham saqlanib qoladi va har qanday PostgreSQL 16
serveriga tiklanadi.

> Bu hujjat va skript hali hech qanday haqiqiy bazada ishga tushirilmagan. Faqat lokal test bazasida
> tekshirildi (nusxa olish, `sha256sum -c`, bo'sh bazaga tiklash). Production'da birinchi marta
> sozlangandan keyin quyidagi "Tiklash sinovi" bo'limini albatta bajaring.

## 1-qatlam: Railway backup'lari

Railway panelida: Postgres xizmati → **Backups** → kunlik jadvalni yoqing.

- Saqlash muddati va tiklash tartibi tarifga bog'liq (ADR-018 "tekshirish kerak"). Sozlashdan oldin
  Railway hujjatlarida joriy tarif uchun aniqlang. Kunlik nusxa 30 kun saqlanmasa, 30 kunlik talabni
  2-qatlam bajaradi.
- Railway backup'idan tiklash shu volume'ni tanlangan nusxa holatiga qaytaradi. Undan keyingi
  ma'lumotlar yo'qoladi, shuning uchun avval 2-qatlam bilan qo'shimcha nusxa oling.

## 2-qatlam: `scripts/backup.sh`

Skript nima qiladi:

1. `pg_dump` bilan custom formatda, siqilgan nusxa yozadi: `multishop-YYYYMMDDTHHMMSSZ.dump`
   (UTC vaqt). Prisma'ning `?schema=public` parametri avtomatik olib tashlanadi.
2. Nusxani `pg_restore --list` bilan tekshiradi. Buzilgan fayl saqlanmaydi.
3. Yoniga `.sha256` nazorat yig'indisini yozadi.
4. `BACKUP_S3_BUCKET` berilsa, ikkala faylni bucket'ga yuklaydi (`aws` CLI). Nomidagi sanasi
   30 kundan eski fayllarni bucket'dan o'chiradi.
5. Lokal papkada ham 30 kundan eski nusxalarni o'chiradi.

Muhit o'zgaruvchilari (qiymatlar faqat Railway Variables'da, git'da emas):

| O'zgaruvchi | Majburiy | Izoh |
| --- | --- | --- |
| `DATABASE_URL` | ha | Postgres ulanishi (Railway: `${{Postgres.DATABASE_URL}}`) |
| `BACKUP_DIR` | yo'q | Vaqtinchalik papka, standart `./backups` |
| `BACKUP_RETENTION_DAYS` | yo'q | Standart `30` |
| `BACKUP_S3_BUCKET` | production'da ha | Zaxira bucket'i. Fayllar bucket'idan **alohida** bo'lishi tavsiya etiladi |
| `BACKUP_S3_PREFIX` | yo'q | Bucket ichidagi papka, standart `backups` |
| `BACKUP_S3_ENDPOINT` | Railway bucket uchun ha | S3-mos manzil |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION` | ha (bucket bilan) | Bucket kalitlari. Railway bucket uchun region odatda `auto` |

### Railway'da kunlik ishga tushirish

1. Loyihada alohida **cron xizmati** yarating (API xizmatiga qo'shmang). Image'da `postgresql-client-16`
   (server bilan bir xil asosiy versiya), `awscli`, `bash` va `coreutils` bo'lsin. Masalan,
   `postgres:16` image'iga `awscli` o'rnatilgan Dockerfile.
2. Start buyrug'i: `bash scripts/backup.sh`.
3. Cron jadvali: `0 22 * * *` (UTC) = har kuni **03:00 Toshkent** vaqti. Bu savdo bo'lmaydigan vaqt.
4. Yuqoridagi o'zgaruvchilarni kiriting. Konteyner diski vaqtinchalik, shuning uchun production'da
   `BACKUP_S3_BUCKET` majburiy. Lokal nusxa faqat yuklash uchun oraliq joy.
5. Xizmat loglarida har kuni `backup: finished` qatori chiqishini tekshiring. Xato bo'lsa skript
   noldan farqli kod bilan tugaydi va Railway buni muvaffaqiyatsiz ishga tushirish deb ko'rsatadi.

Bucket'ga kirish huquqi faqat zaxira xizmatida va egasida bo'lsin. API xizmati bu bucket'ni bilmaydi.

## Tiklash tartibi

Maqsad: 4 soatdan kam (NFR-08). Taxminiy vaqt: nusxani yuklab olish va tekshirish 5–10 daqiqa,
`pg_restore` bir necha daqiqa (baza hajmiga bog'liq), API'ni qayta ulash 5 daqiqa.

1. **Yozishni to'xtating.** API xizmatini to'xtating yoki replikalarni 0 ga tushiring. Shunda tiklash
   paytida yangi hujjat yozilmaydi.
2. **Hozirgi holatdan nusxa oling** (ixtiyoriy, agar baza ochilsa): `scripts/backup.sh` ni
   `BACKUP_PREFIX=pre-restore` bilan ishga tushiring.
3. **Nusxani tanlang va yuklab oling:**
   ```bash
   aws --endpoint-url "$BACKUP_S3_ENDPOINT" s3 ls "s3://$BACKUP_S3_BUCKET/backups/"
   aws --endpoint-url "$BACKUP_S3_ENDPOINT" s3 cp "s3://$BACKUP_S3_BUCKET/backups/multishop-20261214T220000Z.dump" .
   aws --endpoint-url "$BACKUP_S3_ENDPOINT" s3 cp "s3://$BACKUP_S3_BUCKET/backups/multishop-20261214T220000Z.dump.sha256" .
   sha256sum -c multishop-20261214T220000Z.dump.sha256
   ```
4. **Bo'sh bazaga tiklang.** Mavjud bazaning ustiga yozmang. Yangi Postgres xizmati yoki yangi baza
   yarating (`CREATE DATABASE multishop_restored`), so'ng:
   ```bash
   pg_restore --no-owner --no-privileges --exit-on-error --jobs=4 \
     --dbname="postgresql://USER:PAROL@HOST:PORT/multishop_restored" \
     multishop-20261214T220000Z.dump
   ```
5. **Tekshiring:**
   ```sql
   SELECT count(*) FROM "_prisma_migrations";           -- migratsiyalar soni repo bilan bir xil
   SELECT max("documentDate") FROM "Document";          -- oxirgi hujjat sanasi kutilganidek
   SELECT count(*) FROM "Company";
   ```
   Repo'dagi kod bu nusxadan yangiroq bo'lsa, `npm run db:deploy` yetishmagan migratsiyalarni qo'llaydi.
6. **API'ni yangi bazaga ulang.** API xizmatining `DATABASE_URL` ini yangi bazaga o'zgartiring va ishga
   tushiring. `GET /api/v1/health` → `{"status":"ok"}`. Egasi bilan bosh sahifa, qoldiq va kassa
   hisobotini ko'zdan kechiring.
7. Eski bazani darhol o'chirmang. Kamida bir hafta saqlang, keyin o'chiring.

Fayllar (logo, rasmlar, import fayllari) bazada emas, fayllar bucket'ida saqlanadi. Bazada faqat
`FileObject` yozuvi bor. Fayllar bucket'ini Railway yoki S3 provayderining o'z vositalari bilan
zaxiralang (versiyalash yoki boshqa bucket'ga nusxa). Tiklangan bazadagi `FileObject` yozuvlari shu
bucket'dagi kalitlarga ishora qiladi.

## Tiklash sinovi (FR-TIZ-07 qabul mezoni)

Production ishga tushgandan keyin birinchi haftada, keyin **har chorakda** bir marta:

1. Eng so'nggi nusxani 3–5-bosqichlar bo'yicha **vaqtinchalik** bazaga tiklang (production'ga tegmang).
2. 5-bosqichdagi so'rovlar va bitta hisobot (qoldiq yoki kassa) natijasini production bilan solishtiring.
3. Ketgan vaqtni yozing (maqsad < 4 soat). Vaqtinchalik bazani o'chiring.
4. Natijani (sana, nusxa nomi, vaqt, kim tekshirdi) loyiha jurnaliga yozing.
