# План: история пополнений и выводов кошелька (без отдельного вывода из In‑App)

## Бэкенд
1) **История пополнений (Top Up)**
   - Источники:
     - `WalletTopup` — пополнения через Sol/SPL (`WalletTopupSuccessView`).
     - `WithdrawalRequest` с `note in ("In-app mint", "In-app claim")` — переводы из фарма/энергии во внутренний кошелёк (`withdrawal_type="inapp"` из `MintModal.vue` и `WithdrawModal.vue`).
   - Добавить `WalletTopupSerializer` в `core/serializers.py`:
     - Поля: `id, token_type, amount, payment_method, mint_address, sol_amount, exchange_rate, network, created_at, signature`.
   - Добавить сериализатор для in‑app топапов на основе `WithdrawalRequest`:
     - Например `InappTopupSerializer` с полями `id, token_type (kw|tbtc), amount (token_amount), source ("mining"|"energy"), created_at (claimed_at), note`.
   - Добавить `WalletTopupHistoryView(APIView/ListAPIView)` в `core/views.py`:
     - `@require_auth`.
     - Достать для пользователя:
       - `qs_topup = WalletTopup.objects.filter(user=request.user_profile)`.
       - `qs_inapp = WithdrawalRequest.objects.filter(user=request.user_profile, note__in=["In-app mint","In-app claim"])`.
     - Привести оба QS к общему формату (`dict`: `type="deposit"`, `token_type`, `amount`, `source`, `method`, `created_at`, `tx_signature`).
     - Объединить, отсортировать по `created_at` (DESC), применить пагинацию.
   - Прописать роут в `core/urls.py`: `path('wallet-history/topups/', views.WalletTopupHistoryView.as_view(), name='wallet_topup_history')`.

2) **История выводов наружу (Withdraw)**
   - Используем существующую модель `WithdrawalRequest` (вывод через `MintModal.vue` и `WithdrawModal.vue` с `withdrawal_type="blockchain"`).
   - Отбираем только реальные выводы наружу (чисто read‑only, без изменения текущей логики `common_withdrawal`):
     - `WithdrawalRequest.objects.filter(user=user, withdrawal_type="blockchain")`.
     - При необходимости ограничиваем `token_contract_address` двумя солана‑контрактами (kW и sBTC).
   - Добавить `WithdrawalHistorySerializer`:
     - Поля: `id, token_type (derived from token_contract_address), token_amount, commision_percent, is_auto, note, wallet_address, processed, claimed_at`.
   - Добавить `WalletWithdrawalHistoryView(ListAPIView)`:
     - `@require_auth`.
     - `filter_backends=[DjangoFilterBackend, OrderingFilter]`.
     - `filterset_fields=["token_contract_address", "processed"]`, `ordering_fields=["claimed_at", "token_amount"]`.
     - queryset по умолчанию: `WithdrawalRequest.objects.filter(user=request.user_profile, wallet_address__gt="")`.
   - Роут в `core/urls.py`: `path('wallet-history/withdrawals/', views.WalletWithdrawalHistoryView.as_view(), name='wallet_withdrawal_history')`.

3) **Безопасность/лимиты (дополнительно)**
   - Для истории — только `@require_auth` + фильтр по `user`.
   - Для создания запросов на вывод/claim/mint **ничего не меняем**: уже есть защита в `common_withdrawal`:
     - `last_withdraw_*` в кэше, проверки адреса и мин/макс из `WithdrawalConfig`.
   - Если нужна отмена обычного withdrawal — продумывать отдельно поверх `WithdrawalRequest` (не относится к In‑App кошельку как таковому).

## Фронтенд (`src/views/WalletView.vue`)
1) **Состояние**
   - `historyTab = 'topup' | 'withdraw'`.
   - `topupHistory = []`, `withdrawHistory = []`.
   - `isLoadingHistory`, `historyError`, `historyPage`, `historyHasMore`.

2) **Загрузка**
   - `fetchTopupHistory(page=1)`:
     - `GET wallet-history/topups/` с параметрами: `page`, опционально `token_type` (`kw|tbtc`), `ordering=-created_at`.
   - `fetchWithdrawHistory(page=1)`:
     - `GET wallet-history/withdrawals/` с параметрами: `page`, опционально `token_type` (через маппинг контрактов), `ordering=-claimed_at`.
   - `setHistoryTab(tab)`:
     - переключает вкладку и вызывает соответствующий `fetch*`.
   - В `onMounted`:
     - вызвать `fetchTopupHistory(1)` для первичного заполнения.

3) **UI**
   - Блок `History` под секцией In‑App Wallet (текущие балансы sBTC/kW).
   - Тумблер Top Up / Withdraw в стиле `asics-shop-toggle-btn` или табов из `InvestorView`:
     - две кнопки, `active` класс по `historyTab`.
   - Список карточек:
     - **Top Up**:
       - Лейбл `Deposit`.
       - Сумма и тип токена: `+amount tokenType` (sBTC/kW).
       - Источник:
         - `From Sol / SPL` для записей из `WalletTopup`.
         - `From mining` / `From energy` для In‑App (`note` `"In-app claim"/"In-app mint"`).
       - Дата (`created_at`).
     - **Withdraw**:
       - Лейбл `Withdraw`.
       - Сумма и тип токена: `-token_amount tokenType`.
       - Тип (`note`: `mint`/`claim`/staking/rent — опционально).
       - Статус: по полю `processed` (или derived, если нужно).
       - Дата (`claimed_at`).
   - Кнопки `Cancel` не делаем, т.к. отдельной безопасной отмены нет (и In‑App → blockchain мы не реализуем).

4) **Формат данных для рендеринга на фронте**
   - Topup item (унифицировано в вьюхе):
     - `id`, `created_at`, `token_type`, `amount`, `source` (`"sol"|"spl"|"mining"|"energy"`), `method` (`"sol"|"spl"|"internal"`), `tx_signature` (если есть).
   - Withdraw item:
     - `id`, `claimed_at`, `token_type`, `token_amount`, `commision_percent`, `note`, `wallet_address`, `processed`.

## Порядок внедрения
1) Бэкенд:
   - Добавить сериализаторы для `WalletTopup` и in‑app топапов (`WithdrawalRequest` c note `"In-app *"`).
   - Реализовать `WalletTopupHistoryView` и `WalletWithdrawalHistoryView`, добавить урлы.
2) Фронтенд:
   - Добавить состояние истории, вызовы API (`fetchTopupHistory`/`fetchWithdrawHistory`) и рендер карточек в `WalletView.vue`.
   - Связать `historyTab` с тумблером в UI.
3) Проверить:
   - Отображение истории после разных сценариев: `MintModal`, `WithdrawModal`, пополнение через Sol/SPL.
   - Пагинацию, поведение при пустых списках, обработку ошибок.

