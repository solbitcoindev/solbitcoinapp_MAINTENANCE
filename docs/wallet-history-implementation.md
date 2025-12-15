# Wallet history (Top Up & Withdraw) — архитектурный план

## 1. Модели / таблицы (скорректированно под фактическую логику)

### 1.1. Уже существующие модели

- **`UserProfile`** (`core.models.UserProfile`)
  - Балансы:
    - `kw_wallet` — внутренний kW баланс (In‑App Wallet)
    - `tbtc_wallet` — внутренний sBTC баланс
- **`WalletTopup`** (`core.models.WalletTopup`) — on‑chain пополнения In‑App Wallet
  - `user: FK → UserProfile`
  - `signature: CharField, unique`
  - `token_type: 'kw' | 'tbtc'`
  - `amount: Decimal` — сколько токенов зачислено во внутренний кошелёк
  - `payment_method: 'spl' | 'sol'`
  - `mint_address: CharField | null`
  - `sol_amount: Decimal | null`
  - `exchange_rate: Decimal | null`
  - `network: CharField`
  - `created_at: DateTime`
- **`WithdrawalRequest`** (`core.models.WithdrawalRequest`) — выводы из фарма/энергии на блокчейн (через `MintModal.vue` и `WithdrawModal.vue`, `withdrawal_type='blockchain'`) и внутрь In‑App кошелька (`withdrawal_type='inapp'`, note `In-app mint/claim`, когда баланс добычи переводится во внутренний кошелёк).
  - `user: FK → UserProfile`
  - `wallet_address: CharField`
  - `token_amount: Decimal`
  - `token_contract_address: CharField` — mint SOL‑токена (kW/sBTC)
  - `claimed_at: DateTime`
  - `processed: Bool`
  - `note: CharField` — "mint" / "claim" / "In-app mint" / "In-app claim" и др.
  - `commision_percent: Float`
  - `is_auto: Bool`
- **`WalletTopupExchangeRate`**, **`SolanaNetworkSettings`** — уже используются в `WalletTopupSuccessView`.

### 1.2. Новая сущность истории In‑App кошелька

Важно: In‑App кошелёк **только пополняется** (он не выводится наружу). Поэтому история делится так:
- **Top Up таб** — всё, что увеличило `kw_wallet`/`tbtc_wallet`:
  - On‑chain пополнения (`WalletTopup`).
  - Внутренние переводы из фарма/энергии (`WithdrawalRequest` с `withdrawal_type='inapp'`, note `In-app mint/claim`).
- **Withdraw таб** — это выводы на блокчейн, создаваемые из `MintModal.vue` и `WithdrawModal.vue` (`WithdrawalRequest` с `withdrawal_type='blockchain'`). Эти выводы **не трогают** внутренний In‑App кошелёк.

Чтобы отдавать фронту унифицированный формат, вводим плоскую историю:

```python
class WalletOperation(models.Model):
    class Type(models.TextChoices):
        TOPUP = "topup", "Top Up"           # пополнение In‑App
        WITHDRAW = "withdraw", "Withdraw"  # вывод на блокчейн (из модалок)

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PROCESSED = "processed", "Processed"
        CANCELED = "canceled", "Canceled"

    user = models.ForeignKey(UserProfile, on_delete=models.CASCADE, related_name="wallet_operations")

    op_type = models.CharField(max_length=16, choices=Type.choices)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PROCESSED)

    token_type = models.CharField(max_length=10, choices=[("kw", "kW"), ("tbtc", "sBTC")])
    amount = models.DecimalField(max_digits=20, decimal_places=9)            # чистая сумма для пользователя
    fee_amount = models.DecimalField(max_digits=20, decimal_places=9, default=0)  # удержанная комиссия (0 для topup)
    total_amount = models.DecimalField(max_digits=20, decimal_places=9)      # amount + fee для withdraw, = amount для topup

    # Источник / метод
    source = models.CharField(max_length=32)  # "sol" | "spl" | "inapp" | "blockchain"
    tx_signature = models.CharField(max_length=128, null=True, blank=True)

    # Связи с исходными таблицами (необязательные)
    topup = models.ForeignKey(
        "WalletTopup", on_delete=models.SET_NULL, null=True, blank=True, related_name="history_entries"
    )
    withdrawal_request = models.ForeignKey(
        "WithdrawalRequest", on_delete=models.SET_NULL, null=True, blank=True, related_name="wallet_history_entries"
    )

    created_at = models.DateTimeField(auto_now_add=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    canceled_at = models.DateTimeField(null=True, blank=True)

    metadata = models.JSONField(null=True, blank=True)
```

