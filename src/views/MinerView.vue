<script setup>
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
const EquipButton = defineAsyncComponent(() => import('@/assets/equip.svg'))
const Exit = defineAsyncComponent(() => import('@/assets/exit.svg'))
const Disk = defineAsyncComponent(() => import('@/assets/boost_disk.svg'))
const NFTBoost = defineAsyncComponent(() => import('@/assets/mintable.svg'))
const InfoIcon = defineAsyncComponent(() => import('@/assets/white-info.svg'))
const Cart = defineAsyncComponent(() => import('@/assets/cart.svg'))
import { useTabsStore } from '@/stores/tabs'
import { useAppStore } from '@/stores/app'
// Telegram and TonConnect removed
import { host } from '../../axios.config'
import { RouterLink, useRouter } from 'vue-router'
import ModalNew from '@/components/ModalNew.vue'
import SpecialPriceModal from '@/components/SpecialPriceModal.vue'
import WithdrawModal from '@/components/WithdrawModal.vue'
import ReconnectModal from '@/components/ReconnectModal.vue'
import asicsSheet from '@/services/data'
import _ from "lodash"
import { getAsicData } from '@/utils/asics'
import { useI18n } from 'vue-i18n'
import { solanaWalletService } from '@/services/solana-simple'
import InfoModal from '@/components/InfoModal.vue'
import { PHANTOM_VERIFICATION_NOTICE, getReferralBaseUrl } from '@/config/maintenance'

import { useScreen } from '@/composables/useScreen'
import SpeedUpModal from '@/components/SpeedUpModal.vue'

const app = useAppStore()
const router = useRouter()
const all_asics = computed(() => app.getAsicsFromStorage())
const tabs = useTabsStore()
const { width } = useScreen()
const tg = null
const { t, locale } = useI18n()
const asicsIsOpen = useTabsStore()
const premiumActive = computed(() => new Date(app.user?.premium_sub_expires) >= new Date())

// Состояние для переключения между магазином и купленными асиками
const showOwnedAsics = ref(false)

// Состояние для закрытия промо-плашки
const promoBannerClosed = ref(false)

let controller = null

const miningTime = ref(0)
const miningInterval = ref(null)
// const openMiningStopped = ref(false)

const isProcessing = ref(false)

// Функция для обновления баланса SOL после транзакции (использует бэкенд)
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

    // Обновляем баланс в store
    app.setSolBalance(balance)

    // Отправляем событие для обновления баланса в WalletView (если он открыт)
    window.dispatchEvent(new CustomEvent('sol-balance-updated', {
      detail: { balance, publicKey }
    }))
  } catch (error) {
    console.error('❌ Error updating SOL balance after transaction:', error)
  }
}

const openModal = ref(false)
const modalStatus = ref('')
const modalTitle = ref('')
const modalBody = ref('')
const phantomConfirmOpen = ref(false)
const phantomPendingAction = ref(null)
const referralCode = ref(null)
const shouldOpenAsicsShopOnClose = ref(false)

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

const showModal = (status, title, body, openShopOnClose = false) => {
  modalStatus.value = status
  modalTitle.value = title
  modalBody.value = body
  shouldOpenAsicsShopOnClose.value = openShopOnClose
  openModal.value = true
}

const handleModalClose = () => {
  openModal.value = false
  if (shouldOpenAsicsShopOnClose.value) {
    shouldOpenAsicsShopOnClose.value = false
    openAsics(true)
  }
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

const openReconnectModal = ref(false)
const reconnectExample = ref(null)

const openSpecialModal = ref(false)
const openClaim = ref(false)

const currBuyAsic = ref(null)

const hideSlotInfo = ref({})
const showProgressPercent = ref(true)

const booostedFarmConsumtion = computed(() => {
  let cons = +app?.user?.total_farm_consumption + +app?.user?.rent_farm_consumption_plus - +app?.user?.rent_farm_consumption_minus
  if (app?.user?.is_powerbank_active) {
    cons -= +app?.user?.powerbank_max_consume
  }
  if (app?.user?.magnit_expires && new Date(app?.user?.magnit_expires) > new Date()) {
    const magnitPercent = premiumActive.value ? 24 : (app?.boosters?.find((el) => el?.slug == 'magnit')?.n1 || 20)
    cons *= 1 - magnitPercent / 100
  }
  return +cons.toFixed(2)
})

const curr_boost = ref(0)

const nextBoost = () => {
  curr_boost.value = (curr_boost.value + 1) % 3
}

const currBoost = computed(() => {
  let name, active, time, forever = false
  if (curr_boost.value == 0) {
    name = 'manager'
    if (app?.user?.manager_expires && new Date(app?.user?.manager_expires) > new Date()) {
      active = true
      const now = new Date()
      const expires = new Date(app?.user?.manager_expires)
      const timeDiff = expires - now // Time difference in milliseconds
      const totalMinutes = Math.floor(timeDiff / 1000 / 60) // Convert to minutes
      const hours = Math.floor(totalMinutes / 60) // Full hours
      const minutes = totalMinutes % 60 // Remaining minutes
      const formattedHours = String(hours).padStart(2, '0')
      const formattedMinutes = String(minutes).padStart(2, '0')
      time = `${formattedHours}:${formattedMinutes}`
      forever = expires.getFullYear() === 2100
    } else {
      active = false
      time = '00:00'
      forever = false
    }
    return { name, active, time, forever }
  } else if (curr_boost.value == 1) {
    name = 'magnit'
    if (app?.user?.magnit_expires && new Date(app?.user?.magnit_expires) > new Date()) {
      active = true
      const now = new Date()
      const expires = new Date(app?.user?.magnit_expires)
      const timeDiff = expires - now // Time difference in milliseconds
      const totalMinutes = Math.floor(timeDiff / 1000 / 60) // Convert to minutes
      const hours = Math.floor(totalMinutes / 60) // Full hours
      const minutes = totalMinutes % 60 // Remaining minutes
      const formattedHours = String(hours).padStart(2, '0')
      const formattedMinutes = String(minutes).padStart(2, '0')
      time = `${formattedHours}:${formattedMinutes}`
      forever = expires.getFullYear() === 2100
    } else {
      active = false
      time = '00:00'
      forever = false
    }
    return { name, active, time, forever }
  } else if (curr_boost.value == 2) {
    name = 'powerbank'
    if (app?.user?.is_powerbank_active) {
      active = true
      const now = new Date()
      const expires = app?.user?.powerbank_activated
        ? new Date(app?.user?.powerbank_activated)
        : new Date(Date.now() - 1000 * 60 * 60)
      const timeDiff = now - expires
      const totalMinutes = Math.floor(timeDiff / 1000 / 60)
      const hours = Math.floor(totalMinutes / 60)
      const minutes = totalMinutes % 60
      const formattedHours = String(hours).padStart(2, '0')
      const formattedMinutes = String(minutes).padStart(2, '0')
      time = `${formattedHours}:${formattedMinutes}`
      forever = false
    } else {
      active = false
      time = '00:00'
      forever = false
    }
    return { name, active, time, forever }
  }
  return {}
})

const boostActive = (boost) => {
  return computed(() => {
    if (
      boost == 0 &&
      app?.user?.manager_expires &&
      new Date(app?.user?.manager_expires) > new Date()
    )
      return true
    if (boost == 1 && app?.user?.magnit_expires && new Date(app?.user?.magnit_expires) > new Date())
      return true
    if (boost == 2 && app?.user?.is_powerbank_active) return true
    return false
  }).value
}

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

const checkReconnect = async (val) => {
  openReconnectModal.value = false
  reconnectExample.value = null
  if (val) {
    showModal(val?.status, val?.title, val?.body)
    await app.initUser()
  }
}

const reconnectTime = computed(() => {
  const now = new Date()
  const last_activate = new Date(app?.user?.stop_mining_activate_last)
  const timeDiff = now - last_activate
  return `${Math.floor((10 * 60 * 1000 - timeDiff) / 60000)
    .toString()
    .padStart(2, '0')}:${Math.floor(((10 * 60 * 1000 - timeDiff) % 60000) / 1000)
      .toString()
      .padStart(2, '0')}`
})

// Форматуємо час у вигляді 000:00:00
const formattedTime = computed(() => {
  const hours = String(Math.floor(miningTime.value / 3600)).padStart(3, '0')
  const minutes = String(Math.floor((miningTime.value % 3600) / 60)).padStart(2, '0')
  const seconds = String(miningTime.value % 60).padStart(2, '0')
  return `${hours}:${minutes}:${seconds}`
})

// Запуск лічильника
function startTimer() {
  miningInterval.value = setInterval(() => {
    const now = new Date()
    miningTime.value = Math.floor((now - new Date(app.user.true_started_mining_at)) / 1000) // Обчислюємо час у секундах
  }, 1000)
}

// Зупинка і обнулення
function stopAndResetTimer() {
  miningTime.value = 0
  if (miningInterval.value) {
    clearInterval(miningInterval.value)
    miningInterval.value = null
  }
}

const DEFAULT_ASIC_IMAGE_KEY = 'ASIC S1'

const imagePathAsics = (asic) => {
  const com = computed(
    () => new URL(`../assets/asics/${asic?.toString().toUpperCase()}.webp`, import.meta.url).href,
  )
  return com
}

const imagePath = (asic) => {
  const key = asic?.toString()?.trim()?.toUpperCase() || DEFAULT_ASIC_IMAGE_KEY
  return computed(() => new URL(`../assets/asics/${key}.webp`, import.meta.url).href)
}

const ASIC_SALE_DISCOUNT = 0.5
const ASIC_SALE_PERCENT = Math.round(ASIC_SALE_DISCOUNT * 100)

const asicsSaleActive = computed(() => {
  const userFlag = app?.user?.asic_sale_active
  if (typeof userFlag === 'boolean') {
    return userFlag
  }
  if (typeof window !== 'undefined') {
    const storedFlag = localStorage.getItem('asic_sale_active')
    if (storedFlag !== null) {
      return storedFlag === 'true'
    }
  }
  return true
})

const shopAsics = computed(() => {
  return asicsSheet
    .map((item, idx) => {
      const basePrice = Number(item.price) || 0
      const manualSale = !!item.sale && typeof item.new_price === 'number'
      const globalSale = asicsSaleActive.value

      let saleFlag = manualSale
      let discountPercent = typeof item.perc === 'number' ? item.perc : null
      let discountedPrice = typeof item.new_price === 'number' ? Number(item.new_price) : null

      if (item.shop && globalSale) {
        saleFlag = true
        discountPercent = ASIC_SALE_PERCENT
        discountedPrice = Number((basePrice * (1 - ASIC_SALE_DISCOUNT)).toFixed(3))
      } else if (saleFlag) {
        if (discountedPrice === null) {
          discountedPrice = Number((basePrice * (1 - ASIC_SALE_DISCOUNT)).toFixed(3))
        }
        if (discountPercent === null) {
          discountPercent = ASIC_SALE_PERCENT
        }
      }

      const payablePrice = saleFlag && discountedPrice !== null
        ? discountedPrice
        : basePrice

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

const getOwnedAsicImageKey = (ownedItem) => {
  const address = ownedItem?.nft || ownedItem?.address
  const nameFromSheet = address
    ? getAsicData(address, all_asics.value, asicsSheet, 'name')
    : null

  const rawName = ownedItem?.metadata?.name || nameFromSheet

  if (rawName) {
    return rawName.toUpperCase()
  }

  return 'ASIC S1'
}

const ownedAsicsDisplay = computed(() => {
  const source = cachedAsicNfts.value || []
  return source.map((ownedItem, idx) => {
    const address = ownedItem?.nft || ownedItem?.address
    const nameFromSheet = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'name')
      : null
    const baseName = ownedItem?.metadata?.name || nameFromSheet || ''
    const normalizedName = baseName.replace(/\s+/g, '').toUpperCase()
    const sheetEntry = normalizedName
      ? asicsSheet.find(entry => entry.name.replace(/\s+/g, '').toUpperCase() === normalizedName)
      : null

    const rarityFallback = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'rarity')
      : null
    const hashRateFallback = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'hash_rate')
      : 0
    const speedFallback = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'speed')
      : 0
    const consumptionFallback = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'consumption')
      : 0

    const resolvedName = sheetEntry?.name || baseName || `ASIC #${idx + 1}`
    const rarity = sheetEntry?.rarity || rarityFallback || 'Common'
    const hashRate = sheetEntry?.hash_rate ?? hashRateFallback ?? 0
    const speed = sheetEntry?.speed ?? speedFallback ?? 0
    const consumption = sheetEntry?.consumption ?? consumptionFallback ?? 0

    const imageKey = sheetEntry?.name
      ? sheetEntry.name.toUpperCase()
      : getOwnedAsicImageKey(ownedItem)

    return {
      item: ownedItem,
      idx,
      slot: idx + 1,
      name: resolvedName,
      rarity: rarity || 'Common',
      hashRate,
      speed,
      consumption,
      imageKey,
    }
  })
})

