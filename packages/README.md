# packages/

Umumiy kod uchun joy (ADR-007).

| Paket | Vazifa |
| --- | --- |
| [`shared`](shared/README.md) (`@multishop/shared`) | Web va mobil uchun umumiy freymvorksiz kod: API turlari, pul (decimal.js), problem+json xatolari, idempotency kaliti, savat hisobi, lotin ↔ kirill transliteratsiyasi |

API turlari hozircha qo'lda yoziladi (backend DTO'lari bilan solishtirilgan). Keyinroq `openapi.yaml`
dan avtomatik generatsiya qilinishi mumkin.
