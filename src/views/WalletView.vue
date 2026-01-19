<script setup>
import { useAppStore } from '@/stores/app'
import { useTabsStore } from '@/stores/tabs'
import { onMounted, onUnmounted, ref, watch, computed } from 'vue'
import { host } from '../../axios.config'
import ModalNew from '@/components/ModalNew.vue'
import WithdrawModal from '@/components/WithdrawModal.vue'
import InfoModal from '@/components/InfoModal.vue'
import CryptoBrowserModal from '@/components/CryptoBrowserModal.vue'
import { useI18n } from 'vue-i18n'
import { solanaWalletService } from '@/services/solana-simple'
import { PHANTOM_VERIFICATION_NOTICE, TOPUP_ENABLED } from '@/config/maintenance'
import { shouldShowCryptoBrowserNotification } from '@/utils/browserDetector'
import { defineAsyncComponent } from 'vue'
const Success = defineAsyncComponent(() => import('@/assets/success.svg'))

const app = useAppStore()
const tabs = useTabsStore()
const { t } = useI18n()
let controller = null

// История кошелька
const historyTab = ref('topup') // 'topup' | 'withdraw'
const topupHistory = ref([])
const withdrawHistory = ref([])
const isHistoryLoading = ref(false)
const historyError = ref(null)
const HISTORY_PAGE_SIZE = 20
const topupPage = ref(1)
const withdrawPage = ref(1)

// Константы для токенов
const SBTC_MINT_ADDRESS = 'Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4'
const KW_MINT_ADDRESS = '4fFS8haXMKTWfcSWjve5dxN1TX5bM1qTaxbKREhhxLa3' // kW токен
const SOL_RECEIVER_ADDRESS = '8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v' // Адрес для приема SOL платежей (пополнения и покупка ASIC)
const SBTC_RECEIVER_ADDRESS = '4nw36sLhKp4FVTr6zDip24H2XsEysrxHu5FaUgikDPjK' // Адрес для приема sBTC токенов при пополнении
const KW_RECEIVER_ADDRESS = '2mV34vFdpyi2k5Ecg2igVL5yjAkg3p7x9PMmSqTbNdMP' // Адрес для приема kW токенов при пополнении

// Состояние формы
const isChecked = ref('kw')
const topUpAmount = ref('')
const isProcessing = ref(false)
const topupSuccess = ref(false)
const topupData = ref(null) // { amount, tokenType, balanceBefore, balanceAfter }
const balanceBeforeTopup = ref(0) // Сохраняем баланс до пополнения

// Курсы и расчеты
const exchangeRate = ref(null) // Курс из админки (количество токенов за 1 SOL)
const sbtcExchangeRate = ref(null) // Курс sBTC из админки (количество sBTC за 1 SOL)
const kwExchangeRate = ref(null) // Курс kW из админки (количество kW за 1 SOL)
const minAmount = ref(0) // Минимальная сумма из админки
const maxAmount = ref(null) // Максимальная сумма из админки
const calculatedSolAmount = ref(0)

// Модальные окна
const modalStatus = ref('')
const modalTitle = ref('')
const modalBody = ref('')
const openModal = ref(false)
const openWithdraw = ref(false)
const phantomConfirmOpen = ref(false)
const phantomPendingAction = ref(null)
const showCryptoBrowserModal = ref(false)

// Загрузка истории
const fetchTopupHistory = async () => {
  isHistoryLoading.value = true
  historyError.value = null
  try {
    const res = await host.get('wallet-history/topups/')
    topupHistory.value = res.data?.results || res.data || []
  } catch (e) {
    historyError.value = e.response?.data?.error || e.message || 'History load error'
  } finally {
    isHistoryLoading.value = false
  }
}

const fetchWithdrawHistory = async () => {
  isHistoryLoading.value = true
  historyError.value = null
  try {
    const res = await host.get('wallet-history/withdrawals/')
    withdrawHistory.value = res.data?.results || res.data || []
  } catch (e) {
    historyError.value = e.response?.data?.error || e.message || 'History load error'
  } finally {
    isHistoryLoading.value = false
  }
}

const setHistoryTab = (tab) => {
  historyTab.value = tab
  // При переключении таба всегда показываем первую страницу
  if (tab === 'topup') {
    topupPage.value = 1
  } else {
    withdrawPage.value = 1
  }
  if (tab === 'topup' && !topupHistory.value.length) {
    fetchTopupHistory()
  } else if (tab === 'withdraw' && !withdrawHistory.value.length) {
    fetchWithdrawHistory()
  }
}

const cancelWithdrawal = async (item) => {
  if (!item?.id) return
  try {
    await host.post('wallet-history/withdrawals/cancel/', { id: item.id })
    await fetchWithdrawHistory()

    const amount = formatTokenAmount(item.token_amount || 0)
    const symbol = formatTokenSymbol(item.token_type)

    // Показываем пользователю, что запрос успешно отменён
    showModal(
      'success',
      'Success',
      `Your withdrawal request for ${amount} ${symbol} has been successfully canceled and the full amount has been returned to your balance.`
    )
  } catch (e) {
    console.error('Cancel withdrawal error', e)
    showModal(
      'error',
      'Error',
      e.response?.data?.error || e.message || 'Failed to cancel withdrawal request. Please try again later.'
    )
  }
}

const formatTokenAmount = (value) => {
  const num = Number(value)
  if (Number.isNaN(num)) return value
  // максимум 4 знака после запятой, без лишних нулей
  const fixed = num.toFixed(4)
  return fixed.replace(/0+$/, '').replace(/\.$/, '')
}

const formatTokenSymbol = (tokenType) => {
  if (!tokenType) return ''
  const t = String(tokenType).toLowerCase()
  if (t === 'tbtc') return 'sBTC'
  if (t === 'kw') return 'kW'
  return t.toUpperCase()
}

const formatSourceLabel = (source) => {
  if (!source) return 'INAPP'
  const s = String(source).toLowerCase()
  if (s === 'sol') return 'Solana'
  if (s === 'spl') return 'Project Token'
  return s.toUpperCase()
}

const getNetHistoryAmount = (item) => {
  if (!item) return 0
  const amount = Number(item.token_amount || 0)
  const comm = Number(
    item.commision_percent ??
    item.commission_percent ??
    item.commision ??
    item.commission ??
    0
  )
  if (!amount) return 0
  if (!comm) return amount
  const net = amount * (1 - comm)
  return net
}

// Для In-App пополнений показываем зачисленную сумму (после комиссии)
const getNetTopupAmount = (item) => {
  if (!item) return 0
  const amount = Number(item.amount || 0)
  let comm = Number(
    item.commision_percent ??
    item.commission_percent ??
    item.commision ??
    item.commission ??
    0
  )
  // Фоллбек: для In-App kW комиссия фикс 10% если сервер не прислал поле
  const source = (item.source || 'inapp').toLowerCase()
  const tokenType = (item.token_type || '').toLowerCase()
  if (!comm && source === 'inapp' && tokenType === 'kw') {
    comm = 0.10
  }
  if (!amount) return 0
  if (!comm) return amount
  return amount * (1 - comm)
}

const topupTotalPages = computed(() => {
  if (!topupHistory.value.length) return 1
  return Math.max(1, Math.ceil(topupHistory.value.length / HISTORY_PAGE_SIZE))
})

const withdrawTotalPages = computed(() => {
  if (!withdrawHistory.value.length) return 1
  return Math.max(1, Math.ceil(withdrawHistory.value.length / HISTORY_PAGE_SIZE))
})

const pagedTopupHistory = computed(() => {
  const start = (topupPage.value - 1) * HISTORY_PAGE_SIZE
  return topupHistory.value.slice(start, start + HISTORY_PAGE_SIZE)
})

const pagedWithdrawHistory = computed(() => {
  const start = (withdrawPage.value - 1) * HISTORY_PAGE_SIZE
  return withdrawHistory.value.slice(start, start + HISTORY_PAGE_SIZE)
})

const nextHistoryPage = () => {
  if (historyTab.value === 'topup') {
    if (topupPage.value < topupTotalPages.value) topupPage.value++
  } else {
    if (withdrawPage.value < withdrawTotalPages.value) withdrawPage.value++
  }
}

const prevHistoryPage = () => {
  if (historyTab.value === 'topup') {
    if (topupPage.value > 1) topupPage.value--
  } else {
    if (withdrawPage.value > 1) withdrawPage.value--
  }
}

// Форматирование сообщения с красным "Proceed Anyway"
const phantomVerificationMessage = computed(() => {
  const message = t('wallet.phantom_verification_message')
  // Ищем "Proceed Anyway" и оборачиваем в красный span
  // Используем одинарные кавычки в style, как в RedirectModal
  return message.replace(
    /Proceed Anyway/g,
    '<span style=\'color: #ff3b59 !important; font-weight: bold;\'>Proceed Anyway</span>'
  )
})

const showModal = (status, title, body) => {
  modalStatus.value = status
  modalTitle.value = title
  modalBody.value = body
  openModal.value = true
}

const openPhantomConfirmation = (action) => {
  if (phantomConfirmOpen.value) return
  phantomPendingAction.value = action
  phantomConfirmOpen.value = true
}

const handlePhantomConfirm = (payload = { check: false }) => {
  phantomConfirmOpen.value = false
  const action = phantomPendingAction.value
  phantomPendingAction.value = null
  if (payload?.check && typeof action === 'function') {
    Promise.resolve(action()).catch((err) => {
      console.error('Phantom confirmation action failed:', err)
    })
  }
}

// Получение курса из админки
async function fetchExchangeRate() {
  try {
    const tokenType = isChecked.value === 'kw' ? 'kw' : 'tbtc'
    const response = await host.get(`wallet-topup-exchange-rate/?token_type=${tokenType}`)
    if (response.data && response.data.rate) {
      exchangeRate.value = response.data.rate
      minAmount.value = response.data.min_amount || 0
      maxAmount.value = response.data.max_amount || null
      return response.data.rate
    }
  } catch (error) {
    console.error('Ошибка получения курса:', error)
    // Используем дефолтный курс если API недоступен
    exchangeRate.value = 100 // Пример: 100 токенов за 1 SOL
    minAmount.value = 0
    maxAmount.value = null
  }
  return exchangeRate.value
}

// Загрузка курсов для обоих токенов (для расчета цены в долларах)
async function fetchAllExchangeRates() {
  try {
    // Загружаем курс для sBTC
    const sbtcResponse = await host.get(`wallet-topup-exchange-rate/?token_type=tbtc`)
    if (sbtcResponse.data && sbtcResponse.data.rate) {
      sbtcExchangeRate.value = sbtcResponse.data.rate
    }
  } catch (error) {
    console.error('Ошибка получения курса sBTC:', error)
  }

  try {
    // Загружаем курс для kW
    const kwResponse = await host.get(`wallet-topup-exchange-rate/?token_type=kw`)
    if (kwResponse.data && kwResponse.data.rate) {
      kwExchangeRate.value = kwResponse.data.rate
    }
  } catch (error) {
    console.error('Ошибка получения курса kW:', error)
  }
}

// Расчет количества SOL на основе введенной суммы
const calculateSolAmount = computed(() => {
  if (!topUpAmount.value || !exchangeRate.value) {
    return 0
  }

  const amount = parseFloat(topUpAmount.value)
  if (isNaN(amount) || amount <= 0) {
    return 0
  }

  // Расчет: количество токенов / курс = количество SOL
  return amount / exchangeRate.value
})

// Обновляем ref для использования в других местах
watch(calculateSolAmount, (newValue) => {
  calculatedSolAmount.value = newValue
})

// Обновление текста кнопки Buy SOL
const buySolText = computed(() => {
  const solAmount = calculateSolAmount.value
  if (solAmount > 0) {
    return `Buy ${solAmount.toFixed(6)} SOL`
  }
  return 'Buy'
})

// Проверка валидности суммы для кнопок
const isAmountValid = computed(() => {
  if (!topUpAmount.value) return false
  const numAmount = parseFloat(topUpAmount.value)
  if (isNaN(numAmount) || numAmount <= 0) return false
  if (minAmount.value && numAmount < minAmount.value) return false
  if (maxAmount.value && numAmount > maxAmount.value) return false
  return true
})