const getTimedNftData = (item) => {
  return app.timed_nfts?.find(el => el.nft_address == (item.address ?? item.nft))
}

const getTimedNftProgress = (item) => {
  const timedNft = getTimedNftData(item)
  if (!timedNft?.block_until) return 0

  const now = new Date()
  const future = new Date(timedNft.block_until)
  const diffMs = future - now

  if (diffMs <= 0) return 100

  // Calculate progress based on the actual block duration
  if (timedNft.blocked_at) {
    const blockedAt = new Date(timedNft.blocked_at)
    const totalDuration = future.getTime() - blockedAt.getTime()
    const elapsed = totalDuration - diffMs
    return Math.min(Math.max((elapsed / totalDuration) * 100, 0), 100)
  } else {
    // Fallback to 24 hours if we can't determine the start time
    const totalDuration = 24 * 60 * 60 * 1000 // 24 hours in milliseconds
    const elapsed = totalDuration - diffMs
    return Math.min(Math.max((elapsed / totalDuration) * 100, 0), 100)
  }
}

// Add reactive timer for progress updates
const progressUpdateInterval = ref(null)

onMounted(() => {
  // Update progress every minute
  progressUpdateInterval.value = setInterval(() => {
    // Force reactivity by triggering a reactive update
    app.timed_nfts = [...(app.timed_nfts || [])]
  }, 60000) // Update every minute
})

onUnmounted(() => {
  if (progressUpdateInterval.value) {
    clearInterval(progressUpdateInterval.value)
  }
})

async function claim() {
  await app?.initUser()
  if (!app.solanaWallet.isConnected) {
    showModal('warning', t('notification.st_attention'), t('notification.unconnected'))
    return
  }
  if (minedTokens.value < (app.withdraw_config?.min_claim || 2)) {
    showModal(
      'warning',
      t('notification.st_attention'),
      t('notification.min_claim_fbtc', { value: app.withdraw_config?.min_claim || 2 }),
    )
    return
  }
  if (minedTokensWallet.value < (app.withdraw_config?.min_claim || 2)) {
    showModal(
      'warning',
      t('notification.st_attention'),
      t('notification.min_claim_fbtc_wallet', { value: app.withdraw_config?.min_claim || 2, address: app.solanaWallet.publicKey?.slice(0, 5) + '...' + app.solanaWallet.publicKey?.slice(-5) }),
    )
    return
  }
  openClaim.value = true
}

const getClaimResponse = (val) => {
  openClaim.value = false
  showModal(val.status, val.title, val.body)
}

const minedTokens = computed(() => {
  return +(app?.user?.mined_tokens_balance + app?.user?.mined_tokens_balance_s21 + app?.user?.mined_tokens_balance_sx).toFixed(3) || 0
})

const minedTokensWallet = computed(() => {
  return +(app?.wallet_info?.tbtc_amount + app?.wallet_info?.tbtc_amount_s21 + app?.wallet_info?.tbtc_amount_sx).toFixed(3) || 0
})

const getTimeRemaining = (futureISO) => {
  if (!futureISO) {
    return `00${t('common.d')} 00${t('common.h')} 00${t('common.m')}`
  }
  const speedUpTime = ref(`00:00:00`)
  const timeRemaining = ref(`00${t('common.d')} 00${t('common.h')} 00${t('common.m')}`)
  const timeRemainingMs = ref('00:00:00')
  const progressPercent = ref(0)

  const updateTime = () => {
    const now = new Date()
    const future = new Date(futureISO)
    const diffMs = future - now
    timeRemainingMs.value = diffMs

    if (diffMs <= 0) {
      progressPercent.value = 100
      return `00${t('common.d')} 00${t('common.h')} 00${t('common.m')}`
    }

    // Calculate progress based on the actual block duration
    // We need to find when the blocking started to calculate total duration
    const timedNft = app.timed_nfts?.find(el => el.block_until === futureISO)
    if (timedNft && timedNft.blocked_at) {
      const blockedAt = new Date(timedNft.blocked_at)
      const totalDuration = future.getTime() - blockedAt.getTime()
      const elapsed = totalDuration - diffMs
      progressPercent.value = Math.min(Math.max((elapsed / totalDuration) * 100, 0), 100)
    } else {
      // Fallback to 24 hours if we can't determine the start time
      const totalDuration = 24 * 60 * 60 * 1000 // 24 hours in milliseconds
      const elapsed = totalDuration - diffMs
      progressPercent.value = Math.min(Math.max((elapsed / totalDuration) * 100, 0), 100)
    }

    const days = Math.floor(diffMs / (1000 * 60 * 60 * 24))
    const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))
    const seconds = Math.floor((diffMs % (1000 * 60)) / 1000)

    const formattedDays = String(days).padStart(2, '0')
    const formattedHours = String(hours).padStart(2, '0')
    const formattedMinutes = String(minutes).padStart(2, '0')
    const formattedSeconds = String(seconds).padStart(2, '0')

    timeRemaining.value = `${formattedDays}${t('common.d')} ${formattedHours}${t('common.h')} ${formattedMinutes}${t('common.m')}`
    speedUpTime.value = `${formattedHours}:${formattedMinutes}:${formattedSeconds}`
  }

  // Update immediately
  updateTime()

  // Set interval to update every minute (60000ms) since seconds are no longer displayed
  const interval = setInterval(updateTime, 60000)

  // Clear interval on component unmount
  onUnmounted(() => clearInterval(interval))

  return {
    time: timeRemaining.value,
    speedup: speedUpTime.value,
    remain: timeRemainingMs.value,
    progress: progressPercent.value
  }
}

// Функция для тестирования отправки Solana транзакций (доступна в консоли)
window.testSolanaTransaction = async () => {
  console.log('=== TESTING SOLANA TRANSACTION ===')

  try {
    const testData = {
      name: 'Test ASIC',
      hash_rate: 100,
      consumption: 1,
      speed: 0.25,
      rarity: 'Common'
    }

    const result = await solanaWalletService.sendSolanaTransaction(
      '8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v', // recipient address для SOL платежей
      0.001, // amount in SOL
      testData
    )

    console.log('Test result:', result)
    return result
  } catch (error) {
    console.error('Test failed:', error)
    return { success: false, error: error.message }
  }
}

const buyAsics = async (item, price, link, sale, shop = true) => {
  if (!shop) {
    return
  }
  const displayAsic = getShopAsicByIndex(item)
  if (sale) {
    const baseAsic = displayAsic || asicsSheet[item]
    currBuyAsic.value = {
      ...baseAsic,
      index: item,
      price: baseAsic?.original_price ?? baseAsic?.price,
      new_price: baseAsic?.new_price ?? price,
      perc: baseAsic?.perc ?? ASIC_SALE_PERCENT,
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

  const executePurchase = async () => {
    isProcessing.value = true
    try {
      const recipientAddress = '8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v'
      const asicData = asicsSheet[item]

      console.log('Покупка ASIC:', asicData.name, 'за', price, 'SOL')

      const transactionResult = await solanaWalletService.sendSolanaTransaction(
        recipientAddress,
        price,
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
            asic_price: price,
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
            const sigStr = typeof signature === 'string' ? signature : signature.signature || 'unknown'
            showModal('success', t('notification.st_success'),
              t('asic_shop.purchase_success', {
                name: asicData.name,
                signature: sigStr.substring(0, 8)
              }))

            await app.initUser()

            // Обновляем баланс SOL после успешной покупки ASIC (принудительно через бэкенд)
            setTimeout(() => {
              updateSolBalanceAfterTransaction()
            }, 3000) // Задержка 3 секунды, чтобы транзакция точно подтвердилась в блокчейне
          } else {
            showModal('warning', t('notification.st_attention'),
              t('wallet.topup_error_server'))
          }
        } catch (backendError) {
          console.error('Ошибка при отправке данных на бэкенд:', backendError)
          showModal('warning', t('notification.st_attention'),
            t('wallet.topup_error_server'))
        }
      } else {
        console.error('❌ Ошибка Solana транзакции:', transactionResult.error)
        showModal('error', t('notification.st_error'),
          t('asic_shop.purchase_error', { error: transactionResult.error }))
      }
    } catch (err) {
      console.error('Общая ошибка при покупке ASIC:', err)
      showModal('error', t('notification.st_error'),
        err.message || t('notification.failed_transaction'))
    } finally {
      isProcessing.value = false
    }
  }

  if (PHANTOM_VERIFICATION_NOTICE) {
    openPhantomConfirmation(() => executePurchase())
    return
  }

  await executePurchase()
}

function openAsics(side = true) {
  // Временно перенаправляем на Market вместо локального ASICs Shop
  if (side === true) {
    router.push('/market?openAsics=true')
  } else {
    // Если side === false, закрываем локальный shop (если он открыт)
    asicsIsOpen.setOpenAsicsShop(false)
  }
}

function openEquip(side = true) {
  let opt = side == true ? true : false
  asicsIsOpen.setOpenAsicsShop(false)
  asicsIsOpen.setOpenEquip(opt)
  // haptic no-op since Telegram removed
}

const cachedAsicNfts = ref(_.concat(app?.nfts?.filter(el => !app?.rentOutNfts?.some(item => item?.nft == el?.address) && (el?.metadata?.name?.toLowerCase()?.includes('asic') || el?.metadata?.name?.toLowerCase()?.includes('sbt'))), app?.rentedNfts))

const updateAsicNfts = () => {
  const upd_nfts = _.concat(app?.nfts?.filter(el => !app?.rentOutNfts?.some(item => item?.nft == el?.address) && (el?.metadata?.name?.toLowerCase()?.includes('asic') || el?.metadata?.name?.toLowerCase()?.includes('sbt'))), app?.rentedNfts);
  if (upd_nfts !== cachedAsicNfts.value) {
    cachedAsicNfts.value = upd_nfts;
  }
}

const rentedPlusSpeed = computed(() => {
  return (app?.rentedNfts?.filter(el => getTimeRemaining(el?.end_date).remain > 0) || []).reduce((sum, item) => sum + (+item.mining_speed_tbtc * (100 - +item.owner_percentage) / 100), 0)
})

const setNav = (nav) => {
  tabs.setTab(nav)
  tabs.setBackground('#000000')
  document.body.style.background = tabs.background
  tg?.setHeaderColor(tabs.background)
}

const startMine = async () => {
  await app.initUser()
  if (!app.solanaWallet.isConnected) {
    showModal('warning', t('notification.st_attention'), t('notification.connect_for_mine'))
    return
  }
  if (app.isMining == true) {
    try {
      const res = await host.post('stop-mining/')
      if (res.status == 200) {
        app?.setMining(false)
        stopAndResetTimer()
      } else {
        showModal('error', t('notification.st_error'), res.data.error)
      }
      return
    } catch (e) {
      showModal('error', t('notification.st_error'), e.response.data.error)
      return
    }
  }
  
  // Проверяем наличие асиков перед запросом
  const hasAsics = ownedAsicsDisplay.value && ownedAsicsDisplay.value.length > 0
  if (!hasAsics) {
    showModal(
      'warning',
      t('notification.st_attention'),
      t('notification.no_asics_to_start'),
      true // открыть ASICs Shop после закрытия
    )
    return
  }
  
  if (app.isMining == false) {
    try {
      const res = await host.post('start-mining/')
      if (res.status == 200) {
        app.setMining(true)
        await app.initUser()
        startTimer()
      } else {
        showModal('error', t('notification.st_error'), res.data.error)
      }
      return
    } catch (e) {
      // Если асики есть, но не хватает kW - показываем сообщение о пополнении
      showModal(
        'error',
        t('notification.st_error'),
        t('notification.no_energy_for_mining', { value: booostedFarmConsumtion.value }),
      )
      return
    }
  }
}