**Ключевая идея (скорректировано):**
- **Top Up**: создаём `WalletOperation` в `WalletTopupSuccessView` или при `withdrawal_type='inapp'` (note `In-app mint/claim`) — `op_type='topup'`, `status='processed'`, `fee_amount=0`, `source='sol'|'spl'|'inapp'`.
- **Withdraw**: это выводы на блокчейн, приходящие из `MintModal.vue` / `WithdrawModal.vue` (`withdrawal_type='blockchain'`, `WithdrawalRequest`). Для них `op_type='withdraw'`, `status` берём из `processed`/флага отмены; `source='blockchain'`.

### 1.3. Минимальные правки существующих моделей

- **`WithdrawalRequest`** — **не расширяем полями типа `withdrawal_source`**. Для разделения типов уже достаточно:
  - `note` (`"mint"`, `"claim"`, `"In-app mint"`, `"In-app claim"` и т.п.),
  - `token_contract_address` (kW / sBTC),
  - `processed` (обработан/нет).
- Все дополнительные семантики (откуда списали, куда пошёл вывод) определяем по комбинации `note + withdrawal_type + token_contract_address` в коде, а не новыми полями.

## 2. Поля для истории операций

### 2.1. Что нужно фронту по требованиям задачи

**Top Up таб:**
- тип операции — депозит (фиксированно `Deposit`),
- сумма (`amount`), токен (`token_type`),
- дата (`created_at`),
- статус — для topup можно всегда считать `Processed` (успешный topup).

**Withdraw таб:**
- тип операции — вывод (`Withdraw`),
- сумма (`amount`), токен (`token_type`),
- комиссия (`fee_amount`),
- дата (`created_at`),
- статус (`pending / processed / canceled`).

### 2.2. Какие именно поля тащим в историю (минимум без лишнего)

#### Top Up (из `WalletTopup` и `WithdrawalRequest` с `In-app *`)

Для вкладки **Top Up** можно собрать унифицированный объект (через `WalletOperation` или просто на лету), но поля по сути такие:

- `id` — ID источника:
  - для on‑chain топапов — `WalletTopup.id`,
  - для внутренних `In-app mint/claim` — `WithdrawalRequest.id`;
- `type = "topup"`;
- `token_type` — `"kw" | "tbtc"`;
- `amount`:
  - для on‑chain — `WalletTopup.amount` (сколько реально зашло на In‑App),
  - для In‑App — `token_amount` после учёта комиссии (если она есть);
- `created_at`:
  - для on‑chain — `WalletTopup.created_at`,
  - для In‑App — `WithdrawalRequest.claimed_at`;
- `source`:
  - `"sol"` / `"spl"` для `WalletTopup`,
  - `"inapp"` для `WithdrawalRequest` (`note` `"In-app mint"/"In-app claim"`).

Этого достаточно, чтобы на фронте нарисовать строку: `Deposit +amount token, source, date`.

#### Withdraw (напрямую из `WithdrawalRequest`)

Для вкладки **Withdraw** не плодим промежуточных сущностей — просто сериализуем `WithdrawalRequest`, как он уже виден в админке:

- брать только заявки с `withdrawal_type='blockchain'` (и при необходимости фильтровать по `token_contract_address`);
- для каждой заявки (`WithdrawalRequest`) отдаём:
  - `id` — номер заявки;
  - `token_amount` — сумма вывода;
  - `token_contract_address` → на фронте маппится в `kW` / `sBTC`;
  - `commision_percent` — процент комиссии (если нужно — на фронте можно посчитать `fee_amount = token_amount * commision_percent`);
  - `claimed_at` — дата создания заявки;
  - `processed` — булевый статус:
    - `false` → `pending`,
    - `true` → `processed`;
  - `note` — тип операции (`"mint"`, `"claim"`, и т.п. — можно показать подписью);
  - `wallet_address` — адрес назначения (опционально для UI, можно укоротить).

Другими словами: **на фронт уходит почти ровно то же, что ты уже видишь в админке в `WithdrawalRequestAdmin`, только отфильтрованное по пользователю и приведённое к человеку‑читаемым лейблам.**

## 3. API‑эндпоинты

### 3.1. История Top Up

**URL:** `GET /api/wallet-history/topups/`

**Назначение:** вернуть пагинированный список `WalletOperation` с `op_type = "topup"` для текущего юзера.

**Фильтры / параметры:**
- `page` — номер страницы (DRF pagination стандартная);
- опционально: `token_type` (`kw`/`tbtc`), `ordering` (`-created_at`).

**Реализация (вьюха):**
- Новый класс, например `WalletTopupHistoryView(ListAPIView)`:
  - `permission_classes = [IsAuthenticated]` или проектный `@require_auth`.
  - queryset: `WalletOperation.objects.filter(user=request.user_profile, op_type="topup").order_by('-created_at')`.
  - сериализатор: `WalletOperationSerializer` (см. ниже).

### 3.2. История Withdraw

**URL:** `GET /api/wallet-history/withdrawals/`

**Назначение:** вернуть список `WalletOperation` с `op_type = "withdraw"`.

**Фильтры / параметры:**
- `page`;
- `status` — `pending | processed | canceled` (опционально);
- `token_type` — фильтрация по токену;
- `ordering` — `created_at`, `-created_at`.

**Реализация:**
- `WalletWithdrawHistoryView(ListAPIView)` или `APIView` с ручной пагинацией.
- queryset: фильтр по `user`, `op_type='withdraw'` + опциональные фильтры.

### 3.3. Создание запроса на вывод (как есть сейчас)

Создание `WithdrawalRequest` уже реализовано через `POST create-withdrawal-request/` (`CreateWithdrawalRequestView` → `common_withdrawal`) и вызывается из `MintModal.vue` и `WithdrawModal.vue`. План по истории минимально в него вмешивается:

- При `withdrawal_type='blockchain'`:
  - исходные активы списываются:
    - для kW — с `energy` + `WalletInfo.kw_amount`;
    - для sBTC — с `mined_tokens_balance` / `mined_tokens_balance_s21` / `mined_tokens_balance_sx` + соответствующих полей в `WalletInfo`;
  - создаётся `WithdrawalRequest` с `processed=False`, `note='mint'/'claim'` и нужным `token_contract_address`;
  - внутрь In‑App кошелька (`kw_wallet`/`tbtc_wallet`) в этом сценарии ничего не заходит/не выходит.
- При `withdrawal_type='inapp'` (`In-app mint/claim`):
  - исходные активы списываются так же, как сейчас (из `energy` / `mined_tokens_*`);
  - зачисление идёт во внутренний In‑App кошелёк (`kw_wallet` / `tbtc_wallet`);
  - `WithdrawalRequest` хранит слепок (`note="In-app mint"/"In-app claim"`, `token_amount`, `commision_percent` и т.д.).

**План интеграции с историей:**
- Не создаём отдельный эндпоинт под вывод “из In‑App”.
- Используем существующий `create-withdrawal-request/` и просто добавляем в нём создание `WalletOperation`:
  - для `withdrawal_type='inapp'` → `op_type='topup'`;
  - для `withdrawal_type='blockchain'` → `op_type='withdraw'`.

### 3.4. Отмена вывода пользователем (без заморозки In‑App)

Отмена относится только к `withdrawal_type='blockchain'` (вывод на блокчейн). Никаких “замороженных средств” в In‑App нет; при создании заявки реальные токены уже ушли с исходных балансов (energy / mined). При отмене нужно вернуть их **туда же**, откуда списывали.

