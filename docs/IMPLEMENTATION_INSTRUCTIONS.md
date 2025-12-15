# Инструкция по реализации расширенного функционала для WithdrawModal и MintModal

## Обзор изменений

Необходимо добавить переключатель **Blockchain/In-App** в модальные окна `WithdrawModal.vue` (claim sBTC) и `MintModal.vue` (Mint kW), а также изменить логику комиссий и добавить возможность перевода токенов на внутренний баланс.

---

## 1. Изменения комиссий

### 1.1 kW при выводе на блокчейн (MintModal)
**Текущее состояние:**
- Комиссия: -5% (mint fee) + -5% (liquidity pool) = **-10%** всего
- Формула: `amount * 0.9` (строка 83 в MintModal.vue)

**Новое состояние:**
- Комиссия: -10% (mint fee) + -10% (liquidity pool) = **-20%** всего
- Формула: `amount * 0.8`

**Места изменений:**
- `src/components/MintModal.vue` - строка 83, 171-174
- `edit/Backend/sBTC (edited)/core/views.py` - строка 1022 (для auto-claim)

### 1.2 sBTC при выводе на блокчейн (WithdrawModal)
**Текущее состояние:**
- Комиссия остается без изменений (0.7%, 0.85%, 1% в зависимости от SBT/Premium)

**Новое состояние:**
- Без изменений

### 1.3 kW при переводе в In-App
**Текущее состояние:**
- Не реализовано

**Новое состояние:**
- Комиссия: -10% (было -5% и -5%, теперь -10%)
- Формула: `amount * 0.9`

### 1.4 sBTC при переводе в In-App
**Текущее состояние:**
- Не реализовано

**Новое состояние:**
- Без комиссии (0%)
- Формула: `amount * 1.0`

---

## 2. Добавление переключателя Blockchain/In-App

### 2.1 Структура переключателя

Переключатель должен быть добавлен после блока `<div class="modal-body">` в обоих модальных окнах.

**Пример структуры (на основе ASICs Shop):**
```vue
<div class="toggle-panel">
  <div class="toggle-panel-spacer"></div>
  <div class="toggle-container">
    <button
      class="toggle-btn"
      :class="{ active: withdrawalType === 'blockchain' }"
      @click="withdrawalType = 'blockchain'"
    >
      {{ t('modals.withdraw_modal.blockchain') }}
    </button>
    <button
      class="toggle-btn"
      :class="{ active: withdrawalType === 'inapp' }"
      @click="withdrawalType = 'inapp'"
    >
      {{ t('modals.withdraw_modal.inapp') }}
    </button>
  </div>
  <div class="toggle-panel-spacer"></div>
</div>
```

### 2.2 Добавление состояния

В `<script setup>` обоих компонентов добавить:
```javascript
const withdrawalType = ref('blockchain') // 'blockchain' | 'inapp'
```

### 2.3 Стили переключателя

Скопировать стили из `src/views/MarketView.vue` (строки с `.asics-shop-toggle-*`):
- `.toggle-panel`
- `.toggle-container`
- `.toggle-btn`
- `.toggle-panel-spacer`

Адаптировать под модальные окна (уменьшить размеры, если необходимо).

---

## 3. Изменение логики расчета комиссий

### 3.1 MintModal.vue (kW)

**Текущий код (строки 153-175):**
```javascript
// Комиссия для blockchain
const mintFeePercent = computed(() => {
  return (app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? 4.5 : 
         ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? 4 : 5
})

const liquidityPoolPercent = computed(() => {
  return mintFeePercent.value
})

const tokensToReceive = computed(() => {
  return Math.floor(amount.value * ((app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? 0.91 : 
                                    ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? 0.92 : 0.9))
})
```

**Новый код:**
```javascript
// Комиссия для blockchain (увеличена до 10% + 10% = 20%)
const mintFeePercent = computed(() => {
  if (withdrawalType.value === 'inapp') {
    return 10 // -10% для In-App
  }
  // Для blockchain: -10% + -10% = -20%
  return (app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? 9 : 
         ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? 8 : 10
})

const liquidityPoolPercent = computed(() => {
  if (withdrawalType.value === 'inapp') {
    return 0 // Нет liquidity pool для In-App
  }
  return mintFeePercent.value // Для blockchain такая же как mint fee
})

const tokensToReceive = computed(() => {
  if (withdrawalType.value === 'inapp') {
    // In-App: -10% комиссия
    return Math.floor(amount.value * 0.9)
  }
  // Blockchain: -10% - 10% = -20% (или с учетом SBT/Premium)
  return Math.floor(amount.value * ((app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? 0.82 : 
                                    ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? 0.84 : 0.8))
})
```