function generateMathExample() {
  let result = null, num1 = null, num2 = null
  const operations = ['+', '-']
  const operator = operations[Math.floor(Math.random() * operations.length)]

  while (!result) {
    num1 = Math.floor(Math.random() * 100) + 1
    num2 = Math.floor(Math.random() * 100) + 1
    switch (operator) {
      case '+':
        result = num1 + num2;
        break;
      case '-':
        result = num1 - num2;
        break;
    }
  }

  // Генеруємо варіанти відповідей
  const answers = [result] // Додаємо правильну відповідь
  while (answers.length < 4) {
    const deviation = Math.floor(Math.random() * 41) - 20
    const wrongAnswer = result + deviation
    if (
      !answers.includes(wrongAnswer) &&
      wrongAnswer !== 0 &&
      wrongAnswer !== result &&
      (operator === '+' ? wrongAnswer >= 0 : true)
    ) {
      answers.push(wrongAnswer)
    }
  }

  // Перемішуємо масив відповідей
  for (let i = answers.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [answers[i], answers[j]] = [answers[j], answers[i]];
  }

  return {
    firstNumber: num1,
    operator: operator,
    secondNumber: num2,
    result: result,
    answers: answers,
  }
}

const reconnectMining = async () => {
  reconnectExample.value = generateMathExample()
  openReconnectModal.value = true
}

const copyInvite = async () => {
  if (!referralCode.value) {
    try {
      const res = await host.get('user/referral/')
      referralCode.value = res?.data?.referral_code || referralCode.value
    } catch (e) {
      console.error('Failed to load referral code:', e)
    }
  }

  if (!referralCode.value) {
    showModal('error', t('notification.st_error'), t('notification.ref_load_err'))
    return
  }

  const referralLink = `${getReferralBaseUrl()}/auth?ref=${referralCode.value}`
  const text = t('friends.share_message', {
    link: referralLink,
    code: referralCode.value
  })

  // В iframe (лаунчер) clipboard блокируется — копируем через родителя
  if (window.self !== window.top) {
    window.parent.postMessage({ type: 'copy-to-clipboard', text }, '*')
    showModal('success', t('notification.st_success'), t('notification.invite_copied'))
    return
  }
  await navigator.clipboard.writeText(text)
  showModal('success', t('notification.st_success'), t('notification.invite_copied'))
}

let isPaused = ref(false)
let timeoutId = null

// Handle mobile Phantom result → mirror desktop success/error and send purchase info to backend
async function handlePhantomTxResult(e) {
  // Skip showing modal on mobile devices (handled on other views after redirect)
  try {
    const ua = navigator.userAgent || navigator.vendor || ''
    const isMobile = /android|iphone|ipad|ipod|mobile/i.test(ua)
    if (isMobile) return
  } catch {}
  try {
    const { success, signature, asicData } = (e && e.detail) ? e.detail : {}
    if (!asicData) return
    if (success) {
      try {
        // Ensure signature is a string
        let sigStr = signature
        if (typeof sigStr !== 'string') {
          sigStr = sigStr.signature || sigStr.toString()
        }

        const purchaseData = {
          asic_name: asicData.name,
          asic_price: asicData.price || asicData?.price_sol || 0,
          transaction_signature: sigStr,
          asic_index: asicsSheet.findIndex((el) => el.name === asicData.name),
          asic_data: {
            hash_rate: asicData.hash_rate,
            consumption: asicData.consumption,
            speed: asicData.speed,
            rarity: asicData.rarity
          }
        }
        console.log('Mobile purchase data:', purchaseData)
        const backendResponse = await host.post('asic-purchase-success/', purchaseData)
        if (backendResponse.status === 200) {
          showModal('success', t('notification.st_success'),
            t('asic_shop.purchase_success', {
              name: asicData.name,
              signature: String(signature).substring(0, 8)
            }))
          await app.initUser()

          // Обновляем баланс SOL после успешной покупки ASIC (mobile, принудительно через бэкенд)
          setTimeout(() => {
            updateSolBalanceAfterTransaction()
          }, 3000) // Задержка 3 секунды, чтобы транзакция точно подтвердилась в блокчейне
        } else {
          showModal('warning', t('notification.st_attention'),
            t('wallet.topup_error_server'))
        }
      } catch (backendError) {
        console.error('Mobile backend purchase submit failed:', backendError)
        showModal('warning', t('notification.st_attention'),
          t('wallet.topup_error_server'))
      }
    } else {
      showModal('error', t('notification.st_error'), t('asic_shop.purchase_error_phantom'))
    }
  } catch (err) {
    console.error('Mobile phantom-tx-result handler error:', err)
  }
}

function tryConsumePhantomResultFromStorage() {
  try {
    const raw = localStorage.getItem('phantom_tx_result')
    if (!raw) return
    localStorage.removeItem('phantom_tx_result')
    const parsed = JSON.parse(raw)
    if (!parsed) return
    // эмулируем detail
    handlePhantomTxResult({ detail: parsed })
  } catch {}
}

onMounted(() => {
  asicsIsOpen.setBackground('#0B150F')
  document.body.style.background = asicsIsOpen.background
  tg?.setHeaderColor(asicsIsOpen.background)
  app.setPauseUpdate(true)
  startInfoUpdate()
  if (app.isMining) {
    startTimer()
  }
  try { window.addEventListener('phantom-tx-result', handlePhantomTxResult) } catch {}
  // резервное чтение, если событие пришло до подписки
  tryConsumePhantomResultFromStorage()
  // и при возврате на страницу
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tryConsumePhantomResultFromStorage()
  })

  // Очистим URL от служебных параметров после обработки callback
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.get('phantom_sign_callback') === 'true') {
      const url = new URL(window.location.href)
      url.searchParams.delete('phantom_sign_callback')
      window.history.replaceState({}, document.title, url.pathname)
    }
  } catch {}
})

async function startInfoUpdate() {
  if (isProcessing.value || tabs.openDashboard) {
    isPaused.value = true
    return
  }
  try {
    await app.initUser()
    // Загружаем Solana ассеты из nft_string
    if (app.user?.nft_string) {
      try {
        controller = new AbortController()
        const response = await host.post("user-assets/",
          { nft_string: app.user.nft_string },
          { signal: controller.signal }
        )
        console.log('user-assets response:', response.data)
        if (response.status === 200 && response.data) {
          app.setNfts(response.data)
        } else {
          app.setNfts([])
        }
        controller = null
      } catch (e) {
        console.error('Error loading Solana assets:', e)
        console.error('Error details:', e.response?.data)
        app.setNfts([])
      }
    } else {
      app.setNfts([])
    }
    if (!Object.keys(app?.availableNftRentals).length) {
      controller = new AbortController()
      await host.get("available-nft-rentals/", { signal: controller.signal }).then((res) => {
        if (res.status == 200) {
          app.setAvailableRental(res.data)
        }
      }).finally(() => {
        controller = null
      })
    }
    if (!app?.rentedNfts.length) {
      controller = new AbortController()
      await host.get("user-rented-nfts/", { signal: controller.signal }).then((res) => {
        if (res.status == 200) {
          app.setRentedNft(res.data)
        }
      }).finally(() => {
        controller = null
      })
    }
    if (!app?.rentOutNfts.length) {
      controller = new AbortController()
      await host.get("user-lent-nfts/", { signal: controller.signal }).then((res) => {
        if (res.status == 200) {
          app.setRentOutNfts(res.data)
        }
      }).finally(() => {
        controller = null
      })
    }
    updateAsicNfts()
  } catch (err) {
    console.log(err)
  } finally {
    controller = null
    timeoutId = setTimeout(() => startInfoUpdate(), 3000) //set timer
  }
}

const openNftSpeedUpInfo = ref(false)
const openNftSpeedUp = ref(false)
const speedUpAddress = ref(null)

const speedUpNft = (item) => {
  speedUpAddress.value = item.nft ? item.nft : item.address
  openNftSpeedUp.value = true
}


watch(
  [isProcessing, () => tabs.openDashboard],
  ([newIsProcessing, newDashboard]) => {
    if (
      (newIsProcessing == false && isPaused.value == true) ||
      (newDashboard === false && isPaused.value === true)) {
      isPaused.value = false
      startInfoUpdate()
    }
  },
  { immediate: true },
)

// Сбрасываем состояние плашки при деактивации акции
watch(asicsSaleActive, (isActive) => {
  if (!isActive) {
    promoBannerClosed.value = false
  }
})

onUnmounted(() => {
  stopAndResetTimer()
  app.setPauseUpdate(false)
  if (controller) {
    controller.abort()
  }
  if (timeoutId) {
    clearTimeout(timeoutId) // Clear the setTimeout
    timeoutId = null
  }
  // Remove mobile Phantom result listener
  try {
    window.removeEventListener('phantom-tx-result', handlePhantomTxResult)
  } catch {}
})
</script>

<template>
  <SpeedUpModal v-if="openNftSpeedUp" :address="speedUpAddress" @close="openNftSpeedUp = false" />
  <!-- <RedirectModal v-if="openRedirectModal" :link="redirectLink" @close="openRedirectModal = false" /> -->
  <ReconnectModal v-if="openReconnectModal" :example="reconnectExample" @close="checkReconnect" />
  <SpecialPriceModal v-if="openSpecialModal" :saleAsic="currBuyAsic" @close="specialModalResponse" />
  <InfoModal
    v-if="phantomConfirmOpen"
    :confirm-label="t('wallet.phantom_verification_confirm')"
    :body-html="phantomVerificationMessage"
    @close="handlePhantomConfirm"
  >
    <template #header>{{ t('wallet.phantom_verification_title') }}</template>
  </InfoModal>

  <ModalNew v-if="openModal" :status="modalStatus" :title="modalTitle" :body="modalBody" @close="handleModalClose" />
  <!-- <InfoModal v-if="openMiningStopped" @close="openMiningStopped = false">
    <template #modal-body>
      {{ t('modals.mining_stopped.message') }}
    </template>
