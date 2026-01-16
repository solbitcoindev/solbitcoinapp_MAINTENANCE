<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeMount, onUnmounted, ref, watch } from 'vue';
import LineChart from './LineChart.vue';
import InfoIcon from '@/assets/info_icon.svg'
import asicsSheet, { asicsSaleActive, asicsSalePercent, getAsicPrice, isAsicInSale } from '@/services/data';
import InfoModal from './InfoModal.vue';
// TON disabled
import SpecialPriceModal from './SpecialPriceModal.vue';
import RedirectModal from './RedirectModal.vue';
import ModalNew from './ModalNew.vue';
import { useAppStore } from '@/stores/app';
import { host } from '../../axios.config';
import { useI18n } from 'vue-i18n';
import { solanaWalletService } from '@/services/solana-simple';
import { PHANTOM_VERIFICATION_NOTICE } from '@/config/maintenance';
import confetti from 'canvas-confetti';
const Exit = defineAsyncComponent(() => import('@/assets/exit.svg'))
const Success = defineAsyncComponent(() => import('@/assets/success.svg'))

const props = defineProps({
  tab: String
})

let controller;
const app = useAppStore()
const isProcessing = ref(false)
const purchaseSuccess = ref(false)
const purchasedAsic = ref(null)
const processingType = ref('purchase') // 'purchase' | 'activate' | 'disable'
const openRedirectModal = ref(false)
const openSpecialModal = ref(false)
const redirectLink = ref(null)
const currBuyAsic = ref(null)

// Phantom Verification состояние
const phantomConfirmOpen = ref(false)
const phantomPendingAction = ref(null)

const { t, locale } = useI18n()

// Computed для asicsSaleActive - проверяет флаг от бэкенда, localStorage, затем data.js
const asicsSaleActiveComputed = computed(() => {
  // Сначала проверяем флаг от бэкенда
  const userFlag = app?.user?.asic_sale_active
  if (typeof userFlag === 'boolean') {
    return userFlag
  }
  // Затем проверяем localStorage
  if (typeof window !== 'undefined') {
    const storedFlag = localStorage.getItem('asic_sale_active')
    if (storedFlag !== null) {
      return storedFlag === 'true'
    }
  }
  // В конце используем значение из data.js
  return asicsSaleActive
})

// shopAsics computed - использует функции из data.js для правильного расчета цены
const shopAsics = computed(() => {
  return asicsSheet
    .map((item, idx) => {
      const basePrice = Number(item.price) || 0
      const manualSale = !!item.sale && typeof item.new_price === 'number'
      const globalSale = asicsSaleActiveComputed.value // Computed, который проверяет бэкенд, localStorage и data.js

      // Используем функции из data.js для проверки участия в акции и расчета цены
      // getAsicPrice уже возвращает правильную цену с учетом акции (или без, если ASIC исключен)
      const actualPrice = getAsicPrice(item)

      let saleFlag = manualSale
      let discountPercent = typeof item.perc === 'number' ? item.perc : null
      let discountedPrice = typeof item.new_price === 'number' ? Number(item.new_price) : null

      // Если глобальная акция активна и ASIC участвует в акции
      if (item.shop && globalSale && isAsicInSale(item)) {
        saleFlag = true
        discountPercent = asicsSalePercent // Константа из data.js, не ref
        discountedPrice = actualPrice // Используем цену из getAsicPrice (уже с учетом скидки)
      } else if (item.shop && globalSale && manualSale) {
        // Если есть индивидуальная акция
        saleFlag = true
        discountPercent = typeof item.perc === 'number' ? item.perc : asicsSalePercent
        discountedPrice = typeof item.new_price === 'number' ? Number(item.new_price) : actualPrice
      } else if (saleFlag) {
        if (discountedPrice === null) {
          discountedPrice = actualPrice
        }
        if (discountPercent === null) {
          discountPercent = asicsSalePercent
        }
      }

      // payablePrice - это актуальная цена с учетом всех акций
      // getAsicPrice уже возвращает правильную цену (со скидкой или без, в зависимости от ASIC)
      const payablePrice = saleFlag && discountedPrice !== null
        ? discountedPrice
        : actualPrice // Используем actualPrice (getAsicPrice уже учел все условия)

      return {
        ...item,
        index: idx,
        sale: saleFlag,
        perc: saleFlag ? discountPercent : item.perc,
        new_price: saleFlag ? discountedPrice : item.new_price,
        original_price: basePrice,
        payablePrice,
        requiresModal: manualSale,
      }
    })
    .filter(item => item.shop)
})

const getShopAsicByIndex = (idx) => shopAsics.value.find(entry => entry.index === idx)

const getRarityColor = (rarity) => {
  switch ((rarity || '').toLowerCase()) {
    case 'rare':
      return '#009600'
    case 'epic':
      return '#0918E9'
    case 'legendary':
      return '#E98509'
    case 'mythic':
      return '#6B25A1'
    case 'common':
    default:
      return '#5D625E'
  }
}

// Функция для обновления баланса SOL после транзакции
async function updateSolBalanceAfterTransaction() {
  const publicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (!publicKey) {
    console.log('⏸️ Skipping balance update: no public key')
    return
  }

  try {
    console.log('🔄 Updating SOL balance after transaction (backend):', publicKey.substring(0, 8) + '...')
    const balance = await solanaWalletService.getSolBalance(publicKey)
    const solAmount = balance / 10 ** 9
    console.log('✅ Balance updated after transaction:', { lamports: balance, sol: solAmount })

    app.setSolBalance(balance)

    window.dispatchEvent(new CustomEvent('sol-balance-updated', {
      detail: { balance, publicKey }
    }))
  } catch (error) {
    console.error('❌ Error updating SOL balance after transaction:', error)
  }
}

// Phantom Verification функция
const openPhantomConfirmation = (action) => {
  phantomPendingAction.value = action
  phantomConfirmOpen.value = true
}

const phantomConfirmResponse = (confirmed) => {
  phantomConfirmOpen.value = false
  if (confirmed && phantomPendingAction.value) {
    phantomPendingAction.value()
  }
  phantomPendingAction.value = null
}

// Цена sBTC с DEXScreener
const sbtcPriceUsd = ref(0)
const sbtcPriceLoading = ref(false)

// Цена kW с DEXScreener
const kwPriceUsd = ref(0)
const kwPriceLoading = ref(false)

// Баланс sBTC токенов для майнинга
const sbtcMiningBalance = ref(0)
const sbtcMiningBalanceLoading = ref(false)

// Адреса для трекинга баланса sBTC
const SBTC_MINING_WALLET = 'CvRzBFCMHpvshw9kRuc3m3TsiYFRrFETp8HRmuJJfM2y'
const SBTC_MINT_ADDRESS = 'Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4'

// Соотношения для расчета цен (только Raydium)
const KW_PER_SOL = 457000 // 1 SOL = 457000 kW