**URL (план):** `POST /api/wallet/withdraw/cancel/`

**Вход:**
```json
{
  "operation_id": 123   // ID WalletOperation, op_type='withdraw'
}
```

**Алгоритм (строго на бэкенде):**
1. `@require_auth`.
2. Найти `WalletOperation` по `id` и `user=request.user_profile`, убедиться, что `op_type='withdraw'`.
3. Проверить, что:
   - `status == 'pending'` (ещё не обработан админом),
   - у операции есть связанный `WithdrawalRequest`,
   - `WithdrawalRequest.processed == False`.
4. По `WithdrawalRequest.note` и `token_contract_address` определить сценарий:
   - `note` в `("mint", "In-app mint")` + kW‑контракт → работаем с `energy`/`WalletInfo.kw_amount`;
   - `note` в `("claim", "In-app claim")` + sBTC‑контракт → работаем с `mined_tokens_balance`, `mined_tokens_balance_s21`, `mined_tokens_balance_sx` + соответствующими полями `WalletInfo`.
5. В `transaction.atomic()`:
   - Обновить `WalletOperation.status = 'canceled'`, `canceled_at = now()`.
   - Пометить `WithdrawalRequest` как отменённый (например, `note='... canceled'` или отдельный флаг, чтобы админка и фоновые задачи не обрабатывали его как активный).
   - Вернуть токены на исходный баланс:
     - для kW: прибавить `token_amount`/`real_amount` обратно к `UserProfile.energy` и `WalletInfo.kw_amount`;
     - для sBTC: распределить возврат по тем же правилам, по которым при создании заявки они списывались из `mined_tokens_balance` / S21 / SX (используя слепок значений в `WithdrawalRequest` если нужно).
6. Вернуть 200 с `{status: 'canceled'}` или обновлённой операцией.

**Важно:**
- НЕЛЬЗЯ доверять сумме из запроса cancel — используем только данные `WithdrawalRequest`/`WalletOperation`.
- Повторная отмена (`status != 'pending'` или `processed=True`) должна давать `400/409` без изменения балансов.

### 3.5. Админское подтверждение вывода

**Цель:** добавить экшен в Django admin для таблицы `WithdrawalRequest`, который:
- ставит `processed=True`,
- синхронизирует связанный `WalletOperation.status='processed'`.

**План:**
- В `WithdrawalRequestAdmin` добавить admin action `mark_as_processed`:
  - снимаем только по тем заявкам, которые относятся к In‑App кошельку (`withdrawal_source='wallet'`), либо делаем общую логику, но внимательны к тому, что старые запросы могут не иметь `WalletOperation`.
  - in `transaction.atomic()` для каждого выбранного:
    - если есть `wallet_history_entries` → `WalletOperation.objects.filter(withdrawal_request=req).update(status='processed', processed_at=now())`;
    - `req.processed = True`, `req.save(update_fields=["processed"])`.
- Важно: при обработке обычно уже выполнена on‑chain транзакция вручную, так что бэкенд только фиксирует факт обработки.

## 4. Логика статусов pending / processed / canceled

### 4.1. Жизненный цикл Top Up

1. Пользователь делает topup (SOL или SPL) через `WalletView.vue`.
2. Фронт отправляет транзакцию в Solana, получает `signature`, вызывает `POST wallet-topup-success/`.
3. `WalletTopupSuccessView`:
   - верифицирует транзакцию (`is_signature_confirmed`, `verify_transaction_amount` / `verify_spl_transaction_amount`),
   - обеспечивает идемпотентность по `signature`,
   - начисляет токены на `kw_wallet` или `tbtc_wallet`,
   - создаёт запись `WalletTopup`.
4. Дополнительно (новая логика):
   - в **том же `transaction.atomic()`**, где создаётся `WalletTopup`, создаём `WalletOperation`:
     - `op_type='topup'`, `status='processed'`, `amount=WalletTopup.amount`, `fee_amount=0`, `total_amount=amount`, `source='sol' | 'spl'`, `tx_signature = signature`, `topup_id = WalletTopup.id`.