</InfoModal> -->
  <WithdrawModal v-if="openClaim" @close="getClaimResponse" claim />
  <Transition name="fade">
    <div v-if="asicsIsOpen.openAsicShop || asicsIsOpen.openEquip" class="overlay"
      @click="(openAsics(false), openEquip(false))"></div>
  </Transition>
  <Transition name="slide-up">
    <div v-if="asicsIsOpen.openAsicShop" class="asics-shop">
      <div class="top-panel">
        <div class="ton">
          <img src="@/assets/SOL.png" width="22px" height="22px" />
          <span class="amount">{{ app.getSolBalanceFromCache().toFixed(3) || 0 }}</span>
        </div>
        <h1>{{ t('asic_shop.title') }}</h1>
        <button class="close" @click="openAsics(false)">
          <Exit :width="16" style="color: #fff" />
        </button>
      </div>

      <!-- Toggle button between shop and purchased ASICs -->
      <div class="toggle-panel">
        <!-- Left part (empty for balance) -->
        <div class="toggle-panel-spacer"></div>

        <!-- Toggle in center -->
        <div class="toggle-container">
          <button
            class="toggle-btn"
            :class="{ active: !showOwnedAsics }"
            @click="showOwnedAsics = false"
          >
            {{ t('asic_shop.shop') }}
          </button>
          <button
            class="toggle-btn"
            :class="{ active: showOwnedAsics }"
            @click="showOwnedAsics = true"
          >
            {{ t('asic_shop.your') }}
          </button>
        </div>

        <!-- Right part (notification button) -->
        <div class="toggle-panel-right">
          <Transition name="promo-button">
            <button
              v-if="!showOwnedAsics && asicsSaleActive && promoBannerClosed"
              class="promo-button-compact"
              @click="promoBannerClosed = false"
              :title="t('asic_shop.promo_banner_title')"
            >
              <svg class="promo-button-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M13.73 21a2 2 0 0 1-3.46 0" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                <circle cx="18" cy="5" r="3" fill="#fcd909" stroke="currentColor" stroke-width="1.5"/>
              </svg>
            </button>
          </Transition>
        </div>
      </div>

      <!-- Marketing banner with promotion -->
      <Transition name="promo-banner">
        <div v-if="!showOwnedAsics && asicsSaleActive && !promoBannerClosed" class="promo-banner">
          <div class="promo-banner-shine-wrapper">
            <div class="promo-banner-shine"></div>
          </div>
          <button class="promo-banner-close" @click="promoBannerClosed = true">
            <Exit :width="14" style="color: rgba(255, 255, 255, 0.8)" />
          </button>
          <div class="promo-banner-content">
            <div class="promo-banner-text">
              <div class="promo-banner-title">
                <span class="promo-banner-icon-inline">🔥</span>
                {{ t('asic_shop.promo_banner_title') }}
                <span class="promo-banner-icon-inline">🔥</span>
              </div>
              <div class="promo-banner-description">{{ t('asic_shop.promo_banner_text') }}</div>
            </div>
          </div>
        </div>
      </Transition>

      <div class="asics-list" ref="asicsList">
        <!-- ASICs shop -->
        <template v-if="!showOwnedAsics">
          <div class="item" v-for="asicItem in shopAsics" :key="asicItem.index">
          <div class="picture">
            <!-- <Asics :width="62" :height="62" /> -->
            <img :src="imagePathAsics(asicItem?.name)?.value" :style="asicItem?.rarity == 'Epic' || asicItem?.rarity == 'Legendary'
              ? 'min-width: 125px; margin: -30px 0 -10px'
              : asicItem?.rarity == 'Mythic'
                ? 'min-width: 140px; margin: -30px 0 -10px'
                : 'min-width: 115px'
              " />
            <!-- <span class="tag"
              :style="asicItem.rarity == 'Common' ? 'background-color: #323232' : asicItem.rarity == 'Rare' ? 'background-color: #009600;' : asicItem.rarity == 'Epic' ? 'background-color: #1d4ed8;' : asicItem.rarity == 'Legendary' ? 'background-color: #d97706;' : 'background-color: #6d28d9;'">{{
                asicItem.rarity }}</span> -->
          </div>
          <div class="info">
            <!-- <span v-if="asicItem?.name == 'ASIC S7+'" class="label">{{ t('asic_shop.recommend') }}</span> -->
            <span class="name">{{ asicItem?.name }}</span>
            <span>{{ width > 345 ? t('asic_shop.speed') : t('asic_shop.speed').slice(0, 1) +
              t('asic_shop.speed').slice(-2, -1) }}
              {{
                asicItem?.hash_rate >= 1000
                  ? asicItem?.hash_rate / 1000 + ` ${t('common.per_s', { value: 'Gh' })}`
                  : asicItem?.hash_rate + ` ${t('common.per_s', { value: 'Mh' })}`
              }}</span>
            <span>{{ width > 345 ? t('asic_shop.mining') : t('asic_shop.mining').slice(0, 1) +
              t('asic_shop.mining').slice(-2, -1) }} {{ asicItem?.speed }} {{ t('common.per_d', { value: 'sBTC' })
              }}</span>
            <span>{{ width > 345 ? t('asic_shop.consumption') : t('asic_shop.consumption').slice(0, 1) +
              t('asic_shop.consumption').slice(-2, -1) }} {{ asicItem?.consumption }} {{ t('common.per_h', {
                value:
                  'kW'
              }) }}</span>
          </div>
          <button @click="buyAsics(asicItem.index, asicItem?.payablePrice, asicItem?.link, asicItem?.requiresModal, asicItem?.shop)"
            :disabled="!asicItem?.shop">
            <span>{{ t('asic_shop.buy_asic') }}</span>
            <span class="price" :class="{ saleprice: asicItem?.sale }">
              <img src="@/assets/SOL.png" width="14px" height="14px" />
              {{ asicItem?.original_price ?? asicItem?.price }}
            </span>
            <div v-if="asicItem?.sale && asicItem?.perc" class="sale-perc">-{{ asicItem?.perc }}%</div>
            <div v-if="asicItem?.sale && asicItem?.new_price !== null" class="sale-newprice">
              <img src="@/assets/SOL.png" width="12px" height="12px" />
              {{ asicItem?.new_price }}
            </div>
          </button>
          <span class="tag" :style="asicItem?.rarity == 'Common'
            ? 'background-color: #5D625E'
            : asicItem?.rarity == 'Rare'
              ? 'background-color: #009600;'
              : asicItem?.rarity == 'Epic'
                ? 'background-color: #0918E9;'
                : asicItem?.rarity == 'Legendary'
                  ? 'background-color: #E98509;'
                  : 'background-color: #6B25A1;'
            ">{{ t(`asic_shop.${asicItem?.rarity.toLowerCase()}`) }}</span>
        </div>
        </template>

        <!-- User's purchased ASICs -->
        <div v-if="showOwnedAsics" class="owned-asics">
          <div v-if="ownedAsicsDisplay && ownedAsicsDisplay.length > 0" class="owned-list">
            <div
              class="item owned-item"
              v-for="owned in ownedAsicsDisplay"
              :key="owned.item?.address || owned.item?.nft || owned.idx"
            >
              <div class="picture">
                <img
                  :src="imagePathAsics(owned.imageKey).value"
                  :style="owned.rarity == 'Epic' || owned.rarity == 'Legendary'
                    ? 'min-width: 125px; margin: -30px 0 -10px'
                    : owned.rarity == 'Mythic'
                      ? 'min-width: 140px; margin: -30px 0 -10px'
                      : 'min-width: 115px'"
                />
              </div>
              <div class="info">
                <span class="name">{{ owned.name }}</span>
                <span>{{ width > 345 ? t('asic_shop.speed') : t('asic_shop.speed').slice(0, 1) +
                  t('asic_shop.speed').slice(-2, -1) }}
                  {{
                    owned.hashRate >= 1000
                      ? (owned.hashRate / 1000) + ` ${t('common.per_s', { value: 'Gh' })}`
                      : owned.hashRate + ` ${t('common.per_s', { value: 'Mh' })}`
                  }}</span>
                <span>{{ width > 345 ? t('asic_shop.mining') : t('asic_shop.mining').slice(0, 1) +
                  t('asic_shop.mining').slice(-2, -1) }} {{ owned.speed }} {{ t('common.per_d', { value: 'sBTC' }) }}</span>
                <span>{{ width > 345 ? t('asic_shop.consumption') : t('asic_shop.consumption').slice(0, 1) +
                  t('asic_shop.consumption').slice(-2, -1) }} {{ owned.consumption }} {{ t('common.per_h', { value: 'kW' }) }}</span>
                <div class="status-row" v-if="owned.item?.nft || getTimedNftData(owned.item)">
                  <span v-if="owned.item?.nft" class="status-badge rented">{{ t('asic_shop.rented') }}</span>
                  <span v-if="getTimedNftData(owned.item)" class="status-badge connecting">{{ t('asic_shop.connecting') }}</span>
                </div>
              </div>
              <button disabled>
                <span>{{ t('asic_shop.sell') }}</span>
              </button>
              <span class="tag" :style="`background-color: ${getRarityColor(owned.rarity)}`">
                {{ t(`asic_shop.${(owned.rarity || 'Common').toLowerCase()}`) }}
              </span>
            </div>
          </div>
          <div v-else class="empty-state">
            <p>{{ t('asic_shop.no_asics') }}</p>
            <button @click="showOwnedAsics = false" class="buy-asic-btn">
              {{ t('asic_shop.buy_first_asic') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Transition>

  <Transition name="slide-up">
    <div v-if="asicsIsOpen.openEquip" class="equip-modal">
      <div class="top-panel">
        <div class="ton"></div>
        <h1>{{ t('miner.asic_equip') }}</h1>
        <button class="close" @click="openEquip(false)">
          <Exit :width="16" style="color: #fff" />
        </button>
      </div>
      <div class="asics-list">
        <div class="slot-item" :class="{ rented: item?.nft, connect: getTimedNftData(item) }"
          v-for="(item, idx) in cachedAsicNfts" :key="item">
          <div class="top-label" :class="{ rented: item?.nft, connect: getTimedNftData(item) }">
            {{ t('miner.slot') }} {{ idx + 1 }}</div>
          <div class="pic-wrapper" :class="{ connect: getTimedNftData(item) }">
            <img
              :src="imagePath((item?.metadata?.attributes?.some(attr => attr.value?.toString()?.trim() == 'SBT') && item?.metadata?.attributes?.some(attr => typeof attr.value == 'string' && attr.value.includes('class'))) ?
                `${item?.metadata?.name}-${item?.metadata?.attributes.find(attr => typeof attr.value == 'string' && attr.value.includes('class'))?.value?.split(' ')[0]}` :
                (item?.metadata?.attributes?.some(attr => attr.value?.toString()?.trim() !== 'SBT') && item?.metadata?.attributes?.some(attr => typeof attr.value == 'string' && attr.value.includes('class'))) ?
                  `${item?.metadata?.name?.toUpperCase()}` :
                  item?.metadata?.name ? `${item?.metadata?.name?.toUpperCase()}` :
                  `${item.nft ? getAsicData(item.nft, all_asics, asicsSheet, 'name') : getAsicData(item.address, all_asics, asicsSheet, 'name')}`).value"
              class="pic" />
            <InfoIcon v-if="getTimedNftData(item) && new Date(getTimedNftData(item).block_until) > new Date()"
              class="info-label" :class="{ checked: openNftSpeedUpInfo }"
              @click="openNftSpeedUpInfo = !openNftSpeedUpInfo" />
            <img class="visible-eye" :style="hideSlotInfo[idx] ? 'opacity: 1' : 'opacity: 0.5'" src="@/assets/eye.png"
              width="24px" height="24px" @click="hideSlotInfo[idx] = hideSlotInfo[idx] ? false : true" />
            <div v-if="item?.nft && !hideSlotInfo[idx]" class="rent-time">
              <p>{{ t('miner.rent_end') }}</p>
              <h1>{{ getTimeRemaining(item?.end_date).time }}</h1>
            </div>
            <div v-if="getTimedNftData(item)" class="locked-nft">
              <h1>{{getTimeRemaining(app.timed_nfts?.find(el => el.nft_address == (item.address ??
                item.nft))?.block_until).speedup}}</h1>
              <div class="nft-name" v-if="openNftSpeedUpInfo">{{item?.metadata?.name || all_asics?.find(el => el.a ==
                item?.nft)?.n}}</div>
              <div class="speedup-btn" v-if="!openNftSpeedUpInfo" @click="speedUpNft(item)">
                {{ t('common.speedup') }}
              </div>
              <div class="lock-progress">
                <div class="progress-bar">
                  <div class="progress-fill" :style="{ width: getTimedNftProgress(item) + '%' }">
                  </div>
                </div>
                <div class="progress-text">
                  {{ t('common.connect') }}
                  <span class="progress-percent" v-if="showProgressPercent">
                    ({{ Math.round(getTimedNftProgress(item)) }}%)
                  </span>
                </div>
              </div>
            </div>
            <div class="gradient-overlay"
              :class="{ rented: item?.nft && !hideSlotInfo[idx], connect: getTimedNftData(item) }">
            </div>
            <div class="second-gradient-overlay" v-if="getTimedNftData(item)"></div>
          </div>
          <div class="bottom-panel" v-if="!getTimedNftData(item)">
            <span>{{item?.metadata?.name || all_asics?.find(el => el.a == item?.nft)?.n
            }}</span>
            <div class="chips"></div>
          </div>
        </div>
        <div class="slot-item" v-for="idx in cachedAsicNfts?.length % 2 || cachedAsicNfts?.length == 0 ? 14 : 15"
          :key="idx">
          <div class="top-label">{{ t('miner.slot') }} {{ cachedAsicNfts?.length + idx }}</div>
          <img src="../assets/asics/ASIC S9+.webp" class="picture" style="opacity: 0.25; scale: 0.6" />
          <button class="buy-button" @click="
            () => {
              asicsIsOpen.setOpenEquip(false)
              asicsIsOpen.setOpenAsicsShop(true)
            }
          ">
            {{ t('miner.buy_asic') }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
  <div class="screen-box">
    <div class="currencies">
      <div class="ton currency">
        <!-- <Ton :width="22" :height="22" /> -->
        <img src="@/assets/SOL.png" width="22px" height="22px" />
        <span>{{ app.getSolBalanceFromCache().toFixed(3) || 0 }}</span>
      </div>
      <RouterLink to="/wallet" @click="setNav('wallet')">
        <div class="coin currency">
          <!-- <TonBitcoin :width="22" :height="22" /> -->
          <img src="@/assets/sBTC.webp" width="22px" height="22px" />
          <span>{{ +app?.user?.tbtc_wallet?.toFixed(2) || 0 }}</span>
        </div>
      </RouterLink>
      <RouterLink to="/wallet" @click="setNav('wallet')">
        <div class="energy currency" @click="tabs.setTab('wallet')">
          <!-- <Energy :width="22" :height="22" /> -->
          <img src="@/assets/kW_token.png" width="22px" height="22px" />
          <span>{{ +app?.user?.kw_wallet?.toFixed(2) || 0 }}</span>
        </div>
      </RouterLink>
    </div>
    <div class="mining-panel">
      <div class="miner-block" :style="{
        background: app.isMining
          ? 'radial-gradient(ellipse at right top, #FF3B59, #FF3B5950 35%, transparent), #08150a50'
          : 'radial-gradient(ellipse at right top, #31ff8070, #31ff8030 35%, transparent), #08150a50',
        border: boostActive(0) ? 'none' : '1px solid #ffffff25',
      }">
        <div v-if="boostActive(0)" class="bg"></div>
        <img src="@/assets/mining-panel_new.webp" width="95px" height="95px"
          style="margin: -27px 0 -15px 0; z-index: 2" />
        <div class="grouping">
          <button class="ctrl-mining-btn" @click="startMine" :style="{
            background: app.isMining
              ? 'radial-gradient(ellipse 80% 30% at bottom center, #ffffff50, transparent), linear-gradient(to bottom, #FF3B59, #90192B)'
              : 'radial-gradient(ellipse 80% 30% at bottom center, #ffffff50, transparent), linear-gradient(to bottom, #fcd909, #fea400)',
            color: app.isMining ? '#fff' : '#000',
            boxShadow: app.isMining ? 'inset 0px 0px 0px 1px #ffffff70' : 'none',
          }">
            {{ app.isMining ? t('miner.stop_mine_btn') : t('miner.start_mine_btn') }}
          </button>
          <span>{{ t('miner.mining_time') }} <span class="mining-time">{{ formattedTime }}</span></span>
        </div>
      </div>
      <div class="equip-block">
        <div class="equip-btn" @click="openEquip(true)">
          <EquipButton :width="26" :height="25" style="color: #000" />
        </div>
        <span>{{ t('miner.equip_btn') }}</span>
      </div>
    </div>
    <div class="add-grid">
      <div class="item col-span-2 overflow-visible">
        <div v-if="boostActive(2)" class="bg"></div>
        <div class="item-grouping">
          <img src="@/assets/accum_new.webp" width="70px" style="margin: -3vw 0 0 -2vw" />
          <div class="grid-item-text">
            <span class="data">{{ +(+app?.user?.kw_wallet)?.toFixed(2) || 0 }} kW</span>
            <span class="desc">{{ t('miner.acc_energy') }}</span>
          </div>
        </div>
        <RouterLink to="/wallet" style="z-index: 5;" @click="setNav('wallet')">
          <button>{{ width > 350 ? t('miner.acc_energy_btn') : t('miner.acc_energy_btn').split(" ")[0] }}</button>
        </RouterLink>
      </div>
      <div class="item">
        <div class="item-grouping">
          <img src="@/assets/asic_new.webp" width="46px" />
          <div class="grid-item-text">
            <span class="data">{{ cachedAsicNfts?.length || 0 }}</span>
            <span class="desc">{{ t('miner.asics') }}</span>
          </div>
        </div>
        <button @click="openAsics(true)" class="plus">
          <Cart :width="15" :height="17" style="color: #000" />
          <!-- {{ t('miner.asics_btn') }} -->
        </button>
      </div>
      <div class="item">
        <div class="item-grouping">
          <div class="grid-item-text">
            <span class="data"> <img src="@/assets/sBTC.webp" width="10px" height="10px" />{{ minedTokens }}</span>
            <span class="desc">{{ t('miner.mined') }}</span>
          </div>
        </div>
        <button @click="claim">{{ t('miner.mined_btn') }}</button>
      </div>
      <div class="item" :class="{ 'timeout-pulse': app?.user?.mining_was_stopped }">
        <div v-if="app?.user?.mining_was_stopped"
          class="item-grouping !justify-between !w-full !absolute !z-50 !gap-0 px-2">
          <div class="grid-item-text">
            <span class="data">{{ t('miner.error') }}</span>
            <span class="desc !text-[8px]">{{ t('miner.error_text') }}</span>
          </div>
          <button class="timeout-btn" @click="reconnectMining" :disabled="app?.user?.stop_mining_activate_last !== null &&
            new Date() - new Date(app?.user?.stop_mining_activate_last) < 10 * 60 * 1000
            ">
            {{
              app?.user?.stop_mining_activate_last == null ||
                (app?.user?.stop_mining_activate_last !== null &&
                  new Date() - new Date(app?.user?.stop_mining_activate_last) >= 10 * 60 * 1000)
                ? t('miner.reconnect')
                : reconnectTime
            }}
          </button>
        </div>
        <div class="item-grouping" :style="app?.user?.mining_was_stopped ? 'filter: blur(2px) brightness(0.6)' : ''">
          <img src="@/assets/hash_rate_new.webp" style="width: 46px; height: 46px" />
          <div class="grid-item-text">
            <span class="data">{{+(app?.user?.mining_farm_speed + +(_.sum([...(app?.rentedNfts?.map(el => +el?.hashrate)
              || [])]) / 1000).toFixed(1) - +(_.sum([...(app?.rentOutNfts?.filter(el => el.end_date)?.map(el =>
                +el?.hashrate) || [])]) / 1000).toFixed(1) || 0).toFixed(1)
            }} {{ t('common.per_s', { value: 'Gh' }) }}</span>
            <span class="desc">{{ t('miner.mining_power') }}</span>
          </div>
        </div>
      </div>
      <div class="item">
        <div v-if="boostActive(1)" class="bg"></div>
        <div class="item-grouping">
          <img src="@/assets/power_consumption_new.webp" style="width: 46px; height: 46px" />
          <div class="grid-item-text">
            <span class="data">{{ booostedFarmConsumtion || 0 }} {{ t('common.per_h', { value: 'kW' }) }}</span>
            <span class="desc">{{ t('miner.power_cons') }}</span>
          </div>
        </div>
      </div>
      <div class="item">
        <div class="item-grouping">
          <img src="@/assets/mining_speed_new.webp" style="width: 46px; height: 46px" />
          <div class="grid-item-text">
            <span class="data">{{ +(+app.user?.total_mining_speed - +app.user?.rent_total_mining_speed_minus +
              rentedPlusSpeed)?.toFixed(2) || 0 }} {{ t('common.per_h', { value: 'sBTC' }) }}</span>
            <span class="desc">{{ t('miner.mining_speed') }}</span>
          </div>
        </div>
      </div>
      <div class="item">
        <div class="item-grouping">
          <img src="@/assets/energy_left_new.webp" style="width: 46px; height: 46px" />
          <div class="grid-item-text">
            <!-- <span class="data">{{ +(+app?.user?.farm_runtime)?.toFixed(2) || 0 }} Hours</span> -->
            <span class="data">{{ t('common.hours', {
              n: booostedFarmConsumtion > 0 ? +(+app?.user?.kw_wallet /
                booostedFarmConsumtion)?.toFixed(2) : 0 || 0
            }) }}</span>
            <span class="desc">{{ t('miner.energy_left') }}</span>
          </div>
        </div>
      </div>
      <div class="item" @click="nextBoost">
        <div v-if="currBoost.active" class="bg"></div>
        <div class="item-grouping">
          <div class="-mr-1 p-0 flex flex-col items-center justify-center gap-1">
            <Disk :style="currBoost.name == 'manager' && currBoost.active
              ? 'color: #46FF8D'
              : boostActive(0)
                ? 'color: #46FF8D50'
                : 'color: #ffffff50;'
              " />
            <Disk :style="currBoost.name == 'magnit' && currBoost.active
              ? 'color: #46FF8D'
              : boostActive(1)
                ? 'color: #46FF8D50'
                : 'color: #ffffff50;'
              " />
            <Disk :style="currBoost.name == 'powerbank' && currBoost.active
              ? 'color: #46FF8D'
              : boostActive(2)
                ? 'color: #46FF8D50'
                : 'color: #ffffff50;'
              " />
          </div>
          <!-- <img src="@/assets/boost_new.webp" class="-mr-1" style="width: 46px; height: 46px;" /> -->
          <img v-if="currBoost.name == 'manager'" src="@/assets/boost_am.webp" class="-mr-1"
            style="width: 46px; height: 46px" />
          <img v-else-if="currBoost.name == 'magnit'" src="@/assets/boost_magnit.webp" class="-mr-1"
            style="width: 46px; height: 46px" />
          <img v-else src="@/assets/boost_pb.webp" class="-mr-1" style="width: 46px; height: 46px" />
          <div class="grid-item-text">
            <span class="data">{{
              currBoost.name == 'manager'
                ? 'AM'
                : currBoost.name == 'magnit'
                  ? `${premiumActive ? 24 : (app?.boosters?.find((el) => el.slug == 'magnit')?.n1 || 20)}%`
                  : 'PB'
            }}
              {{ currBoost.forever ? t('miner.boost_forever') : t('miner.boost_text', { time: currBoost.time })
              }}</span>
            <span class="desc">
              <NFTBoost v-if="currBoost.forever" :width="12" :height="13" />
              {{ t('miner.boost') }} •
              <span :style="currBoost.active ? 'color: #46FF8D' : 'color: #FF4646'">{{
                currBoost.active ? t('miner.boost_active') : t('miner.boost_unactive')
              }}</span>
            </span>
          </div>
        </div>
      </div>
      <div class="item">
        <div class="item-grouping">
          <img src="@/assets/co-miners_new.webp" style="width: 46px; height: 46px" />
          <div class="grid-item-text">
            <span class="data">0</span>
            <span class="desc">{{ t('miner.co_miners') }}</span>
          </div>
        </div>
        <button class="plus" @click="copyInvite">+</button>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.5s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.5s ease-in-out;
}