// Курс SOL/USD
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
      const now = Date.now()
      const cacheAge = now - timestamp

      // Если кеш не старше 5 минут, используем его
      if (cacheAge < SOL_PRICE_UPDATE_INTERVAL) {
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

// Computed для получения цены kW с fallback на расчет из SOL
const kwPriceUsdComputed = computed(() => {
  // Если есть цена с DEXScreener, используем её
  if (kwPriceUsd.value > 0) {
    return kwPriceUsd.value
  }
  // Fallback: рассчитываем из SOL цены
  if (!solPriceUsd.value || solPriceUsd.value === 0) return 0
  // (1 kW / 457000 kW) * цена_SOL_USD = цена за 1 kW в USD
  return (1 / KW_PER_SOL) * solPriceUsd.value
})

// Функция для получения цены kW с DEXScreener API
const fetchKwPrice = async () => {
  if (kwPriceLoading.value) return
  kwPriceLoading.value = true
  try {
    // DEXScreener API для Solana пары kW/SOL
    // Pair address: dw4ulkpb3tvrfuuynvainmzyck85c4zlffaievxuduxf
    const response = await fetch('https://api.dexscreener.com/latest/dex/pairs/solana/dw4ulkpb3tvrfuuynvainmzyck85c4zlffaievxuduxf', {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    })

    if (response.ok) {
      const data = await response.json()
      const pair = data?.pairs?.[0]
      if (pair?.priceUsd) {
        kwPriceUsd.value = parseFloat(pair.priceUsd)
        console.log('✅ kW price from DEXScreener:', kwPriceUsd.value)
      }
    }
  } catch (error) {
    console.error('❌ Error fetching kW price from DEXScreener:', error)
  } finally {
    kwPriceLoading.value = false
  }
}

// Функция для получения цены sBTC с DEXScreener API
const fetchSbtcPrice = async () => {
  if (sbtcPriceLoading.value) return
  sbtcPriceLoading.value = true
  try {
    // DEXScreener API для Solana пары sBTC/SOL
    // Pair address: 4pwynfhs4ucnsae4sozpl5xmdqnl7untcqangf2nnrtj
    const response = await fetch('https://api.dexscreener.com/latest/dex/pairs/solana/4pwynfhs4ucnsae4sozpl5xmdqnl7untcqangf2nnrtj', {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    })

    if (response.ok) {
      const data = await response.json()
      const pair = data?.pairs?.[0]
      if (pair?.priceUsd) {
        sbtcPriceUsd.value = parseFloat(pair.priceUsd)
        console.log('✅ sBTC price from DEXScreener:', sbtcPriceUsd.value)
      }
    }
  } catch (error) {
    console.error('❌ Error fetching sBTC price from DEXScreener:', error)
  } finally {
    sbtcPriceLoading.value = false
  }
}

// Функция для получения баланса sBTC токенов из кошелька для майнинга
// Использует бэкенд API (API ключ Helius скрыт от клиента)
const fetchSbtcMiningBalance = async () => {
  if (sbtcMiningBalanceLoading.value) return
  sbtcMiningBalanceLoading.value = true
  try {
    // Используем бэкенд API для получения баланса SPL токена
    // Backend uses Helius with API key (hidden from client)
    const result = await solanaWalletService.getSPLTokenBalance(
      SBTC_MINING_WALLET,
      SBTC_MINT_ADDRESS,
      9 // decimals для sBTC
    )

    if (result && result.balance !== null && result.balance !== undefined) {
      sbtcMiningBalance.value = parseFloat(result.balance)
      console.log('✅ sBTC mining balance from backend:', sbtcMiningBalance.value)
    } else {
      console.warn('⚠️ Token account not found or has zero balance')
      sbtcMiningBalance.value = 0
    }
  } catch (error) {
    console.error('❌ Error fetching sBTC mining balance from backend:', error)
    // При ошибке используем значение с бэкенда (из dashboard)
    sbtcMiningBalance.value = null
  } finally {
    sbtcMiningBalanceLoading.value = false
  }
}

const scrollView = ref(null)
const energizerOnScreen = ref(null)
const minerOnScreen = ref(null)
const investorOnScreen = ref(null)
const activeSection = ref('energizer')

const handleScroll = () => {
  if (!scrollView.value) return

  const sections = [
    { ref: energizerOnScreen, name: 'energizer' },
    { ref: minerOnScreen, name: 'miner' },
    { ref: investorOnScreen, name: 'investor' }
  ]

  const scrollTop = scrollView.value.scrollTop
  const containerHeight = scrollView.value.clientHeight

  // Знаходимо яка секція найбільше видима
  let maxVisibleSection = null
  let maxVisibleArea = 0

  sections.forEach(section => {
    if (section.ref.value) {
      const elementTop = section.ref.value.offsetTop - scrollView.value.offsetTop
      const elementHeight = section.ref.value.offsetHeight
      const elementBottom = elementTop + elementHeight

      // Обчислюємо видиму частину секції
      const visibleTop = Math.max(scrollTop, elementTop)
      const visibleBottom = Math.min(scrollTop + containerHeight, elementBottom)
      const visibleArea = Math.max(0, visibleBottom - visibleTop)

      // Якщо ця секція більше видима, оновлюємо активну
      if (visibleArea > maxVisibleArea) {
        maxVisibleArea = visibleArea
        maxVisibleSection = section.name
      }
    }
  })

  if (maxVisibleSection) {
    activeSection.value = maxVisibleSection
  }
}

// Throttle функція для оптимізації скролінга
let scrollTimeout = null
const throttledHandleScroll = () => {
  if (scrollTimeout) return

  scrollTimeout = setTimeout(() => {
    handleScroll()
    scrollTimeout = null
  }, 16) // ~60fps
}

const scrollToSection = async (sectionRef) => {
  await nextTick()

  if (sectionRef && scrollView.value) {
    sectionRef.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    })
  }
}

const currFilter = ref('all_time')
const timeout_id = ref(null)
const openInfoModal = ref(false)


const revealBuy = ref(null)

const setReveal = (asic) => {
  if (timeout_id.value) {
    clearTimeout(timeout_id.value)
    timeout_id.value = null
  }
  revealBuy.value = asic
  timeout_id.value = setTimeout(() => { revealBuy.value = null }, 5000)
}

const openModal = ref(false)
const modalStatus = ref('')
const modalTitle = ref('')
const modalBody = ref('')

const showModal = (status, title, body) => {
  console.log('📢 showModal called:', { status, title, body })
  modalStatus.value = status
  modalTitle.value = title
  modalBody.value = body
  openModal.value = true
  console.log('📢 Modal state after setting:', {
    openModal: openModal.value,
    modalStatus: modalStatus.value,
    modalTitle: modalTitle.value,
    modalBody: modalBody.value
  })
}

const setFilter = (filter) => {
  if (currFilter.value == filter) {
    return
  } else {
    currFilter.value = filter
  }
}

// const scrollToTop = () => {
//   scrollView.value.scrollTo({ top: 0, behavior: 'smooth' });
// };

function formatNumber(value) {
  if (value >= 1000000) {
    return (value / 1000000).toFixed(3).replace(/\.?0+$/, '') + 'm';
  } else if (value >= 1000) {
    return (value / 1000).toFixed(3).replace(/\.?0+$/, '') + 'k';
  } else {
    return value.toString();
  }
}

const imagePathAsics = (asic) => {
  const com = computed(
    () => new URL(`../assets/asics/${asic?.toString().toUpperCase()}.webp`, import.meta.url).href,
  )
  return com
}

const allStations = [...new Set(app.stations?.storage_configs?.map((el) => el?.station_type))].slice(4)

const imagePath = (val) => {
  const res = computed(() => {
    return new URL(`../assets/${val}-3.webp`, import.meta.url).href
  })
  return res.value
}

