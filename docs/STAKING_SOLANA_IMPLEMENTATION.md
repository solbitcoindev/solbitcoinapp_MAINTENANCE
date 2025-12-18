# Инструкция: Реализация системы стейкинга для Solana

## ⚠️ ВАЖНО: Минимальные изменения бекенда

**Принцип изменений:** Вся существующая логика создания стейкинга остается без изменений. Нужно только добавить проверку Solana транзакции перед созданием стейкинга.

**Критически важно:** 
- Бекенд должен проверять Solana транзакции перед созданием стейкинга. Без проверки транзакций система уязвима для мошенничества.
- **Используйте Helius API** для получения данных из блокчейна (как в `wallet-topup-success/`). API ключ Helius должен быть скрыт на бекенде.
- Рекомендуется переиспользовать существующую логику проверки транзакций из `wallet-topup-success/`.

См. раздел "Шаг 2: Изменения бекенда (минимальные изменения)".

## Обзор

Данная инструкция описывает адаптацию системы создания стейкинга с TON на Solana. Текущая реализация использует TON кошельки и fBTC токены, необходимо перевести на Solana кошельки и sBTC SPL токены.

**Принцип изменений:**
- ✅ Фронтенд: Реализован - отправляет Solana транзакцию и вызывает API
- ⚠️ Бекенд: Требует минимальных изменений - добавить проверку транзакции перед существующей логикой создания стейкинга

**Что сохраняется:**
- Вся логика создания стейкинга в БД
- Все расчеты и валидации
- Все бизнес-правила
- Структура ответа API

**Что добавляется:**
- Проверка Solana транзакции по signature (если передан)
- Валидация, что токены действительно отправлены
- Проверка идемпотентности транзакции

## Текущая реализация (TON)

### Компонент: `src/components/investor/StakingScreen.vue`

**Текущая логика:**
1. Пользователь подключает кошелек TON
2. Проверяется баланс fBTC на кошельке через `app.jettons`
3. Пользователь выбирает:
   - Количество токенов (`stakingTBTC`)
   - Период стейкинга (`stakingDays`) - 30/60/90 дней с разным APR
4. При нажатии "Создать стейкинг":
   - Формируется TON транзакция отправки jetton токенов
   - Подписывается транзакция через TON Connect
   - При успешной транзакции вызывается API `create-user-staking/` с параметрами:
     - `token_amount` - количество токенов
     - `staking_period_days` - период в днях

**Проблема:** Вся TON логика отключена (строка 76-77), функционал не работает.

## Целевая реализация (Solana)

### Необходимые изменения

#### 1. Проверка баланса sBTC токенов

**Текущее состояние:**
- В `StakingScreen.vue` используется `myTBTC` computed, который берет баланс из `app.jettons` (TON)
- В `WalletView.vue` уже реализована проверка баланса sBTC через `blockchainWalletSbtcBalance`

**Решение:**
Использовать ту же логику проверки баланса, что в `WalletView.vue`:
- Импортировать `solanaWalletService` из `@/services/solana-simple`
- Использовать `fetchBlockchainWalletSbtcBalance()` для получения баланса
- Использовать `blockchainWalletSbtcBalance` ref для отображения доступного баланса

#### 2. Отправка sBTC токенов на кошелек стейкинга

**Текущее состояние:**
- В `WalletView.vue` реализована отправка SPL токенов через `solanaWalletService.sendSPLTokenTransaction()`
- Используется адрес `SBTC_RECEIVER_ADDRESS = '4nw36sLhKp4FVTr6zDip24H2XsEysrxHu5FaUgikDPjK'`

**Решение:**
- Использовать тот же адрес `SBTC_RECEIVER_ADDRESS` для стейкинга (или получить отдельный адрес от бекенда, если нужен)
- Использовать `solanaWalletService.sendSPLTokenTransaction()` с параметрами:
  - `mintAddress`: `'Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4'` (sBTC mint address)
  - `recipientAddress`: адрес кошелька для стейкинга
  - `amount`: количество sBTC токенов
  - `decimals`: 9
  - `tokenType`: `'tbtc'`