5. В истории `WalletView.vue` topup всегда отображается как **Processed / Completed**.

### 4.2. Жизненный цикл Withdraw

1. Пользователь в `WalletView.vue` вводит сумму, нажимает `Withdraw kW`.
2. Фронт вызывает `POST /api/wallet/withdraw/`.
3. Бэкенд внутри `transaction.atomic()`:
   - валидация лимитов (`WithdrawalConfig`), адреса, токена;
   - расчёт комиссии, `total_amount`;
   - **freeze**: уменьшает In‑App баланс на `total_amount`;
   - создаёт `WithdrawalRequest` (`processed=False`);
   - создаёт `WalletOperation` с `status='pending'`.
4. Пользователь в истории видит запись в табе **Withdraw** со статусом `pending`.
5. Админ в админке выполняет вывод вручную (или через бота) → после успеха:
   - запускает экшен `mark_as_processed` или жмёт кнопку, которая ставит `processed=True`;
   - `WalletOperation.status` меняется на `processed`, `processed_at = now()`.
6. Если пользователь **отменяет** до обработки:
   - фронт вызывает `POST /api/wallet/withdraw/cancel/`;
   - бэкенд проверяет `WalletOperation.status == 'pending'` и `WithdrawalRequest.processed == False`;
   - в `transaction.atomic()` ставит `status='canceled'`, возвращает `total_amount` обратно в `kw_wallet` / `tbtc_wallet`, помечает `WithdrawalRequest` как отменённый.

### 4.3. Изменение статусов — только на бэкенде

- Переходы:
  - `pending -> processed` — **только админкой/сервером** (после on‑chain отправки);
  - `pending -> canceled` — только `POST /wallet/withdraw/cancel/` на бэкенде **при `processed=False`**;
  - `processed` / `canceled` → никаких переходов назад.
- Фронт не может:
  - менять статус напрямую,
  - менять сумму или комиссию,
  - переиспользовать `operation_id` для других действий.

## 5. Фронтенд (`WalletView.vue`): получение и отображение данных

### 5.1. Новое состояние во `WalletView.vue`

Добавить в `<script setup>`:

- `const historyTab = ref<'topup' | 'withdraw'>('topup')`
- `const topupHistory = ref([])`
- `const withdrawHistory = ref([])`
- `const isHistoryLoading = ref(false)`
- `const historyError = ref(null)`
- при желании — пагинация (`topupPage`, `withdrawPage`, `hasMoreTopup`, ...), но минимум можно начать без неё (limit по умолчанию DRF).

Функции:
- `async function fetchTopupHistory(page = 1) { ... }`
- `async function fetchWithdrawHistory(page = 1) { ... }`
- `function setHistoryTab(tab) { historyTab.value = tab; if (tab === 'topup' && !topupHistory.value.length) fetchTopupHistory(); ... }`

### 5.2. Вызовы API

**Top Up:**
```js
const fetchTopupHistory = async (page = 1) => {
  isHistoryLoading.value = true
  historyError.value = null
  try {
    const res = await host.get('wallet-history/topups/', { params: { page, ordering: '-created_at' } })
    // Если используете pagination DRF
    topupHistory.value = res.data.results || res.data
  } catch (err) {
    console.error('Topup history error', err)
    historyError.value = err.response?.data?.error || err.message
  } finally {
    isHistoryLoading.value = false
  }
}
```

**Withdraw:**
```js
const fetchWithdrawHistory = async (page = 1) => {
  isHistoryLoading.value = true
  historyError.value = null
  try {
    const res = await host.get('wallet-history/withdrawals/', {
      params: { page, ordering: '-created_at' }
    })
    withdrawHistory.value = res.data.results || res.data
  } catch (err) {
    console.error('Withdraw history error', err)
    historyError.value = err.response?.data?.error || err.message
  } finally {
    isHistoryLoading.value = false
  }
}
```