### 3.2 WithdrawModal.vue (sBTC)

**Текущий код (строки 27-46):**
```javascript
const totalBalance = computed(() => {
  return app?.user?.mined_tokens_balance + app?.user?.mined_tokens_balance_s21 + app?.user?.mined_tokens_balance_sx
})

const min = computed(() => props?.claim ? app.withdraw_config?.min_claim || 2 : app.withdraw_config?.min_tbtc || 50)
const max = computed(() => Math.floor(props.claim ? totalBalance.value : app?.user?.tbtc_wallet))
const available = computed(() => Math.max(0, Math.min(Math.floor(app?.wallet_info?.tbtc_amount + app?.wallet_info?.tbtc_amount_s21 + app?.wallet_info?.tbtc_amount_sx), max.value)))

const commissionRate = computed(() => {
  return (app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? 0.0085 : 
         ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? 0.007 : 0.01
})
```

**Новый код:**
```javascript
const withdrawalType = ref('blockchain') // 'blockchain' | 'inapp'

const totalBalance = computed(() => {
  return app?.user?.mined_tokens_balance + app?.user?.mined_tokens_balance_s21 + app?.user?.mined_tokens_balance_sx
})

const min = computed(() => props?.claim ? app.withdraw_config?.min_claim || 2 : app.withdraw_config?.min_tbtc || 50)

// ВАЖНО: Для In-App доступный баланс ТОЛЬКО из mined_tokens_balance
const max = computed(() => {
  if (withdrawalType.value === 'inapp') {
    // Для In-App всегда используем totalBalance (mined_tokens_balance)
    return Math.floor(totalBalance.value)
  }
  // Для blockchain логика остается прежней
  return Math.floor(props.claim ? totalBalance.value : app?.user?.tbtc_wallet)
})

const available = computed(() => {
  if (withdrawalType.value === 'inapp') {
    // Для In-App доступный баланс только из mined_tokens_balance
    return Math.max(0, Math.min(
      Math.floor(app?.wallet_info?.tbtc_amount + app?.wallet_info?.tbtc_amount_s21 + app?.wallet_info?.tbtc_amount_sx), 
      max.value
    ))
  }
  // Для blockchain логика остается прежней
  return Math.max(0, Math.min(
    Math.floor(app?.wallet_info?.tbtc_amount + app?.wallet_info?.tbtc_amount_s21 + app?.wallet_info?.tbtc_amount_sx), 
    max.value
  ))
})

const commissionRate = computed(() => {
  if (withdrawalType.value === 'inapp') {
    return 0 // Без комиссии для In-App
  }
  // Для blockchain комиссия остается прежней
  return (app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? 0.0085 : 
         ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? 0.007 : 0.01
})
```

---

## 4. Изменение функции отправки запроса

### 4.1 MintModal.vue - функция `claim()`

**Текущий код (строки 50-121):**
```javascript
async function claim() {
  // ... валидация ...
  const reqData = {
    user_id: user_id,
    wallet_address: receiveWallet,
    token_amount: +amount.value,
    token_contract_address: SOLANA_CONTRACTS.KW_TOKEN,
    isMining: false,
  }
  await host.post('create-withdrawal-request/', reqData)
}
```

**Новый код:**
```javascript
async function claim() {
  // ... валидация ...
  
  const reqData = {
    user_id: user_id,
    wallet_address: withdrawalType.value === 'blockchain' ? receiveWallet : null, // Для In-App не нужен адрес
    token_amount: +amount.value,
    token_contract_address: SOLANA_CONTRACTS.KW_TOKEN,
    isMining: false,
    withdrawal_type: withdrawalType.value, // 'blockchain' | 'inapp'
  }
  
  await host.post('create-withdrawal-request/', reqData)
}
```