const buyAsics = async (item, price, link, sale, shop = true) => {
  if (!shop) {
    return
  }
  // Если есть link - редиректим на внешний сайт
  if (link) {
    window.open(link, '_blank')
    return
  }
  const displayAsic = getShopAsicByIndex(item)

  console.log('🛒 buyAsics called:', {
    item,
    price,
    displayAsic: displayAsic ? { name: displayAsic.name, payablePrice: displayAsic.payablePrice, sale: displayAsic.sale } : null,
    sale,
    shop
  })

  if (sale) {
    const baseAsic = displayAsic || asicsSheet[item]
    currBuyAsic.value = {
      ...baseAsic,
      index: item,
      price: baseAsic?.original_price ?? baseAsic?.price,
      new_price: baseAsic?.new_price ?? price,
      perc: baseAsic?.perc ?? asicsSalePercent,
      payablePrice: baseAsic?.payablePrice ?? price,
    }
    openSpecialModal.value = true
    return
  }
  if (isProcessing.value) return

  // Проверяем подключение Solana кошелька
  console.log('Wallet connection check:', {
    storeConnected: app.solanaWallet.isConnected,
    storePublicKey: app.solanaWallet.publicKey,
    phantomExists: !!window.solana,
    phantomConnected: window.solana?.isConnected,
    phantomPublicKey: window.solana?.publicKey?.toString()
  })

  if (!app.solanaWallet.isConnected) {
    showModal('warning', t('notification.st_attention'), t('notification.unconnected'))
    return
  }

  // Проверяем баланс SOL перед покупкой
  // Используем актуальную цену из displayAsic, если она доступна
  const actualPrice = displayAsic?.payablePrice ?? price
  const currentBalance = app.getSolBalanceFromCache()
  const requiredAmount = actualPrice
  const transactionFee = 0.000005 // Примерная комиссия за транзакцию в SOL
  const totalRequired = requiredAmount + transactionFee

  console.log('🔍 Balance check:', {
    currentBalance,
    price,
    actualPrice,
    displayAsicPrice: displayAsic?.payablePrice,
    requiredAmount,
    transactionFee,
    totalRequired,
    isInsufficient: currentBalance < totalRequired
  })

  if (currentBalance < totalRequired) {
    const available = currentBalance.toFixed(4)
    const required = totalRequired.toFixed(4)

    // Формируем сообщение в том же формате, что и в solana-simple.js
    const errorMessage = `Insufficient balance. Available: ${available} SOL, Required: ${required} SOL (including fees)`

    console.log('⚠️ Insufficient balance, showing modal:', errorMessage)
    showModal('error', t('notification.st_error'), errorMessage)
    return
  }

  const executePurchase = async () => {
    isProcessing.value = true
    processingType.value = 'purchase'
    purchaseSuccess.value = false
    purchasedAsic.value = null
    try {
      const recipientAddress = '8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v'
      const asicData = asicsSheet[item]
      // Используем актуальную цену с учетом акции
      const finalPrice = displayAsic?.payablePrice ?? actualPrice ?? price

      console.log('Покупка ASIC:', asicData.name, 'за', finalPrice, 'SOL (original price:', price, ', actualPrice:', actualPrice, ')')
      console.log('Текущий баланс:', currentBalance, 'SOL, требуется:', totalRequired, 'SOL')

      const transactionResult = await solanaWalletService.sendSolanaTransaction(
        recipientAddress,
        finalPrice,
        asicData
      )

      if (transactionResult.success) {
        console.log('✅ Solana транзакция успешна:', transactionResult.signature)
        console.log('Transaction signature type:', typeof transactionResult.signature)
        console.log('Transaction signature value:', transactionResult.signature)

        try {
          let signature = transactionResult.signature
          if (typeof signature !== 'string') {
            signature = signature.signature || signature.toString()
            console.log('Converted signature to string:', signature)
          }

          const purchaseData = {
            asic_name: asicData.name,
            asic_price: finalPrice,
            transaction_signature: signature,
            asic_index: item,
            asic_data: {
              hash_rate: asicData.hash_rate,
              consumption: asicData.consumption,
              speed: asicData.speed,
              rarity: asicData.rarity
            }
          }

          console.log('Sending purchase data to backend:', purchaseData)
          const backendResponse = await host.post('asic-purchase-success/', purchaseData)

          if (backendResponse.status === 200) {
            // Сохраняем данные о купленном ASIC для показа в модалке успеха
            purchasedAsic.value = {
              name: asicData.name,
              rarity: asicData.rarity,
              hashRate: asicData.hash_rate,
              speed: asicData.speed,
              consumption: asicData.consumption,
              signature: typeof signature === 'string' ? signature : signature.signature || 'unknown'
            }

            // Переключаемся на состояние успеха
            purchaseSuccess.value = true

            // Запускаем confetti анимацию
            confetti({
              particleCount: 100,
              spread: 70,
              origin: { y: 0.6 },
              colors: ['#31ff80', '#fcd909', '#14F195'],
              zIndex: 100001
            })

            await app.initUser()

            // Обновляем баланс SOL после успешной покупки ASIC (принудительно через бэкенд)
            setTimeout(() => {
              updateSolBalanceAfterTransaction()
            }, 3000) // Задержка 3 секунды, чтобы транзакция точно подтвердилась в блокчейне

            // Автоматически закрываем модалку успеха через 3 секунды
            setTimeout(() => {
              purchaseSuccess.value = false
              isProcessing.value = false
              purchasedAsic.value = null
            }, 3000)
          } else {
            purchaseSuccess.value = false
            purchasedAsic.value = null
            showModal('warning', t('notification.st_attention'),
              t('wallet.topup_error_server'))
          }
        } catch (backendError) {
          console.error('Ошибка при отправке данных на бэкенд:', backendError)
          purchaseSuccess.value = false
          purchasedAsic.value = null
          showModal('warning', t('notification.st_attention'),
            t('wallet.topup_error_server'))
        }
      } else {
        console.error('❌ Solana транзакция не удалась:', transactionResult.error)
        purchaseSuccess.value = false
        purchasedAsic.value = null
        // Проверяем, является ли ошибка недостаточным балансом
        const errorMsg = transactionResult.error || ''
        if (errorMsg.toLowerCase().includes('insufficient balance') || errorMsg.toLowerCase().includes('insufficient funds')) {
          // Если ошибка содержит детали о балансе (Available/Required), показываем полное сообщение
          if (errorMsg.includes('Available') && errorMsg.includes('Required')) {
            showModal('error', t('notification.st_error'), errorMsg)
          } else {
            showModal('error', t('notification.st_error'),
              t('notification.insufficient_funds'))
          }
        } else {
          showModal('error', t('notification.st_error'),
            t('asic_shop.purchase_error', { error: errorMsg }))
        }
      }
    } catch (err) {
      console.error('Общая ошибка при покупке ASIC:', err)
      purchaseSuccess.value = false
      purchasedAsic.value = null
      // Проверяем, является ли ошибка недостаточным балансом
      const errorMsg = err.message || ''
      if (errorMsg.toLowerCase().includes('insufficient balance') || errorMsg.toLowerCase().includes('insufficient funds')) {
        // Если ошибка содержит детали о балансе (Available/Required), показываем полное сообщение
        if (errorMsg.includes('Available') && errorMsg.includes('Required')) {
          showModal('error', t('notification.st_error'), errorMsg)
        } else {
          showModal('error', t('notification.st_error'),
            t('notification.insufficient_funds'))
        }
      } else {
        showModal('error', t('notification.st_error'),
          errorMsg || t('notification.failed_transaction'))
      }
    } finally {
      if (!purchaseSuccess.value) {
        isProcessing.value = false
      }
    }
  }

  // Проверка Phantom Verification перед покупкой
  if (PHANTOM_VERIFICATION_NOTICE) {
    openPhantomConfirmation(() => executePurchase())
    return
  }

  await executePurchase()
}

// const fetchkwPerTbtc = async () => {
//   controller = new AbortController();
//   try {
//     const response = await host.get('gecko/v2/networks/ton/pools/EQAlKqUCLVveQUakwzyyXl-mr1OvLNpkiI1LkjLDeIpfH74i/', { signal: controller.signal });
//     app.setKwPerTbtc(+(+response?.data?.data?.attributes?.base_token_price_quote_token).toFixed(2) || 'N/A')
//   } catch (err) {
//     app.setKwPerTbtc('N/A')
//     console.error(err);
//   } finally {
//     controller = null;
//   }
// }

// Функция для форматирования числа без лишних нулей
const formatDecimal = (num) => {
  return parseFloat(num.toFixed(2)).toString()
}