// Валидация суммы
function validateAmount(amount) {
  if (!amount || amount === '') {
    return { valid: false, error: t('wallet.topup_placeholder') || 'Введите количество' }
  }

  const numAmount = parseFloat(amount)
  if (isNaN(numAmount) || numAmount <= 0) {
    return { valid: false, error: 'Сумма должна быть положительным числом' }
  }

  // Проверка минимальной суммы из настроек админки
  if (minAmount.value && numAmount < minAmount.value) {
    return { valid: false, error: `Минимальная сумма: ${minAmount.value}` }
  }

  // Проверка максимальной суммы из настроек админки
  if (maxAmount.value && numAmount > maxAmount.value) {
    return { valid: false, error: `Максимальная сумма: ${maxAmount.value}` }
  }

  return { valid: true, error: null }
}

// Оплата своими SPL токенами (sBTC или kW)
async function topupWithSPL() {
  if (isProcessing.value) return

  // Проверка браузера перед пополнением (forceShow = true - всегда показываем при попытке пополнения)
  if (shouldShowCryptoBrowserNotification(true)) {
    showCryptoBrowserModal.value = true
    return
  }

  // Валидация
  const validation = validateAmount(topUpAmount.value)
  if (!validation.valid) {
    showModal('error', t('notification.st_error'), validation.error)
    return
  }

  // Проверка подключения кошелька (ТОЧНО КАК В MinerView)
  if (!app.solanaWallet.isConnected) {
    showModal('warning', t('notification.st_attention'), t('notification.unconnected'))
    return
  }

  // Сохраняем баланс до пополнения
  balanceBeforeTopup.value = isChecked.value === 'kw'
    ? parseFloat(app.user?.kw_wallet || 0)
    : parseFloat(app.user?.tbtc_wallet || 0)

  isProcessing.value = true
  topupSuccess.value = false
  topupData.value = null

  try {
    const amount = parseFloat(topUpAmount.value)
    const mintAddress = isChecked.value === 'kw' ? KW_MINT_ADDRESS : SBTC_MINT_ADDRESS
    const receiverAddress = isChecked.value === 'kw' ? KW_RECEIVER_ADDRESS : SBTC_RECEIVER_ADDRESS
    const decimals = isChecked.value === 'kw' ? 9 : 9 // TODO: Получить decimals из on-chain metadata

    // Отправка SPL токена
    const result = await solanaWalletService.sendSPLTokenTransaction(
      mintAddress,
      receiverAddress,
      amount,
      decimals,
      isChecked.value
    )

    if (result.success) {
      // Ensure signature is a string
      let signature = result.signature
      if (typeof signature !== 'string') {
        signature = signature.signature || signature.toString()
        console.log('Converted SPL signature to string:', signature)
      }

      // Отправка на бекенд для проверки и начисления
      await sendTopUpToBackend({
        token_type: isChecked.value,
        amount: amount,
        payment_method: 'spl',
        transaction_signature: signature,
        mint_address: mintAddress,
      })
    } else {
      // Обрабатываем ошибку с указанием конкретного токена
      let errorMessage = result.error || t('wallet.topup_error_transaction')
      const tokenName = isChecked.value === 'kw' ? 'kW' : 'sBTC'

      // Если ошибка о недостаточном балансе, показываем правильное сообщение
      if (errorMessage.toLowerCase().includes('insufficient')) {
        if (!errorMessage.includes(tokenName)) {
          // Извлекаем детали из сообщения (если есть "Available: X, Required: Y")
          const detailsMatch = errorMessage.match(/(Available:[\s\S]*?Required:[\s\S]*?)$/i)
          const details = detailsMatch ? detailsMatch[1] : errorMessage.replace(/Insufficient[^.]*\.?\s*/i, '')
          errorMessage = `Insufficient ${tokenName} balance${details ? '. ' + details : ''}`
        }
      }

      showModal('error', t('notification.st_error'), errorMessage)
    }
  } catch (error) {
    console.error('Ошибка при оплате SPL токенами:', error)

    // Обрабатываем ошибку с указанием конкретного токена
    let errorMessage = error.message || t('wallet.topup_error_general')
    const tokenName = isChecked.value === 'kw' ? 'kW' : 'sBTC'

    // Если ошибка о недостаточном балансе, показываем правильное сообщение
    if (errorMessage.toLowerCase().includes('insufficient')) {
      if (!errorMessage.includes(tokenName)) {
        // Извлекаем детали из сообщения (если есть "Available: X, Required: Y")
        const detailsMatch = errorMessage.match(/(Available:[\s\S]*?Required:[\s\S]*?)$/i)
        const details = detailsMatch ? detailsMatch[1] : ''
        errorMessage = `Insufficient ${tokenName} balance${details ? '. ' + details : ''}`
      }
    } else if (errorMessage.toLowerCase().includes('cannot fetch') || errorMessage.toLowerCase().includes('balance')) {
      // Если ошибка о невозможности получить баланс
      if (!errorMessage.includes(tokenName)) {
        errorMessage = errorMessage.replace(/SPL tokens?/gi, tokenName)
      }
    }

    showModal('error', t('notification.st_error'), errorMessage)
    topupSuccess.value = false
    topupData.value = null
  } finally {
    // Закрываем модальное окно только если не было успеха (успех закрывается отдельно через setTimeout)
    if (!topupSuccess.value) {
      isProcessing.value = false
    }
  }
}

// Оплата в SOL
async function topupWithSOL() {
  if (isProcessing.value) return

  // Проверка браузера перед пополнением (forceShow = true - всегда показываем при попытке пополнения)
  if (shouldShowCryptoBrowserNotification(true)) {
    showCryptoBrowserModal.value = true
    return
  }

  // Валидация
  const validation = validateAmount(topUpAmount.value)
  if (!validation.valid) {
    showModal('error', t('notification.st_error'), validation.error)
    return
  }

  // Проверка подключения кошелька (с проверкой localStorage для надежности)
  // После callback пополнения состояние может быть временно сброшено
  const isWalletConnected = app.solanaWallet.isConnected ||
                           localStorage.getItem('solana_wallet_connected') === 'true' ||
                           localStorage.getItem('phantom_session') !== null
  const walletPublicKey = app.solanaWallet.publicKey ||
                         localStorage.getItem('solana_wallet_public_key')

  if (!isWalletConnected || !walletPublicKey) {
    // Если кошелек не подключен, попробуем восстановить состояние из localStorage
    const storedPublicKey = localStorage.getItem('solana_wallet_public_key')
    const storedConnected = localStorage.getItem('solana_wallet_connected') === 'true'

    if (storedPublicKey && storedConnected) {
      // Восстанавливаем состояние кошелька из localStorage
      app.setSolanaWallet({
        publicKey: storedPublicKey,
        isConnected: true
      })
      console.log('✅ Wallet state restored from localStorage before topup:', storedPublicKey)
    } else {
      showModal('warning', t('notification.st_attention'), t('notification.unconnected'))
      return
    }
  }

  // Проверка курса
  if (!exchangeRate.value) {
    await fetchExchangeRate()
  }

  const solAmount = calculateSolAmount.value
  if (solAmount <= 0) {
      showModal('error', t('notification.st_error'), t('wallet.topup_error_invalid_amount'))
    return
  }

  // Сохраняем баланс до пополнения
  balanceBeforeTopup.value = isChecked.value === 'kw'
    ? parseFloat(app.user?.kw_wallet || 0)
    : parseFloat(app.user?.tbtc_wallet || 0)

  const executeTopup = async () => {
    isProcessing.value = true
    topupSuccess.value = false
    topupData.value = null
    try {
      const result = await solanaWalletService.sendSolanaTransaction(
        SOL_RECEIVER_ADDRESS,
        solAmount,
        {
          type: 'topup',
          tokenType: isChecked.value,
          amount: parseFloat(topUpAmount.value),
          solAmount: solAmount,
          exchangeRate: exchangeRate.value
        }
      )

      if (result.success) {
        let signature = result.signature
        if (typeof signature !== 'string') {
          signature = signature.signature || signature.toString()
          console.log('Converted SOL signature to string:', signature)
        }

        await sendTopUpToBackend({
          token_type: isChecked.value,
          amount: parseFloat(topUpAmount.value),
          payment_method: 'sol',
          transaction_signature: signature,
          sol_amount: solAmount,
          exchange_rate: exchangeRate.value,
        })
      } else {
        showModal('error', t('notification.st_error'), result.error || t('wallet.topup_error_transaction'))
        topupSuccess.value = false
        topupData.value = null
      }
    } catch (error) {
      console.error('Ошибка при оплате SOL:', error)
      showModal('error', t('notification.st_error'), error.message || t('wallet.topup_error_general'))
      topupSuccess.value = false
      topupData.value = null
    } finally {
      // Закрываем модальное окно только если не было успеха (успех закрывается отдельно через setTimeout)
      if (!topupSuccess.value) {
        isProcessing.value = false
      }
    }
  }

  if (PHANTOM_VERIFICATION_NOTICE) {
    openPhantomConfirmation(() => executeTopup())
    return
  }

  await executeTopup()
}

// Отправка данных на бекенд для проверки транзакции и начисления
async function sendTopUpToBackend(data, retryCount = 0) {
  const maxRetries = 3
  const retryDelay = 2000 // 2 секунды между попытками

  try {
    console.log('Sending topup data to backend:', data, `(attempt ${retryCount + 1}/${maxRetries + 1})`)
    const response = await host.post('wallet-topup-success/', data)

    if (response.status === 200) {
      const responseData = response.data

      // Проверяем, не была ли транзакция уже обработана (идемпотентность)
      if (responseData.idempotent) {
        showModal('warning', t('notification.st_attention'),
          t('wallet.topup_idempotent'))
        await app.initUser()
        topUpAmount.value = ''
        topupSuccess.value = false
        topupData.value = null
        isProcessing.value = false
        return
      }

      // Успешное пополнение
      const sigStr = typeof data.transaction_signature === 'string'
        ? data.transaction_signature
        : data.transaction_signature?.signature || String(data.transaction_signature)

      // Устанавливаем флаг, чтобы watch не обновлял баланс при app.initUser()
      isUpdatingAfterPayment.value = true

      // Обновляем данные пользователя
      await app.initUser()

      // Сохраняем баланс после пополнения
      const balanceAfter = isChecked.value === 'kw'
        ? parseFloat(app.user?.kw_wallet || 0)
        : parseFloat(app.user?.tbtc_wallet || 0)

      // Сохраняем данные для успешного состояния
      topupData.value = {
        amount: parseFloat(data.amount),
        tokenType: isChecked.value === 'kw' ? 'kW' : 'sBTC',
        balanceBefore: balanceBeforeTopup.value,
        balanceAfter: balanceAfter
      }

      topupSuccess.value = true
      topUpAmount.value = ''

      // Обновляем балансы после успешного пополнения (без кеша, принудительно)
      // Это единственное место, где обновляем балансы после оплаты (не в watch)
      setTimeout(() => {
        fetchBlockchainWalletSolBalance(false) // false = не использовать кеш, загрузить свежий баланс через бэкенд
        // Если пополнение было через SPL токены, обновляем балансы SPL токенов
        if (data.payment_method === 'spl') {
          fetchBlockchainWalletSbtcBalance(false)
          fetchBlockchainWalletKwBalance(false)
        }
        isUpdatingAfterPayment.value = false // Сбрасываем флаг после обновления
      }, 3000) // Задержка 3 секунды, чтобы транзакция точно подтвердилась в блокчейне

      // Закрываем модальное окно через 3 секунды после успеха
      setTimeout(() => {
        isProcessing.value = false
        topupSuccess.value = false
        topupData.value = null
      }, 3000)
    } else {
      const errorMsg = response.data?.error || t('wallet.topup_error_unknown')
      showModal('error', t('notification.st_error'), errorMsg)
      topupSuccess.value = false
      topupData.value = null
      isProcessing.value = false
    }
  } catch (error) {
    console.error('Ошибка при отправке на бекенд:', error)

    // Обработка ошибок от axios
    let errorMessage = t('wallet.topup_error_server')
    let shouldRetry = false

    if (error.response) {
      // Сервер ответил с кодом ошибки
      const errorData = error.response.data
      const errorText = errorData?.error || ''

      // Если ошибка связана с тем, что транзакция не найдена, пробуем повторить
      if (errorText.includes('Transaction not found') || errorText.includes('not found in any')) {
        if (retryCount < maxRetries) {
          console.log(`Transaction not found yet, retrying in ${retryDelay}ms... (attempt ${retryCount + 1}/${maxRetries})`)
          shouldRetry = true
        } else {
          errorMessage = t('wallet.topup_error_transaction_not_found') || 'Транзакция не найдена. Попробуйте обновить баланс через несколько секунд.'
        }
      } else if (errorData?.error) {
        errorMessage = errorData.error
      } else if (error.response.status === 400) {
        errorMessage = t('wallet.topup_error_validation')
      } else if (error.response.status === 401) {
        errorMessage = t('wallet.topup_error_auth')
      } else if (error.response.status >= 500) {
        errorMessage = t('wallet.topup_error_server_500')
      }
    } else if (error.request) {
      // Запрос был отправлен, но ответа не получено - пробуем повторить
      if (retryCount < maxRetries) {
        console.log(`Network error, retrying in ${retryDelay}ms... (attempt ${retryCount + 1}/${maxRetries})`)
        shouldRetry = true
      } else {
        errorMessage = t('wallet.topup_error_network')
      }
    }

    // Повторная попытка, если нужно
    if (shouldRetry) {
      await new Promise(resolve => setTimeout(resolve, retryDelay))
      return sendTopUpToBackend(data, retryCount + 1)
    }

    showModal('error', t('notification.st_error'), errorMessage)
    topupSuccess.value = false
    topupData.value = null
    isProcessing.value = false
  }
}