### 4.2 WithdrawModal.vue - функция `withdrawTBTC()`

**Текущий код (строки 174-243):**
```javascript
async function withdrawTBTC() {
  // ... валидация ...
  const reqData = {
    user_id: user_id,
    wallet_address: receiveWallet,
    token_amount: tbtcToWithdraw,
    token_contract_address: SOLANA_CONTRACTS.TBTC_TOKEN,
    is_mining: mining,
  }
  await host.post('create-withdrawal-request/', reqData)
}
```

**Новый код:**
```javascript
async function withdrawTBTC() {
  // ... валидация ...
  
  const reqData = {
    user_id: user_id,
    wallet_address: withdrawalType.value === 'blockchain' ? receiveWallet : null, // Для In-App не нужен адрес
    token_amount: tbtcToWithdraw,
    token_contract_address: SOLANA_CONTRACTS.TBTC_TOKEN,
    is_mining: mining,
    withdrawal_type: withdrawalType.value, // 'blockchain' | 'inapp'
  }
  
  await host.post('create-withdrawal-request/', reqData)
}
```

---

## 5. Безопасность - предотвращение подмены значений

### 5.1 Валидация на фронтенде

**MintModal.vue:**
```javascript
async function claim() {
  // Проверка типа вывода
  if (withdrawalType.value !== 'blockchain' && withdrawalType.value !== 'inapp') {
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: 'Invalid withdrawal type',
    })
    return
  }
  
  // Для blockchain требуется подключенный кошелек
  if (withdrawalType.value === 'blockchain' && !receiveWallet) {
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: 'Wallet not connected. Please connect your wallet first.',
    })
    return
  }
  
  // Проверка суммы (должна быть рассчитана на сервере)
  const expectedAmount = withdrawalType.value === 'inapp' 
    ? Math.floor(amount.value * 0.9)  // -10% для In-App
    : Math.floor(amount.value * 0.8)  // -20% для blockchain
  
  // ... остальной код ...
}
```

### 5.2 Валидация на бэкенде

**edit/Backend/sBTC (edited)/core/views.py - функция `common_withdrawal()`:**

Добавить проверку параметра `withdrawal_type`:
```python
def common_withdrawal(request):
    # ... существующий код ...
    
    withdrawal_type = request.data.get("withdrawal_type", "blockchain")  # По умолчанию blockchain
    
    # Валидация withdrawal_type
    if withdrawal_type not in ["blockchain", "inapp"]:
        return Response(
            {"error": "Invalid withdrawal_type. Must be 'blockchain' or 'inapp'"},
            status=status.HTTP_400_BAD_REQUEST,
        )
    
    # Для In-App не требуется wallet_address
    if withdrawal_type == "inapp":
        wallet_address = None  # Игнорируем переданный адрес
    else:
        wallet_address = request.data.get("wallet_address")
        if not wallet_address:
            return Response(
                {"error": "wallet_address is required for blockchain withdrawal"},
                status=status.HTTP_400_BAD_REQUEST,
            )
    
    # ... остальной код ...
```

### 5.3 Пересчет суммы на бэкенде

**ВАЖНО:** Все расчеты комиссий должны выполняться на бэкенде для предотвращения подмены.

**Для kW (MintModal):**
```python
if token_contract_address == "EQDSYiFUtMVS9rhBDhbTfP-zbj_uqa69bHv6e5IberQH5n1N":
    token_type = "kw"
    
    # ... проверки баланса ...
    
    if withdrawal_type == "inapp":
        # In-App: -10% комиссия
        commision_percent = 0.10
        real_amount = token_amount * 0.9
        
        # Кредитуем внутренний баланс
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            kw_wallet=F("kw_wallet") + real_amount
        )
        
        # Списываем с energy
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            energy=F("energy") - token_amount
        )
        WalletInfo.objects.filter(
            user=user_profile, wallet=user_profile.ton_wallet
        ).update(kw_amount=F("kw_amount") - token_amount)
        
    else:
        # Blockchain: -20% комиссия (было -10%)
        commision_percent = user_profile.sbt_get_kw_commision()  # Возвращает 0.10 или 0.09/0.08 для SBT
        # Увеличиваем комиссию в 2 раза
        commision_percent = commision_percent * 2  # 0.20, 0.18, или 0.16
        
        if token_amount < max_auto_kw:
            real_amount = token_amount * (1 - commision_percent)
            # ... остальной код для blockchain ...
```

