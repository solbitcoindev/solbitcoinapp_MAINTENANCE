# Анализ безопасности системы пополнения кошелька

## ✅ Используется тот же метод проверки, что и при покупке ASIC

**Да, верно!** Используются те же функции:
- `is_signature_confirmed(signature)` - проверка подтверждения транзакции
- `verify_transaction_amount(signature, amount, recipient)` - для SOL платежей
- `verify_spl_transaction_amount(signature, mint, amount, decimals, recipient)` - для SPL платежей

## 🔒 Текущие меры безопасности (работают правильно)

1. **Проверка подтверждения транзакции**: ✅
   - Используется `is_signature_confirmed()` - проверяет статус в блокчейне
   - Проверяет, что транзакция в статусе `processed`, `confirmed` или `finalized`
   - Проверяет отсутствие ошибок в транзакции

2. **Проверка суммы on-chain для SOL**: ✅
   - Бекенд НЕ доверяет `sol_amount` от клиента
   - Проверяет реальную сумму в блокчейне через `verify_transaction_amount()`
   - Проверяет получателя (`expected_recipient`)

3. **Проверка суммы on-chain для SPL**: ✅
   - Бекенд НЕ доверяет `amount` от клиента
   - Проверяет реальную сумму в блокчейне через `verify_spl_transaction_amount()`
   - Проверяет mint адрес

4. **Идемпотентность**: ✅
   - Проверка дубликатов по `signature`
   - Предотвращает повторное начисление

5. **Валидация минимальной/максимальной суммы**: ✅
   - Проверка из настроек админки

## ⚠️ КРИТИЧЕСКИЕ уязвимости безопасности

### 1. **НЕ проверяется разрешенный mint для SPL токенов** 🔴 КРИТИЧНО

**Проблема:**
```python
# Текущий код в views.py:2332
mint_address = request.data.get("mint_address")
# ... нет проверки, что mint_address в списке разрешенных!
if not verify_spl_transaction_amount(signature, mint_address, amount, decimals, None):
```

**Уязвимость:**
Злоумышленник может отправить любой SPL токен (например, свой собственный токен стоимостью $0.001) и указать `mint_address` этого токена, а `amount` указать как 1000. Бекенд проверит, что в транзакции действительно был отправлен этот токен в количестве 1000, но не проверит, что это разрешенный токен (sBTC или kW).

**Решение:**
```python
# Добавить whitelist разрешенных mint адресов
ALLOWED_MINT_ADDRESSES = {
    'kw': settings.KW_MINT_ADDRESS,  # Нужно добавить в settings
    'tbtc': '6A7dtp5EvGrNVPP6NaVhVDEo2Q4FwBjbNVewPsWZSF3n',  # sBTC
}

# В views.py перед проверкой транзакции:
allowed_mint = ALLOWED_MINT_ADDRESSES.get(token_type)
if mint_address != allowed_mint:
    action_logger.error(
        f"Security: Invalid mint address for {token_type}. "
        f"Got: {mint_address}, expected: {allowed_mint}"
    )
    return Response(
        {"error": "Invalid mint address for token type"},
        status=status.HTTP_400_BAD_REQUEST
    )
```

### 2. **НЕ проверяется ATA получателя для SPL токенов** 🟡 ВАЖНО

**Проблема:**
```python
# Текущий код в views.py:2346
if not verify_spl_transaction_amount(signature, mint_address, amount, decimals, None):
    # Передается None для expected_recipient
```

**Уязвимость:**
Злоумышленник может отправить токены на свой собственный ATA, а не на наш ATA. Проверка суммы найдет транзакцию, но токены не попадут на наш кошелек.

**Решение:**
```python
# Вычислить ожидаемый ATA для нашего адреса
from solders.pubkey import Pubkey
from solders.instruction import Instruction
# Или использовать библиотеку для вычисления ATA

# В verify_spl_transaction_amount добавить проверку ATA
expected_ata = compute_associated_token_address(expected_recipient, mint_address)
# Проверить, что owner в post_token_balances == expected_ata
```