**Отмена вывода:**
```js
const cancelWithdraw = async (operationId) => {
  try {
    const res = await host.post('wallet/withdraw/cancel/', { operation_id: operationId })
    // после успешной отмены — перезагрузить историю и пользователя
    await Promise.all([
      fetchWithdrawHistory(),
      app.initUser(),
    ])
  } catch (err) {
    showModal('error', t('notification.st_error'), err.response?.data?.error || err.message)
  }
}
```

### 5.3. Разметка под блоком In‑App Wallet

Под текущим блоком `.user-wallet` (`In-App Wallet`) в `WalletView.vue` добавить:

- заголовок `History`;
- тумблер Top Up / Withdraw в стиле `asics-shop-toggle-btn` или радиокнопок как в `RentScreen`:

```html
<div class="wallet-history">
  <h3>History</h3>
  <div class="wallet-history-toggle">
    <button
      class="asics-shop-toggle-btn"
      :class="{ active: historyTab === 'topup' }"
      @click="setHistoryTab('topup')"
    >
      Top Up
    </button>
    <button
      class="asics-shop-toggle-btn"
      :class="{ active: historyTab === 'withdraw' }"
      @click="setHistoryTab('withdraw')"
    >
      Withdraw
    </button>
  </div>

  <!-- список операций -->
  <div class="wallet-history-list" v-if="!isHistoryLoading">
    <div v-if="historyTab === 'topup'">
      <div
        v-for="item in topupHistory"
        :key="item.id"
        class="history-item"
      >
        <!-- Вёрстка по мотивам StakingHistoryModal / RentListModal -->
      </div>
    </div>

    <div v-else>
      <div
        v-for="item in withdrawHistory"
        :key="item.id"
        class="history-item"
      >
        <!-- сумма, токен, комиссия, статус, дата, кнопка Cancel для pending -->
      </div>
    </div>
  </div>

  <div v-else class="wallet-history-loading">Loading...</div>
</div>
```

CSS можно построить по мотивам:
- `.history-list-item` из `StakingHistoryModal.vue`,
- `.rent-list-item` из `RentListModal.vue` — те же карточки, шрифт `Inter`, фон `#08150a80`, border `1px solid #ffffff50`.

### 5.4. Отрисовка статусов и кнопки Cancel

- Для `topupHistory`:
  - иконка депозита (`deposit_staking.webp`),
  - заголовок `Deposit #id` / `Top Up`;
  - `+amount token`, дата `created_at`;
  - статус можно отрендерить как `Processed` (локализованная строка).
- Для `withdrawHistory`:
  - иконка вывода (`withdraw_staking.webp` или новая),
  - `Withdraw #id`;
  - `-amount token`, `Fee: fee_amount token`;
  - статус:
    - `pending` → жёлтый/оранжевый текст, рядом кнопка `Cancel`:
      - `<button @click="cancelWithdraw(item.id)" class="cancel-btn">{{ t('wallet.withdraw_cancel') }}</button>`;
    - `processed` → зелёный;
    - `canceled` → красный/серый.

Разметку делаем по референсу:
- структуру колонок брать из `StakingHistoryModal` (`trans-data`, `trans-amount`),
- визуальный стиль кнопки Cancel — из `.trans-btn.discard` в `RentListModal`.

## 6. Переиспользование логики из `InvestorView.vue` и модалок

### 6.1. Паттерны UI / UX

Из `StakingHistoryModal.vue` и `RentListModal.vue` берём:
- **паттерн списка истории:**
  - контейнер с фиксированным bottom‑sheet (можно упростить для Wallet и оставить просто блок в `screen-box`),
  - карточка с иконкой слева, данными в центре, суммой/статусом справа;
- **логика фильтров:**
  - если понадобится сортировка/фильтрация истории кошелька, можно скопировать `sort-pill` и механику `currFilter`, `currStatus` из `StakingHistoryModal`;
- **кнопки действий по элементу:**
  - паттерн `Cancel / Delete / Accumulated` из `RentListModal` уже реализует разные состояния элемента — аналогично можно подсветить `pending / processed / canceled`.

### 6.2. Паттерны работы с API

- `StakingHistoryModal` уже использует:
  - локальное состояние истории: `currHistory`;
  - загрузку через `host.get(...)` + `onMounted + watch`;