#### 3. Создание стейкинга на бекенде

**Текущее состояние:**
- API endpoint: `POST create-user-staking/`
- Параметры:
  - `token_amount` - количество токенов
  - `staking_period_days` - период стейкинга в днях

**Решение:**
После успешной отправки транзакции:
1. Получить signature транзакции из результата
2. Отправить на бекенд запрос с:
   - `token_amount` - количество sBTC
   - `staking_period_days` - выбранный период
   - `transaction_signature` - подпись транзакции (опционально, если бекенд требует)
   - `payment_method`: `'spl'` (опционально, если бекенд различает методы)

## Детальная реализация

### Шаг 1: Обновление `StakingScreen.vue`

#### 1.1. Импорты

```javascript
import { solanaWalletService } from '@/services/solana-simple'
import { useAppStore } from '@/stores/app'

const app = useAppStore()
```

#### 1.2. Константы

```javascript
// Адреса для Solana
const SBTC_MINT_ADDRESS = 'Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4'
const SBTC_RECEIVER_ADDRESS = '4nw36sLhKp4FVTr6zDip24H2XsEysrxHu5FaUgikDPjK' // Адрес для стейкинга (можно использовать тот же что для пополнения)
```

#### 1.3. Состояние для баланса sBTC

```javascript
// Баланс sBTC в подключенном кошельке
const blockchainWalletSbtcBalance = ref(0)
const isLoadingSbtcBalance = ref(false)

// Функция для получения баланса sBTC (аналогично WalletView.vue)
async function fetchBlockchainWalletSbtcBalance(useCache = true) {
  const publicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (!publicKey) {
    blockchainWalletSbtcBalance.value = 0
    return
  }

  if (isLoadingSbtcBalance.value) return

  isLoadingSbtcBalance.value = true
  try {
    const result = await solanaWalletService.getSPLTokenBalance(publicKey, SBTC_MINT_ADDRESS, 9)
    if (result && result.balance !== null && result.balance !== undefined) {
      blockchainWalletSbtcBalance.value = result.balance
    } else {
      blockchainWalletSbtcBalance.value = 0
    }
  } catch (error) {
    console.error('Error fetching sBTC balance:', error)
    blockchainWalletSbtcBalance.value = 0
  } finally {
    isLoadingSbtcBalance.value = false
  }
}

// Computed для отображения баланса
const mySBTC = computed(() => {
  return blockchainWalletSbtcBalance.value || 0
})
```

#### 1.4. Обновление функции `createStaking`

```javascript
const createStaking = async () => {
  if (!stakingDays.value || !stakingTBTC.value) return

  // Валидация минимальной суммы
  if (stakingTBTC.value < app?.withdraw_config?.min_staking) {
    stakingTBTC.value = app?.withdraw_config?.min_staking
  }

  // Проверка подключения кошелька Solana
  if (!app.solanaWallet.isConnected) {
    showModal('warning', t('notification.st_attention'), t('notification.unconnected'))
    return
  }

  // Проверка баланса sBTC
  if (mySBTC.value < stakingTBTC.value) {
    showModal(
      'error',
      t('notification.st_error'),
      t('notification.no_money_to_stake', { value: stakingTBTC.value }),
    )
    return
  }

  if (isProcessing.value) return
  isProcessing.value = true

  try {
    const amount = parseFloat(stakingTBTC.value)
    const decimals = 9

    // Отправка sBTC токенов на кошелек стейкинга
    const result = await solanaWalletService.sendSPLTokenTransaction(
      SBTC_MINT_ADDRESS,
      SBTC_RECEIVER_ADDRESS,
      amount,
      decimals,
      'tbtc'
    )

    if (result.success) {
      // Ensure signature is a string
      let signature = result.signature
      if (typeof signature !== 'string') {
        signature = signature.signature || signature.toString()
      }

      // Создание стейкинга на бекенде
      const staking_data = {
        token_amount: amount,
        staking_period_days: stakingDays.value,
        transaction_signature: signature, // Опционально, если бекенд требует
        payment_method: 'spl', // Опционально, если бекенд различает методы
      }

      controller = new AbortController()
      const res = await host.post('create-user-staking/', staking_data, { signal: controller.signal })
      
      if (res.status === 200) {
        // Обновляем баланс после успешного стейкинга
        await fetchBlockchainWalletSbtcBalance(false)
        // Обновляем список стейкингов
        await app.initStaking()
        
        showModal(
          'success',
          t('notification.st_success'),
          t('notification.success_stake', { value: amount }),
        )
        
        // Очищаем поле ввода
        stakingTBTC.value = null
      }
    } else {
      // Обработка ошибки транзакции
      let errorMessage = result.error || t('wallet.topup_error_transaction')
      if (errorMessage.toLowerCase().includes('insufficient')) {
        errorMessage = `Insufficient sBTC balance. ${errorMessage}`
      }
      showModal('error', t('notification.st_error'), errorMessage)
    }
  } catch (err) {
    console.error('Staking creation error:', err)
    const errorMsg =
      err.response?.data?.error || err.message || t('notification.was_error')
    showModal('error', t('notification.st_error'), errorMsg)
  } finally {
    controller = null
    isProcessing.value = false
  }
}
```