**Для sBTC (WithdrawModal):**
```python
else:
    token_type = "tbtc"
    
    if withdrawal_type == "inapp":
        # In-App: без комиссии
        commision_percent = 0.0
        real_amount = token_amount
        
        # ВАЖНО: Для In-App списание ТОЛЬКО с mined_tokens_balance
        # Независимо от того, claim это или withdraw, всегда списываем с mined_tokens_balance
        total_mined_tokens_balance = user_profile.total_mined_tokens_balance()
        if total_mined_tokens_balance < token_amount:
            return Response(
                {"error": "Not enough tBTC in mined balance"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        
        # Списываем с mined_tokens_balance (пропорционально из всех источников)
        with transaction.atomic():
            # Распределяем списание пропорционально между mined_tokens_balance, s21, sx
            s1s19_available = user_profile.mined_tokens_balance
            s21_available = user_profile.mined_tokens_balance_s21
            sx_available = user_profile.mined_tokens_balance_sx
            
            # Сначала списываем с s1-s19
            s1s19_to_deduct = min(token_amount, s1s19_available)
            remaining = token_amount - s1s19_to_deduct
            
            # Затем с s21
            s21_to_deduct = min(remaining, s21_available)
            remaining = remaining - s21_to_deduct
            
            # Затем с sx
            sx_to_deduct = min(remaining, sx_available)
            
            UserProfile.objects.filter(user_id=user_profile.user_id).update(
                mined_tokens_balance=F("mined_tokens_balance") - s1s19_to_deduct,
                mined_tokens_balance_s21=F("mined_tokens_balance_s21") - s21_to_deduct,
                mined_tokens_balance_sx=F("mined_tokens_balance_sx") - sx_to_deduct,
            )
            
            WalletInfo.objects.filter(
                user=user_profile, wallet=user_profile.ton_wallet
            ).update(
                tbtc_amount=F("tbtc_amount") - s1s19_to_deduct,
                tbtc_amount_s21=F("tbtc_amount_s21") - s21_to_deduct,
                tbtc_amount_sx=F("tbtc_amount_sx") - sx_to_deduct
            )
        
        # Кредитуем внутренний баланс
        UserProfile.objects.filter(user_id=user_profile.user_id).update(
            tbtc_wallet=F("tbtc_wallet") + real_amount
        )
            
    else:
        # Blockchain: комиссия остается прежней
        # Логика остается как есть (is_mining определяет источник списания)
        commision_percent = user_profile.sbt_get_claim_commision()
        # ... остальной код для blockchain ...
```

---

## 6. Обновление UI для отображения комиссий

### 6.1 MintModal.vue

Обновить отображение комиссий в зависимости от `withdrawalType`:
```vue
<div class="kw-price">
  <span>{{ t('modals.mint_modal.mint_fee') }}</span>
  <span class="font-semibold flex gap-1">
    {{ withdrawalType === 'inapp' ? '10%' : 
       (app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? '9% (SBT)' : 
       ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? `8% (${premiumActive ? t('boost.king') : 'SBT'})` : '10%' }}
  </span>
</div>
<div class="kw-price">
  <span>{{ t('modals.mint_modal.liquidity_pool') }}</span>
  <span class="font-semibold flex gap-1">
    {{ withdrawalType === 'inapp' ? '0%' : 
       (app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? '9% (SBT)' : 
       ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? `8% (${premiumActive ? t('boost.king') : 'SBT'})` : '10%' }}
  </span>
</div>
```

### 6.2 WithdrawModal.vue

Обновить отображение комиссии:
```vue
<div class="tbtc-price">
  <span>{{ props?.claim ? t('modals.withdraw_modal.fee_for_claim') :
    t('modals.withdraw_modal.fee_for_withdraw') }}</span>
  <span class="font-semibold flex gap-1">
    {{ withdrawalType === 'inapp' ? '0' : totalCommission }}
    <img class="ml-1" src="@/assets/sBTC.webp" width="16px" height="16px" />
    {{ withdrawalType === 'inapp' ? '' : 
       ((app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) || (app?.user?.has_gold_sbt &&
         app?.user?.has_gold_sbt_nft) || premiumActive) ? `(${premiumActive ? t('boost.king') : 'SBT'})` : "" }}
  </span>
</div>
```