- Для Wallet history можно повторно использовать этот паттерн в `WalletView.vue`, только без отдельного модального окна.

### 6.3. Повторное использование переводов / i18n

- Добавить в `locales/*.json` секцию `wallet.history` по аналогии с `modals.history` и `modals.rent_list_modal`:
  - `wallet.history_title`, `wallet.history_topup_tab`, `wallet.history_withdraw_tab`,
  - `wallet.history_status_pending`, `wallet.history_status_processed`, `wallet.history_status_canceled`,
  - `wallet.history_fee_label`, `wallet.history_date_label`, и т.д.

## 7. Безопасность и проверки

### 7.1. Нельзя подделать или повторить отмену

- **Ownership:**
  - все операции (`WalletOperation`, `WithdrawalRequest`) всегда выбираются с фильтром `user=request.user_profile` из JWT.
- **Статусы:**
  - cancel‑эндпоинт проверяет `WalletOperation.status == 'pending'` и `WithdrawalRequest.processed == False`;
  - в остальных случаях сразу возвращает ошибку (`400/409`).
- **Idempotency:**
  - повторный запрос cancel по уже `canceled`/`processed` операции просто не даёт изменить баланс (`transaction.atomic` + проверка статуса перед апдейтом).

### 7.2. Нельзя изменить сумму, комиссию или токен

- При создании `WalletOperation` все суммы берутся из серверной логики (`amount`, `fee_amount`, `total_amount`) и хранятся в БД.
- В cancel‑эндпоинте никакие суммы из клиента **не читаются вообще** — только ID операции.
- При создании `WithdrawalRequest`
  - `token_contract_address` валидируется по whitelist (`KW_MINT_ADDRESS`, `SBTC_MINT_ADDRESS` — уже используется в `common_withdrawal`).

### 7.3. Атомарность и транзакции

- Везде, где меняется баланс и создаются/меняются записи истории, оборачиваем в `transaction.atomic()`:
  - `wallet-topup-success/` уже делает критические изменения в одном месте — туда просто добавляется создание `WalletOperation`;
  - `create-withdrawal-request/` (создание заявки) — уменьшение исходных балансов (`energy` / `mined_tokens_*` / `WalletInfo`) + создание `WithdrawalRequest` + создание `WalletOperation` в одной транзакции;
  - `wallet/withdraw/cancel/` — изменение статусов + возврат средств на те же исходные балансы также в одной транзакции;
  - admin action `mark_as_processed` — обновление `processed` и `WalletOperation.status`.

### 7.4. Блокировка повторных запросов

- Для создания withdraw можно дополнительно использовать уже существующий антиспам из `common_withdrawal`:
  - `cache.set(f"last_withdraw_{user_id}", timezone.now(), timeout=10)` и проверку интервала — либо переиспользовать существующую функцию, либо продублировать паттерн.
- Для topup уже реализована идемпотентность по `signature` в `WalletTopupSuccessView`.

### 7.5. Дополнительные меры

- **Audit / логирование:**
  - логировать создание, отмену и обработку операций (`action_logger.info`) с user_id, op_id, amount, status;
- **Rate limiting:**
  - при необходимости повесить DRF throttling на эндпоинты `wallet-history/*` и `wallet/withdraw/*`.
- **Проверка конфига:**
  - при создании withdraw проверять, что `WithdrawalConfig` существует, и корректно обрабатывать его отсутствие (`400` с читаемой ошибкой).

---

Этот план даёт изолированный, безопасный слой истории операций In‑App кошелька (`WalletOperation`), минимально трогает существующую топологию (`WalletTopup`, `WithdrawalRequest`), и позволяет фронту `WalletView.vue` тупо рисовать два таба (Top Up / Withdraw) по простым, нормализованным данным без знания внутренней кухни пополнений и выводов. Ключевое уточнение: In‑App кошелёк только пополняется; таб Withdraw показывает ончейн‑выводы из `MintModal.vue` / `WithdrawModal.vue`, а не вывод средств из внутреннего баланса.