#### 1.5. Обновление template

Заменить `myTBTC` на `mySBTC`:

```vue
<label>{{ t('investor.stake_inp_avlb') }} <span>{{ mySBTC?.toFixed(2) }} sBTC</span></label>
```

И в кнопке Max:
```vue
<button class="max-btn" @click="stakingTBTC = mySBTC?.toFixed(2)">{{ t('common.max') }}</button>
```

#### 1.6. Загрузка баланса при монтировании

```javascript
onMounted(async () => {
  updateStaking()
  
  // Загружаем баланс sBTC при монтировании
  const walletPublicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (walletPublicKey) {
    await fetchBlockchainWalletSbtcBalance(true)
  }
  
  // Слушаем изменения подключенного кошелька
  watch(() => app.solanaWallet?.publicKey || app.user?.ton_wallet, async (newPublicKey) => {
    if (newPublicKey) {
      await fetchBlockchainWalletSbtcBalance(true)
    } else {
      blockchainWalletSbtcBalance.value = 0
    }
  })
})
```

### Шаг 2: Изменения бекенда (минимальные изменения)

#### 2.1. Принцип изменений

**ВАЖНО:** Вся существующая логика создания стейкинга остается без изменений. Нужно только добавить проверку Solana транзакции перед созданием стейкинга.

**Подход:**
1. Если приходит `transaction_signature` → проверяем Solana транзакцию
2. Если транзакция валидна → создаем стейкинг (используем существующую логику)
3. Если транзакция невалидна → возвращаем ошибку

#### 2.2. Новые параметры (опциональные, для обратной совместимости)

**Существующие параметры (остаются без изменений):**
- `token_amount` (float) - количество токенов
- `staking_period_days` (int) - период стейкинга в днях

**Новые опциональные параметры (для Solana):**
- `transaction_signature` (string, optional) - подпись транзакции Solana
- `payment_method` (string, optional) - метод оплаты: `'spl'` для SPL токенов
- `mint_address` (string, optional) - адрес mint токена sBTC: `'Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4'`
- `receiver_address` (string, optional) - адрес получателя: `'4nw36sLhKp4FVTr6zDip24H2XsEysrxHu5FaUgikDPjK'`

**Логика:**
- Если `transaction_signature` присутствует → это Solana транзакция, нужно проверить
- Если `transaction_signature` отсутствует → старый способ (TON или внутренний), работаем как раньше

#### 2.3. Минимальные изменения в коде бекенда

**Вариант 1: Переиспользование существующей логики проверки транзакций**

Если у вас уже есть функция проверки Solana транзакций (например, в `wallet-topup-success/`), можно переиспользовать её:

```python
# views.py или utils.py
from your_app.utils.solana_verification import verify_solana_transaction  # Если уже есть

@api_view(['POST'])
def create_user_staking(request):
    """
    Создает стейкинг. Поддерживает как старый способ (TON), так и новый (Solana).
    """
    data = request.data
    token_amount = float(data.get('token_amount'))
    staking_period_days = int(data.get('staking_period_days'))
    
    # НОВОЕ: Проверка Solana транзакции (если передан signature)
    transaction_signature = data.get('transaction_signature')
    if transaction_signature:
        # Используем существующую функцию проверки (если есть)
        # Или создаем новую (см. Вариант 2)
        verification_result = verify_solana_staking_transaction(
            signature=transaction_signature,
            expected_amount=token_amount,
            expected_receiver=data.get('receiver_address'),
            expected_mint=data.get('mint_address'),
            user_wallet=request.user.ton_wallet,  # или solana_wallet
        )
        
        if verification_result.get('idempotent'):
            # Транзакция уже была обработана
            return Response({
                'idempotent': True,
                'staking': verification_result['staking']
            }, status=200)
        
        if not verification_result.get('valid'):
            return Response({
                'error': verification_result.get('error', 'Transaction verification failed')
            }, status=400)
    
    # СУЩЕСТВУЮЩАЯ ЛОГИКА: Создание стейкинга (без изменений)
    # Вся ваша текущая логика создания стейкинга остается здесь
    staking = Staking.objects.create(
        user=request.user,
        token_amount=token_amount,
        staking_period_days=staking_period_days,
        # Сохраняем signature для аудита (если передан)
        transaction_signature=transaction_signature if transaction_signature else None,
        payment_method=data.get('payment_method', 'ton'),  # 'ton' по умолчанию для обратной совместимости
        status='active',
        # ... все остальные поля как раньше
    )
    
    # СУЩЕСТВУЮЩАЯ ЛОГИКА: Возврат ответа (без изменений)
    return Response({
        'staking_id': staking.id,
        # ... все остальные поля как раньше
    }, status=200)
```

**Вариант 2: Создание функции проверки транзакции через Helius (если её еще нет)**

**ВАЖНО:** Используйте Helius API для получения данных из блокчейна (как в `wallet-topup-success/`). Helius API ключ должен быть скрыт на бекенде, клиент не должен иметь к нему доступа.