---

## 7. Добавление переводов

### 7.1 Файлы локализации

**src/locales/en.json:**
```json
{
  "modals": {
    "withdraw_modal": {
      "blockchain": "Blockchain",
      "inapp": "In-App"
    },
    "mint_modal": {
      "blockchain": "Blockchain",
      "inapp": "In-App"
    }
  }
}
```

**src/locales/ru.json:**
```json
{
  "modals": {
    "withdraw_modal": {
      "blockchain": "Блокчейн",
      "inapp": "В приложении"
    },
    "mint_modal": {
      "blockchain": "Блокчейн",
      "inapp": "В приложении"
    }
  }
}
```

**src/locales/uk.json:**
```json
{
  "modals": {
    "withdraw_modal": {
      "blockchain": "Блокчейн",
      "inapp": "В додатку"
    },
    "mint_modal": {
      "blockchain": "Блокчейн",
      "inapp": "В додатку"
    }
  }
}
```

---

## 8. Порядок реализации

1. **Фронтенд:**
   - Добавить состояние `withdrawalType` в оба компонента
   - Добавить переключатель в UI (после `modal-body`)
   - Обновить логику расчета комиссий
   - Обновить функцию отправки запроса
   - Добавить валидацию на фронтенде
   - Обновить отображение комиссий в UI
   - Добавить переводы

2. **Бэкенд:**
   - Добавить параметр `withdrawal_type` в `common_withdrawal()`
   - Добавить валидацию `withdrawal_type`
   - Реализовать логику для In-App (кредитование внутреннего баланса)
   - Обновить расчет комиссий для kW (увеличить до -20% для blockchain)
   - Добавить пересчет суммы на бэкенде (безопасность)

3. **Тестирование:**
   - Проверить переключение между Blockchain/In-App
   - Проверить правильность расчета комиссий
   - Проверить кредитование внутреннего баланса для In-App
   - Проверить валидацию на бэкенде (попытка подмены значений)
   - Проверить отображение комиссий в UI

---

## 9. Важные замечания

1. **Безопасность:** Все расчеты комиссий должны выполняться на бэкенде. Фронтенд только отображает предварительные расчеты.

2. **Валидация:** Обязательно проверять `withdrawal_type` на бэкенде и игнорировать `wallet_address` для In-App.

3. **Балансы:** При переводе в In-App необходимо:
   - **kW:** Списывать с `energy`, кредитовать на `kw_wallet`
   - **sBTC:** Списывать ТОЛЬКО с `mined_tokens_balance` (включая `mined_tokens_balance_s21` и `mined_tokens_balance_sx`), кредитовать на `tbtc_wallet`
   - **ВАЖНО:** Для sBTC при In-App НЕ списывать с `tbtc_wallet`, только с `mined_tokens_balance`

4. **Комиссии:** Комиссии применяются к сумме списания, а не к сумме зачисления.

5. **SBT/Premium:** Для blockchain комиссии с учетом SBT/Premium остаются, но увеличиваются в 2 раза для kW.

---

## 10. Примеры расчетов

### kW - Blockchain (без SBT):
- Запрошено: 1000 kW
- Комиссия: -10% (mint fee) + -10% (liquidity) = -20%
- Получено: 800 kW

### kW - Blockchain (с Gold SBT):
- Запрошено: 1000 kW
- Комиссия: -8% (mint fee) + -8% (liquidity) = -16%
- Получено: 840 kW

### kW - In-App:
- Запрошено: 1000 kW
- Комиссия: -10%
- Зачислено на внутренний баланс: 900 kW

### sBTC - Blockchain (без SBT):
- Запрошено: 100 sBTC
- Комиссия: -1% (или -0.85% для Silver, -0.7% для Gold)
- Получено: 99 sBTC (или 99.15/99.3)

### sBTC - In-App:
- Запрошено: 100 sBTC
- Комиссия: 0%
- Зачислено на внутренний баланс: 100 sBTC

