## Mining stop email notification

- Триггер: потеря интернета → майнинг останавливается в `edit/Backend/sBTC (edited)/mining.py` (те же условия, что ранее отправляли Telegram).
- Канал: email через стандартный SMTP (`EmailMultiAlternatives`), Telegram исключён.
- Шаблон:
  - Subject: `Mining Stopped – Internet Connection Issue`
  - HTML: «📢 Attention! … Please open the application…» (с ссылкой на `https://app.sbtc.mn/`)
  - Fallback: текстовое тело без HTML.
- Защита от спама: отправка только при первом переходе в состояние `mining_was_stopped=True` (повторно не уходит).
- Фича-флаг:
  - `MINING_STOP_EMAIL_TEST_MODE` (env): `true` → письма только `user_id=468`; `false` → всем.
  - `MINING_STOP_EMAIL_TEST_USER_ID` (env, по умолчанию `468`) — при необходимости другой тестовый аккаунт.
  - Определяется в `tonbtc/settings.py`.
- Тестирование:
  1) Установить `MINING_STOP_EMAIL_TEST_MODE=true` и `MINING_STOP_EMAIL_TEST_USER_ID=468`.
  2) Вызвать триггер остановки майнинга (симуляция потери интернета) для пользователя 468 — письмо должно прийти.
  3) Убедиться, что для других пользователей в тестовом режиме письма не отправляются; при `MINING_STOP_EMAIL_TEST_MODE=false` — отправляются всем.