```python
# utils/solana_verification.py (новый файл или добавьте в существующий)
import requests
import os
from solana.rpc.api import Client
from solana.rpc.commitment import Confirmed

# Константы
SBTC_MINT_ADDRESS = 'Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4'
STAKING_RECEIVER_ADDRESS = '4nw36sLhKp4FVTr6zDip24H2XsEysrxHu5FaUgikDPjK'

def verify_solana_staking_transaction(signature, expected_amount, expected_receiver, expected_mint, user_wallet):
    """
    Проверяет Solana транзакцию стейкинга через Helius API.
    Возвращает {'valid': True} при успехе или {'idempotent': True, 'staking': ...} если уже обработана.
    """
    try:
        # 1. Проверить идемпотентность (не была ли транзакция уже обработана)
        from your_app.models import Staking  # Импортируйте вашу модель
        existing_staking = Staking.objects.filter(transaction_signature=signature).first()
        if existing_staking:
            return {'idempotent': True, 'staking': existing_staking}
        
        # 2. Получить транзакцию из блокчейна через Helius
        # Используйте Helius RPC endpoint с API ключом (хранится в переменных окружения)
        helius_api_key = os.getenv('HELIUS_API_KEY')
        if not helius_api_key:
            return {'valid': False, 'error': 'Helius API key not configured'}
        
        # Определить кластер (mainnet или devnet)
        cluster = os.getenv('SOLANA_CLUSTER', 'mainnet-beta')
        if cluster == 'devnet':
            helius_url = f'https://devnet.helius-rpc.com/?api-key={helius_api_key}'
        else:
            helius_url = f'https://mainnet.helius-rpc.com/?api-key={helius_api_key}'
        
        # Создать RPC клиент с Helius endpoint
        rpc_client = Client(helius_url)
        
        # Получить транзакцию
        transaction_info = rpc_client.get_transaction(
            signature,
            commitment=Confirmed,
            max_supported_transaction_version=0
        )
        
        if not transaction_info or not transaction_info.value:
            return {'valid': False, 'error': 'Transaction not found'}
        
        # 3. Проверить статус транзакции
        if transaction_info.value.meta.err:
            return {'valid': False, 'error': 'Transaction failed'}
        
        # 4. Проверить, что транзакция от пользователя
        transaction = transaction_info.value.transaction
        account_keys = transaction.message.account_keys
        
        # Первый аккаунт - это отправитель (payer)
        sender = str(account_keys[0])
        if sender != user_wallet:
            return {'valid': False, 'error': 'Transaction not from user wallet'}
        
        # 5. Проверить transfer инструкцию для SPL токена
        # Парсим инструкции транзакции
        instructions = transaction.message.instructions
        
        # Найти transfer инструкцию для SPL токена
        # Это упрощенная проверка - в реальности нужно парсить инструкции более детально
        # Рекомендуется использовать существующую логику из wallet-topup-success
        
        # Для SPL Token Transfer нужно:
        # - Найти инструкцию с program_id = Token Program
        # - Проверить, что mint адрес соответствует expected_mint
        # - Проверить, что destination (receiver) соответствует expected_receiver
        # - Проверить, что amount соответствует expected_amount * 10^9 (decimals = 9)
        
        # Пример проверки (упрощенный):
        # В реальности нужно использовать существующую логику из wallet-topup-success,
        # которая уже умеет парсить SPL token transfer инструкции
        
        # 6. Проверить количество токенов
        # expected_amount_in_lamports = int(expected_amount * 10**9)
        # Проверить, что в транзакции отправлено правильное количество
        
        # 7. Проверить адреса (mint и receiver)
        # Проверить, что mint адрес соответствует expected_mint
        # Проверить, что receiver соответствует expected_receiver
        
        # Если все проверки пройдены
        return {'valid': True}
        
    except Exception as e:
        return {'valid': False, 'error': f'Verification error: {str(e)}'}
```

**Альтернативный вариант: Использование существующей функции из wallet-topup-success**

Если у вас уже есть функция проверки транзакций в `wallet-topup-success/`, которая использует Helius, переиспользуйте её:

```python
# views.py
from your_app.utils.solana_verification import verify_solana_spl_transaction  # Если уже есть

@api_view(['POST'])
def create_user_staking(request):
    data = request.data
    token_amount = float(data.get('token_amount'))
    staking_period_days = int(data.get('staking_period_days'))
    
    # НОВОЕ: Проверка Solana транзакции через существующую функцию
    transaction_signature = data.get('transaction_signature')
    if transaction_signature:
        # Переиспользуем существующую функцию проверки (которая использует Helius)
        verification = verify_solana_spl_transaction(
            signature=transaction_signature,
            expected_amount=token_amount,
            expected_receiver=data.get('receiver_address'),
            expected_mint=data.get('mint_address'),
            user_wallet=request.user.ton_wallet,
        )
        
        if verification.get('idempotent'):
            return Response({'idempotent': True, 'staking': verification['staking']}, status=200)
        
        if not verification.get('valid'):
            return Response({'error': verification.get('error')}, status=400)
    
    # СУЩЕСТВУЮЩАЯ ЛОГИКА: Создание стейкинга (без изменений)
    staking = Staking.objects.create(
        user=request.user,
        token_amount=token_amount,
        staking_period_days=staking_period_days,
        transaction_signature=transaction_signature if transaction_signature else None,
        payment_method=data.get('payment_method', 'ton'),
        status='active',
        # ... все остальные поля
    )
    
    return Response({'staking_id': staking.id, ...}, status=200)
```

**Вариант 3: Использование существующей логики из wallet-topup-success**

Если у вас уже есть проверка транзакций в `wallet-topup-success/`, можно переиспользовать её:

```python
# views.py
from your_app.utils.solana_verification import verify_solana_spl_transaction  # Если уже есть

@api_view(['POST'])
def create_user_staking(request):
    data = request.data
    token_amount = float(data.get('token_amount'))
    staking_period_days = int(data.get('staking_period_days'))
    
    # НОВОЕ: Проверка Solana транзакции
    transaction_signature = data.get('transaction_signature')
    if transaction_signature:
        # Переиспользуем существующую функцию проверки
        verification = verify_solana_spl_transaction(
            signature=transaction_signature,
            expected_amount=token_amount,
            expected_receiver=data.get('receiver_address'),
            expected_mint=data.get('mint_address'),
            user_wallet=request.user.ton_wallet,
        )
        
        if verification.get('idempotent'):
            return Response({'idempotent': True, 'staking': verification['staking']}, status=200)
        
        if not verification.get('valid'):
            return Response({'error': verification.get('error')}, status=400)
    
    # СУЩЕСТВУЮЩАЯ ЛОГИКА: Создание стейкинга (без изменений)
    staking = Staking.objects.create(
        user=request.user,
        token_amount=token_amount,
        staking_period_days=staking_period_days,
        transaction_signature=transaction_signature if transaction_signature else None,
        payment_method=data.get('payment_method', 'ton'),
        status='active',
        # ... все остальные поля
    )
    
    return Response({'staking_id': staking.id, ...}, status=200)
```

#### 2.4. Использование Helius API для проверки транзакций

**ВАЖНО:** Все запросы к блокчейну должны идти через Helius API на бекенде. API ключ Helius должен быть скрыт от клиента (хранится в переменных окружения на бекенде).

**Как это работает:**
1. Фронтенд отправляет `transaction_signature` на бекенд
2. Бекенд использует Helius API (с API ключом) для получения транзакции из блокчейна
3. Бекенд проверяет транзакцию и создает стейкинг

**Настройка Helius:**
```python
# settings.py или .env
HELIUS_API_KEY=your_helius_api_key_here
SOLANA_CLUSTER=mainnet-beta  # или devnet
```

**Использование Helius RPC:**
```python
import os
from solana.rpc.api import Client

helius_api_key = os.getenv('HELIUS_API_KEY')
cluster = os.getenv('SOLANA_CLUSTER', 'mainnet-beta')

if cluster == 'devnet':
    helius_url = f'https://devnet.helius-rpc.com/?api-key={helius_api_key}'
else:
    helius_url = f'https://mainnet.helius-rpc.com/?api-key={helius_api_key}'

rpc_client = Client(helius_url)
```

#### 2.5. Что нужно проверить в транзакции

Если вы создаете функцию проверки с нуля, нужно проверить (используя Helius API):

1. **Транзакция существует и подтверждена:**
   - Получить транзакцию из Solana блокчейна через Helius RPC по signature
   - Проверить, что `meta.err` отсутствует (транзакция успешна)

2. **Транзакция от пользователя:**
   - Первый аккаунт в `account_keys` должен быть кошельком пользователя

3. **Правильный получатель:**
   - Токены должны быть отправлены на `receiver_address` (адрес стейкинга)

4. **Правильный mint:**
   - Mint адрес должен быть `mint_address` (sBTC)

5. **Правильное количество:**
   - Количество токенов в транзакции должно соответствовать `token_amount * 10^9` (decimals = 9)

6. **Идемпотентность:**
   - Проверить, не была ли транзакция уже использована для создания стейкинга

**Рекомендация:** Используйте существующую логику проверки из `wallet-topup-success/`, которая уже умеет:
- Работать с Helius API
- Парсить SPL token transfer инструкции
- Проверять все необходимые параметры транзакции

#### 2.6. Рекомендации по реализации

1. **Используйте Helius API:** Все запросы к блокчейну должны идти через Helius на бекенде (API ключ скрыт от клиента)
2. **Переиспользуйте существующий код:** Если у вас уже есть проверка транзакций в `wallet-topup-success/`, используйте её - она уже работает с Helius
3. **Минимальные изменения:** Добавьте только проверку транзакции перед существующей логикой создания стейкинга
4. **Обратная совместимость:** Поддерживайте старый способ (без `transaction_signature`) для обратной совместимости
5. **Обработка ошибок:** Возвращайте понятные сообщения об ошибках для фронтенда
6. **Идемпотентность:** Обязательно проверяйте, не была ли транзакция уже обработана