### 3. **Использование exchange_rate от клиента для SOL платежей** 🟡 ВАЖНО

**Проблема:**
```python
# Текущий код в views.py:2314
sol_amount = float(request.data.get("sol_amount", 0))
# Используется sol_amount от клиента для проверки
```

**Анализ:**
На самом деле это НЕ проблема, потому что:
- Бекенд проверяет `sol_amount` через on-chain проверку
- Но для расчета количества токенов для начисления используется `amount` от клиента
- Курс обмена (`exchange_rate`) от клиента НЕ используется - берется из базы данных

**Однако есть нюанс:**
Для SOL платежей бекенд должен:
1. Получить `sol_amount` из транзакции (on-chain)
2. Получить курс из базы данных
3. Рассчитать `amount = sol_amount * rate`
4. Начислить рассчитанное `amount`, а НЕ `amount` от клиента

**Текущая реализация:**
```python
# views.py:2386-2393
if token_type == 'kw':
    UserProfile.objects.filter(id=user_profile.id).update(
        kw_wallet=F("kw_wallet") + amount  # Используется amount от клиента!
    )
```

**Решение:**
```python
# Для SOL платежей пересчитать amount на основе реального sol_amount из транзакции
if payment_method == 'sol':
    # Получить реальный sol_amount из транзакции (уже проверен)
    # Получить курс из базы данных
    rate_obj = WalletTopupExchangeRate.objects.filter(token_type=token_type, is_active=True).first()
    if rate_obj:
        # Пересчитать amount на основе реального sol_amount и курса
        amount = sol_amount * float(rate_obj.rate)
    else:
        return Response({"error": "Exchange rate not configured"}, status=400)
```

## 🟢 Средние улучшения безопасности

### 4. **Decimals хардкод**

**Проблема:**
```python
decimals = 9  # TODO: Получить decimals из on-chain metadata
```

**Решение:**
- Получать decimals из on-chain через RPC `getTokenSupply`
- Или хранить в настройках админки для каждого mint

### 5. **Rate limiting**

**Рекомендация:**
Добавить rate limiting для предотвращения спама:
```python
from django.core.cache import cache

# В начале post метода:
cache_key = f"wallet_topup_rate_limit_{user_profile.user_id}"
attempts = cache.get(cache_key, 0)
if attempts >= 10:  # Максимум 10 попыток в час
    return Response(
        {"error": "Too many requests. Please try again later."},
        status=status.HTTP_429_TOO_MANY_REQUESTS
    )
cache.set(cache_key, attempts + 1, 3600)  # 1 час
```

## 📋 Сравнение с покупкой ASIC

| Аспект | Покупка ASIC | Пополнение кошелька |
|--------|--------------|---------------------|
| Проверка подтверждения | ✅ `is_signature_confirmed` | ✅ `is_signature_confirmed` |
| Проверка суммы SOL | ✅ `verify_transaction_amount` | ✅ `verify_transaction_amount` |
| Проверка получателя | ✅ Проверяется | ✅ Проверяется |
| Проверка SPL mint | ❌ Не применимо | ⚠️ **НЕ ПРОВЕРЯЕТСЯ** |
| Проверка SPL получателя (ATA) | ❌ Не применимо | ⚠️ **НЕ ПРОВЕРЯЕТСЯ** |
| Идемпотентность | ✅ По signature | ✅ По signature |
| Валидация данных | ✅ ASIC существует в БД | ✅ Min/max из настроек |

## 🎯 Приоритет исправлений

1. **КРИТИЧНО**: Проверка whitelist mint адресов для SPL токенов
2. **ВАЖНО**: Проверка ATA получателя для SPL токенов
3. **ВАЖНО**: Пересчет amount для SOL платежей на основе реального sol_amount
4. **СРЕДНЕ**: Получение decimals из on-chain
5. **СРЕДНЕ**: Rate limiting