// Главная функция topup (для кнопки "Top Up" - оплата SPL токенами)
async function topup() {
  // Проверка браузера перед пополнением (forceShow = true - всегда показываем при попытке пополнения)
  if (shouldShowCryptoBrowserNotification(true)) {
    showCryptoBrowserModal.value = true
    return
  }
  // Вызываем функцию пополнения через SPL токены
  await topupWithSPL()
}

// Обработчик закрытия модалки крипто-браузера
const handleCryptoBrowserModalClose = () => {
  showCryptoBrowserModal.value = false
}

// eslint-disable-next-line no-unused-vars
async function withdrawTBTC() {
  await app.initUser()
  showModal('warning', t('notification.st_attention'), t('wallet.ton_disabled'))
  // Функция отключена, код ниже недостижим
  // if (app.user.tbtc_wallet < app.withdraw_config?.min_tbtc) {
  //   showModal(
  //     'error',
  //     t('notification.st_error'),
  //     t('notification.min_withdraw_err', { value: app.withdraw_config?.min_tbtc }),
  //   )
  //   return
  // }

  openWithdraw.value = true
}

const getWithdrawResponse = (val) => {
  openWithdraw.value = false
  modalStatus.value = val.status
  modalTitle.value = val.title
  modalBody.value = val.body
  openModal.value = true
}

const isPaused = ref(false)
const wasStopped = ref(false)

let timeoutId = null
async function startInfoUpdate() {
  if (isPaused.value) {
    wasStopped.value = true
    return
  }
  app.setPauseUpdate(true)
  try {
    await app.initUser()
  } catch (err) {
    console.log(err)
  } finally {
    controller = null
    timeoutId = setTimeout(() => startInfoUpdate(), 5000)
  }
}

function stopInfoUpdate() {
  app.setPauseUpdate(false)
}

watch(
  isPaused,
  () => {
    if (isPaused.value == false && wasStopped.value == true) {
      wasStopped.value = false
      startInfoUpdate()
    }
  },
  { immediate: true },
)

const screenBoxRef = ref()
const handleTopUpFocus = async () => {
  const el = screenBoxRef.value
  el.scrollTo({
    top: 550,
    behavior: 'smooth',
  })
}

// Баланс SOL в подключенном кошельке (Blockchain Wallet)
const blockchainWalletSolBalance = ref(0)
const isLoadingBlockchainBalance = ref(false)
let balanceUpdateInterval = null
const BALANCE_CACHE_KEY_PREFIX = 'sol_balance_cache_'
const BALANCE_UPDATE_INTERVAL = 21600000 // 6 часов (6 * 60 * 60 * 1000)

// Балансы SPL токенов в подключенном кошельке (Blockchain Wallet)
const blockchainWalletSbtcBalance = ref(0)
const blockchainWalletKwBalance = ref(0)
const isLoadingSbtcBalance = ref(false)
const isLoadingKwBalance = ref(false)
const SPL_BALANCE_CACHE_KEY_PREFIX = 'spl_balance_cache_'
const SPL_BALANCE_UPDATE_INTERVAL = 21600000 // 6 часов (6 * 60 * 60 * 1000)

// Курс SOL в долларах
const solPriceUsd = ref(0)
const SOL_PRICE_CACHE_KEY = 'sol_price_cache'
const SOL_PRICE_UPDATE_INTERVAL = 300000 // 5 минут
let solPriceUpdateInterval = null

// Загрузить курс SOL из кеша
function loadSolPriceFromCache() {
  try {
    const cached = localStorage.getItem(SOL_PRICE_CACHE_KEY)
    if (cached) {
      const { price, timestamp } = JSON.parse(cached)
      // Используем кеш, если он не старше 10 минут
      const cacheAge = Date.now() - timestamp
      if (cacheAge < 600000) { // 10 минут
        console.log('📦 Loading SOL price from cache:', { price, cacheAge: Math.round(cacheAge / 1000) + 's' })
        return price
      }
    }
  } catch (e) {
    console.warn('⚠️ Failed to load SOL price from cache:', e)
  }
  return null
}

// Сохранить курс SOL в кеш
function saveSolPriceToCache(price) {
  try {
    const cacheData = {
      price,
      timestamp: Date.now()
    }
    localStorage.setItem(SOL_PRICE_CACHE_KEY, JSON.stringify(cacheData))
    console.log('💾 SOL price saved to cache:', price)
  } catch (e) {
    console.warn('⚠️ Failed to save SOL price to cache:', e)
  }
}

// Функция для получения курса SOL из CoinGecko API
async function fetchSolPrice(useCache = true) {
  // Загружаем из кеша, если запрошено
  if (useCache) {
    const cachedPrice = loadSolPriceFromCache()
    if (cachedPrice !== null) {
      solPriceUsd.value = cachedPrice
      console.log('✅ Using cached SOL price:', cachedPrice, 'USD')
      return
    }
  }

  try {
    console.log('🔄 Fetching SOL price from CoinGecko...')
    // Используем CoinGecko API для получения курса SOL
    const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    })

    if (!response.ok) {
      throw new Error(`CoinGecko API error: ${response.status}`)
    }

    const data = await response.json()
    const price = data?.solana?.usd

    if (price && price > 0) {
      const oldPrice = solPriceUsd.value
      solPriceUsd.value = price
      saveSolPriceToCache(price)

      if (oldPrice !== price) {
        console.log('✅ SOL price updated:', { old: oldPrice, new: price })
      } else {
        console.log('✅ SOL price unchanged:', price, 'USD')
      }
    } else {
      throw new Error('Invalid price data from CoinGecko')
    }
  } catch (error) {
    console.error('❌ Error fetching SOL price:', error)
    // При ошибке используем цену из app.prices как fallback
    const fallbackPrice = app.prices?.['SOL'] || 0
    if (fallbackPrice > 0) {
      solPriceUsd.value = fallbackPrice
      console.log('⚠️ Using fallback SOL price from app.prices:', fallbackPrice)
    }
  }
}

// Запустить периодическое обновление курса SOL
function startSolPriceUpdateInterval() {
  // Очищаем существующий интервал
  if (solPriceUpdateInterval) {
    clearInterval(solPriceUpdateInterval)
  }

  console.log('🔄 Starting SOL price update interval (5min)')

  // Обновляем курс каждые 5 минут (без использования кеша)
  solPriceUpdateInterval = setInterval(() => {
    fetchSolPrice(false) // false = не использовать кеш, загружать свежий курс
  }, SOL_PRICE_UPDATE_INTERVAL)
}

// Остановить периодическое обновление курса SOL
function stopSolPriceUpdateInterval() {
  if (solPriceUpdateInterval) {
    clearInterval(solPriceUpdateInterval)
    solPriceUpdateInterval = null
    console.log('⏹️ Stopped SOL price update interval')
  }
}

// Получить ключ для кеша баланса
function getBalanceCacheKey(publicKey) {
  return `${BALANCE_CACHE_KEY_PREFIX}${publicKey}`
}

// Загрузить баланс из кеша
function loadBalanceFromCache(publicKey) {
  try {
    const cacheKey = getBalanceCacheKey(publicKey)
    const cached = localStorage.getItem(cacheKey)
    if (cached) {
      const { balance, timestamp, lastHeliusRequest } = JSON.parse(cached)

      // Проверяем время последнего запроса к бэкенду
      const now = Date.now()
      const timeSinceLastRequest = lastHeliusRequest ? now - lastHeliusRequest : Infinity

      // Если с последнего запроса к бэкенду прошло меньше 6 часов, используем кеш
      if (lastHeliusRequest && timeSinceLastRequest < BALANCE_UPDATE_INTERVAL) {
        const cacheAge = now - timestamp
        console.log('📦 Loading balance from cache (backend request was',
          Math.round(timeSinceLastRequest / 1000 / 60), 'minutes ago):',
          { balance, cacheAge: Math.round(cacheAge / 1000) + 's' })
        return balance
      }

      // Если кеш не старше 5 минут (для быстрого отображения при первой загрузке)
      const cacheAge = now - timestamp
      if (cacheAge < 300000) { // 5 минут
        console.log('📦 Loading balance from cache (fresh cache):', { balance, cacheAge: Math.round(cacheAge / 1000) + 's' })
        return balance
      }
    }
  } catch (e) {
    console.warn('⚠️ Failed to load balance from cache:', e)
  }
  return null
}

// Сохранить баланс в кеш
function saveBalanceToCache(publicKey, balance, fromHelius = false) {
  try {
    const cacheKey = getBalanceCacheKey(publicKey)
    const now = Date.now()

    // Загружаем существующий кеш, чтобы сохранить lastHeliusRequest если он есть
    let existingCache = null
    try {
      const existing = localStorage.getItem(cacheKey)
      if (existing) {
        existingCache = JSON.parse(existing)
      }
    } catch {
      // Игнорируем ошибки при чтении существующего кеша
    }

    const cacheData = {
      balance,
      timestamp: now,
      // Сохраняем timestamp последнего запроса к бэкенду
      lastHeliusRequest: fromHelius ? now : (existingCache?.lastHeliusRequest || null)
    }
    localStorage.setItem(cacheKey, JSON.stringify(cacheData))
    console.log('💾 Balance saved to cache:', {
      balance,
      publicKey: publicKey.substring(0, 8) + '...',
      fromBackend: fromHelius ? 'backend request' : 'from event/cache'
    })
  } catch (e) {
    console.warn('⚠️ Failed to save balance to cache:', e)
  }
}

// Функция для получения баланса SOL из подключенного кошелька
async function fetchBlockchainWalletSolBalance(useCache = true) {
  const publicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (!publicKey) {
    console.log('⏸️ Skipping balance fetch: no public key')
    blockchainWalletSolBalance.value = 0
    return
  }

  if (isLoadingBlockchainBalance.value) {
    console.log('⏸️ Balance fetch already in progress')
    return
  }

  // Проверяем, нужно ли делать запрос к бэкенду
  if (useCache) {
    const cachedBalance = loadBalanceFromCache(publicKey)
    if (cachedBalance !== null) {
      blockchainWalletSolBalance.value = cachedBalance
      console.log('✅ Using cached balance:', cachedBalance / 10 ** 9, 'SOL')

      // Проверяем, прошло ли 6 часов с последнего запроса к бэкенду
      const shouldFetchFromBackend = shouldMakeHeliusRequest(publicKey)
      if (!shouldFetchFromBackend) {
        console.log('⏸️ Skipping backend request: last request was less than 6 hours ago')
        return
      }
      // Если прошло 6 часов, продолжаем делать запрос к бэкенду
      console.log('🔄 Last backend request was more than 6 hours ago, fetching fresh balance...')
    }
  }

  isLoadingBlockchainBalance.value = true
  try {
    console.log('🔄 Fetching blockchain wallet SOL balance from backend for:', publicKey.substring(0, 8) + '...')
    const balance = await solanaWalletService.getSolBalance(publicKey)
    const solAmount = balance / 10 ** 9

    // Обновляем только если баланс изменился
    const oldBalance = blockchainWalletSolBalance.value
    if (oldBalance !== balance) {
      console.log('✅ Balance updated:', {
        old: oldBalance / 10 ** 9,
        new: solAmount,
        lamports: balance
      })
      blockchainWalletSolBalance.value = balance
      // Сохраняем в кеш с пометкой, что это запрос к бэкенду
      saveBalanceToCache(publicKey, balance, true)
    } else {
      console.log('✅ Balance unchanged:', solAmount, 'SOL')
      // Все равно обновляем кеш (обновляем timestamp и lastHeliusRequest)
      saveBalanceToCache(publicKey, balance, true)
    }
  } catch (error) {
    console.error('❌ Error fetching blockchain wallet SOL balance:', error)
    // При ошибке используем кеш, если он есть
    const cachedBalance = loadBalanceFromCache(publicKey)
    if (cachedBalance !== null) {
      blockchainWalletSolBalance.value = cachedBalance
      console.log('⚠️ Using cached balance due to error:', cachedBalance / 10 ** 9, 'SOL')
    } else if (blockchainWalletSolBalance.value === 0) {
      // Только если баланс еще не был загружен и нет кеша, устанавливаем 0
      blockchainWalletSolBalance.value = 0
    }
  } finally {
    isLoadingBlockchainBalance.value = false
  }
}