#### 2.7. Пример использования существующей логики из wallet-topup-success

Если у вас уже реализована проверка транзакций в `wallet-topup-success/`, которая использует Helius, можно создать общую функцию:

```python
# utils/solana_verification.py
def verify_solana_spl_transaction(signature, expected_amount, expected_receiver, expected_mint, user_wallet, transaction_type='topup'):
    """
    Универсальная функция проверки Solana SPL транзакций.
    Используется как для пополнения (topup), так и для стейкинга (staking).
    Использует Helius API для получения данных из блокчейна.
    """
    # Ваша существующая логика из wallet-topup-success
    # ...
    # Проверка транзакции через Helius
    # ...
    # Возврат результата
    return {'valid': True}  # или {'idempotent': True, ...} или {'valid': False, 'error': ...}
```

Затем использовать её в обоих местах:

```python
# Для пополнения (wallet-topup-success)
verification = verify_solana_spl_transaction(..., transaction_type='topup')

# Для стейкинга (create-user-staking)
verification = verify_solana_spl_transaction(..., transaction_type='staking')
```

#### 2.8. Тестирование

После реализации проверьте:
- ✅ Создание стейкинга с валидной Solana транзакцией работает
- ✅ Создание стейкинга с невалидной транзакцией возвращает ошибку
- ✅ Повторная отправка той же транзакции обрабатывается как идемпотентная
- ✅ Старый способ создания стейкинга (без signature) все еще работает (если нужен)
- ✅ Helius API используется для всех запросов к блокчейну
- ✅ API ключ Helius скрыт от клиента (хранится только на бекенде)

### Шаг 3: Обработка ошибок

#### 3.1. Ошибки подключения кошелька
- Показывать модальное окно с предупреждением о необходимости подключения кошелька

#### 3.2. Ошибки недостаточного баланса
- Показывать конкретное сообщение о недостаточном балансе sBTC

#### 3.3. Ошибки транзакции
- Обрабатывать ошибки от Phantom/WalletConnect
- Показывать понятные сообщения об ошибках

#### 3.4. Ошибки бекенда
- Обрабатывать ошибки валидации
- Обрабатывать ошибки дублирования транзакций (идемпотентность)

## Тестирование

### Чек-лист тестирования:

1. ✅ Подключение кошелька Solana
2. ✅ Отображение баланса sBTC
3. ✅ Валидация минимальной суммы стейкинга
4. ✅ Валидация достаточности баланса
5. ✅ Выбор периода стейкинга (30/60/90 дней)
6. ✅ Отправка транзакции через Phantom
7. ✅ Отправка транзакции через WalletConnect (мобильные)
8. ✅ Создание стейкинга на бекенде после успешной транзакции
9. ✅ Обновление баланса после создания стейкинга
10. ✅ Обновление списка стейкингов
11. ✅ Обработка ошибок (недостаточный баланс, отмена транзакции, ошибки бекенда)

## Важные замечания

1. **Адрес для стейкинга:** Используется тот же адрес `SBTC_RECEIVER_ADDRESS`, что и для пополнения. Если нужен отдельный адрес для стейкинга, его нужно получить от бекенда или добавить в конфигурацию.

2. **Decimals:** sBTC токен использует 9 decimals (как и большинство SPL токенов).

3. **Идемпотентность:** Бекенд должен проверять, не была ли транзакция уже обработана, чтобы избежать дублирования стейкингов.

4. **Мобильные кошельки:** Логика должна работать как с Phantom (десктоп), так и с WalletConnect (мобильные кошельки).

5. **Обновление баланса:** После успешного создания стейкинга необходимо обновить баланс sBTC и список стейкингов.

## Следующие шаги

1. Реализовать изменения в `StakingScreen.vue` согласно инструкции
2. Протестировать на devnet/mainnet
3. Проверить работу с бекендом
4. Обновить локализацию (если нужно)
5. Добавить обработку мобильных транзакций (аналогично `WalletView.vue`)