const getSign = (value, side) => {
  if (side == 'energizer') {
    if (value >= 100000000000000 && value < 99900000000000) {
      const formatted = formatDecimal(value / 1000000000000000)
      return { num: +formatted, val: `${formatted} eW/h`, sign: 'eW/h' };
    } else if (value >= 100000000000 && value < 99900000000000) {
      const formatted = formatDecimal(value / 1000000000000)
      return { num: +formatted, val: `${formatted} pW/h`, sign: 'pW/h' };
    } else if (value >= 100000000 && value < 99900000000) {
      const formatted = formatDecimal(value / 1000000000)
      return { num: +formatted, val: `${formatted} tW/h`, sign: 'tW/h' };
    } else if (value >= 100000 && value < 99900000) {
      const formatted = formatDecimal(value / 1000000)
      return { num: +formatted, val: `${formatted} gW/h`, sign: 'gW/h' };
    } else if (value >= 100 && value < 99900) {
      const formatted = formatDecimal(value / 1000)
      return { num: +formatted, val: `${formatted} mW/h`, sign: 'mW/h' };
    } else {
      const formatted = formatDecimal(value)
      return { num: +formatted, val: `${formatted} kW/h`, sign: 'kW/h' };
    }
  }
  if (side == 'miner') {
    // Значения network_hashrate приходят уже в Th/s (терахешах в секунду)
    // Поэтому для значений >= 100 и < 99900 не делим на 1000
    if (value >= 100000000 && value < 99900000000) {
      const formatted = formatDecimal(value / 1000000000)
      return { num: +formatted, val: `${formatted} Eh/s`, sign: 'Eh/s' };
    } else if (value >= 100000 && value < 99900000) {
      const formatted = formatDecimal(value / 1000000)
      return { num: +formatted, val: `${formatted} Ph/s`, sign: 'Ph/s' };
    } else if (value >= 100 && value < 99900) {
      // Значение уже в Th/s, не делим на 1000
      const formatted = formatDecimal(value)
      return { num: +formatted, val: `${formatted} Th/s`, sign: 'Th/s' };
    } else if (value >= 0.1 && value < 99.9) {
      const formatted = formatDecimal(value)
      return { num: +formatted, val: `${formatted} Gh/s`, sign: 'Gh/s' };
    } else if (value >= 0.0001 && value < 0.099) {
      const formatted = formatDecimal(value * 1000)
      return { num: +formatted, val: `${formatted} Mh/s`, sign: 'Mh/s' };
    } else {
      const formatted = formatDecimal(value * 1000000)
      return { num: +formatted, val: `${formatted} h/s`, sign: 'h/s' };
    }
  }
  else {
    return '&#8734'
  }
};

// Обработка ответа от SpecialPriceModal
const specialModalResponse = async (res) => {
  openSpecialModal.value = false
  if (res.check && currBuyAsic.value) {
    await buyAsics(
      currBuyAsic.value?.index ?? asicsSheet.findIndex((el) => el.name == currBuyAsic.value.name),
      currBuyAsic.value?.payablePrice ?? currBuyAsic.value?.new_price ?? currBuyAsic.value?.price,
      undefined,
      false,
      true,
    )
  }
}

const emit = defineEmits(['close'])
const emitClose = () => {
  emit('close')
}
const checkScreen = (screen) => {
  switch (screen) {
    case 'energizer':
      scrollToSection(energizerOnScreen.value)
      break
    case 'miner':
      scrollToSection(minerOnScreen.value)
      break
    case 'investor':
      scrollToSection(investorOnScreen.value)
      break
    default:
      break
  }
}

function getPriceRange(stationType) {
  // Фільтруємо конфігурації за типом станції
  const stations = app?.stations?.storage_configs?.filter(config => config.station_type === stationType);

  // Знаходимо максимальні ненульові значення для min_ton_price і max_ton_price
  let minTonPrice = 0;
  let maxTonPrice = 0;

  stations.forEach(station => {
    if (station.min_ton_price > minTonPrice) {
      minTonPrice = station.min_ton_price;
    }
    if (station.max_ton_price > maxTonPrice) {
      maxTonPrice = station.max_ton_price;
    }
  });

  // Форматуємо результат
  return `${minTonPrice} - ${maxTonPrice}`;
}

async function fetchChart() {
  controller = new AbortController();
  try {
    await host.get(`all-charts-dashboard/?filter_type=${currFilter.value}`, { signal: controller.signal }).then((res) => {
      if (res.status == 200) {
        app.setDashboard(res.data)
        // Отладка: логируем последнее значение network_hashrate
        const networkHashrate = res.data?.network_hashrate
        if (networkHashrate && networkHashrate.length > 0) {
          const lastValue = networkHashrate[networkHashrate.length - 1]?.value
          console.log('📊 Dashboard network_hashrate:', {
            filter: currFilter.value,
            lastValue,
            formatted: getSign(lastValue || 0, 'miner').val,
            allValues: networkHashrate.map(el => ({ date: el.date, value: el.value }))
          })
        }
      }
    })
  } catch (err) {
    console.log(err)
  } finally {
    controller = null
  }
}

let sbtcPriceInterval = null
let sbtcBalanceInterval = null
let kwPriceInterval = null

onBeforeMount(() => {
  fetchChart()
  fetchSbtcPrice()
  fetchKwPrice()
  fetchSolPrice() // Загружаем цену SOL для расчета цены kW
  // Небольшая задержка для загрузки solanaWeb3
  setTimeout(() => {
    fetchSbtcMiningBalance()
  }, 500)
  // Обновляем цену sBTC каждые 5 минут
  sbtcPriceInterval = setInterval(() => {
    fetchSbtcPrice()
  }, 5 * 60 * 1000)
  // Обновляем цену kW каждые 5 минут
  kwPriceInterval = setInterval(() => {
    fetchKwPrice()
  }, 5 * 60 * 1000)
  // Обновляем цену SOL каждые 5 минут
  solPriceUpdateInterval = setInterval(() => {
    fetchSolPrice(false) // false = не использовать кеш, обновить с API
  }, SOL_PRICE_UPDATE_INTERVAL)
  // Обновляем баланс sBTC каждые 2 минуты
  sbtcBalanceInterval = setInterval(() => {
    fetchSbtcMiningBalance()
  }, 2 * 60 * 1000)
})

// onMounted(() => {
//   fetchkwPerTbtc()
// })

onUnmounted(() => {
  if (controller) {
    controller.abort()
  }
  if (sbtcPriceInterval) {
    clearInterval(sbtcPriceInterval)
    sbtcPriceInterval = null
  }
  if (kwPriceInterval) {
    clearInterval(kwPriceInterval)
    kwPriceInterval = null
  }
  if (solPriceUpdateInterval) {
    clearInterval(solPriceUpdateInterval)
    solPriceUpdateInterval = null
  }
  if (sbtcBalanceInterval) {
    clearInterval(sbtcBalanceInterval)
    sbtcBalanceInterval = null
  }
})

watch(currFilter, async () => {
  await fetchChart()
}, { immediate: true })
</script>