// Проверить, нужно ли делать запрос к бэкенду (прошло ли 6 часов с последнего запроса)
function shouldMakeHeliusRequest(publicKey) {
  try {
    const cacheKey = getBalanceCacheKey(publicKey)
    const cached = localStorage.getItem(cacheKey)
    if (cached) {
      const { lastHeliusRequest } = JSON.parse(cached)
      if (lastHeliusRequest) {
        const timeSinceLastRequest = Date.now() - lastHeliusRequest
        const shouldFetch = timeSinceLastRequest >= BALANCE_UPDATE_INTERVAL
        console.log('⏱️ Time since last backend request:',
          Math.round(timeSinceLastRequest / 1000 / 60), 'minutes',
          shouldFetch ? '(need to fetch)' : '(use cache)')
        return shouldFetch
      }
    }
  } catch (e) {
    console.warn('⚠️ Failed to check last backend request time:', e)
  }
  // Если нет информации о последнем запросе, делаем запрос
  return true
}

// Получить ключ для кеша SPL баланса
function getSPLBalanceCacheKey(publicKey, mintAddress) {
  return `${SPL_BALANCE_CACHE_KEY_PREFIX}${publicKey}_${mintAddress}`
}

// Загрузить баланс SPL токена из кеша
function loadSPLBalanceFromCache(publicKey, mintAddress) {
  try {
    const cacheKey = getSPLBalanceCacheKey(publicKey, mintAddress)
    const cached = localStorage.getItem(cacheKey)
    if (cached) {
      const { balance, timestamp, lastRequest } = JSON.parse(cached)
      const now = Date.now()
      const timeSinceLastRequest = lastRequest ? now - lastRequest : Infinity

      // Если с последнего запроса прошло меньше 6 часов, используем кеш
      if (lastRequest && timeSinceLastRequest < SPL_BALANCE_UPDATE_INTERVAL) {
        const cacheAge = now - timestamp
        console.log(`📦 Loading SPL balance from cache (request was ${Math.round(timeSinceLastRequest / 1000 / 60)} minutes ago):`, { balance, cacheAge: Math.round(cacheAge / 1000) + 's' })
        return balance
      }

      // Если кеш не старше 5 минут (для быстрого отображения)
      const cacheAge = now - timestamp
      if (cacheAge < 300000) { // 5 минут
        console.log(`📦 Loading SPL balance from cache (fresh cache):`, { balance, cacheAge: Math.round(cacheAge / 1000) + 's' })
        return balance
      }
    }
  } catch (e) {
    console.warn('⚠️ Failed to load SPL balance from cache:', e)
  }
  return null
}

// Сохранить баланс SPL токена в кеш
function saveSPLBalanceToCache(publicKey, mintAddress, balance, fromRequest = false) {
  try {
    const cacheKey = getSPLBalanceCacheKey(publicKey, mintAddress)
    const now = Date.now()

    let existingCache = null
    try {
      const existing = localStorage.getItem(cacheKey)
      if (existing) {
        existingCache = JSON.parse(existing)
      }
    } catch {
      // Игнорируем ошибки при чтении существующего кеша
    }

    const cacheData = {
      balance,
      timestamp: now,
      lastRequest: fromRequest ? now : (existingCache?.lastRequest || null)
    }
    localStorage.setItem(cacheKey, JSON.stringify(cacheData))
    console.log('💾 SPL balance saved to cache:', {
      balance,
      publicKey: publicKey.substring(0, 8) + '...',
      mintAddress: mintAddress.substring(0, 8) + '...',
      fromRequest: fromRequest ? 'request' : 'from event/cache'
    })
  } catch (e) {
    console.warn('⚠️ Failed to save SPL balance to cache:', e)
  }
}

