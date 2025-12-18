# Инструкция: Реализация системы стейкинга для Solana

## Обзор

Данная инструкция описывает адаптацию системы создания стейкинга с TON на Solana. Текущая реализация использует TON кошельки и fBTC токены, необходимо перевести на Solana кошельки и sBTC SPL токены.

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

### Шаг 2: Проверка бекенда

#### 2.1. API Endpoint: `POST create-user-staking/`

**Текущие параметры:**
- `token_amount` (float) - количество токенов
- `staking_period_days` (int) - период стейкинга в днях

**Рекомендуемые дополнительные параметры (если бекенд поддерживает):**
- `transaction_signature` (string) - подпись транзакции Solana
- `payment_method` (string) - метод оплаты: `'spl'` для SPL токенов
- `mint_address` (string) - адрес mint токена: `'Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4'`

**Логика бекенда должна:**
1. Проверить транзакцию по signature (если передан)
2. Убедиться, что транзакция отправлена на правильный адрес
3. Убедиться, что количество токенов соответствует `token_amount`
4. Создать запись стейкинга в БД
5. Вернуть успешный ответ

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