.slide-up-enter-from,
.slide-up-leave-to {
  transform: translateY(100vh);
}

.asics-shop {
  position: absolute;
  top: 140px;
  bottom: 0;
  z-index: 145;
  width: 100%;
  height: calc(100vh - 140px);
  display: flex;
  padding-bottom: 92px;
  flex-direction: column;
  align-items: center;
  border-radius: 1rem 1rem 0 0;
  background:
    url('@/assets/asics-shop-bg.webp') no-repeat top center,
    radial-gradient(ellipse 45% 50% at top center, #31ff8080, transparent),
    #08150a;
  // box-shadow: 0 -10px 40px 10px #31ff8080;

  .top-panel {
    display: flex;
    width: 90%;
    padding: 1rem 0 .5rem;
    align-items: center;

    .ton {
      display: flex;
      align-items: center;
      min-width: 70px;
      gap: 0.3rem;
      background: linear-gradient(to right, transparent, #00000050);
      border-radius: 1rem;

      .amount {
        color: #fff;
        width: max-content;
        font-family: 'Inter' !important;
        font-weight: 600;
        font-size: 13px;
        padding: 0 0.5rem 0 0;
      }
    }

    h1 {
      text-align: center;
      color: #fff;
      max-width: 100%;
      width: 100%;
      font-family: 'Inter' !important;
      font-weight: 600;
      font-size: clamp(14px, 5.5dvw, 24px);
      text-wrap: nowrap;
    }

    .close {
      width: 20%;
      display: flex;
      align-items: center;
      justify-content: end;
    }
  }

  .toggle-panel {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    width: 90%;
    align-items: center;
    gap: 0.75rem;
    margin-bottom: 1rem;
    position: relative;

    .toggle-panel-spacer {
      // Пустой спейсер для баланса - обеспечивает симметрию
      min-width: 48px;
    }

    .toggle-container {
      display: flex;
      background: rgba(0, 0, 0, 0.5);
      border-radius: 20px;
      padding: 2px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      grid-column: 2;
      justify-self: center;

      .toggle-btn {
        padding: 8px 20px;
        border-radius: 20px;
        border: none;
        background: transparent;
        color: #fff;
        font-family: 'Inter' !important;
        font-weight: 600;
        font-size: 16px;
        cursor: pointer;
        transition: all 0.3s ease;

        &.active {
          background: linear-gradient(180deg, #e2f974 0%, #009600 100%);
          color: #000;
        }

        &:hover:not(.active) {
          background: rgba(255, 255, 255, 0.1);
        }
      }
    }

    .toggle-panel-right {
      grid-column: 3;
      display: flex;
      justify-content: flex-end;
      align-items: center;
    }

    .promo-button-compact {
      width: 48px;
      height: 48px;
      border-radius: 50%;
      border: none;
      background: linear-gradient(135deg,
        rgba(252, 217, 9, 0.2) 0%,
        rgba(254, 164, 0, 0.2) 50%,
        rgba(226, 249, 116, 0.15) 100%);
      backdrop-filter: blur(10px);
      border: 1px solid rgba(252, 217, 9, 0.4);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow:
        0 4px 15px rgba(252, 217, 9, 0.3),
        inset 0 1px 0 rgba(255, 255, 255, 0.1);
      transition: all 0.3s ease;
      z-index: 10;
      flex-shrink: 0;

      &:hover {
        transform: scale(1.1);
        box-shadow:
          0 6px 20px rgba(252, 217, 9, 0.4),
          inset 0 1px 0 rgba(255, 255, 255, 0.2);
        border-color: rgba(252, 217, 9, 0.6);
      }

      &:active {
        transform: scale(0.95);
      }

      .promo-button-icon {
        color: #ffffff;
        filter: drop-shadow(0 2px 4px rgba(255, 255, 255, 0.3));
        animation: iconPulse 2.5s ease-in-out infinite,
                   iconShake 3s ease-in-out infinite;

        @keyframes iconPulse {
          0%, 100% {
            transform: scale(1);
            opacity: 1;
          }
          50% {
            transform: scale(1.15);
            opacity: 0.95;
          }
        }

        @keyframes iconShake {
          0%, 100% {
            transform: rotate(0deg);
          }
          10%, 30%, 50%, 70%, 90% {
            transform: rotate(-3deg);
          }
          20%, 40%, 60%, 80% {
            transform: rotate(3deg);
          }
        }
      }
    }
  }

  // Анимации для круглой кнопки
  .promo-button-enter-active {
    transition: all 0.6s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .promo-button-leave-active {
    transition: all 0.4s cubic-bezier(0.55, 0.055, 0.675, 0.19);
  }

  .promo-button-enter-from {
    opacity: 0;
    transform: scale(0) rotate(-180deg);
    filter: blur(4px);
  }

  .promo-button-enter-to {
    opacity: 1;
    transform: scale(1) rotate(0deg);
    filter: blur(0);
  }

  .promo-button-leave-from {
    opacity: 1;
    transform: scale(1) rotate(0deg);
    filter: blur(0);
  }

  .promo-button-leave-to {
    opacity: 0;
    transform: scale(0.8) rotate(180deg);
    filter: blur(4px);
  }

  .promo-banner {
    position: relative;
    width: 90%;
    margin-bottom: 1rem;
    background: linear-gradient(135deg,
      rgba(252, 217, 9, 0.15) 0%,
      rgba(254, 164, 0, 0.15) 50%,
      rgba(226, 249, 116, 0.1) 100%);
    backdrop-filter: blur(10px);
    border: 1px solid rgba(252, 217, 9, 0.3);
    border-radius: 1rem;
    padding: 1.2rem 1rem;
    min-height: auto;
    height: auto;
    max-height: none;
    overflow: visible;
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
    animation: promoPulse 4s ease-in-out infinite;
    box-shadow:
      0 4px 20px rgba(252, 217, 9, 0.2),
      inset 0 1px 0 rgba(255, 255, 255, 0.1);

    .promo-banner-shine-wrapper {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      border-radius: 1rem;
      z-index: 0;
      pointer-events: none;
    }

    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: linear-gradient(135deg,
        rgba(252, 217, 9, 0.2) 0%,
        rgba(254, 164, 0, 0.2) 50%,
        rgba(226, 249, 116, 0.15) 100%);
      border-radius: 1rem;
      opacity: 0;
      z-index: -1;
      animation: promoGlow 3s ease-in-out infinite;
      transition: opacity 0.3s ease;
    }

    @keyframes promoPulse {
      0%, 100% {
        box-shadow:
          0 4px 20px rgba(252, 217, 9, 0.2),
          inset 0 1px 0 rgba(255, 255, 255, 0.1);
        border-color: rgba(252, 217, 9, 0.3);
      }
      50% {
        box-shadow:
          0 8px 35px rgba(252, 217, 9, 0.5),
          inset 0 1px 0 rgba(255, 255, 255, 0.2);
        border-color: rgba(252, 217, 9, 0.6);
      }
    }

    @keyframes promoGlow {
      0%, 100% {
        opacity: 0;
      }
      50% {
        opacity: 0.4;
      }
    }

    .promo-banner-shine {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: linear-gradient(
        90deg,
        transparent 0%,
        transparent 30%,
        rgba(255, 255, 255, 0.25) 50%,
        transparent 70%,
        transparent 100%
      );
      animation: shine 4s ease-in-out infinite;
      pointer-events: none;
      transform: translateX(-100%);

      @keyframes shine {
        0% {
          transform: translateX(-100%) skewX(-15deg);
        }
        50% {
          transform: translateX(200%) skewX(-15deg);
        }
        100% {
          transform: translateX(200%) skewX(-15deg);
        }
      }
    }

    .promo-banner-close {
      position: absolute;
      top: 0.75rem;
      right: 0.75rem;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: none;
      background: rgba(0, 0, 0, 0.3);
      backdrop-filter: blur(5px);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 10;
      transition: background 0.3s ease,
                  transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
      will-change: transform, background;
      backface-visibility: hidden;
      transform: translateZ(0);

      &:hover {
        background: rgba(0, 0, 0, 0.5);
        transform: translateZ(0) scale(1.15);
      }

      &:active {
        transform: translateZ(0) scale(0.95);
        transition: transform 0.1s ease;
      }

      &:not(:hover):not(:active) {
        transform: translateZ(0) scale(1);
      }
    }

    .promo-banner-icon-inline {
      display: inline-block;
      font-size: 1.2rem;
      margin: 0 0.3rem;
      animation: iconBounce 2.5s cubic-bezier(0.68, -0.55, 0.265, 1.55) infinite,
                 iconGlow 2s ease-in-out infinite;
      vertical-align: middle;
      filter: drop-shadow(0 0 4px rgba(252, 217, 9, 0.6));

      @keyframes iconBounce {
        0%, 100% {
          transform: translateY(0) scale(1) rotate(0deg);
        }
        25% {
          transform: translateY(-5px) scale(1.15) rotate(-5deg);
        }
        50% {
          transform: translateY(-8px) scale(1.2) rotate(0deg);
        }
        75% {
          transform: translateY(-5px) scale(1.15) rotate(5deg);
        }
      }

      @keyframes iconGlow {
        0%, 100% {
          filter: drop-shadow(0 0 4px rgba(252, 217, 9, 0.6));
        }
        50% {
          filter: drop-shadow(0 0 8px rgba(252, 217, 9, 0.9));
        }
      }

      &:last-child {
        animation-delay: 0.4s;
      }
    }

    .promo-banner-content {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      z-index: 2;
      width: 100%;
      flex: 1;
      padding: 0 0.5rem;
      min-height: 100%;

      .promo-banner-text {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
        flex: 1;
        min-width: 0;
        width: 100%;
        word-wrap: break-word;
        overflow-wrap: break-word;
        overflow: visible;

        .promo-banner-title {
          color: #fcd909;
          font-family: 'Inter' !important;
          font-weight: 700;
          font-size: clamp(14px, 4vw, 18px);
          line-height: 1.4;
          text-shadow: 0 2px 8px rgba(252, 217, 9, 0.4);
          letter-spacing: 0.02em;
          word-wrap: break-word;
          overflow-wrap: break-word;
          white-space: normal;
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-wrap: wrap;
          gap: 0.2rem;
        }

        .promo-banner-description {
          color: rgba(255, 255, 255, 0.9);
          font-family: 'Inter' !important;
          font-weight: 500;
          font-size: clamp(11px, 3vw, 13px);
          line-height: 1.6;
          word-wrap: break-word;
          overflow-wrap: break-word;
          white-space: normal;
          width: 100%;
          display: block;
          text-align: center;
          will-change: auto;
          backface-visibility: hidden;
          transform: translateZ(0);
        }
      }
    }

    @media (max-width: 420px) {
      padding: 1rem 0.75rem;

      .promo-banner-close {
        top: 0.5rem;
        right: 0.5rem;
        width: 24px;
        height: 24px;
      }

      .promo-banner-icon-inline {
        font-size: 1rem;
        margin: 0 0.2rem;
      }

      .promo-banner-content {
        gap: 0.5rem;
        align-items: flex-start;
        padding: 0 0.5rem;

        .promo-banner-text {
          gap: 0.4rem;

          .promo-banner-title {
            line-height: 1.3;
            font-size: clamp(13px, 3.5vw, 16px);
          }

          .promo-banner-description {
            line-height: 1.5;
          }
        }
      }
    }
  }

  // Анимации для плашки
  .promo-banner-enter-active {
    transition: opacity 0.6s cubic-bezier(0.34, 1.56, 0.64, 1),
                transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1),
                filter 0.6s ease-out;
  }

  .promo-banner-leave-active {
    transition: opacity 0.3s ease-out,
                transform 0.3s ease-out,
                filter 0.3s ease-out,
                margin-bottom 0.3s ease-out,
                height 0.3s ease-out,
                padding 0.3s ease-out;
    pointer-events: none;
  }

  .promo-banner-enter-from {
    opacity: 0;
    transform: translateY(-15px);
    filter: blur(4px);
  }

  .promo-banner-enter-to {
    opacity: 1;
    transform: translateY(0);
    filter: blur(0);
  }

  .promo-banner-leave-from {
    opacity: 1;
    transform: translateY(0);
    filter: blur(0);
    margin-bottom: 1rem;
    height: auto;
    padding: 1.2rem 1rem;
  }

  .promo-banner-leave-to {
    opacity: 0;
    transform: translateY(-10px);
    filter: blur(3px);
    margin-bottom: 0;
    height: 0;
    padding: 0;
    overflow: hidden;
  }

  .asics-list {
    display: flex;
    width: 90%;
    flex-direction: column;
    padding: 10px 0;
    align-items: center;
    // gap: .5rem;
    gap: 1.5rem;
    overflow-y: scroll;
    margin-bottom: -10px;
    -ms-overflow-style: none;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    .item {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
      background: #08150a50;
      backdrop-filter: blur(5px);
      box-shadow: inset 0 0 0 1px #ffffff25;
      border-radius: 1rem;
      padding: 0.7rem 1rem;
      gap: 1rem;
      overflow: visible;

      .picture {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        // gap: 0.4rem;
        gap: 0;
        // width: min(95px, 12dvh);
        max-width: 95px;

        img {
          // width: 62px;
          // max-width: 62px;
          min-width: 115px;
          margin: -25px 0 -10px;
          height: auto;
        }
      }

      .tag {
        position: absolute;
        bottom: 0;
        width: 100%;
        text-align: center;
        color: #fff;
        font-family: 'Inter' !important;
        text-transform: uppercase;
        font-weight: 600;
        font-size: 0.55rem;
        background-color: #323232;
        border-radius: 0 0 1rem 1rem;
        padding: 0.2rem 0;
        margin: 0 -1rem;
        z-index: -10;
      }

      .runline {
        position: absolute;
        bottom: 0;
        width: 100%;
        color: #fff;
        font-family: 'Inter' !important;
        text-transform: uppercase;
        font-weight: 400;
        font-size: 0.55rem;
        background-color: #323232;
        border-radius: 0 0 1rem 1rem;
        padding: 0.2rem 0;
        margin: 0 -1rem;
        z-index: -10;
        overflow: hidden;

        .backplane {
          position: relative;
          width: 100%;
          height: 80%;
          display: flex;
          justify-content: start;
          align-items: center;
          background: #fccd08;

          .asic-type {
            position: absolute;
            left: 50%;
            padding: 0.2rem 1rem;
            text-align: center;
            color: #fff;
            font-family: 'Inter' !important;
            text-transform: uppercase;
            font-weight: 600;
            font-size: 0.55rem;
            border-radius: 0.1rem;
            transform: translateX(-50%);
            border-radius: 0.3rem;
            box-shadow: inset 0 0 0 1px #ffffff40;
            z-index: 10;
          }

          .textline {
            text-align: center;
            color: #000;
            text-transform: uppercase;
            animation: text 8s infinite linear;
            white-space: nowrap;
            z-index: 1;
          }

          @keyframes text {
            0% {
              transform: translateX(0);
            }

            100% {
              transform: translateX(-50%);
            }
          }
        }
      }

      .info {
        display: flex;
        flex-direction: column;
        align-items: start;
        justify-content: center;
        width: 100%;
        min-width: 110px;
        line-height: 95%;
        margin-bottom: 10px;

        span:not(.name):not(.label) {
          text-wrap: nowrap;
        }

        .label {
          color: #000;
          font-family: 'Inter' !important;
          font-weight: 600;
          font-size: 0.5rem;
          padding: 0 0.5rem;
          border-radius: 1rem;
          margin: -0.4rem 0 0.1rem;
          background: radial-gradient(ellipse 80% 40% at bottom center, #ffffff90, transparent),
            linear-gradient(to bottom, #e2f974, #009600);
        }

        .name {
          color: #fff;
          font-family: 'Inter' !important;
          font-weight: 700;
          font-size: 1rem;
          margin-bottom: 3px;
        }

        span {
          color: #ffffff70;
          font-family: 'Inter' !important;
          font-weight: 400;
          font-size: 10px;
        }
      }

      button {
        position: absolute;
        top: 50%;
        right: 5px;
        transform: translateY(-50%);
        display: flex;
        flex-direction: column;
        align-items: center;
        min-width: max-content;
        padding: 0.2rem 0.7rem;
        margin-right: 0.2rem;
        margin-left: auto;
        border-radius: 0.7rem;
        overflow: visible;
        background: radial-gradient(ellipse 80% 40% at bottom center, #ffffff90, transparent),
          linear-gradient(to bottom, #e2f974, #009600);

        &:active {
          background: radial-gradient(ellipse 80% 40% at bottom center, #ffffff90, transparent),
            linear-gradient(to bottom, #e2f97490, #00960090);
        }

        &:disabled {
          background: radial-gradient(ellipse 80% 20% at top, #ffffff50, transparent),
            linear-gradient(to bottom, #e2e2e2, #646464);
        }

        span {
          color: #000;
          font-family: 'Inter' !important;
          font-weight: 700;
          font-size: 10px;
        }

        .price {
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 0.3rem;
          font-size: 12px;
          line-height: 16pt;

          &.saleprice {
            position: relative;
            display: flex;
            justify-content: center;
            align-items: center;
            color: #000;

            &::before {
              content: '';
              position: absolute;
              left: -5%;
              right: 0;
              bottom: 40%;
              height: 3px;
              width: 110%;
              background: linear-gradient(to right, #7a060690, #e00b0b 40%, #e00b0b);
              border-radius: 1rem;
              z-index: 1;
              pointer-events: none;
            }
          }
        }

        .sale-perc {
          position: absolute;
          left: -10px;
          top: -15px;
          padding: 0.1rem 0.2rem;
          transform: rotate(-10deg);
          border-radius: 0.3rem;
          font-family: 'Inter' !important;
          font-size: 12px;
          font-weight: bold;
          box-shadow:
            0 0 15px 2px #fccd0835,
            0 0 2px 2px #00000020;
          background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
            linear-gradient(to bottom, #fcd909, #fea400);
        }

        .sale-newprice {
          position: absolute;
          bottom: -12px;
          right: -8px;
          display: flex;
          justify-content: center;
          align-items: center;
          gap: 0.2rem;
          font-family: 'Inter' !important;
          font-size: 10px;
          font-weight: bold;
          padding: 0.1rem 0.2rem;
          border-radius: 0.3rem;
          box-shadow:
            0 0 15px 2px #fccd0835,
            -1px -1px 2px 2px #00000020;
          background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
            linear-gradient(to bottom, #fcd909, #fea400);
        }
      }
    }
  }

  .owned-asics {
    display: flex;
    width: 100%;
    flex-direction: column;
    align-items: center;

    .owned-list {
      display: flex;
      width: 100%;
      flex-direction: column;
      gap: 1.5rem;

      .owned-item {
        position: relative;
        display: flex;
        align-items: center;
        width: 100%;
        background: #08150a50;
        backdrop-filter: blur(5px);
        box-shadow: inset 0 0 0 1px #ffffff25;
        border-radius: 1rem;
        padding: 0.7rem 1rem;
        gap: 1rem;
        overflow: visible;

        .picture {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          max-width: 95px;

          img {
            min-width: 115px;
            margin: -25px 0 -10px;
            height: auto;
          }
        }

        .info {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          justify-content: center;
          width: 100%;
          min-width: 110px;
          line-height: 95%;
          margin-bottom: 10px;

          .name {
            color: #fff;
            font-family: 'Inter' !important;
            font-weight: 700;
            font-size: 1rem;
            margin-bottom: 3px;
          }

          span:not(.name) {
            color: #ffffff70;
            font-family: 'Inter' !important;
            font-weight: 400;
            font-size: 10px;
            text-wrap: nowrap;
          }

          .status-row {
            display: flex;
            align-items: center;
            gap: 0.4rem;
            margin-top: 0.35rem;

            .status-badge {
              display: inline-flex;
              align-items: center;
              justify-content: center;
              padding: 0.2rem 0.45rem;
              border-radius: 0.5rem;
              font-size: 9px;
              font-weight: 600;
              text-transform: uppercase;
              letter-spacing: 0.02em;

              &.rented {
                background: linear-gradient(to bottom, #ff9f1c, #ff6f00);
                color: #1b0b00;
              }

              &.connecting {
                background: linear-gradient(to bottom, #31cfff, #1b43ff);
                color: #fff;
              }
            }
          }
        }

        button {
          position: absolute;
          top: 50%;
          right: 5px;
          transform: translateY(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          min-width: max-content;
          padding: 0.35rem 1.1rem;
          border-radius: 0.7rem;
          overflow: visible;
          background: linear-gradient(to bottom, #3a3a3a, #1f1f1f);
          opacity: 0.6;
          cursor: not-allowed;
          pointer-events: none;

          span {
            color: #ffffffa0;
            font-family: 'Inter' !important;
            font-weight: 600;
            font-size: 11px;
            letter-spacing: 0.01em;
          }
        }
      }

      @media (max-width: 420px) {
        .owned-item {
          flex-direction: row;
          align-items: center;
        }
      }
    }

    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 2rem;
      text-align: center;

      p {
        color: #ffffff70;
        font-family: 'Inter' !important;
        font-size: 16px;
        margin-bottom: 1rem;
      }

      .buy-asic-btn {
        padding: 0.5rem 1rem;
        border-radius: 0.7rem;
        background: radial-gradient(ellipse 80% 40% at bottom center, #ffffff90, transparent),
          linear-gradient(to bottom, #e2f974, #009600);
        color: #000;
        font-family: 'Inter' !important;
        font-weight: 700;
        font-size: 14px;
        border: none;
        cursor: pointer;

        &:active {
          background: radial-gradient(ellipse 80% 40% at bottom center, #ffffff90, transparent),
            linear-gradient(to bottom, #e2f97490, #00960090);
        }
      }
    }
  }
}

.equip-modal {
  position: absolute;
  top: 140px;
  bottom: 0;
  z-index: 145;
  width: 100%;
  height: calc(100vh - 140px);
  display: flex;
  padding-bottom: 92px;
  flex-direction: column;
  align-items: center;
  border-radius: 1rem 1rem 0 0;
  background:
    url('@/assets/asics-shop-bg.webp') no-repeat top center,
    radial-gradient(ellipse 45% 50% at top center, #31ff8080, transparent),
    #08150a;
  // box-shadow: 0 -10px 40px 10px #31ff8080;

  .top-panel {
    display: flex;
    width: 90%;
    padding: 1rem 0 .5rem;
    align-items: center;

    .ton {
      display: flex;
      align-items: center;
      min-width: 70px;
      gap: 0.3rem;
      background: linear-gradient(to right, transparent, #00000050);
      border-radius: 1rem;

      .amount {
        color: #fff;
        width: max-content;
        font-family: 'Inter' !important;
        font-weight: 600;
        font-size: 13px;
        padding: 0 0.5rem 0 0;
      }
    }

    h1 {
      text-align: center;
      color: #fff;
      max-width: 100%;
      width: 100%;
      font-family: 'Inter' !important;
      font-weight: 600;
      font-size: clamp(14px, 5.5dvw, 24px);
      text-wrap: nowrap;
    }

    .close {
      width: 20%;
      display: flex;
      align-items: center;
      justify-content: end;
    }
  }

  .asics-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
    width: 90%;
    padding: 10px 0;
    margin-bottom: -10px;
    overflow-y: scroll;
    -ms-overflow-style: none;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    .slot-item {
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      width: 100%;
      height: auto;
      aspect-ratio: 1/1;
      background: #08150a50;
      backdrop-filter: blur(5px);
      box-shadow: inset 0 0 0 2px #009600;
      border-radius: 1rem;
      gap: 1rem;

      &.connect {
        box-shadow: inset 0 0 0 2px #565656;
      }

      &.rented {
        box-shadow: inset 0 0 0 2px #8143fc;
      }

      .buy-button {
        color: #000;
        background: linear-gradient(to bottom, #e2f974, #009600);
        box-shadow: inset 0 0 2px 2px #ffffff50;
        padding: 0.7rem 1rem;
        border-radius: 0.3rem;
        font-family: 'Inter' !important;
        font-weight: 600;
        font-size: 13px;
        z-index: 30;

        &:active {
          background: linear-gradient(to bottom, #e2f97490, #00960090);
        }
      }

      .top-label {
        position: absolute;
        z-index: 50;
        top: 0;
        width: 100%;
        text-align: center;
        display: flex;
        justify-content: center;
        align-items: center;
        border-radius: 1rem 1rem 0 0;
        font-family: 'Inter' !important;
        font-size: 14px;
        font-weight: bold;
        background: linear-gradient(to bottom, #e2f974, #009600);

        &.connect {
          color: #000;
          background: linear-gradient(to bottom, #E2E2E2, #646464);
        }

        &.rented {
          color: #fff;
          background: linear-gradient(to bottom, #B28FF8, #8143FC);
        }
      }

      .pic-wrapper {
        position: relative;
        width: 100%;
        height: 100%;


        .info-label {
          position: absolute;
          right: 10px;
          top: 30px;
          width: 18px;
          height: 18px;
          z-index: 20;
          transition: all 100ms ease-in-out;

          &.checked {
            transform: scale(0.8);
            opacity: 0.7;
          }
        }

        .rent-time {
          position: absolute;
          z-index: 15;
          width: 100%;
          left: 50%;
          top: 50%;
          transform: translate(-50%, -50%);
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          gap: 3px;

          >p {
            font-family: 'Inter';
            font-size: 12px;
            font-weight: bold;
            letter-spacing: 0;
            color: #8A8C8F;
          }

          >h1 {
            font-family: 'Inter';
            font-size: 20px;
            font-weight: bold;
            letter-spacing: 0;
            color: #fff;
          }
        }

        .locked-nft {
          position: absolute;
          z-index: 15;
          width: 100%;
          left: 50%;
          bottom: 5%;
          transform: translateX(-50%);
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          gap: 3px;

          .nft-name {
            width: 100%;
            color: #fff;
            font-family: 'Inter' !important;
            font-size: clamp(8px, 3vw, 14px);
            line-height: clamp(12px, 7.5vw, 30px);
            font-weight: bold;
            text-transform: uppercase;
            text-align: center;
          }

          >p {
            font-family: 'Inter';
            font-size: 12px;
            font-weight: bold;
            letter-spacing: 0;
            color: #8A8C8F;
          }

          >h1 {
            font-family: 'Inter';
            font-size: 24px;
            font-weight: bold;
            letter-spacing: 0%;
            color: #fff;
          }

          .speedup-btn {
            color: transparent;
            display: flex;
            align-items: center;
            gap: 0.5rem;
            font-family: 'Inter';
            font-weight: 600;
            font-size: clamp(12px, 5vw, 20px);
            overflow: hidden;
            background: linear-gradient(90deg, transparent, #fff, transparent);
            background-repeat: no-repeat;
            background-size: 80%;
            animation: animate 2.5s linear infinite;
            -webkit-background-clip: text;
            -webkit-text-fill-color: rgba(255, 255, 255, 0);
          }

          .lock-progress {
            width: 80%;
            margin-top: 8px;

            .progress-bar {
              width: 100%;
              height: 4px;
              background: rgba(255, 255, 255, 0.2);
              border-radius: 2px;
              overflow: hidden;

              .progress-fill {
                height: 100%;
                background: linear-gradient(90deg, #ffffff, #c8c8c8);
                border-radius: 2px;
                transition: width 0.3s ease;
                position: relative;
                overflow: hidden;

                &::after {
                  content: '';
                  position: absolute;
                  top: 0;
                  left: -100%;
                  width: 100%;
                  height: 100%;
                  background: linear-gradient(90deg, transparent, rgba(61, 61, 61, 0.595), transparent);
                  animation: shimmer 2s infinite;
                }

                @keyframes shimmer {
                  0% {
                    left: -100%;
                  }

                  100% {
                    left: 100%;
                  }
                }
              }
            }

            .progress-text {
              margin-top: 4px;
              font-family: 'Inter';
              font-size: 10px;
              font-weight: 400;
              color: rgba(255, 255, 255, 0.7);
              text-align: center;

              .progress-percent {
                color: #ffffff;
                font-weight: 600;
              }
            }
          }

          @keyframes animate {
            0% {
              background-position: -500%;
            }

            100% {
              background-position: 500%;
            }
          }
        }

        .pic {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          border-radius: 1rem;
          object-fit: contain;
          z-index: 0;
        }

        .visible-eye {
          position: absolute;
          top: 27px;
          right: 5px;
          z-index: 60;
        }

        &.connect {
          .pic {
            filter: blur(1px);
            opacity: 0.2;
          }

          .visible-eye {
            display: none;
          }
        }

        .gradient-overlay {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: linear-gradient(to bottom, #000000, transparent, #000000);
          border-radius: 1rem;
          z-index: 10;
          pointer-events: none;

          &.rented {
            background: linear-gradient(to bottom, #000000bb, transparent, #000000bb), #24242499;
          }

          &.connect {
            background: linear-gradient(to bottom, #363636B3, #363636B3);
          }
        }

        .second-gradient-overlay {
          position: absolute;
          bottom: 0;
          left: 0;
          width: 100%;
          height: 40%;
          background: linear-gradient(to bottom, transparent, #000000);
          border-radius: 0 0 1rem 1rem;
          z-index: 12;
          pointer-events: none;
        }
      }

      .picture {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        border-radius: 1rem;
        object-fit: contain;
        z-index: 0;
      }

      .bottom-panel {
        position: absolute;
        bottom: 0;
        width: 100%;
        padding: 1rem 0;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        z-index: 30;

        span {
          width: 100%;
          color: #fff;
          font-family: 'Inter' !important;
          font-size: clamp(8px, 3vw, 14px);
          font-weight: bold;
          text-transform: uppercase;
          text-align: center;
        }
      }
    }
  }
}

.screen-box {
  width: 100%;
  height: 90vh;
  background: radial-gradient(ellipse 80% 30% at top, #31ff80, transparent 100%), #08150a;
  padding: 10px 0;
  display: flex;
  flex-direction: column;
  gap: 1rem;

  .add-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 0 auto;
    width: 90%;
    padding: 15px 0 70% 0;
    gap: 10px;
    overflow-y: scroll;
    -ms-overflow-style: none;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
      /* Safari and Chrome */
    }

    .item {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 0 0 0.5rem;
      background: #08150a50;
      border: 1px solid #ffffff25;
      border-radius: 1rem;
      height: 54px;
      z-index: 1;
      width: 100%;

      &.timeout-pulse {
        border: 1px solid #ff3b59;
        animation: pulse linear 2s infinite;

        @keyframes pulse {
          0% {
            border-color: #ff3b59;
            box-shadow: inset 0 0 3px 1px #ff3b5950;
          }

          50% {
            border-color: #ff3b5925;
            box-shadow: inset 0 0 3px 3px #ff3b5925;
          }

          100% {
            border-color: #ff3b59;
            box-shadow: inset 0 0 3px 1px #ff3b5950;
          }
        }
      }

      .bg {
        --m-i: linear-gradient(#000, #000);
        --m-o: content-box, padding-box;
        position: absolute;
        left: 0;
        top: 0;
        width: 100%;
        height: 100%;
        border-radius: 15px;
        padding: 2px;
        -webkit-mask-image: var(--m-i), var(--m-i);
        mask-image: var(--m-i), var(--m-i);
        -webkit-mask-origin: var(--m-o);
        mask-origin: var(--m-o);
        -webkit-mask-clip: var(--m-o);
        mask-composite: exclude;
        border: none;
        overflow: hidden;

        &::before {
          content: '';
          position: absolute;
          left: 50%;
          top: 50%;
          margin: 0 auto;
          width: 120%;
          z-index: -1;
          aspect-ratio: 1/1;
          transform-origin: 0% 0%;
          place-content: center;
          place-items: center;
          background-image: linear-gradient(to right, #46ff8d, #006928, transparent);
          animation: speeen linear 2s infinite;

          @keyframes speeen {
            from {
              transform: rotate(0deg) translate(-50%, -50%);
            }

            to {
              transform: rotate(360deg) translate(-50%, -50%);
            }
          }
        }
      }

      .reconnect {
        --m-i: linear-gradient(#000, #000);
        --m-o: content-box, padding-box;
        position: absolute;
        left: 0;
        top: 0;
        width: 100%;
        height: 100%;
        border-radius: 15px;
        padding: 2px;
        -webkit-mask-image: var(--m-i), var(--m-i);
        mask-image: var(--m-i), var(--m-i);
        -webkit-mask-origin: var(--m-o);
        mask-origin: var(--m-o);
        -webkit-mask-clip: var(--m-o);
        mask-composite: exclude;
        border: none;
        overflow: hidden;

        &::before {
          content: '';
          position: absolute;
          left: 50%;
          top: 50%;
          margin: 0 auto;
          width: 150%;
          z-index: -1;
          aspect-ratio: 1/1;
          transform-origin: 0% 0%;
          place-content: center;
          place-items: center;
          background-image: linear-gradient(to right, #ff3b59, #690002, transparent);
          animation: speeen linear 2s infinite;

          @keyframes speeen {
            from {
              transform: rotate(0deg) translate(-50%, -50%);
            }

            to {
              transform: rotate(360deg) translate(-50%, -50%);
            }
          }
        }
      }

      .item-grouping {
        display: flex;
        align-items: center;
        gap: 0.3rem;
        z-index: 2;

        .grid-item-text {
          display: flex;
          flex-direction: column;

          .data {
            display: flex;
            align-items: center;
            gap: 0.2rem;
            font-family: 'Inter' !important;
            font-size: clamp(8px, 3.2vw, 13px);
            font-weight: 700;
            color: #fff;
          }

          .desc {
            // text-wrap: nowrap;
            // display: flex;
            // align-items: center;
            // gap: 0.1rem;
            font-family: 'Inter' !important;
            font-size: 10px;
            color: #ffffff50;
          }
        }
      }

      button {
        color: #212121;
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd909, #fea400);
        padding: 0 0.5rem;
        margin-right: 0.5rem;
        max-height: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        height: 24px;
        font-family: 'Inter' !important;
        font-size: 10px;
        font-weight: 700;
        border-radius: 5px;

        &.timeout-btn {
          color: #fff;
          background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
            linear-gradient(to bottom, #ff3b59, #90192b);
          animation: pulsation 2s infinite;

          @keyframes pulsation {
            0% {
              color: #fff;
              background: radial-gradient(ellipse 100% 30% at bottom center,
                  #ffffff70,
                  transparent),
                linear-gradient(to bottom, #ff3b59, #90192b);
            }

            50% {
              color: #212121;
              background: radial-gradient(ellipse 100% 30% at bottom center,
                  #ffffff70,
                  transparent),
                linear-gradient(to bottom, #fcd909, #fea400);
            }

            100% {
              color: #fff;
              background: radial-gradient(ellipse 100% 30% at bottom center,
                  #ffffff70,
                  transparent),
                linear-gradient(to bottom, #ff3b59, #90192b);
            }
          }
        }

        &:active {
          background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff50, transparent),
            linear-gradient(to bottom, #ff3b59, #90192b);
        }
      }

      .plus {
        padding: 0;
        font-size: 15px;
        line-height: 17px;
        aspect-ratio: 1/1;
        max-height: 24px;
        max-width: 24px;
      }
    }
  }
}

.currencies {
  width: 90%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  margin: 0 auto;

  .currency {
    display: flex;
    align-items: center;
    padding: 0 1.5rem 0 0;
    background: linear-gradient(to left, #00000050, transparent);
    border-radius: 5rem;
    gap: 0.3rem;
    font-family: 'Inter' !important;
    font-weight: 600;
    font-size: 13px;
    color: #fff;
  }
}

.mining-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto;
  width: 90%;
  overflow: visible;

  .miner-block {
    padding: 0.8rem 1.2rem 0.8rem 0;
    margin-right: 1rem;
    border-radius: 1rem;
    border: 1px solid #ffffff25;
    display: flex;
    gap: 0.3rem;
    font-family: 'Inter' !important;
    font-size: 13px;
    font-weight: 600;
    overflow: visible;
    position: relative;
    z-index: 1;

    .bg {
      --m-i: linear-gradient(#000, #000);
      --m-o: content-box, padding-box;
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      border-radius: 0.9rem;
      padding: 2px;
      -webkit-mask-image: var(--m-i), var(--m-i);
      mask-image: var(--m-i), var(--m-i);
      -webkit-mask-origin: var(--m-o);
      mask-origin: var(--m-o);
      -webkit-mask-clip: var(--m-o);
      mask-composite: exclude;
      border: none;
      overflow: hidden;

      &::before {
        content: '';
        position: absolute;
        left: 50%;
        top: 50%;
        margin: 0 auto;
        width: 150%;
        z-index: -1;
        aspect-ratio: 1/1;
        transform-origin: 0% 0%;
        place-content: center;
        place-items: center;
        background-image: linear-gradient(to right, #46ff8d, #006928, transparent);
        animation: speeen linear 2s infinite;

        @keyframes speeen {
          from {
            transform: rotate(0deg) translate(-50%, -50%);
          }

          to {
            transform: rotate(360deg) translate(-50%, -50%);
          }
        }
      }
    }

    .grouping {
      display: flex;
      flex-direction: column;
      align-items: start;

      .ctrl-mining-btn {
        position: relative;
        width: 100%;
        padding: 0.5rem 0.5rem;
        border-radius: 0.5rem;
        background: linear-gradient(to bottom, #fcd909, #fea400);
        margin-bottom: 5px;

        &::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: url('@/assets/pickaxe.svg') no-repeat center;
          opacity: 0.15;
          /* Adjust opacity value as needed */
          z-index: 1;
          /* Ensure the background image stays behind the content */
        }

        &:active {
          background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
            linear-gradient(to bottom, #fcd90990, #fea40090);
        }
      }

      span {
        color: #ffffff75;
        font-family: 'Inter' !important;
        font-weight: 400;
        font-size: 10px;

        .mining-time {
          color: #fff;
        }
      }
    }
  }
}

.equip-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  color: #fff;
  font-family: 'Inter' !important;

  span {
    margin-top: 3px;
    font-size: 12px;
  }

  .equip-btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0.75rem;
    background: linear-gradient(to bottom, #fcd909, #fea400);
    border-radius: 1rem;

    &:active {
      background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
        linear-gradient(to bottom, #fcd90990, #fea40090);
    }
  }
}
</style>