// Функция для получения баланса sBTC из подключенного кошелька
async function fetchBlockchainWalletSbtcBalance(useCache = true) {
  const publicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (!publicKey) {
    console.log('⏸️ Skipping sBTC balance fetch: no public key')
    blockchainWalletSbtcBalance.value = 0
    return
  }

  if (isLoadingSbtcBalance.value) {
    console.log('⏸️ sBTC balance fetch already in progress')
    return
  }

  // Проверяем кеш
  if (useCache) {
    const cachedBalance = loadSPLBalanceFromCache(publicKey, SBTC_MINT_ADDRESS)
    if (cachedBalance !== null) {
      blockchainWalletSbtcBalance.value = cachedBalance
      console.log('✅ Using cached sBTC balance:', cachedBalance)

      // Если баланс в кеше = 0, принудительно обновляем (возможно токены были получены)
      if (cachedBalance === 0) {
        console.log('🔄 Cached sBTC balance is 0, forcing refresh to check for new tokens...')
        // Продолжаем выполнение для принудительного обновления
      } else {
        // Проверяем, нужно ли делать запрос
        const shouldFetch = shouldMakeSPLRequest(publicKey, SBTC_MINT_ADDRESS)
        if (!shouldFetch) {
          console.log('⏸️ Skipping sBTC request: last request was less than 6 hours ago')
          return
        }
        console.log('🔄 Last sBTC request was more than 6 hours ago, fetching fresh balance...')
      }
    }
  }

  isLoadingSbtcBalance.value = true
  try {
    console.log('🔄 Fetching blockchain wallet sBTC balance for:', publicKey.substring(0, 8) + '...', 'mint:', SBTC_MINT_ADDRESS.substring(0, 16) + '...')
    const result = await solanaWalletService.getSPLTokenBalance(publicKey, SBTC_MINT_ADDRESS, 9)

    console.log('📊 sBTC balance result:', result)

    if (!result) {
      console.warn('⚠️ No result returned from getSPLTokenBalance, using 0')
      blockchainWalletSbtcBalance.value = 0
      return
    }

    const balance = result.balance !== null && result.balance !== undefined ? result.balance : 0

    const oldBalance = blockchainWalletSbtcBalance.value
    if (oldBalance !== balance) {
      console.log('✅ sBTC balance updated:', { old: oldBalance, new: balance, raw: result.balanceRaw })
      blockchainWalletSbtcBalance.value = balance
      saveSPLBalanceToCache(publicKey, SBTC_MINT_ADDRESS, balance, true)
    } else {
      console.log('✅ sBTC balance unchanged:', balance)
      saveSPLBalanceToCache(publicKey, SBTC_MINT_ADDRESS, balance, true)
    }
  } catch (error) {
    console.error('❌ Error fetching blockchain wallet sBTC balance:', error)
    console.error('❌ Error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    })
    const cachedBalance = loadSPLBalanceFromCache(publicKey, SBTC_MINT_ADDRESS)
    if (cachedBalance !== null) {
      blockchainWalletSbtcBalance.value = cachedBalance
      console.log('⚠️ Using cached sBTC balance due to error:', cachedBalance)
    } else if (blockchainWalletSbtcBalance.value === 0) {
      blockchainWalletSbtcBalance.value = 0
    }
  } finally {
    isLoadingSbtcBalance.value = false
  }
}

// Функция для получения баланса kW из подключенного кошелька
async function fetchBlockchainWalletKwBalance(useCache = true) {
  const publicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (!publicKey) {
    console.log('⏸️ Skipping kW balance fetch: no public key')
    blockchainWalletKwBalance.value = 0
    return
  }

  if (isLoadingKwBalance.value) {
    console.log('⏸️ kW balance fetch already in progress')
    return
  }

  // Проверяем кеш
  if (useCache) {
    const cachedBalance = loadSPLBalanceFromCache(publicKey, KW_MINT_ADDRESS)
    if (cachedBalance !== null) {
      blockchainWalletKwBalance.value = cachedBalance
      console.log('✅ Using cached kW balance:', cachedBalance)

      // Если баланс в кеше = 0, принудительно обновляем (возможно токены были получены)
      if (cachedBalance === 0) {
        console.log('🔄 Cached kW balance is 0, forcing refresh to check for new tokens...')
        // Продолжаем выполнение для принудительного обновления
      } else {
        // Проверяем, нужно ли делать запрос
        const shouldFetch = shouldMakeSPLRequest(publicKey, KW_MINT_ADDRESS)
        if (!shouldFetch) {
          console.log('⏸️ Skipping kW request: last request was less than 6 hours ago')
          return
        }
        console.log('🔄 Last kW request was more than 6 hours ago, fetching fresh balance...')
      }
    }
  }

  isLoadingKwBalance.value = true
  try {
    console.log('🔄 Fetching blockchain wallet kW balance for:', publicKey.substring(0, 8) + '...', 'mint:', KW_MINT_ADDRESS.substring(0, 16) + '...')
    const result = await solanaWalletService.getSPLTokenBalance(publicKey, KW_MINT_ADDRESS, 9)

    console.log('📊 kW balance result:', result)

    if (!result) {
      console.warn('⚠️ No result returned from getSPLTokenBalance, using 0')
      blockchainWalletKwBalance.value = 0
      return
    }

    const balance = result.balance !== null && result.balance !== undefined ? result.balance : 0

    const oldBalance = blockchainWalletKwBalance.value
    if (oldBalance !== balance) {
      console.log('✅ kW balance updated:', { old: oldBalance, new: balance, raw: result.balanceRaw })
      blockchainWalletKwBalance.value = balance
      saveSPLBalanceToCache(publicKey, KW_MINT_ADDRESS, balance, true)
    } else {
      console.log('✅ kW balance unchanged:', balance)
      saveSPLBalanceToCache(publicKey, KW_MINT_ADDRESS, balance, true)
    }
  } catch (error) {
    console.error('❌ Error fetching blockchain wallet kW balance:', error)
    console.error('❌ Error details:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    })
    const cachedBalance = loadSPLBalanceFromCache(publicKey, KW_MINT_ADDRESS)
    if (cachedBalance !== null) {
      blockchainWalletKwBalance.value = cachedBalance
      console.log('⚠️ Using cached kW balance due to error:', cachedBalance)
    } else if (blockchainWalletKwBalance.value === 0) {
      blockchainWalletKwBalance.value = 0
    }
  } finally {
    isLoadingKwBalance.value = false
  }
}

// Проверить, нужно ли делать запрос для SPL токена (прошло ли 6 часов с последнего запроса)
function shouldMakeSPLRequest(publicKey, mintAddress) {
  try {
    const cacheKey = getSPLBalanceCacheKey(publicKey, mintAddress)
    const cached = localStorage.getItem(cacheKey)
    if (cached) {
      const { lastRequest } = JSON.parse(cached)
      if (lastRequest) {
        const timeSinceLastRequest = Date.now() - lastRequest
        const shouldFetch = timeSinceLastRequest >= SPL_BALANCE_UPDATE_INTERVAL
        console.log('⏱️ Time since last SPL request:',
          Math.round(timeSinceLastRequest / 1000 / 60), 'minutes',
          shouldFetch ? '(need to fetch)' : '(use cache)')
        return shouldFetch
      }
    }
  } catch (e) {
    console.warn('⚠️ Failed to check last SPL request time:', e)
  }
  return true
}

// Запустить периодическое обновление баланса
function startBalanceUpdateInterval() {
  // Очищаем существующий интервал
  if (balanceUpdateInterval) {
    clearInterval(balanceUpdateInterval)
  }

  const publicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (!publicKey) {
    return
  }

  console.log('🔄 Starting balance update interval (6 hours)')

  // Обновляем баланс каждые 6 часов (без использования кеша, через бэкенд)
  balanceUpdateInterval = setInterval(() => {
    fetchBlockchainWalletSolBalance(false) // false = не использовать кеш, загружать свежий баланс через бэкенд
    fetchBlockchainWalletSbtcBalance(false) // Обновляем sBTC баланс
    fetchBlockchainWalletKwBalance(false) // Обновляем kW баланс
  }, BALANCE_UPDATE_INTERVAL)
}

// Остановить периодическое обновление баланса
function stopBalanceUpdateInterval() {
  if (balanceUpdateInterval) {
    clearInterval(balanceUpdateInterval)
    balanceUpdateInterval = null
    console.log('⏹️ Stopped balance update interval')
  }
}

// Форматированный баланс SOL для Blockchain Wallet
const blockchainWalletSolBalanceDisplay = computed(() => {
  const balance = blockchainWalletSolBalance.value

  // Проверяем, что баланс существует и больше 0
  if (balance === null || balance === undefined || balance === 0) {
    return '0'
  }

  const solAmount = balance / 10 ** 9

  // Для значений меньше 1 SOL всегда показываем 4 знака после запятой
  if (solAmount < 1) {
    return solAmount.toFixed(4)
  }

  // Для больших значений показываем 2 знака
  return solAmount.toFixed(2)
})

// Форматированный баланс sBTC для Blockchain Wallet
const blockchainWalletSbtcBalanceDisplay = computed(() => {
  const balance = blockchainWalletSbtcBalance.value

  if (balance === null || balance === undefined || balance === 0) {
    return '0'
  }

  // Для значений меньше 1 показываем 4 знака после запятой
  if (balance < 1) {
    return balance.toFixed(4)
  }

  // Для больших значений показываем 2 знака
  return balance.toFixed(2)
})

// Форматированный баланс kW для Blockchain Wallet
const blockchainWalletKwBalanceDisplay = computed(() => {
  const balance = blockchainWalletKwBalance.value

  if (balance === null || balance === undefined || balance === 0) {
    return '0'
  }

  // Для значений меньше 1 показываем 4 знака после запятой
  if (balance < 1) {
    return balance.toFixed(4)
  }

  // Для больших значений показываем 2 знака
  return balance.toFixed(2)
})

// Цена sBTC в долларах на основе курса конвертации из админки
const sbtcPriceUsd = computed(() => {
  const solPrice = solPriceUsd.value || app.prices?.['SOL'] || 0
  const rate = sbtcExchangeRate.value

  if (!rate || rate === 0 || !solPrice) {
    return 0
  }

  // Цена токена = цена SOL / курс конвертации
  // Например: если SOL = $100, курс = 100 токенов за 1 SOL, то цена токена = $100 / 100 = $1
  return solPrice / rate
})

// Цена kW в долларах на основе курса конвертации из админки
const kwPriceUsd = computed(() => {
  const solPrice = solPriceUsd.value || app.prices?.['SOL'] || 0
  const rate = kwExchangeRate.value

  if (!rate || rate === 0 || !solPrice) {
    return 0
  }

  // Цена токена = цена SOL / курс конвертации
  return solPrice / rate
})

// Обработчик события обновления баланса после транзакций
function handleSolBalanceUpdated(event) {
  const { balance, publicKey } = event.detail || {}
  const currentPublicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet

  // Обновляем баланс только если это наш кошелек
  if (balance !== undefined && publicKey === currentPublicKey) {
    console.log('🔄 Updating balance from event:', { balance, sol: balance / 10 ** 9 })

    // Обновляем баланс только если он изменился
    if (blockchainWalletSolBalance.value !== balance) {
      blockchainWalletSolBalance.value = balance

      // Сохраняем в кеш (не из Helius, поэтому fromHelius = false)
      saveBalanceToCache(publicKey, balance, false)
    }
  }
}

// Обработка результата мобильной транзакции пополнения (ТОЧНО КАК В MinerView)
async function handlePhantomTopupResult(e) {
  // Skip showing modal on mobile devices (handled on other views after redirect)
  // НО обрабатываем результат для отправки на бекенд на всех устройствах
  console.log('🔍 WalletView: handlePhantomTopupResult called with:', e)
  try {
    const { success, signature, asicData } = (e && e.detail) ? e.detail : {}
    console.log('🔍 WalletView: Extracted data:', { success, signature, asicData })

    // Проверяем, что это транзакция пополнения (type: 'topup')
    if (!asicData || asicData.type !== 'topup') {
      console.log('🔍 WalletView: Not a topup transaction, returning. asicData:', asicData)
      return
    }

    if (success) {
      try {
        // Ensure signature is a string
        let sigStr = signature
        if (typeof sigStr !== 'string') {
          sigStr = sigStr.signature || sigStr.toString()
        }

        const topupData = {
          token_type: asicData.tokenType,
          amount: asicData.amount,
          payment_method: 'sol',
          transaction_signature: sigStr,
          sol_amount: asicData.solAmount,
          exchange_rate: asicData.exchangeRate,
        }

        console.log('Topup data (mobile/desktop):', topupData)
        const backendResponse = await host.post('wallet-topup-success/', topupData)

        if (backendResponse.status === 200) {
          const responseData = backendResponse.data

          // Удаляем результат из localStorage после успешной обработки, чтобы избежать повторной обработки
          try {
            localStorage.removeItem('phantom_tx_result')
          } catch {
            // Игнорируем ошибки при удалении из localStorage
          }

          // Проверяем, не была ли транзакция уже обработана (идемпотентность)
          // Если уже обработана - это нормально, просто показываем успех

          // Показываем модалку успеха на всех устройствах
          if (responseData.idempotent) {
            // Транзакция уже была обработана ранее - это нормально, показываем успех
            showModal('success', t('notification.st_success'),
              t('wallet.topup_success', {
                amount: topupData.amount,
                tokenType: topupData.token_type === 'kw' ? 'kW' : 'sBTC',
                signature: sigStr.substring(0, 8)
              }))
          } else {
            // Новая транзакция - показываем успех
            showModal('success', t('notification.st_success'),
              t('wallet.topup_success', {
                amount: topupData.amount,
                tokenType: topupData.token_type === 'kw' ? 'kW' : 'sBTC',
                signature: sigStr.substring(0, 8)
              }))
          }

          // Сохраняем состояние кошелька перед обновлением пользователя
          // Сохраняем из нескольких источников для надежности
          const savedWalletState = {
            publicKey: app.solanaWallet.publicKey || localStorage.getItem('solana_wallet_public_key'),
            isConnected: app.solanaWallet.isConnected || localStorage.getItem('solana_wallet_connected') === 'true'
          }

          await app.initUser()

          // Восстанавливаем состояние кошелька после обновления пользователя
          // Используем несколько попыток для надежности
          const restoreWalletState = () => {
            if (savedWalletState.publicKey && savedWalletState.isConnected) {
              app.setSolanaWallet({
                publicKey: savedWalletState.publicKey,
                isConnected: savedWalletState.isConnected
              })
              console.log('✅ Wallet state restored after topup:', savedWalletState.publicKey)
            } else {
              // Если сохраненное состояние недоступно, пытаемся восстановить из localStorage
              const storedPublicKey = localStorage.getItem('solana_wallet_public_key')
              const storedConnected = localStorage.getItem('solana_wallet_connected') === 'true'
              if (storedPublicKey && storedConnected) {
                app.setSolanaWallet({
                  publicKey: storedPublicKey,
                  isConnected: true
                })
                console.log('✅ Wallet state restored from localStorage after topup:', storedPublicKey)
              }
            }
          }

          // Восстанавливаем сразу и с задержкой для надежности
          restoreWalletState()
          setTimeout(restoreWalletState, 100)
          setTimeout(restoreWalletState, 500)

          topUpAmount.value = ''

          // Устанавливаем флаг, чтобы watch не обновлял баланс при app.initUser()
          isUpdatingAfterPayment.value = true

          // Обновляем балансы после успешного пополнения (принудительно)
          setTimeout(() => {
            fetchBlockchainWalletSolBalance(false) // false = не использовать кеш, загрузить свежий баланс через бэкенд
            // Если пополнение было через SPL токены, обновляем балансы SPL токенов
            if (topupData.payment_method === 'spl') {
              fetchBlockchainWalletSbtcBalance(false)
              fetchBlockchainWalletKwBalance(false)
            }
            isUpdatingAfterPayment.value = false // Сбрасываем флаг после обновления
          }, 3000) // Задержка 3 секунды, чтобы транзакция точно подтвердилась в блокчейне
        } else {
          // Удаляем результат из localStorage даже при ошибке, чтобы не обрабатывать повторно
          try {
            localStorage.removeItem('phantom_tx_result')
          } catch {
            // Игнорируем ошибки при удалении из localStorage
          }
          showModal('warning', t('notification.st_attention'),
            t('wallet.topup_error_server'))
        }
      } catch (backendError) {
        console.error('Backend topup submit failed:', backendError)

        // Проверяем, может быть транзакция уже была обработана (идемпотентность)
        // Если это идемпотентная транзакция, показываем успех
        if (backendError.response && backendError.response.data && backendError.response.data.idempotent) {
          // Транзакция уже обработана - это нормально, показываем успех
          let sigStr = signature
          if (typeof sigStr !== 'string') {
            sigStr = sigStr.signature || sigStr.toString()
          }
          showModal('success', t('notification.st_success'),
            t('wallet.topup_success', {
              amount: asicData.amount,
              tokenType: asicData.tokenType === 'kw' ? 'kW' : 'sBTC',
              signature: sigStr.substring(0, 8)
            }))

          // Сохраняем состояние кошелька перед обновлением пользователя
          // Сохраняем из нескольких источников для надежности
          const savedWalletState = {
            publicKey: app.solanaWallet.publicKey || localStorage.getItem('solana_wallet_public_key'),
            isConnected: app.solanaWallet.isConnected || localStorage.getItem('solana_wallet_connected') === 'true'
          }

          await app.initUser()

          // Восстанавливаем состояние кошелька после обновления пользователя
          // Используем несколько попыток для надежности
          const restoreWalletState = () => {
            if (savedWalletState.publicKey && savedWalletState.isConnected) {
              app.setSolanaWallet({
                publicKey: savedWalletState.publicKey,
                isConnected: savedWalletState.isConnected
              })
              console.log('✅ Wallet state restored after topup (idempotent):', savedWalletState.publicKey)
            } else {
              // Если сохраненное состояние недоступно, пытаемся восстановить из localStorage
              const storedPublicKey = localStorage.getItem('solana_wallet_public_key')
              const storedConnected = localStorage.getItem('solana_wallet_connected') === 'true'
              if (storedPublicKey && storedConnected) {
                app.setSolanaWallet({
                  publicKey: storedPublicKey,
                  isConnected: true
                })
                console.log('✅ Wallet state restored from localStorage after topup (idempotent):', storedPublicKey)
              }
            }
          }

          // Восстанавливаем сразу и с задержкой для надежности
          restoreWalletState()
          setTimeout(restoreWalletState, 100)
          setTimeout(restoreWalletState, 500)

          topUpAmount.value = ''

          // Обновляем балансы после успешного пополнения (idempotent, принудительно)
          setTimeout(() => {
            fetchBlockchainWalletSolBalance(false) // false = не использовать кеш, загрузить свежий баланс через бэкенд
            // Если пополнение было через SPL токены, обновляем балансы SPL токенов
            if (topupData.payment_method === 'spl') {
              fetchBlockchainWalletSbtcBalance(false)
              fetchBlockchainWalletKwBalance(false)
            }
          }, 3000) // Задержка 3 секунды, чтобы транзакция точно подтвердилась в блокчейне
        } else {
          // Реальная ошибка
          showModal('warning', t('notification.st_attention'),
            t('wallet.topup_error_server'))
        }

        // Удаляем результат из localStorage после обработки (успех или ошибка)
        try {
          localStorage.removeItem('phantom_tx_result')
        } catch {
          // Игнорируем ошибки при удалении из localStorage
        }
      }
    } else {
      // Удаляем результат из localStorage при ошибке подписи
      try {
        localStorage.removeItem('phantom_tx_result')
      } catch {
        // Игнорируем ошибки при удалении из localStorage
      }

      showModal('error', t('notification.st_error'), t('wallet.topup_error_phantom'))
    }
  } catch (err) {
    console.error('Error handling Phantom topup result:', err)
  }
}

// Резервное чтение результата из localStorage (если событие пришло до подписки)
// ТОЧНО КАК В MinerView - просто вызываем handlePhantomTopupResult
function tryConsumePhantomTopupResultFromStorage() {
  try {
    const raw = localStorage.getItem('phantom_tx_result')
    if (!raw) {
      console.log('🔍 WalletView: No phantom_tx_result in localStorage')
      return
    }
    console.log('🔍 WalletView: Found phantom_tx_result in localStorage:', raw)
    localStorage.removeItem('phantom_tx_result')
    const parsed = JSON.parse(raw)
    if (!parsed) {
      console.log('🔍 WalletView: Failed to parse phantom_tx_result')
      return
    }
    console.log('🔍 WalletView: Parsed result:', parsed)
    console.log('🔍 WalletView: asicData:', parsed.asicData)

    // Проверяем, что это транзакция пополнения
    if (parsed.asicData && parsed.asicData.type === 'topup') {
      console.log('🔍 WalletView: This is a topup transaction, calling handlePhantomTopupResult')
      // Эмулируем detail - точно как в MinerView
      handlePhantomTopupResult({ detail: parsed })
    } else {
      console.log('🔍 WalletView: Not a topup transaction, skipping. asicData.type:', parsed.asicData?.type)
    }
  } catch (err) {
    console.error('🔍 WalletView: Error in tryConsumePhantomTopupResultFromStorage:', err)
  }
}

// Загрузка курса при монтировании и изменении типа токена
watch(isChecked, async () => {
  await fetchExchangeRate()
})

// Отслеживаем изменения подключенного кошелька для обновления баланса SOL
// Флаг для предотвращения обновления баланса из watch при обновлении после оплаты
const isUpdatingAfterPayment = ref(false)

watch(() => app.solanaWallet?.publicKey || app.user?.ton_wallet, (newPublicKey, oldPublicKey) => {
  console.log('🔄 Wallet public key changed:', { old: oldPublicKey, new: newPublicKey })

  // Если это обновление после оплаты, пропускаем автоматическое обновление баланса
  if (isUpdatingAfterPayment.value) {
    console.log('⏸️ Skipping balance update from watch (updating after payment)')
    isUpdatingAfterPayment.value = false
    return
  }

  // Останавливаем старый интервал
  stopBalanceUpdateInterval()

  if (newPublicKey) {
    // Загружаем балансы из кеша сразу (для быстрого отображения)
    fetchBlockchainWalletSolBalance(true) // true = использовать кеш
    fetchBlockchainWalletSbtcBalance(true) // Загружаем sBTC баланс
    fetchBlockchainWalletKwBalance(true) // Загружаем kW баланс

    // Запускаем периодическое обновление
    startBalanceUpdateInterval()
  } else {
    blockchainWalletSolBalance.value = 0
    blockchainWalletSbtcBalance.value = 0
    blockchainWalletKwBalance.value = 0
  }
}, { immediate: false })

onMounted(async () => {
  // Обновляем навигацию при монтировании (важно после возврата из Phantom)
  tabs.setTab('wallet')
  tabs.setBackground('#000000')
  document.body.style.background = tabs.background
  
  // Восстанавливаем навигацию (на случай если она была скрыта)
  const mainNav = document.querySelector('.menu')
  if (mainNav) {
    mainNav.removeAttribute('style')
    mainNav.style.display = 'flex'
    mainNav.style.visibility = 'visible'
    mainNav.style.opacity = '1'
    console.log('✅ WalletView: Navigation restored on mount')
  }

  startInfoUpdate()
  await fetchExchangeRate()
  await fetchAllExchangeRates() // Загружаем курсы для обоих токенов для расчета цены в долларах
  // История кошелька
  fetchTopupHistory()

  // Восстанавливаем состояние кошелька из localStorage при монтировании
  // Только если пользователь авторизован и user profile загружен
  // Это важно после возврата из Phantom callback
  const authToken = localStorage.getItem('auth_token')
  const hasUserProfile = app.user && Object.keys(app.user).length > 0

  if (authToken && hasUserProfile) {
    const storedPublicKey = localStorage.getItem('solana_wallet_public_key')
    const storedConnected = localStorage.getItem('solana_wallet_connected') === 'true'
    const backendWallet = app.user?.ton_wallet

    // Восстанавливаем только если состояние соответствует бекенду
    if (storedPublicKey && storedConnected && storedPublicKey === backendWallet && !app.solanaWallet.isConnected) {
      app.setSolanaWallet({
        publicKey: storedPublicKey,
        isConnected: true
      })
      console.log('✅ Wallet state restored from localStorage on mount:', storedPublicKey)
    }
  }

  // Загружаем балансы из подключенного кошелька
  const walletPublicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (walletPublicKey) {
    console.log('🔄 Mount: Loading blockchain wallet balances for:', walletPublicKey)
    // Загружаем из кеша сразу (для быстрого отображения без прыжков)
    fetchBlockchainWalletSolBalance(true) // true = использовать кеш

    // Для SPL токенов проверяем кеш и принудительно обновляем если баланс = 0
    const cachedSbtc = loadSPLBalanceFromCache(walletPublicKey, SBTC_MINT_ADDRESS)
    const cachedKw = loadSPLBalanceFromCache(walletPublicKey, KW_MINT_ADDRESS)

    // Если в кеше 0, принудительно обновляем (без кеша)
    if (cachedSbtc === 0 || cachedSbtc === null) {
      console.log('🔄 Mount: Forcing sBTC balance refresh (cached value is 0 or null)')
      fetchBlockchainWalletSbtcBalance(false) // false = не использовать кеш, принудительное обновление
    } else {
      fetchBlockchainWalletSbtcBalance(true) // Используем кеш если есть реальный баланс
    }

    if (cachedKw === 0 || cachedKw === null) {
      console.log('🔄 Mount: Forcing kW balance refresh (cached value is 0 or null)')
      fetchBlockchainWalletKwBalance(false) // false = не использовать кеш, принудительное обновление
    } else {
      fetchBlockchainWalletKwBalance(true) // Используем кеш если есть реальный баланс
    }

    // Запускаем периодическое обновление балансов
    startBalanceUpdateInterval()
  } else {
    console.log('⚠️ Mount: No wallet public key found')
  }

  // Загружаем курс SOL
  fetchSolPrice(true) // true = использовать кеш
  startSolPriceUpdateInterval()

  // Подписка на событие результата мобильной транзакции
  try {
    window.addEventListener('phantom-tx-result', handlePhantomTopupResult)

    // Слушаем событие обновления баланса после транзакций (из MinerView или других компонентов)
    window.addEventListener('sol-balance-updated', handleSolBalanceUpdated)
  } catch {
    // Игнорируем ошибки при добавлении обработчика событий
  }

  // Резервное чтение, если событие пришло до подписки
  tryConsumePhantomTopupResultFromStorage()

  // И при возврате на страницу
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tryConsumePhantomTopupResultFromStorage()

      // Восстанавливаем состояние кошелька при возврате на страницу
      // Только если пользователь авторизован и user profile загружен
      const authToken = localStorage.getItem('auth_token')
      const hasUserProfile = app.user && Object.keys(app.user).length > 0

      if (authToken && hasUserProfile) {
        const storedPublicKey = localStorage.getItem('solana_wallet_public_key')
        const storedConnected = localStorage.getItem('solana_wallet_connected') === 'true'
        const backendWallet = app.user?.ton_wallet

        // Восстанавливаем только если состояние соответствует бекенду
        if (storedPublicKey && storedConnected && storedPublicKey === backendWallet && !app.solanaWallet.isConnected) {
          app.setSolanaWallet({
            publicKey: storedPublicKey,
            isConnected: true
          })
          console.log('✅ Wallet state restored from localStorage on visibility change:', storedPublicKey)
        }
      }
    }
  })
})

