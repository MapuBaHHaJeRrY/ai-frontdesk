# AI Front Desk — production-версия для независимых отелей

Готовое приложение: AI-ресепшн для независимого отеля (чат гостя на **12 языках**: EN, RU, ES, DE, FR, PT, IT, PL, UK, ZH, JA, KO), симуляция SMS на пропущенный звонок, ночной голосовой ассистент, прямые бронирования-лиды с допродажами и дашборд владельца. Сервер Node.js, одна зависимость `pg`, база PostgreSQL в Supabase, деплой на Render — как HaulLane.

## Что внутри

- **Гостевой чат** (мобильный, переключатель языка, автоопределение языка браузера): парковка, заезд/выезд, поздний выезд, пляж, питомцы, завтрак, Wi-Fi, бассейн, адрес, группы, цена прямого бронирования против OTA. Быстрые вопросы + свободный текст, распознавание намерений по ключевым словам на всех 12 языках.
- **Прямое бронирование**: имя, телефон, даты, гости, допродажи (парковка $15, поздний выезд $35, велосипед $25) → лид/бронь в базе, номер подтверждения.
- **Missed-call SMS text-back** — симуляция (реальное SMS не отправляется, честно подписано). Точка подключения провайдера — `POST /api/sms-sim`, в production заменить на Twilio webhook.
- **Голосовой ассистент** — симуляция ночного звонка с транскриптом и озвучкой браузером.
- **Дашборд владельца** (логин admin): KPI (диалоги, лиды, возвращённая выручка, экономия на комиссиях OTA, допродажи), диалоги, лиды со сменой статуса, настройки отеля, редактор базы знаний (английские ответы; остальные языки — встроенные переводы).
- **ROI-калькулятор** и тарифы пилота ($750 setup + $299/мес).
- **Widget** для сайта отеля: `/widget.js` (см. ниже).

## Запуск локально (без базы)

```bash
node server.js
# http://localhost:8080 — in-memory режим, /api/health вернёт {"ok":true,"db":"memory"}
```

Логин admin / `admin123`, если `ADMIN_PASSWORD` не задан. Для демо локально `npm install` не нужен, пока нет `DATABASE_URL`... на самом деле `pg` нужен только при подключении к базе; без `DATABASE_URL` сервер работает без зависимостей.

## Деплой: Supabase + Render (как HaulLane)

1. **Supabase**: создать проект (регион East US / us-east-1), сохранить пароль базы. Таблицы сервер создаст сам при первом запуске (`schema.sql` — для справки/ручного создания). RLS включён без политик: публичный API Supabase доступа к данным не имеет, ходит только сервер.
2. Строка подключения: проект → **Connect** → **Session pooler**, заменить `[YOUR-DATABASE-PASSWORD]` на пароль базы. Это значение `DATABASE_URL`. **Не** Direct connection — на бесплатном тарифе он только IPv6 и Render до него не достучится.
3. **GitHub**: приватный репозиторий, в корень — `server.js`, `index.html`, `package.json`, `render.yaml`, `README.md`, `schema.sql` (папку `public/` тоже можно; сервер ищет `public/index.html`, иначе `./index.html`).
4. **Render**: New → Blueprint → подключить репозиторий. `render.yaml` создаст web service **ai-frontdesk** (free, регион Virginia, health check `/api/health`). В форме ввести секреты:
   - `DATABASE_URL` — строка Session pooler из шага 2;
   - `ADMIN_PASSWORD` — пароль входа владельца (придумать и сохранить; задаётся **до первого запуска** на пустой базе).
5. Deploy. Проверка: `https://ai-frontdesk.onrender.com/api/health` → `{"ok":true,"db":"postgresql"}`, главная страница — чат, вход admin с вашим паролем.

Бесплатный Render засыпает после ~15 минут простоя и просыпается около полуминуты; для платящего отеля — Starter $7/мес без сна. Бесплатный Supabase ставится на паузу после недели без активности.

## Переменные окружения

| Переменная | Значение |
|---|---|
| `DATABASE_URL` | Supabase Session pooler URI. Без неё — in-memory демо-режим. |
| `ADMIN_PASSWORD` | Пароль admin при первом запуске (по умолчанию `admin123` — сменить обязательно). |
| `COOKIE_SECURE` | `1` за HTTPS (Render). |
| `PORT` | Порт, Render задаёт сам. |
| `NODE_VERSION` | `24` (в render.yaml). |

Смена пароля admin после первого запуска: удалить строку пользователя в Supabase (`delete from users; delete from sessions;`), обновить `ADMIN_PASSWORD` в Render Environment и передеплоить.

## Widget на сайт отеля

Одна строка перед `</body>` на сайте отеля:

```html
<script src="https://ai-frontdesk.onrender.com/widget.js"></script>
```

Появится кнопка «💬 Chat with us», открывающая чат в отдельном окне. Домен заменить на реальный адрес сервиса.

## API

- `GET /api/health` → `{ok:true, db:"postgresql"|"memory"}`
- `POST /api/chat` `{message, lang, conversation_id?}` → `{conversation_id, topic, reply, booking_intent, upsells}`
- `POST /api/lead` `{name, phone, checkin, checkout, guests, upsells[], source}` → бронь + подтверждение
- `POST /api/sms-sim` `{phone, lang}` → симуляция SMS (без реального провайдера)
- `POST /api/login` / `POST /api/logout`
- Admin (сессия): `GET /api/admin/dashboard`, `POST /api/admin/lead-status`, `POST /api/admin/settings`, `POST /api/admin/knowledge`

## Следующие этапы (платно, по договору с отелем)

1. **Реальное SMS/голос**: Twilio (номер, missed-call text-back, голосовой ассистент Vapi/Retell), webhook на этот сервер.
2. **LLM вместо ключевых слов**: подключить модель с базой знаний отеля и цитатами, fallback на человека.
3. **Интеграция с PMS/booking engine** отеля (Cloudbeds и т.п.): реальное наличие номеров и deep link бронирования.
4. **Оплата** прямых броней (Stripe), email/SMS подтверждения гостю.
5. **Multi-tenant**: несколько отелей на одном сервере, свой бренд и база знаний у каждого.

## Файлы

`server.js` · `public/index.html` (+ плоская копия `index.html` для корня GitHub) · `package.json` · `render.yaml` · `schema.sql` · `Dockerfile` · `.env.example` · `README.md`