<template>
  <RedirectModal v-if="openRedirectModal" :link="redirectLink" @close="openRedirectModal = false" />
  <SpecialPriceModal v-if="openSpecialModal" :saleAsic="currBuyAsic" @close="specialModalResponse" />
  <InfoModal v-if="openInfoModal" @close="openInfoModal = !openInfoModal">
    <template #modal-body>
      {{ t('dashboard.profit_modal') }}
    </template>
  </InfoModal>

  <!-- Processing/Success Modal -->
  <div v-if="isProcessing" class="processing-modal-mask" @click.self="false">
    <div class="processing-modal-container" :class="{ 'success-state': purchaseSuccess }">
      <!-- Processing state -->
      <template v-if="!purchaseSuccess">
        <div class="processing-spinner-wrapper">
          <div class="processing-spinner"></div>
          <div class="processing-spinner-ring"></div>
        </div>
        <div class="processing-content">
          <h3 class="processing-title">
            <template v-if="processingType === 'purchase'">{{ t('asic_shop.processing_purchase') }}</template>
          </h3>
          <p class="processing-description">
            <template v-if="processingType === 'purchase'">{{ t('asic_shop.processing_description') }}</template>
          </p>
        </div>
        <div class="processing-pulse"></div>
      </template>

      <!-- Success state for ASIC purchase -->
      <template v-else-if="purchaseSuccess && purchasedAsic">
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
          <h3 class="success-title">{{ t('asic_shop.purchase_complete') }}</h3>
          <div class="success-asic-info">
            <div class="success-asic-name">{{ purchasedAsic.name }}</div>
            <div class="success-asic-details">
              <span class="success-detail-item">
                <span class="success-detail-label">{{ t('asic_shop.hashrate') }}</span>
                <span class="success-detail-value">
                  {{ purchasedAsic.hashRate >= 1000
                    ? (purchasedAsic.hashRate / 1000) + ` ${t('common.per_s', { value: 'Gh' })}`
                    : purchasedAsic.hashRate + ` ${t('common.per_s', { value: 'Mh' })}`
                  }}
                </span>
              </span>
              <span class="success-detail-item">
                <span class="success-detail-label">{{ t('asic_shop.mining_speed') }}</span>
                <span class="success-detail-value">{{ purchasedAsic.speed }} {{ t('common.per_d', { value: 'sBTC' }) }}</span>
              </span>
              <span class="success-detail-item">
                <span class="success-detail-label">{{ t('asic_shop.consumption') }}</span>
                <span class="success-detail-value">{{ purchasedAsic.consumption }} {{ t('common.per_h', { value: 'kW' }) }}</span>
              </span>
            </div>
            <div class="success-rarity-badge" :style="`background-color: ${getRarityColor(purchasedAsic.rarity)}`">
              {{ t(`asic_shop.${(purchasedAsic.rarity || 'Common').toLowerCase()}`) }}
            </div>
          </div>
        </div>
        <div class="success-particles">
          <div class="particle" v-for="i in 12" :key="i" :style="`--delay: ${i * 0.1}s`"></div>
        </div>
      </template>
    </div>
  </div>

  <!-- Notification Modal -->
  <ModalNew v-if="openModal" :status="modalStatus" :title="modalTitle" :body="modalBody" @close="openModal = false" />

  <!-- Phantom Verification Modal -->
  <ModalNew v-if="phantomConfirmOpen" @close="phantomConfirmResponse(false)">
    <template #modal-header>
      <h2>{{ t('wallet.phantom_verification_title') }}</h2>
    </template>
    <template #modal-body>
      <div v-html="t('wallet.phantom_verification_message')"></div>
    </template>
    <template #modal-footer>
      <button class="btn-secondary" @click="phantomConfirmResponse(false)">
        {{ t('common.cancel') }}
      </button>
      <button class="btn-primary" @click="phantomConfirmResponse(true)">
        {{ t('wallet.proceed_anyway') }}
      </button>
    </template>
  </ModalNew>
  <div class="dashboard-modal"
    :class="{ energ: props.tab == 'energizer', mine: props.tab == 'miner', inv: props.tab == 'investor' }">
    <div class="top-panel">
      <!-- TON tracking disabled -->
      <!-- <div class="ton"></div> -->
      <h1>{{ t('general.top_nav.dashboard') }}</h1>
      <button class="close" @click="emitClose">
        <Exit :width="16" style="color: #fff" />
      </button>
    </div>
    <div id="firstFilter" class="filter-switch">
      <input :checked="activeSection == 'energizer'" @change="checkScreen('energizer')" id="option1" name="options"
        type="radio" />
      <label class="option" for="option1">{{ t('dashboard.main') }}</label>
      <input :checked="activeSection == 'miner'" @change="checkScreen('miner')" id="option2" name="options"
        type="radio" />
      <label class="option" for="option2">{{ t('dashboard.asics') }}</label>
      <input :checked="activeSection == 'investor'" @change="checkScreen('investor')" id="option3" name="options"
        type="radio" />
      <label class="option" for="option3">{{ t('dashboard.stations') }}</label>
      <span class="background"></span>
    </div>
    <div class="scrollable-area" ref="scrollView" @scroll="throttledHandleScroll">
      <div ref="energizerOnScreen" class="main-dash" data-section="energizer">
        <ul class="filters">
          <li class="sort-pill" :class="{ selected: currFilter !== null && currFilter == 'week' }"
            @click="setFilter('week')">{{ t('common.week') }}</li>
          <li class="sort-pill" :class="{ selected: currFilter !== null && currFilter == 'month' }"
            @click="setFilter('month')">{{ t('common.month') }}</li>
          <li class="sort-pill" :class="{ selected: currFilter !== null && currFilter == 'all_time' }"
            @click="setFilter('all_time')">{{ t('common.all_time') }}</li>
        </ul>
        <div class="charts">
          <div class="chart-item">
            <div class="chart-item-line">
              <LineChart :chart-config="{
                is_mine: false,
                symb: ` ${getSign(Math.max(...app?.dashboard?.station_power?.map(el => el.value)), 'energizer').sign}`,
                data: app?.dashboard?.station_power?.map(el => ({ ...el, value: getSign(el.value, 'energizer').num }))
              }" />
            </div>
            <div class="chart-item-info">
              <span class="chart-item-info-title">{{ t('dashboard.curr_gen_energy') }}</span>
              <h1 class="chart-item-info-value"> {{
                getSign(
                  app?.dashboard_info?.total_active_generation ||
                  app?.dashboard?.station_power?.[app?.dashboard?.station_power?.length - 1]?.value ||
                  0,
                  'energizer').val }}
              </h1>
            </div>
          </div>
          <div class="chart-item">
            <div class="chart-item-line">
              <LineChart :chart-config="{
                is_mine: true,
                symb: ` ${getSign(app?.dashboard?.network_hashrate?.[app?.dashboard?.network_hashrate?.length - 1]?.value || 0, 'miner').sign}`,
                data: app?.dashboard?.network_hashrate?.map(el => ({ ...el, value: getSign(el.value, 'miner').num }))
              }" />
            </div>
            <div class="chart-item-info">
              <span class="chart-item-info-title">{{ t('dashboard.hashrate') }}</span>
              <h1 class="chart-item-info-value">{{
                getSign(
                  app?.dashboard?.network_hashrate?.[app?.dashboard?.network_hashrate?.length - 1]?.value ||
                  app?.dashboard_info?.total_active_asic_hashrate ||
                  0,
                  'miner').val }}
              </h1>
            </div>
          </div>
          <!-- <div class="chart-item">
            <div class="chart-item-line">
              <LineChart :chart-config="{
                is_mine: false,
                symb: '',
                data: app?.dashboard?.active_stations
              }" />
            </div>
            <div class="chart-item-info">
              <span class="chart-item-info-title">Активные электростанции</span>
              <h1 class="chart-item-info-value">{{
                app?.dashboard?.active_stations?.[app?.dashboard?.active_stations?.length - 1]?.value || 0 }}</h1>
            </div>
          </div> -->
          <!-- <div class="chart-item">
            <div class="chart-item-line">
              <LineChart :chart-config="{
                is_mine: true,
                symb: '',
                data: app?.dashboard?.active_asics
              }" />
            </div>
            <div class="chart-item-info">
              <span class="chart-item-info-title">Активные ASICs</span>
              <h1 class="chart-item-info-value">{{
                app?.dashboard?.active_asics?.[app?.dashboard?.active_asics?.length - 1]?.value || 0 }}</h1>
            </div>
          </div> -->
          <div class="chart-item">
            <div class="chart-item-line">
              <LineChart :chart-config="{
                is_mine: false,
                symb: ' $',
                data: app?.dashboard?.kw_price
              }" />
            </div>
            <div class="chart-item-info">
              <span class="chart-item-info-title">{{ t('dashboard.price_kw') }}{{ currFilter == 'week' ?
                t('common.per_week')
                :
                currFilter == 'month'
                  ?
                  t('common.per_month') : t('common.per_all') }}</span>
              <h1 class="chart-item-info-value">
                <template v-if="kwPriceUsd > 0">
                  {{ (kwPriceUsd * 1000).toFixed(4) }} $
                  <span>{{ locale == 'en' ? 'per' : 'за' }}
                    1000
                    kW</span>
                </template>
                <template v-else-if="app?.dashboard?.kw_price?.length && app?.dashboard?.kw_price?.[app?.dashboard?.kw_price?.length - 1]?.value">
                  {{ +(app?.dashboard?.kw_price?.[app?.dashboard?.kw_price?.length - 1]?.value)?.toFixed(4) }} $
                  <span>{{ locale == 'en' ? 'per' : 'за' }}
                    1000
                    kW</span>
                </template>
                <template v-else>
                  {{ kwPriceLoading ? (locale == 'en' ? 'Loading...' : 'Загрузка...') : (locale == 'en' ? 'Not trading' : 'Не торгуется') }}
                </template>
              </h1>
            </div>
          </div>
          <div class="chart-item">
            <div class="chart-item-line">
              <LineChart :chart-config="{
                is_mine: true,
                symb: ' $',
                data: app?.dashboard?.sbtc_price || app?.dashboard?.tbtc_price
              }" />
            </div>
            <div class="chart-item-info">
              <span class="chart-item-info-title">{{ t('dashboard.price_fbtc') }}{{ currFilter == 'week' ?
                t('common.per_week') :
                currFilter ==
                  'month'
                  ?
                  t('common.per_month') : t('common.per_all') }}</span>
              <h1 class="chart-item-info-value">
                <template v-if="sbtcPriceUsd > 0">
                  {{ sbtcPriceUsd.toFixed(4) }} $
                </template>
                <template v-else-if="(app?.dashboard?.sbtc_price || app?.dashboard?.tbtc_price)?.[(app?.dashboard?.sbtc_price || app?.dashboard?.tbtc_price)?.length - 1]?.value">
                  {{ +((app?.dashboard?.sbtc_price || app?.dashboard?.tbtc_price)?.[(app?.dashboard?.sbtc_price || app?.dashboard?.tbtc_price)?.length - 1]?.value)?.toFixed(4) }} $
                </template>
                <template v-else>
                  {{ sbtcPriceLoading ? (locale == 'en' ? 'Loading...' : 'Загрузка...') : '0.0000' }} $
                </template>
              </h1>
            </div>
          </div>
        </div>
        <div class="row-data">
          <div class="row-data-item">
            <span class="row-data-item-title">{{ t('dashboard.mined_kw') }}{{ currFilter == 'week' ?
              t('common.per_week')
              :
              currFilter
                ==
                'month' ?
                t('common.per_month') : t('common.per_all') }}</span>
            <h1 class="row-data-item-value">{{ +(app?.dashboard?.kw_mined?.[app?.dashboard?.kw_mined?.length -
              1]?.value)?.toFixed(2) || 0
            }} kW</h1>
          </div>
          <div class="row-data-item">
            <span class="row-data-item-title">{{ t('dashboard.mined_fbtc') }} {{ currFilter == 'week' ?
              t('common.per_week') : currFilter
                == 'month'
                ?
                t('common.per_month') : t('common.per_all') }}</span>
            <h1 class="row-data-item-value">{{ +((app?.dashboard?.sbtc_mined || app?.dashboard?.tbtc_mined)?.[(app?.dashboard?.sbtc_mined || app?.dashboard?.tbtc_mined)?.length - 1]?.value)?.toFixed(4) || 0
            }} sBTC</h1>
          </div>
          <!-- <div class="row-data-item">
            <span class="row-data-item-title">Количество kW на 1 fBTC</span>
            <h1 class="row-data-item-value">{{ app?.kwPerTbtc }} kW <span>на 1 fBTC</span></h1>
          </div> -->
          <div class="row-data-item">
            <span class="row-data-item-title">{{ t('dashboard.all_burned_kw') }}</span>
            <h1 class="row-data-item-value">{{ +(app?.dashboard?.energy_burned?.[app?.dashboard?.energy_burned?.length -
              1]?.value)?.toFixed(2) || 0
            }} kW</h1>
          </div>
          <div class="row-data-item">
            <span class="row-data-item-title">{{ t('dashboard.lost_mined') }}</span>
            <h1 class="row-data-item-value">
              <template v-if="sbtcMiningBalanceLoading">
                {{ locale == 'en' ? 'Loading...' : 'Загрузка...' }}
              </template>
              <template v-else-if="sbtcMiningBalance !== null && sbtcMiningBalance !== undefined">
                {{ sbtcMiningBalance.toFixed(4) }} sBTC
              </template>
              <template v-else>
                {{ +((app?.dashboard?.sbtc_remaining || app?.dashboard?.tbtc_remaining)?.[(app?.dashboard?.sbtc_remaining || app?.dashboard?.tbtc_remaining)?.length - 1]?.value)?.toFixed(4) || 0 }} sBTC
              </template>
            </h1>
          </div>
          <div class="row-data-item">
            <span class="row-data-item-title">{{ t('dashboard.fbtc_staking') }}</span>
            <h1 class="row-data-item-value">0 sBTC</h1>
          </div>
        </div>
      </div>
      <div ref="minerOnScreen" class="asics-dash" data-section="miner">
        <h2 class="asics-dash-title">ASICs</h2>
        <div class="asics-dash-list">
          <div v-for="asicItem in shopAsics" class="asics-dash-list-item" :key="asicItem.index">
            <div class="left-side">
              <div v-if="revealBuy == asicItem?.name" class="asic-buy">
                <div class="asic-buy-price">
                  <span class="asic-buy-price-value" :class="{ saleprice: asicItem?.sale }">{{ asicItem?.payablePrice }}</span>
                  <img src="@/assets/SOL.png" width="16px" height="16px" alt="" />
                </div>
                <button class="asic-buy-btn" @click="buyAsics(asicItem.index, asicItem?.payablePrice, asicItem?.link, asicItem?.requiresModal, asicItem?.shop)"
                  :disabled="!asicItem?.shop">
                  <h1 class="asic-buy-btn-text">{{ t('common.buy') }}</h1>
                  <img src="@/assets/shopping_cart.png" width="12px" />
                </button>
              </div>
              <img class="asic-image" :class="{ fading: revealBuy == asicItem?.name }"
                :src="imagePathAsics(asicItem?.name).value" alt="" />
              <p class="asic-title">{{ asicItem?.name }}</p>
              <button v-if="revealBuy !== asicItem?.name" class="buy-reveal" @click="setReveal(asicItem?.name)">
                <img src="@/assets/buy-reveal.png" alt="" />
              </button>
            </div>
            <div class="right-side">
              <div class="stat-grouping">
                <span class="stat-grouping-title">{{ t('dashboard.energy_cons') }}</span>
                <h1 class="stat-grouping-value">{{ +(asicItem.consumption * 24 * 30 / (asicItem.speed * 30)).toFixed(1) }} kW
                </h1>
              </div>
              <div class="stat-grouping">
                <span class="stat-grouping-title">{{ t('dashboard.same_cost') }}</span>
                <h1 class="stat-grouping-value">{{+((asicItem.consumption * 24 * 30 / (asicItem.speed * 30)) *
                  kwPriceUsdComputed).toFixed(5) }}$</h1>
              </div>
              <div class="stat-grouping">
                <span class="stat-grouping-title">{{ t('dashboard.apr') }}
                  <InfoIcon @click="openInfoModal = true" class="stat-grouping-info" />
                </span>
                <h1 class="stat-grouping-value">{{ asicItem.apr }}%</h1>
                <!-- <h1 class="stat-grouping-value">{{ Math.ceil(item?.speed * 365 * 0.17 / (item?.price * app.prices?.['TON']) * 100) || 0 }}%</h1> -->
              </div>
            </div>
          </div>
        </div>
      </div>
      <div ref="investorOnScreen" class="stations-dash" data-section="investor">
        <h2 class="stations-dash-title">{{ t('dashboard.stations_nft') }}</h2>
        <div class="stations-dash-list">
          <div v-for="item, index in allStations" class="stations-dash-list-item" :key="index">
            <div class="left-side">
              <img class="station-image" :src="imagePath(item)" alt="" />
              <p class="station-title">{{ t(`stations.${item}`) }}</p>
            </div>
            <div class="right-side">
              <div class="stat-grouping">
                <span class="stat-grouping-title">{{ t('dashboard.mine_kw_per_month') }}</span>
                <h1 class="stat-grouping-value">
                  <!-- {{
                formatNumber(app?.gen_config?.find(el => el.station_type == item &&
                  el.level ==
                  1)?.generation_rate * 24 * 30)}}
                  kW -  -->
                  {{ t('common.to') }} {{formatNumber(app?.gen_config?.find(el => el.station_type == item && el.level ==
                    3)?.generation_rate * 24 * 30)}} kW
                </h1>
              </div>
              <div class="stat-grouping">
                <span class="stat-grouping-title">{{ t('dashboard.your_earn') }}</span>
                <h1 class="stat-grouping-value">
                  <!--  {{+(app?.gen_config?.find(el => el.station_type == item && el.level ==
                  1)?.generation_rate * 24 * 30 * kwPriceUsdComputed).toFixed(2)}}$ - -->
                  {{ t('common.to') }} {{+(app?.gen_config?.find(el =>
                    el.station_type == item && el.level ==
                    3)?.generation_rate * 24 * 30 * kwPriceUsdComputed).toFixed(2)}}$
                </h1>
              </div>
              <div class="stat-grouping">
                <span class="stat-grouping-title">{{ t('dashboard.around_cost') }}</span>
                <h1 class="stat-grouping-value">{{ getPriceRange(item) }}<img src="@/assets/SOL.png" width="18px"
                    aly="" />
                </h1>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.dashboard-modal {
  position: fixed;
  bottom: 0;
  top: 60px;
  z-index: 100;
  width: 100%;
  height: calc(100vh - 60px);
  display: flex;
  padding-top: 10px;
  flex-direction: column;
  align-items: center;
  border-radius: 1rem 1rem 0 0;
  border-top: 1px solid #ffffff50;

  &.energ {
    background:
      radial-gradient(ellipse 60% 40% at top center, #31CFFF80, transparent),
      #141E36;
  }

  &.mine {
    background:
      radial-gradient(ellipse 60% 40% at top center, #31ff8080, transparent),
      #08150a;
  }

  &.inv {
    background:
      radial-gradient(ellipse 60% 40% at top center, #8143FC80, transparent),
      #1B1436;
  }



  .top-panel {
    display: flex;
    width: 90%;
    padding: 1rem 0;
    align-items: center;
    justify-content: center;
    position: relative;

    // .ton {
    //   display: flex;
    //   align-items: center;
    //   min-width: 70px;
    //   gap: 0.3rem;
    //   background: linear-gradient(to right, transparent, #00000050);
    //   border-radius: 1rem;

    //   .amount {
    //     color: #fff;
    //     width: max-content;
    //     font-family: 'Inter' !important;
    //     font-weight: 600;
    //     font-size: 13px;
    //     padding: 0 0.5rem 0 0;
    //   }
    // }

    h1 {
      text-align: center;
      color: #fff;
      max-width: 100%;
      width: 100%;
      font-family: 'Inter' !important;
      font-weight: 600;
      margin: 0;
      flex: 1;
      font-size: 28px;
    }

    .close {
      position: absolute;
      right: 0;
      top: 50%;
      transform: translateY(-50%);
      display: flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
    }
  }

  .filter-switch {
    background-color: #00000080;
    border-radius: 30px;
    position: relative;
    display: flex;
    align-items: center;
    height: 30px;
    min-height: 30px;
    width: 65%;
    overflow: hidden;

    input {
      display: none;
    }

    label {
      flex: 1;
      text-align: center;
      cursor: pointer;
      border: none;
      border-radius: 30px;
      position: relative;
      overflow: hidden;
      z-index: 1;
      transition: all 0.5s;
      font-family: 'Inter';
      font-weight: 600;
      letter-spacing: 0px;
      font-size: 13px;
    }

    .background {
      position: absolute;
      width: 33.33%;
      height: 30px;
      min-height: 30px;
      background: linear-gradient(to bottom, #FFFFFF, #9B9B9b);
      top: 0;
      left: 0;
      border-radius: 30px;
      transition: left 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
    }
  }

  #option2:checked~.background {
    left: 33.33%;
  }

  #option3:checked~.background {
    left: 66.66%;
  }

  #option1:checked+label[for="option1"] {
    color: #000;
    font-weight: bold;
  }

  #option2:checked+label[for="option2"] {
    color: #000;
    font-weight: bold;
  }

  #option3:checked+label[for="option3"] {
    color: #000;
    font-weight: bold;
  }

  #option1:not(:checked)+label[for="option1"],
  #option2:not(:checked)+label[for="option2"],
  #option3:not(:checked)+label[for="option3"] {
    color: #fff;
  }

  .scrollable-area {
    width: 90%;
    height: 100%;
    padding-bottom: 140px;
    margin-top: 1rem;
    overflow-y: scroll;
    -ms-overflow-style: none;
    scrollbar-width: none;
    border-radius: .5rem;

    &::-webkit-scrollbar {
      display: none;
      /* Safari and Chrome */
    }

    .main-dash {
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: 1rem;
      margin-bottom: 1rem;

      .filters {
        width: 100%;
        display: flex;
        justify-content: center;
        gap: 1rem;
        align-items: center;
        padding: 0;

        .sort-pill {
          padding: 0.3rem 0.2rem;
          display: flex;
          justify-content: center;
          align-items: center;
          border-radius: .7rem;
          font-family: 'Inter' !important;
          font-weight: 400;
          font-size: 11px;
          color: #fff;
          width: 100%;
          min-width: max-content;
          border: 1px solid #ffffff25;
          transition: all .2s ease-in-out;

          &:active {
            scale: 0.95;
            opacity: 0.7;
          }

          &.selected {
            background: #58585850;
            border: 1px solid #ffffff;
          }
        }
      }

      .charts {
        width: 100%;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: .5rem;
      }


      .chart-item {
        width: 100%;
        overflow: hidden;
        aspect-ratio: 1/1;
        position: relative;
        border-radius: 1rem;
        border: 1px solid #ffffff1A;

        &-line {
          height: calc(100% - 50px);
          background: #0F1B11;
        }

        &-info {
          position: absolute;
          left: 0;
          bottom: 0;
          display: flex;
          flex-direction: column;
          align-items: start;
          justify-content: center;
          background: #08150A80;
          width: 100%;
          padding: .2rem .5rem;
          border-top: 1px solid #ffffff1A;

          &-title {
            color: #ffffff80;
            font-family: 'Inter' !important;
            font-weight: 400;
            font-size: 11px;
          }

          &-value {
            color: #ffffff;
            font-family: 'Inter' !important;
            font-weight: 700;
            font-size: 16px;

            >span {
              color: #ffffff80;
              font-family: 'Inter' !important;
              font-weight: 400;
              font-size: 11px;
            }
          }
        }
      }

      .row-data {
        width: 100%;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        gap: .25rem;

        &-item {
          width: 100%;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: start;
          padding: 8px 20px;
          border-radius: 1rem;
          border: 1px solid #ffffff1A;
          background: #08150A80;

          &-title {
            color: #ffffff80;
            font-family: 'Inter' !important;
            font-weight: 400;
            font-size: 11px;
          }

          &-value {
            color: #ffffff;
            font-family: 'Inter' !important;
            font-weight: 700;
            font-size: 16px;
            line-height: 20px;

            >span {
              color: #ffffff80;
              font-family: 'Inter' !important;
              font-weight: 400;
              font-size: 11px;
            }
          }
        }
      }
    }

    .asics-dash {
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: 1rem;
      margin-bottom: 1rem;

      &-title {
        text-align: center;
        color: #fff;
        max-width: 100%;
        width: 100%;
        font-family: 'Inter' !important;
        font-weight: 600;
        font-size: 20px;
        letter-spacing: 0;
      }

      &-list {
        width: 100%;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        gap: 1rem;

        &-item {
          width: 100%;
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 1.5rem;
          background: #08150A80;
          padding: .7rem .7rem;
          border-radius: 1rem;
          border: 1px solid #ffffff1a;

          .left-side {
            position: relative;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            min-width: 35%;
            width: 35%;

            .asic-buy {
              position: absolute;
              z-index: 10;
              top: 40%;
              left: 50%;
              transform: translate(-50%, -50%);
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              gap: .25rem;

              &-price {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 3px;

                &-value {
                  color: #ffffff;
                  font-family: 'Inter' !important;
                  font-weight: 600;
                  font-size: 14px;
                  letter-spacing: 0;
                  // line-height: 1px;
                }
              }

              &-btn {
                display: flex;
                align-items: center;
                justify-content: center;
                background: #1a1a1acc;
                border-radius: 1rem;
                border: 1px solid #FCD909;
                padding: .2rem 1rem .2rem 1.2rem;
                gap: .2rem;
                transition: all 100ms ease-in-out;

                &:active {
                  scale: 0.9;
                  opacity: 0.7;
                }

                &-text {
                  color: #ffffff;
                  font-family: 'Inter' !important;
                  font-weight: 700;
                  font-size: 12px;
                  letter-spacing: 0;
                }
              }
            }

            .asic-image {
              width: 90px;
              height: auto;
              transition: all 100ms ease-in-out;

              &.fading {
                filter: brightness(0.3);
              }
            }

            .asic-title {
              text-align: center;
              color: #fff;
              max-width: 100%;
              width: 100%;
              font-family: 'Inter' !important;
              font-weight: 600;
              font-size: 13px;
              letter-spacing: 0;
            }

            .buy-reveal {
              position: absolute;
              right: 0;
              top: calc(90px - 25px);
              width: 22px;
              transition: all 100ms ease-in-out;

              &:active {
                scale: 0.9;
                opacity: 0.7;
              }
            }
          }

          .right-side {
            position: relative;
            width: 100%;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: start;
            gap: .5rem;

            .stat-grouping {
              display: flex;
              flex-direction: column;
              gap: 0;

              &-title {
                position: relative;
                color: #ffffff80;
                font-family: 'Inter' !important;
                font-weight: 400;
                font-size: 11px;
              }

              &-value {
                color: #ffffff;
                font-family: 'Inter' !important;
                font-weight: 700;
                font-size: 16px;
                line-height: 18px;
              }

              &-info {
                position: absolute;
                right: -1rem;
                top: -.5rem;
                width: 14px;
                transition: all 100ms ease-in-out;

                &:active {
                  opacity: 0.7;
                  scale: 0.9;
                }
              }
            }
          }
        }
      }
    }

    .stations-dash {
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: 1rem;

      &-title {
        text-align: center;
        color: #fff;
        max-width: 100%;
        width: 100%;
        font-family: 'Inter' !important;
        font-weight: 600;
        font-size: 20px;
        letter-spacing: 0;
      }

      &-list {
        width: 100%;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        gap: 1rem;

        &-item {
          width: 100%;
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 1.5rem;
          background: #08150A80;
          padding: .7rem .7rem;
          border-radius: 1rem;
          border: 1px solid #ffffff1a;

          .left-side {
            position: relative;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: center;
            min-width: 35%;
            width: 35%;

            .station-image {
              width: 90px;
              height: auto;
              transition: all 100ms ease-in-out;
            }

            .station-title {
              text-align: center;
              color: #fff;
              max-width: 100%;
              width: 100%;
              font-family: 'Inter' !important;
              font-weight: 600;
              font-size: 13px;
              letter-spacing: 0;
            }
          }

          .right-side {
            position: relative;
            width: 100%;
            display: flex;
            flex-direction: column;
            justify-content: center;
            align-items: start;
            gap: .5rem;

            .stat-grouping {
              display: flex;
              flex-direction: column;
              gap: 0;

              &-title {
                position: relative;
                color: #ffffff80;
                font-family: 'Inter' !important;
                font-weight: 400;
                font-size: 11px;
              }

              &-value {
                color: #ffffff;
                font-family: 'Inter' !important;
                display: flex;
                justify-self: center;
                align-items: center;
                gap: .25rem;
                font-weight: 700;
                font-size: 16px;
                line-height: 18px;
              }

              &-info {
                position: absolute;
                right: -1rem;
                top: -.5rem;
                width: 14px;
                transition: all 100ms ease-in-out;

                &:active {
                  opacity: 0.7;
                  scale: 0.9;
                }
              }
            }
          }
        }
      }
    }
  }
}