onUnmounted(() => {
  if (controller) {
    controller.abort()
  }
  stopInfoUpdate()
  if (timeoutId) {
    clearTimeout(timeoutId)
    timeoutId = null
  }

  // Останавливаем обновление баланса
  stopBalanceUpdateInterval()

  // Останавливаем обновление курса SOL
  stopSolPriceUpdateInterval()

  // Удаляем обработчик события
  window.removeEventListener('sol-balance-updated', handleSolBalanceUpdated)

  // Remove mobile Phantom result listener
  try {
    window.removeEventListener('phantom-tx-result', handlePhantomTopupResult)
  } catch {
    // Игнорируем ошибки при удалении обработчика событий
  }
})
</script>

<template>
  <InfoModal
    v-if="phantomConfirmOpen"
    :confirm-label="t('wallet.phantom_verification_confirm')"
    :body-html="phantomVerificationMessage"
    @close="handlePhantomConfirm"
  >
    <template #header>{{ t('wallet.phantom_verification_title') }}</template>
  </InfoModal>

  <ModalNew v-if="openModal" :status="modalStatus" :title="modalTitle" :body="modalBody" @close="openModal = false" />
  <WithdrawModal v-if="openWithdraw" @close="getWithdrawResponse" />

  <div class="screen-box" ref="screenBoxRef">
    <h1 class="title">{{ t('wallet.title') }}</h1>
    <div class="balance">
      <div class="ton">
        <div class="left-side">
          <img src="@/assets/SOL.png" width="35px" height="35px" />
          <div class="grouping">
            <h2 class="label">SOL</h2>
            <span class="price">{{ blockchainWalletSolBalanceDisplay }} SOL</span>
          </div>
        </div>
        <span class="current-val">{{ +(+(blockchainWalletSolBalance / 10 ** 9) * +(solPriceUsd || app.prices?.['SOL'] || 0)).toFixed(2) }}
          $</span>
      </div>
      <div class="tbit">
        <div class="left-side">
          <img src="@/assets/sBTC.webp" width="35px" height="35px" />
          <div class="grouping">
            <h2 class="label">SolBitcoin</h2>
            <span class="price">{{ blockchainWalletSbtcBalanceDisplay }} sBTC</span>
          </div>
        </div>
        <span class="current-val">{{
          +(+(blockchainWalletSbtcBalance || 0) * sbtcPriceUsd).toFixed(2)
        }}
          $</span>
      </div>
      <div class="energy">
        <div class="left-side">
          <img src="@/assets/kW_token.png" width="35px" height="35px" />
          <div class="grouping">
            <h2 class="label">{{ t('wallet.energy') }}</h2>
            <span class="price">{{ blockchainWalletKwBalanceDisplay }} kW</span>
          </div>
        </div>
        <span class="current-val">{{
          +(+(blockchainWalletKwBalance || 0) * kwPriceUsd).toFixed(2)
        }}
          $</span>
      </div>
    </div>
    <div class="top-up">
      <h3>{{ t('wallet.topup_title') }}</h3>
      <div class="switch">
        <input v-model="isChecked" label="kW" type="radio" id="kw" name="currency" value="kw" checked />
        <input v-model="isChecked" label="sBTC" type="radio" id="tbtc" name="currency" value="tbtc" />
      </div>
      <div class="topup-form">
        <input v-model="topUpAmount" type="text" inputmode="decimal" :placeholder="t('wallet.topup_placeholder')"
          id="topup-amount" @focus="handleTopUpFocus" />
      </div>
      <div class="topup-buttons">
        <button class="topup-btn" @click="topup" :disabled="!TOPUP_ENABLED || isProcessing || !isAmountValid">
          {{ t('wallet.topup_btn') }}
        </button>
        <button class="buy-btn" @click="topupWithSOL" :disabled="isProcessing || !isAmountValid || calculateSolAmount <= 0">
          {{ buySolText }}
        </button>
      </div>
    </div>
    <div class="user-wallet">
      <h3>{{ t('wallet.user_title') }}</h3>
      <div class="grouping">
        <div class="tbit">
          <div class="left-side">
            <img src="@/assets/sBTC.webp" width="40px" height="40px" />
            <h2 class="amount">{{ +(+app.user.tbtc_wallet).toFixed(2) || 0 }} sBTC</h2>
          </div>
          <button class="disabled" @click="() => {
            modalStatus.value = 'warning'
            modalTitle.value = t('notification.st_attention')
            modalBody.value = t('notification.spend_fbtc_discl')
            openModal.value = true
          }">
            {{ t('wallet.spend_btn') }}
          </button>
          <!-- @click="withdrawTBTC" -->
          <!-- router.push('/wheel')-->
        </div>
        <div class="energy">
          <div class="left-side">
            <img src="@/assets/kW_token.png" width="40px" height="40px" />
            <h2 class="amount">{{ +(+app.user.kw_wallet).toFixed(2) || 0 }} kW</h2>
          </div>
          <button class="disabled" @click="() => {
            modalStatus.value = 'warning'
            modalTitle.value = t('notification.st_attention')
            modalBody.value = t('notification.spend_kw_discl')
            openModal.value = true
          }">
            {{ t('wallet.spend_btn') }}
          </button>
          <!--  router.push('/wheel') -->
        </div>
      </div>
    </div>

    <!-- History -->
    <div class="wallet-history">
      <div class="wallet-history-header">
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
      </div>

      <div v-if="historyError" class="wallet-history-error">{{ historyError }}</div>

      <div v-if="isHistoryLoading" class="wallet-history-loading">Loading...</div>

      <div v-else class="wallet-history-list">
        <template v-if="historyTab === 'topup'">
          <div v-if="!topupHistory.length" class="history-empty">No top ups yet</div>
          <div
            v-for="item in pagedTopupHistory"
            :key="`topup-${item.id}`"
            class="history-item"
          >
            <div class="history-row">
              <div class="history-title">Deposit</div>
              <div class="history-amount positive">
                +{{
                  formatTokenAmount(
                    (item.source || 'inapp').toLowerCase() === 'inapp'
                      ? getNetTopupAmount(item)
                      : item.amount || 0
                  )
                }}
                {{ formatTokenSymbol(item.token_type) }}
              </div>
            </div>
            <div class="history-meta">
              <span
                class="pill source-pill"
                :class="`source-${(item.source || 'inapp').toLowerCase()}`"
              >
                {{ formatSourceLabel(item.source) }}
              </span>
              <span class="date">
                {{ item.created_at ? new Date(item.created_at).toLocaleString() : '' }}
              </span>
            </div>
          </div>
        </template>

        <template v-else>
          <div v-if="!withdrawHistory.length" class="history-empty">No withdrawals yet</div>
          <div
            v-for="item in pagedWithdrawHistory"
            :key="`withdraw-${item.id}`"
            class="history-item history-item-with-actions"
          >
            <div class="history-row">
              <div class="history-title">Withdraw</div>
              <div class="history-amount negative">
                <div class="history-amount-main">
                  -{{ formatTokenAmount(item.token_amount || 0) }}
                  {{ formatTokenSymbol(item.token_type) }}
                </div>
                <div
                  class="history-amount-net"
                  :class="{
                    'history-amount-net-processed': !(item.note && item.note.toLowerCase().includes('canceled')) && item.processed,
                    'history-amount-net-pending': !(item.note && item.note.toLowerCase().includes('canceled')) && !item.processed,
                    'history-amount-net-canceled': item.note && item.note.toLowerCase().includes('canceled')
                  }"
                  v-if="item.commision_percent !== undefined && item.commision_percent !== null"
                >
                  +{{ formatTokenAmount(getNetHistoryAmount(item)) }}
                  {{ formatTokenSymbol(item.token_type) }} to wallet
                </div>
              </div>
            </div>
            <div class="history-meta-with-actions">
              <div class="history-meta">
                <div class="status-with-fee">
                  <span
                    class="pill"
                    :class="{
                      'status-pill-canceled': item.note && item.note.toLowerCase().includes('canceled'),
                      'status-pill-processed': !(
                        item.note && item.note.toLowerCase().includes('canceled')
                      ) && item.processed,
                      'status-pill-pending': !(
                        item.note && item.note.toLowerCase().includes('canceled')
                      ) && !item.processed,
                    }"
                  >
                    {{
                      item.note && item.note.toLowerCase().includes('canceled')
                        ? 'Canceled'
                        : item.processed
                          ? 'Processed'
                          : 'Pending'
                    }}
                  </span>
                  <span
                    class="pill"
                    v-if="item.commision_percent !== undefined"
                  >
                    Fee: {{ (item.commision_percent * 100 || 0).toFixed(1) }}%
                  </span>
                </div>
                <span class="date">
                  {{ item.claimed_at ? new Date(item.claimed_at).toLocaleString() : '' }}
                </span>
              </div>
              <button
                v-if="!item.processed && !(item.note && item.note.toLowerCase().includes('canceled'))"
                class="history-cancel-btn"
                @click="cancelWithdrawal(item)"
              >
                Cancel
              </button>
            </div>
          </div>
        </template>
      </div>

      <div class="wallet-history-pagination" v-if="(historyTab === 'topup' ? topupTotalPages : withdrawTotalPages) > 1">
        <button
          class="history-page-btn"
          :class="{ disabled: historyTab === 'topup' ? topupPage === 1 : withdrawPage === 1 }"
          @click="prevHistoryPage"
        >
          Prev
        </button>
        <span class="history-page-info">
          {{ historyTab === 'topup' ? topupPage : withdrawPage }}
          /
          {{ historyTab === 'topup' ? topupTotalPages : withdrawTotalPages }}
        </span>
        <button
          class="history-page-btn"
          :class="{
            disabled:
              historyTab === 'topup'
                ? topupPage === topupTotalPages
                : withdrawPage === withdrawTotalPages,
          }"
          @click="nextHistoryPage"
        >
          Next
        </button>
      </div>
    </div>
  </div>

  <!-- Processing modal for wallet top-up -->
  <Transition name="fade">
    <div v-if="isProcessing" class="processing-modal-mask" @click.self="false">
      <div class="processing-modal-container" :class="{ 'success-state': topupSuccess }">
        <!-- Processing state -->
        <template v-if="!topupSuccess">
          <div class="processing-spinner-wrapper">
            <div class="processing-spinner"></div>
            <div class="processing-spinner-ring"></div>
          </div>
          <div class="processing-content">
            <h3 class="processing-title">{{ t('wallet.processing_topup') }}</h3>
            <p class="processing-description">{{ t('wallet.processing_topup_description') }}</p>
          </div>
          <div class="processing-pulse"></div>
        </template>

        <!-- Success state -->
        <template v-else-if="topupSuccess && topupData">
          <div class="success-animation-wrapper">
            <div class="success-checkmark">
              <Success :width="80" :height="80" style="color: #31ff80" />
            </div>
            <div class="success-rings">
              <div class="success-ring success-ring-1"></div>
              <div class="success-ring success-ring-2"></div>
              <div class="success-ring success-ring-3"></div>
            </div>
          </div>
          <div class="success-content">
            <h3 class="success-title">{{ t('wallet.topup_complete') }}</h3>
            <div class="success-topup-info">
              <div class="success-balance-info">
                <div class="success-topup-amount">
                  <span class="success-topup-label">{{ t('wallet.topup_amount') }}</span>
                  <span class="success-topup-value">+{{ topupData.amount.toFixed(2) }} {{ topupData.tokenType }}</span>
                </div>
                <div class="success-balance-item">
                  <span class="success-balance-label">{{ t('wallet.balance_before') }}</span>
                  <span class="success-balance-value">{{ topupData.balanceBefore.toFixed(2) }} {{ topupData.tokenType }}</span>
                </div>
                <div class="success-balance-item">
                  <span class="success-balance-label">{{ t('wallet.balance_after') }}</span>
                  <span class="success-balance-value">{{ topupData.balanceAfter.toFixed(2) }} {{ topupData.tokenType }}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="success-particles">
            <div class="particle" v-for="i in 12" :key="i" :style="`--delay: ${i * 0.1}s`"></div>
          </div>
        </template>
      </div>
    </div>
  </Transition>

  <!-- Модальное окно для уведомления о крипто-браузере -->
  <CryptoBrowserModal
    v-if="showCryptoBrowserModal"
    @close="handleCryptoBrowserModalClose"
  />
