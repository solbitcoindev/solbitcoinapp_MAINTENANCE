# Настройка системы пополнения кошелька через Solana

## Что было реализовано

### Модели (core/models.py)
1. **WalletTopupExchangeRate** - хранение курсов обмена для kW и sBTC
2. **WalletTopup** - хранение записей о пополнениях кошелька

### Эндпоинты (core/views.py)
1. **GET /wallet-topup-exchange-rate/** - получение курса обмена
   - Query параметр: `token_type` (kw или tbtc)
   - Возвращает: `rate`, `min_amount`, `max_amount`

2. **POST /wallet-topup-success/** - обработка успешного пополнения
   - Параметры:
     - `token_type`: "kw" или "tbtc"
     - `amount`: количество токенов
     - `payment_method`: "spl" или "sol"
     - `transaction_signature`: подпись транзакции
     - `mint_address`: адрес mint SPL токена (для SPL платежей)
     - `sol_amount`: количество SOL (для SOL платежей)
     - `exchange_rate`: курс обмена (для SOL платежей)

### Утилиты (core/utils.py)
1. **verify_spl_transaction_amount()** - проверка SPL токен транзакций on-chain

## Миграции

Необходимо создать и применить миграции:

```bash
cd edit/sbtc
python manage.py makemigrations core
python manage.py migrate
```

## Настройка в админке

1. Зайти в Django Admin
2. Создать записи **WalletTopupExchangeRate** для kW и sBTC:
   - `token_type`: kw или tbtc
   - `rate`: количество токенов за 1 SOL (например, 100)
   - `min_amount`: минимальная сумма пополнения
   - `max_amount`: максимальная сумма (опционально)
   - `is_active`: True

## Константы для токенов

В `src/views/WalletView.vue` используются:
- `SBTC_MINT_ADDRESS = '6A7dtp5EvGrNVPP6NaVhVDEo2Q4FwBjbNVewPsWZSF3n'`
- `KW_MINT_ADDRESS_PLACEHOLDER = 'KW_MINT_ADDRESS_PLACEHOLDER'` - **ЗАМЕНИТЬ на реальный адрес**

## TODO

1. Заменить `KW_MINT_ADDRESS_PLACEHOLDER` на реальный адрес mint для kW токена
2. Реализовать получение decimals токенов из on-chain metadata
3. Улучшить проверку ATA (Associated Token Account) для SPL токенов
4. Добавить настройки для decimals токенов в админке
5. Добавить rate limiting для защиты от повторных запросов

## Безопасность

- ✅ Идемпотентность (проверка дубликатов транзакций)
- ✅ Проверка подтверждения транзакции (finalized/confirmed)
- ✅ Проверка суммы on-chain (не доверяем клиенту)
- ✅ Проверка получателя для SOL платежей
- ✅ Валидация минимальной/максимальной суммы
- ⚠️ TODO: Проверка ATA для SPL токенов (частично реализовано)

## Логирование

Все операции логируются через `action_logger`:
- Запросы на пополнение
- Проверки транзакций
- Ошибки верификации
- Успешные начисления