// Стили для модалки обработки/успеха покупки ASIC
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

.success-asic-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  animation: contentFadeIn 0.6s ease-out 0.5s both;
}

.success-asic-name {
  color: #fff;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 20px;
  text-align: center;
  margin-bottom: 0.5rem;
}

.success-asic-details {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  width: 100%;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 0.75rem;
  border: 1px solid rgba(49, 255, 128, 0.2);
}

.success-detail-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-family: 'Inter' !important;
  font-size: 13px;
}

.success-detail-label {
  color: rgba(255, 255, 255, 0.6);
  font-weight: 400;
}

.success-detail-value {
  color: #31ff80;
  font-weight: 600;
}

.success-rarity-badge {
  display: inline-block;
  padding: 0.4rem 1rem;
  border-radius: 0.5rem;
  color: #fff;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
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

@media (max-width: 480px) {
  .processing-modal-container {
    padding: 2rem 1.5rem;
    max-width: 90%;
  }

  .processing-spinner-wrapper {
    width: 64px;
    height: 64px;
    margin-bottom: 1.25rem;
  }

  .processing-spinner {
    width: 48px;
    height: 48px;
    border-width: 3px;
  }

  .processing-spinner-ring {
    width: 64px;
    height: 64px;
  }

  .processing-title {
    font-size: 18px;
  }

  .processing-description {
    font-size: 13px;
  }

  .success-animation-wrapper {
    width: 100px;
    height: 100px;
    margin-bottom: 1.25rem;
  }

  .success-checkmark {
    :deep(svg) {
      width: 64px !important;
      height: 64px !important;
    }
  }

  .success-title {
    font-size: 20px;
    margin-bottom: 1rem;
  }

  .success-asic-name {
    font-size: 18px;
  }

  .success-asic-details {
    padding: 0.75rem;
    gap: 0.4rem;
  }

  .success-detail-item {
    font-size: 12px;
  }
}
</style>