</template>

<style lang="scss" scoped>
.screen-box {
  position: absolute;
  top: 0;
  width: 100%;
  height: 100vh;
  background: radial-gradient(ellipse 80% 40% at top right, #31ff8050, transparent) #000;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-bottom: 160px;
  overflow-y: scroll;
  -ms-overflow-style: none;
  /* Internet Explorer 10+ */
  scrollbar-width: none;
  /* Firefox */

  &::-webkit-scrollbar {
    display: none;
    /* Safari and Chrome */
  }

  h1 {
    color: #fff;
    font-family: 'Inter' !important;
    font-size: 6vw;
    font-weight: 700;
    margin: 1rem 0 0.7rem 0;
  }
}

.balance {
  width: 90%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  background: #15140850;
  border: 1px solid #ffffff25;
  border-radius: 1rem;
  padding: 0.5rem 1rem;
  margin-bottom: 0.5rem;
  gap: 0.2rem;

  .ton,
  .tbit,
  .energy {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .left-side {
    display: flex;
    align-items: center;
    gap: 1rem;

    .grouping {
      display: flex;
      flex-direction: column;
      font-family: 'Inter' !important;

      .label {
        color: #fff;
        font-size: 5vw;
        font-weight: 600;
      }

      .price {
        color: #ffffff60;
        font-size: 3.5vw;
        font-weight: 400;
      }
    }
  }

  .current-val {
    color: #fff;
    font-family: 'Inter' !important;
    font-size: 6vw;
    font-weight: 700;
  }
}

.top-up {
  width: 90%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  background: #15140850;
  border: 1px solid #ffffff25;
  border-radius: 1rem;
  padding: 1rem;
  margin-bottom: 0.5rem;
  gap: 1rem;
  font-family: 'Inter' !important;

  h3 {
    color: #fff;
    font-weight: 600;
    font-size: 18px;
  }

  .switch {
    position: relative;
    background: transparent;
    border-radius: 0.7rem;
    -webkit-box-shadow: inset 0px 0px 0px 1px #ffffff50;
    -moz-box-shadow: inset 0px 0px 0px 1px #ffffff50;
    box-shadow: inset 0px 0px 0px 1px #ffffff50;

    input {
      width: auto;
      height: 100%;
      -webkit-appearance: none;
      -moz-appearance: none;
      appearance: none;
      outline: none;
      cursor: pointer;
      border-radius: 0.7rem;
      padding: 0.5rem 0.8rem;
      color: #fff;
      font-family: 'Inter' !important;
      font-size: 18px;
      font-weight: 600;
      transition: all 100ms linear;

      &:checked {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd909, #fea400);
        color: #000;
      }

      &:before {
        content: attr(label);
        display: inline-block;
        text-align: center;
        width: 100%;
      }
    }
  }

  .topup-form {
    display: flex;
    width: 100%;
    justify-content: center;
    font-family: 'Inter' !important;

    input {
      width: 100%;
      background: #15140850;
      color: #fff;
      border-radius: 5px;
      -webkit-box-shadow: inset 0px 0px 0px 1px #ffffff25;
      -moz-box-shadow: inset 0px 0px 0px 1px #ffffff25;
      box-shadow: inset 0px 0px 0px 1px #ffffff25;
      padding: 0.5rem 0;
      text-align: center;
      font-family: 'Inter' !important;
      font-size: 16px;
      font-weight: 600;
      outline: none !important;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;

      &::placeholder {
        padding: 10px;
        font-size: 14px;
        font-weight: 400;
      }
    }
  }

  .topup-buttons {
    display: flex;
    width: 100%;
    gap: 0.5rem;
    font-family: 'Inter' !important;

    .topup-btn,
    .buy-btn {
      flex: 1;
      font-size: 16px;
      font-weight: 600;
      height: 40px;
      padding: 0;
      border-radius: 5px;
      text-wrap: nowrap;
      min-width: 0;
      cursor: pointer;
      transition: opacity 0.2s;

      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }

    .topup-btn {
      background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
        linear-gradient(to bottom, #fcd909, #fea400);
      color: #212121;

      &:active {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd90990, #fea40090);
      }

      &.disabled {
        opacity: 0.5;
        cursor: pointer;
      }
    }

    .buy-btn {
      color: #fff;
      background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(152, 81, 236, 1) 50%, rgba(94, 124, 234, 1) 100%);
      border: none;
      position: relative;
      isolation: isolate;

      &::after {
        content: '';
        position: absolute;
        inset: -1px;
        border-radius: 5px;
        background: linear-gradient(270deg, rgba(188, 9, 195, 1) 0%, rgba(18, 60, 210, 1) 100%);
        z-index: -1;
        mask:
          linear-gradient(#fff 0 0) content-box,
          linear-gradient(#fff 0 0);
        mask-composite: exclude;
        -webkit-mask:
          linear-gradient(#fff 0 0) content-box,
          linear-gradient(#fff 0 0);
        -webkit-mask-composite: destination-out;
        padding: 1px;
      }

      &:active {
        opacity: 0.9;
      }
    }
  }
}

.user-wallet {
  width: 90%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  background: #15140850;
  border: 1px solid #ffffff25;
  border-radius: 1rem;
  padding: 1rem;
  gap: 1rem;
  font-family: 'Inter' !important;

  h3 {
    color: #fff;
    font-weight: 600;
    font-size: 18px;
  }

  .grouping {
    width: 100%;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 1rem;

    .tbit,
    .energy {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .left-side {
      display: flex;
      align-items: center;
      gap: 1rem;

      .amount {
        color: #fff;
        font-size: clamp(11px, 4.5vw, 18px);
        font-weight: 600;
      }
    }

    button {
      text-align: center;
      font-size: 16px;
      font-weight: 600;
      height: 40px;
      min-width: 105px;
      width: max-content;
      border-radius: 5px;
      background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
        linear-gradient(to bottom, #fcd909, #fea400);

      &:active {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd90990, #fea40090);
      }

      &.disabled {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd90990, #fea40090);
      }
    }
  }
}

// Processing modal styles
.processing-modal-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 100000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(8px);
  animation: fadeIn 0.3s ease-out;
}

.processing-modal-container {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 90%;
  max-width: 400px;
  padding: 2.5rem 2rem;
  background: radial-gradient(ellipse 80% 40% at top center, rgba(49, 255, 128, 0.15), transparent),
              linear-gradient(135deg, #10151b 0%, #0a0f14 100%);
  border: 1px solid rgba(49, 255, 128, 0.3);
  border-radius: 1.5rem;
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 40px rgba(49, 255, 128, 0.1);
  overflow: hidden;
}

.processing-spinner-wrapper {
  position: relative;
  width: 80px;
  height: 80px;
  margin-bottom: 1.5rem;
}

.processing-spinner {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 64px;
  height: 64px;
  border: 4px solid rgba(49, 255, 128, 0.2);
  border-top: 4px solid #31ff80;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.processing-spinner-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 80px;
  height: 80px;
  border: 2px solid rgba(49, 255, 128, 0.1);
  border-top: 2px solid rgba(49, 255, 128, 0.4);
  border-radius: 50%;
  animation: spin 1.5s linear infinite reverse;
}

.processing-content {
  text-align: center;
  z-index: 2;
}

.processing-title {
  color: #31ff80;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 20px;
  margin: 0 0 0.75rem 0;
  text-shadow: 0 0 10px rgba(49, 255, 128, 0.5);
  letter-spacing: 0.02em;
}

.processing-description {
  color: rgba(255, 255, 255, 0.7);
  font-family: 'Inter' !important;
  font-weight: 400;
  font-size: 14px;
  line-height: 1.5;
  margin: 0;
}

.processing-pulse {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(49, 255, 128, 0.2) 0%, transparent 70%);
  animation: pulse 2s ease-in-out infinite;
  z-index: 0;
}

@keyframes spin {
  0% {
    transform: translate(-50%, -50%) rotate(0deg);
  }
  100% {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

@keyframes pulse {
  0%, 100% {
    opacity: 0.4;
    transform: translate(-50%, -50%) scale(1);
  }
  50% {
    opacity: 0.8;
    transform: translate(-50%, -50%) scale(1.2);
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

// Стили для состояния успеха
.processing-modal-container.success-state {
  border-color: rgba(49, 255, 128, 0.5);
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 60px rgba(49, 255, 128, 0.3);
  background: radial-gradient(ellipse 80% 40% at top center, rgba(49, 255, 128, 0.25), transparent),
              linear-gradient(135deg, #10151b 0%, #0a0f14 100%);
}

.success-animation-wrapper {
  position: relative;
  width: 120px;
  height: 120px;
  margin-bottom: 1.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.success-checkmark {
  position: relative;
  z-index: 3;
  animation: checkmarkScale 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
  filter: drop-shadow(0 0 20px rgba(49, 255, 128, 0.8));
}

.success-rings {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 120px;
  height: 120px;
}

.success-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  border: 2px solid rgba(49, 255, 128, 0.4);
  border-radius: 50%;
  animation: ringExpand 1.5s ease-out infinite;
}

.success-ring-1 {
  width: 80px;
  height: 80px;
  animation-delay: 0s;
}

.success-ring-2 {
  width: 100px;
  height: 100px;
  animation-delay: 0.3s;
}

.success-ring-3 {
  width: 120px;
  height: 120px;
  animation-delay: 0.6s;
}

.success-content {
  text-align: center;
  z-index: 2;
  width: 100%;
}

.success-title {
  color: #31ff80;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 24px;
  margin: 0 0 1.25rem 0;
  text-shadow: 0 0 15px rgba(49, 255, 128, 0.6);
  letter-spacing: 0.02em;
  animation: titleFadeIn 0.5s ease-out 0.3s both;
}

.success-topup-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  animation: contentFadeIn 0.6s ease-out 0.5s both;
}

.success-balance-info {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 0.75rem;
  border: 1px solid rgba(49, 255, 128, 0.2);
}

.success-balance-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: 'Inter' !important;
  font-size: 14px;
}

.success-balance-label {
  color: rgba(255, 255, 255, 0.6);
  font-weight: 400;
}

.success-balance-value {
  color: #fff;
  font-weight: 600;
}

.success-topup-amount {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: 'Inter' !important;
  font-size: 16px;
  padding: 0.75rem 0;
  border-bottom: 1px solid rgba(49, 255, 128, 0.2);
  margin-bottom: 0.5rem;
}

.success-topup-label {
  color: rgba(255, 255, 255, 0.7);
  font-weight: 500;
}

.success-topup-value {
  color: #31ff80;
  font-weight: 700;
  font-size: 18px;
}

.success-particles {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
  z-index: 1;
}

// Wallet history
.wallet-history {
  width: 90%;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  background: #15140850;
  border: 1px solid #ffffff25;
  border-radius: 1rem;
  padding: 1rem;
  font-family: 'Inter' !important;
  color: #fff;
  margin-top: 0.5rem;
  margin-bottom: 0.5rem;
}

.wallet-history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;

  h3 {
    color: #fff;
    font-weight: 600;
    font-size: 18px;
    font-family: 'Inter' !important;
  }
}

.wallet-history-toggle {
  display: flex;
  gap: 0.3rem;

  .asics-shop-toggle-btn {
    padding: 0.35rem 0.9rem;
    border-radius: 999px;
    border: 1px solid #ffffff40;
    background: radial-gradient(ellipse 120% 60% at top center, #ffffff10, transparent),
      linear-gradient(135deg, #10151b 0%, #05070a 100%);
    color: #ffffffb3;
    font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    cursor: pointer;
    transition:
      background 0.16s ease-out,
      color 0.16s ease-out,
      border-color 0.16s ease-out,
      box-shadow 0.16s ease-out,
      transform 0.08s ease-out;

    &.active {
      background: radial-gradient(ellipse 120% 60% at top center, #ffffffaa, transparent),
        linear-gradient(to bottom, #fcd909, #fea400);
      color: #151408;
      border-color: #ffe58a;
      box-shadow:
        0 0 14px rgba(252, 217, 9, 0.45),
        0 0 2px rgba(255, 255, 255, 0.6);
      transform: translateY(-1px);
    }

    &:hover:not(.active) {
      border-color: #ffffff80;
      color: #ffffff;
      box-shadow: 0 0 10px rgba(255, 255, 255, 0.15);
    }
  }
}

.wallet-history-error {
  color: #ff3b59;
  font-size: 13px;
}

.wallet-history-loading {
  color: #ffffff90;
  font-size: 14px;
}

.wallet-history-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.history-item {
  border: 1px solid #ffffff30;
  border-radius: 0.8rem;
  padding: 0.7rem;
  background: #0b1008aa;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.history-item-with-actions {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.history-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
  font-size: 15px;
}

.history-amount.positive {
  color: #31ff80;
}

.history-amount.negative {
  color: #ff8a8a;
}

.history-amount-main {
  font-weight: 600;
}

.history-amount-net {
  font-size: 11px;
  color: #31ff80;
  margin-top: 0.1rem;
}

.history-amount-net-processed {
  color: #31ff80;
}

.history-amount-net-pending,
.history-amount-net-canceled {
  color: #ffffff;
}

.history-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3rem;
  font-size: 12px;
  color: #ffffff90;
}

.history-meta-with-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.pill {
  padding: 0.2rem 0.5rem;
  border: 1px solid #ffffff30;
  border-radius: 0.5rem;
  font-size: 12px;
}

.status-with-fee {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.status-pill-pending {
  background: rgba(255, 176, 76, 0.12);
  border-color: rgba(255, 176, 76, 0.7);
  color: #ffd18a;
}

.status-pill-processed {
  background: rgba(49, 255, 128, 0.12);
  border-color: rgba(49, 255, 128, 0.6);
  color: #6bffae;
}

.status-pill-canceled {
  background: rgba(255, 91, 91, 0.12);
  border-color: rgba(255, 91, 91, 0.7);
  color: #ff9b9b;
}

.source-pill {
  font-weight: 600;
  letter-spacing: 0.03em;
}

.source-inapp {
  background: rgba(49, 255, 128, 0.12);
  border-color: rgba(49, 255, 128, 0.6);
  color: #6bffae;
}

.source-spl {
  background: rgba(255, 176, 76, 0.12);
  border-color: rgba(255, 176, 76, 0.7);
  color: #ffd18a;
}

.source-sol {
  background: radial-gradient(circle at 0% 0%, rgba(138, 255, 255, 0.15), transparent 55%),
    rgba(162, 123, 255, 0.12);
  border-color: rgba(162, 123, 255, 0.7);
  color: #c6b1ff;
}

.history-empty {
  color: #ffffff70;
  font-size: 14px;
}

.history-cancel-btn {
  padding: 0.3rem 0.7rem;
  border-radius: 0.5rem;
  border: 1px solid #ff8a8a;
  background: transparent;
  color: #ff8a8a;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    background: rgba(255, 138, 138, 0.1);
  }
}

.wallet-history-pagination {
  margin-top: 0.4rem;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  font-size: 12px;
  color: #ffffffa0;
}

.history-page-btn {
  padding: 0.2rem 0.7rem;
  border-radius: 999px;
  border: 1px solid #ffffff40;
  background: transparent;
  color: #ffffffcc;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;

  &.disabled {
    opacity: 0.4;
    cursor: default;
  }
}

.history-page-info {
  min-width: 50px;
  text-align: center;
}

.particle {
  position: absolute;
  width: 6px;
  height: 6px;
  background: #31ff80;
  border-radius: 50%;
  top: 50%;
  left: 50%;
  animation: particleFloat 2s ease-out infinite;
  animation-delay: var(--delay);
  box-shadow: 0 0 10px rgba(49, 255, 128, 0.8);
}

.particle:nth-child(1) { transform: translate(-50%, -50%) rotate(0deg) translateY(-60px); }
.particle:nth-child(2) { transform: translate(-50%, -50%) rotate(30deg) translateY(-60px); }
.particle:nth-child(3) { transform: translate(-50%, -50%) rotate(60deg) translateY(-60px); }
.particle:nth-child(4) { transform: translate(-50%, -50%) rotate(90deg) translateY(-60px); }
.particle:nth-child(5) { transform: translate(-50%, -50%) rotate(120deg) translateY(-60px); }
.particle:nth-child(6) { transform: translate(-50%, -50%) rotate(150deg) translateY(-60px); }
.particle:nth-child(7) { transform: translate(-50%, -50%) rotate(180deg) translateY(-60px); }
.particle:nth-child(8) { transform: translate(-50%, -50%) rotate(210deg) translateY(-60px); }
.particle:nth-child(9) { transform: translate(-50%, -50%) rotate(240deg) translateY(-60px); }
.particle:nth-child(10) { transform: translate(-50%, -50%) rotate(270deg) translateY(-60px); }
.particle:nth-child(11) { transform: translate(-50%, -50%) rotate(300deg) translateY(-60px); }
.particle:nth-child(12) { transform: translate(-50%, -50%) rotate(330deg) translateY(-60px); }

@keyframes checkmarkScale {
  0% {
    transform: scale(0);
    opacity: 0;
  }
  50% {
    transform: scale(1.2);
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

@keyframes ringExpand {
  0% {
    width: 60px;
    height: 60px;
    opacity: 1;
  }
  100% {
    width: 140px;
    height: 140px;
    opacity: 0;
  }
}

@keyframes titleFadeIn {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes contentFadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes particleFloat {
  0% {
    opacity: 1;
    transform: translate(-50%, -50%) translateY(0) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -50%) translateY(-80px) scale(0);
  }
}
</style>
