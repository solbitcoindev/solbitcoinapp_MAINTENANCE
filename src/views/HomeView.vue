<script setup>
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import { useAppStore } from '@/stores/app'
import { host } from '../../axios.config'
import Investor from './InvestorView.vue'
import Miner from './MinerView.vue'
const Boost = defineAsyncComponent(() => import('@/components/Boost.vue'))
const Rocket = defineAsyncComponent(() => import('@/assets/rocket_launch.svg'))
const ProfileDefaultIcon = defineAsyncComponent(() => import('@/assets/profile_default.svg'))
const ProfileEnergIcon = defineAsyncComponent(() => import('@/assets/profile_energ_logo.svg'))
const ProfileMinerIcon = defineAsyncComponent(() => import('@/assets/profile_miner_logo.svg'))
const ProfileInvestIcon = defineAsyncComponent(() => import('@/assets/profile_invest_logo.svg'))
const ProfileActionEnergIcon = defineAsyncComponent(() => import('@/assets/profile_connected_action.svg'))
const ProfileActionMinerIcon = defineAsyncComponent(() => import('@/assets/profile_connected_action_miner.svg'))
const ProfileActionInvestIcon = defineAsyncComponent(() => import('@/assets/profile_connected_action_investor.svg'))
import Energizer from './EnergizerView.vue'
// import { TonConnectButton } from '@townsquarelabs/ui-vue'
// Telegram удалён
import TutorialCarousel from '@/components/TutorialCarousel.vue'
import Dashboard from '@/components/Dashboard.vue'
import SolanaWalletButton from '@/components/SolanaWalletButton.vue'
import { getInvestorNav } from '@/utils/asics'
import asicsSheet from '@/services/data'
// import LanguageSwitch from '@/components/LanguageSwitch.vue'
import { useI18n } from 'vue-i18n'
import { logout } from '@/services/auth'
import { useRouter, useRoute } from 'vue-router'
import { useTimeRemaining } from '@/composables/useTimeRemaining'
import SpeedUpModal from '@/components/SpeedUpModal.vue'
import dashLogo from '@/assets/dash_icon.webp'
import dashTailEnerg from '@/assets/dash_energ.png'
import dashTailMiner from '@/assets/dash_mine.png'
import dashTailInvestor from '@/assets/dash_inv.png'

// const tg = { setHeaderColor: () => {} }
const { t, locale } = useI18n()
const router = useRouter()
const route = useRoute()

const tabs = useTabsStore()
const app = useAppStore()
const all_asics = computed(() => app.getAsicsFromStorage())
const unlockedWallet = computed(() => {
  // Если нет wallet_info, кошелек разблокирован
  if (!app.wallet_info) {
    return { bool: true, time: new Date().toISOString() }
  }

  // Проверяем соответствие адреса кошелька
  // Если wallet_info содержит адрес, но он не совпадает с текущим подключенным кошельком,
  // то блокировка не применима к текущему кошельку
  const walletInfoAddress = app.wallet_info?.publicKey || app.wallet_info?.address || app.wallet_info?.solana_wallet
  const currentWalletAddress = app.solanaWallet?.publicKey

  // КРИТИЧЕСКАЯ ПРОВЕРКА: Если есть текущий подключенный кошелек, но он не совпадает с wallet_info,
  // значит wallet_info относится к другому (старому) кошельку - игнорируем блокировку
  // Это предотвращает ложное срабатывание таймера при смене кошелька без подтверждения через API
  if (currentWalletAddress && walletInfoAddress && currentWalletAddress !== walletInfoAddress) {
    console.log('⚠️ Wallet address mismatch - ignoring wallet_info block_until for different wallet:', {
      current: currentWalletAddress,
      walletInfo: walletInfoAddress
    })
    return { bool: true, time: new Date().toISOString() }
  }

  // Если block_until не валиден или отсутствует, кошелек разблокирован
  if (!app.wallet_info?.block_until) {
    return { bool: true, time: new Date().toISOString() }
  }

  // Проверяем валидность даты блокировки
  const blockUntilDate = new Date(app.wallet_info.block_until)
  if (Number.isNaN(blockUntilDate.getTime())) {
    console.warn('⚠️ Invalid block_until date:', app.wallet_info.block_until)
    return { bool: true, time: new Date().toISOString() }
  }

  // Проверяем, истекла ли блокировка
  return { bool: blockUntilDate < new Date(), time: app.wallet_info.block_until }
})
const openWalletSpeedUp = ref(false)
const walletSpeedUpPrice = ref(0)
const walletReconnectCountdown = ref('00:00:00')
let walletCountdownInterval = null
const premiumActive = computed(() => new Date(app.user?.premium_sub_expires) >= new Date())

const clearWalletCountdown = () => {
  if (walletCountdownInterval !== null) {
    clearInterval(walletCountdownInterval)
    walletCountdownInterval = null
  }
}

const updateWalletCountdown = (targetISO) => {
  if (!targetISO) {
    walletReconnectCountdown.value = '00:00:00'
    return false
  }

  const targetDate = new Date(targetISO)
  if (Number.isNaN(targetDate.getTime())) {
    walletReconnectCountdown.value = '00:00:00'
    return false
  }

  const diffMs = targetDate.getTime() - Date.now()
  if (diffMs <= 0) {
    walletReconnectCountdown.value = '00:00:00'
    return false
  }

  const totalSeconds = Math.floor(diffMs / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  walletReconnectCountdown.value = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  return true
}

watch(
  () => [unlockedWallet.value.bool, unlockedWallet.value.time],
  ([isUnlocked, blockUntil]) => {
    clearWalletCountdown()

    if (isUnlocked) {
      walletReconnectCountdown.value = '00:00:00'
      return
    }

    if (typeof window === 'undefined') {
      walletReconnectCountdown.value = '00:00:00'
      return
    }

    if (updateWalletCountdown(blockUntil)) {
      walletCountdownInterval = window.setInterval(() => {
        if (!updateWalletCountdown(blockUntil)) {
          clearWalletCountdown()
        }
      }, 1000)
    }
  },
  { immediate: true },
)

const showTutorial = ref(false)
const profileMenuOpen = ref(false)
const copiedUsername = ref(false)
const profileMenuRef = ref(null)
let copyTimeoutId = null
let dropdownCleanupTimeout = null

const cancelDropdownCleanup = () => {
  if (dropdownCleanupTimeout) {
    clearTimeout(dropdownCleanupTimeout)
    dropdownCleanupTimeout = null
  }
}

const profileDropdownCleanup = () => {
  cancelDropdownCleanup()
  dropdownCleanupTimeout = window.setTimeout(() => {
    dropdownCleanupTimeout = null
    if (!profileMenuRef.value) return
    const dropdown = profileMenuRef.value.querySelector('.profile-dropdown')
    if (dropdown) {
      dropdown.style.removeProperty('--profile-dropdown-shift')
      dropdown.style.removeProperty('left')
      dropdown.style.removeProperty('right')
      dropdown.style.removeProperty('max-width')
    }
  }, 240)
}

const supportLink = import.meta.env.VITE_SUPPORT_DISCORD_URL || 'https://discord.com/users/1437384251019624500'
const twitterLink = import.meta.env.VITE_SOCIAL_TWITTER_URL || 'https://x.com/sBTC_x'
const discordLink = import.meta.env.VITE_SOCIAL_DISCORD_URL || 'https://discord.gg/ZqM6Hv4M7g'

const profileIdentifier = computed(() => {
  const candidates = [
    app.user?.username,
    app.user?.telegram_username,
    app.user?.ton_username,
    app.user?.ton_wallet,
    app.user?.email,
  ]
    .map(value => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean)

  if (candidates.length > 0) {
    return candidates[0]
  }

  if (app.user?.id) {
    return `User-${app.user.id}`
  }

  return ''
})

const profileDisplayName = computed(() => profileIdentifier.value || 'Unknown user')
const profileButtonLabel = computed(() => {
  const base = profileDisplayName.value
  if (!base) {
    return ''
  }
  const trimmed = base.trim()
  if (trimmed.length <= 5) {
    return trimmed
  }
  return `${trimmed.slice(0, 5)}…`
})

const profileThemeClass = computed(() => {
  switch (tabs.category) {
    case 'miner':
      return 'is-miner'
    case 'investor':
      return 'is-investor'
    case 'boost':
      return 'is-energizer'
    default:
      return 'is-energizer'
  }
})

const profileIconComponent = computed(() => {
  switch (tabs.category) {
    case 'miner':
      return ProfileMinerIcon
    case 'investor':
      return ProfileInvestIcon
    case 'boost':
    case 'energizer':
      return ProfileEnergIcon
    default:
      return ProfileDefaultIcon
  }
})

const profileActionIconComponent = computed(() => {
  switch (tabs.category) {
    case 'miner':
      return ProfileActionMinerIcon
    case 'investor':
      return ProfileActionInvestIcon
    default:
      return ProfileActionEnergIcon
  }
})

const walletConnected = computed(() => !!(app.solanaWallet?.isConnected && app.solanaWallet?.publicKey))
const walletConnectedVisual = computed(() => walletConnected.value || !unlockedWallet.value.bool)
const walletPanelClass = computed(() => {
  return walletConnectedVisual.value ? 'wallet-connected' : 'wallet-disconnected'
})

// Форматированный адрес кошелька (сокращенный)
const walletAddressDisplay = computed(() => {
  const address = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (!address) return null

  // Сокращаем адрес: первые 4 символа ... последние 4 символа
  if (address.length > 8) {
    return `${address.slice(0, 4)}...${address.slice(-4)}`
  }
  return address
})

// Проверка подключения кошелька для отображения статуса
const walletConnectionStatus = computed(() => {
  return walletConnected.value
})

const dashboardTailIcon = computed(() => {
  switch (tabs.category) {
    case 'miner':
      return dashTailMiner
    case 'investor':
      return dashTailInvestor
    default:
      return dashTailEnerg
  }
})

const openAsicShopFromQuery = () => {
  try {
    const param = route.query?.openAsicShop
    const shouldOpen = param === '1' || param === 'true' || param === true

    if (!shouldOpen) {
      return
    }

    tabs.setCategory('miner')
    tabs.setOpenAsicsShop(true)
    tabs.setBackground('#0B150F')
    if (typeof document !== 'undefined') {
      document.body.style.background = tabs.background
    }

    const newQuery = { ...route.query }
    delete newQuery.openAsicShop

    router.replace({
      path: route.path,
      query: newQuery,
      hash: route.hash,
    }).catch(() => {})
  } catch (error) {
    console.error('Failed to open ASIC shop from query parameter:', error)
  }
}

const openWhitepaper = () => {
  if (typeof window !== 'undefined') {
    window.open('https://solbitcoin.gitbook.io/white-paper/', '_blank', 'noopener,noreferrer')
  }
}

const openSupport = () => {
  if (typeof window !== 'undefined') {
    window.open(supportLink, '_blank', 'noopener,noreferrer')
  }
}

const openTwitter = () => {
  if (typeof window !== 'undefined') {
    window.open(twitterLink, '_blank', 'noopener,noreferrer')
  }
}

const openDiscord = () => {
  if (typeof window !== 'undefined') {
    window.open(discordLink, '_blank', 'noopener,noreferrer')
  }
}

const openVideoTutorials = () => {
  if (typeof window !== 'undefined') {
    window.open('https://x.com/i/status/1987829446292742508', '_blank', 'noopener,noreferrer')
  }
}

const toggleProfileMenu = () => {
  cancelDropdownCleanup()
  profileMenuOpen.value = !profileMenuOpen.value
  if (profileMenuOpen.value) {
    nextTick(() => {
      adjustProfileDropdownPosition()
    })
  } else {
    profileDropdownCleanup()
  }
}

const handleClickOutside = (event) => {
  if (!profileMenuOpen.value) {
    return
  }
  if (!profileMenuRef.value) {
    return
  }

  if (!profileMenuRef.value.contains(event.target)) {
    profileMenuOpen.value = false
    profileDropdownCleanup()
  }
}

const copyUsername = async () => {
  const username = profileIdentifier.value
  const walletAddress = app.solanaWallet?.publicKey || app.user?.ton_wallet

  // Формируем строку для копирования: "My username\nMy wallet"
  let textToCopy = ''

  if (username) {
    textToCopy += `My username: ${username}`
  }

  if (walletAddress) {
    if (textToCopy) {
      textToCopy += '\n'
    }
    textToCopy += `My wallet: ${walletAddress}`
  }

  if (!textToCopy) {
    return
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(textToCopy)
    } else if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea')
      textarea.value = textToCopy
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'absolute'
      textarea.style.left = '-9999px'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }

    copiedUsername.value = true

    if (copyTimeoutId) {
      clearTimeout(copyTimeoutId)
    }

    copyTimeoutId = setTimeout(() => {
      copiedUsername.value = false
      copyTimeoutId = null
    }, 2000)
  } catch (error) {
    console.error('Failed to copy username and wallet:', error)
  }
}

const profileDropdownStyle = computed(() => {
  if (typeof window === 'undefined' || !profileMenuRef.value || !profileMenuOpen.value) {
    return {}
  }

  const buttonEl = profileMenuRef.value.querySelector('.profile-btn')
  if (!buttonEl) {
    return {}
  }

  const rect = buttonEl.getBoundingClientRect()
  const viewportWidth = windowWidth.value || window.innerWidth || document.documentElement.clientWidth || 0
  const safeMargin = 12

  let left = rect.left
  let top = rect.bottom + 12
  let transform = 'translateX(0)'

  if (!walletConnectedVisual.value) {
    left = rect.left + rect.width / 2
    transform = 'translateX(-50%)'
  } else {
    const minWidth = 200
    const maxWidth = Math.min(280, viewportWidth - safeMargin * 2)
    const widthLimitedByPosition = Math.max(160, viewportWidth - safeMargin - rect.left)
    const finalWidth = Math.max(minWidth, Math.min(maxWidth, widthLimitedByPosition))

    if (left < safeMargin) {
      left = safeMargin
    }
    const rightOverflow = left + finalWidth - (viewportWidth - safeMargin)
    if (rightOverflow > 0) {
      left -= rightOverflow
    }
  }

  return {
    position: 'fixed',
    left: `${left}px`,
    top: `${top}px`,
    transform: transform,
    zIndex: 9999
  }
})

const adjustProfileDropdownPosition = () => {
  if (typeof window === 'undefined') {
    return
  }
  const menuEl = profileMenuRef.value
  if (!menuEl) {
    return
  }
  const dropdown = menuEl.querySelector('.profile-dropdown')
  if (!dropdown) {
    return
  }

  const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0
  const safeMargin = 12

  if (!walletConnectedVisual.value) {
    dropdown.style.left = '50%'
    dropdown.style.right = 'auto'
    dropdown.style.setProperty('--profile-dropdown-shift', 'translateX(-50%)')
    const minWidth = 200
    const centeredWidth = Math.max(minWidth, Math.min(280, viewportWidth - safeMargin * 2))
    dropdown.style.maxWidth = `${centeredWidth}px`
    return
  }

  dropdown.style.left = '0px'
  dropdown.style.right = 'auto'
  dropdown.style.setProperty('--profile-dropdown-shift', 'translateX(0)')

  let maxWidth = Math.min(280, viewportWidth - safeMargin * 2)
  const buttonEl = menuEl.querySelector('.profile-btn')
  if (buttonEl) {
    const buttonRect = buttonEl.getBoundingClientRect()
    const widthLimitedByPosition = Math.max(160, viewportWidth - safeMargin - buttonRect.left)
    maxWidth = Math.min(maxWidth, widthLimitedByPosition)
  }

  const minWidth = 160
  const finalWidth = Math.max(minWidth, Math.min(maxWidth, viewportWidth - safeMargin * 2))
  dropdown.style.maxWidth = `${finalWidth}px`

  const rect = dropdown.getBoundingClientRect()
  let shift = 0
  if (rect.left < safeMargin) {
    shift = safeMargin - rect.left
  }
  const rightOverflow = rect.right + shift - (viewportWidth - safeMargin)
  if (rightOverflow > 0) {
    shift -= rightOverflow
  }

  if (Math.abs(shift) > 0) {
    dropdown.style.setProperty('--profile-dropdown-shift', `translateX(${shift}px)`)
  } else {
    dropdown.style.setProperty('--profile-dropdown-shift', 'translateX(0)')
  }
}

const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 0)

const handleWindowResize = () => {
  if (typeof window !== 'undefined') {
    windowWidth.value = window.innerWidth
  }
}

const handlePointerDownOutside = (event) => {
  if (!profileMenuOpen.value) {
    return
  }
  if (!profileMenuRef.value) {
    return
  }
  if (!profileMenuRef.value.contains(event.target)) {
    profileMenuOpen.value = false
    profileDropdownCleanup()
  }
}

const offTutorial = () => {
  showTutorial.value = false
  localStorage.setItem('showTutorial', false)
  app.setShowTutorial(false)
}

const getWalletSpeedUpPrice = async () => {
  try {
    console.log('🔄 Loading wallet speed up price...')
    const res = await host.get('user-wallet-info-price/')
    console.log('📡 Response status:', res.status)
    console.log('📡 Response data:', res.data)
    if (res.status === 200) {
      walletSpeedUpPrice.value = res.data?.tbtc_price || 0
      console.log('✅ Wallet speed up price loaded:', walletSpeedUpPrice.value, 'tBTC')
    } else {
      console.log('❌ Unexpected status:', res.status)
    }
  } catch (error) {
    console.log('❌ Error getting wallet speed up price:', error)
    console.log('❌ Error response:', error.response?.data)
  }
}

const openSpeedUpModal = async () => {
  await getWalletSpeedUpPrice()
  openWalletSpeedUp.value = true
}

function showSection(block) {
  tabs.setCategory(block)
  switch (block) {
    case 'energizer':
      tabs.setBackground('#141e36')
      document.body.style.background = tabs.background
      // no-op header color
      // document.querySelector('.button-container.active').style.background =
      // 'radial-gradient(ellipse 70% 25%, #31cfff, transparent 90%) padding-box, linear-gradient(to bottom, #31cfff, transparent 75%) padding-box, linear-gradient(to bottom, #ffffff, transparent 80%) border-box'
      break
    case 'miner':
      tabs.setBackground('#0B150F')
      document.body.style.background = tabs.background
      // no-op header color
      // document.querySelector('.button-container.active').style.background =
      // 'radial-gradient(ellipse 70% 25%, #31ff80, transparent 90%) padding-box, linear-gradient(to bottom, #31ff80, transparent 75%) padding-box, linear-gradient(to bottom, #ffffff, transparent 80%) border-box'
      break
    case 'investor':
      tabs.setBackground('#1b1436')
      document.body.style.background = tabs.background
      // no-op header color
      // document.querySelectorAll('.button-container.active').style.background =
      // 'radial-gradient(ellipse 70% 25%, #8143fc, transparent 90%) padding-box, linear-gradient(to bottom, #8143fc, transparent 75%) padding-box, linear-gradient(to bottom, #ffffff, transparent 80%) border-box'
      break
    default:
      break
  }
}
const StatEnergizer = computed(() => {
  return +(app?.user?.generation_rate * (app.user?.power / 100) * (premiumActive.value ? 1.05 : 1)).toFixed(2) || 0
})

const rentedNftTimes = computed(() =>
  (app?.rentedNfts || [])?.map(nft => useTimeRemaining(nft?.end_date))
)

const rentedPlusSpeed = computed(() => {
  return (app?.rentedNfts?.reduce((sum, item, idx) => {
    const remain = rentedNftTimes.value[idx]?.timeRemainingMs?.value ?? 0
    if (remain > 0) {
      return sum + (+item.mining_speed_tbtc * (100 - +item.owner_percentage) / 100)
    }
    return sum
  }, 0)) || 0
})

const StatMiner = computed(() => {
  if (app?.user?.is_mining) {
    return +(app?.user?.total_mining_speed - app?.user?.rent_total_mining_speed_minus + rentedPlusSpeed.value).toFixed(2) || 0
  }
  return 0
})
const StatInvestor = computed(() => {
  return +(app?.staking?.filter((el) => el?.status == 'active')?.reduce((sum, item) => { return (sum += item?.reward / item?.days) }, 0) + getInvestorNav(app?.rentOutNfts, all_asics.value, asicsSheet))?.toFixed(2) || 0
})

const getDashboardFrameInfo = (side) => {
  if (side == 'energizer' || side == 'boost') {
    const latest = computed(() => app?.dashboard_info?.total_active_generation || 0)
    if (latest.value >= 100000000000000 && latest.value < 99900000000000) {
      return `${(latest.value / 1000000000000000).toFixed(2)} eW`;
    } else if (latest.value >= 100000000000 && latest.value < 99900000000000) {
      return `${(latest.value / 1000000000000).toFixed(2)} pW`;
    } else if (latest.value >= 100000000 && latest.value < 99900000000) {
      return `${(latest.value / 1000000000).toFixed(2)} tW`;
    } else if (latest.value >= 100000 && latest.value < 99900000) {
      return `${(latest.value / 1000000).toFixed(2)} gW`;
    } else if (latest.value >= 100 && latest.value < 99900) {
      return `${(latest.value / 1000).toFixed(2)} mW`;
    } else {
      return `${(latest.value).toFixed(2)} kW`;
    }
  }
  if (side == 'miner') {
    // Используем последнее значение из network_hashrate для актуальности, fallback на total_active_asic_hashrate
    const hashrate = computed(() => 
      app?.dashboard?.network_hashrate?.[app?.dashboard?.network_hashrate?.length - 1]?.value ||
      app?.dashboard_info?.total_active_asic_hashrate ||
      0
    );

    // Функция для форматирования числа без лишних нулей
    const formatNum = (num) => parseFloat(num.toFixed(2)).toString()

    // Значения network_hashrate приходят уже в Th/s (терахешах в секунду)
    // Поэтому для значений >= 100 и < 99900 не делим на 1000
    if (hashrate.value >= 100000000 && hashrate.value < 99900000000) {
      return `${formatNum(hashrate.value / 1000000000)} ${t('common.per_s', { value: 'Eh' })}`;
    } else if (hashrate.value >= 100000 && hashrate.value < 99900000) {
      return `${formatNum(hashrate.value / 1000000)} ${t('common.per_s', { value: 'Ph' })}`;
    } else if (hashrate.value >= 100 && hashrate.value < 99900) {
      // Значение уже в Th/s, не делим на 1000
      return `${formatNum(hashrate.value)} ${t('common.per_s', { value: 'Th' })}`;
    } else if (hashrate.value >= 0.1 && hashrate.value < 99.9) {
      return `${formatNum(hashrate.value)} ${t('common.per_s', { value: 'Gh' })}`;
    } else if (hashrate.value >= 0.0001 && hashrate.value < 0.099) {
      return `${formatNum(hashrate.value * 1000)} ${t('common.per_s', { value: 'Mh' })}`;
    } else {
      return `${formatNum(hashrate.value * 1000000)} ${t('common.per_s', { value: 'h' })}`;
    }
  }
  if (side == 'investor') {
    return `0 sBTC`
  }
};

watch(() => route.query?.openAsicShop, () => {
  openAsicShopFromQuery()
})

watch(() => route.fullPath, () => {
  profileMenuOpen.value = false
  profileDropdownCleanup()
})

// Watch for wallet info changes to update price
watch(() => app.wallet_info?.block_until, () => {
  console.log('🔄 Wallet block time changed, updating price...')
  if (!unlockedWallet.value.bool) {
    getWalletSpeedUpPrice()
  }
}, { deep: true })

onMounted(() => {
  openAsicShopFromQuery()

  if (app) {
    showTutorial.value = false
    app.setShowTutorial(false)
    localStorage.setItem('showTutorial', false)
  }
  // Зафиксировать язык на английском
  locale.value = 'en'
  // Get wallet speed up price
  getWalletSpeedUpPrice()

  if (typeof document !== 'undefined') {
    document.addEventListener('click', handleClickOutside)
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', handleWindowResize)
    window.addEventListener('pointerdown', handlePointerDownOutside, true)
  }
})

onUnmounted(() => {
  cancelDropdownCleanup()
  clearWalletCountdown()
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', handleClickOutside)
  }

  if (copyTimeoutId) {
    clearTimeout(copyTimeoutId)
    copyTimeoutId = null
  }

  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', handleWindowResize)
    window.removeEventListener('pointerdown', handlePointerDownOutside, true)
  }
})
</script>

<template>
  <SpeedUpModal v-if="openWalletSpeedUp" @close="openWalletSpeedUp = false" wallet :tbtcPrice="walletSpeedUpPrice" />
  <TutorialCarousel v-if="showTutorial" @close="offTutorial" />
  <Dashboard v-if="tabs.openDashboard" :tab="tabs.category" @close="tabs.setDashboard(false)" />
  <div class="game-container">
    <div class="header">
      <div :class="['first-row-panel', walletPanelClass]">
        <div class="first-row-left">
          <div class="profile-menu" ref="profileMenuRef">
            <button
              class="profile-btn"
              :class="[profileThemeClass, { active: profileMenuOpen, 'profile-btn--compact': !walletConnectedVisual }]"
              type="button"
              @click.stop="toggleProfileMenu"
            >
              <div
                v-if="walletConnectedVisual"
                class="profile-gradient"
                :class="{ energ: tabs.category === 'energizer' || tabs.category === 'boost', mine: tabs.category === 'miner', inv: tabs.category === 'investor' }"
              ></div>
              <component :is="profileIconComponent" class="profile-icon" />
              <span v-if="walletConnectedVisual" class="profile-label">{{ profileButtonLabel }}</span>
              <component v-if="walletConnectedVisual" :is="profileActionIconComponent" class="profile-action-icon" />
            </button>
            <Teleport to="body">
              <Transition name="profile-fade">
                <div
                  v-if="profileMenuOpen"
                  :class="['profile-dropdown', { 'profile-dropdown--centered': !walletConnectedVisual }]"
                  @click.stop
                  :style="profileDropdownStyle"
                >
                <button class="profile-dropdown-item profile-username" type="button" @click="copyUsername">
                  <div class="profile-username-content">
                    <span class="profile-username-label">Username</span>
                    <span class="profile-username-value">{{ profileDisplayName }}</span>
                    <span class="profile-wallet-label">Wallet</span>
                    <span v-if="walletAddressDisplay" class="profile-wallet-value">{{ walletAddressDisplay }}</span>
                    <span v-else class="profile-wallet-value profile-wallet-value--not-connected">not connected</span>
                  </div>
                  <span class="profile-copy-state" :class="{ copied: copiedUsername }">
                    {{ copiedUsername ? 'Copied' : 'Copy' }}
                  </span>
                </button>
                <div class="profile-divider"></div>
                <div class="profile-section-title">Docs</div>
                <button class="profile-dropdown-item" type="button" @click="openWhitepaper">
                  White Paper
                </button>
                <div class="profile-divider"></div>
                <div class="profile-section-title">Tutorials</div>
                <button class="profile-dropdown-item" type="button" @click="openVideoTutorials">
                  Video Tutorials
                </button>
                <!-- <button class="profile-dropdown-item" type="button" @click="openUiTutorial">
                  UI Tutorial
                </button> -->
                <div class="profile-divider"></div>
                <div class="profile-section-title">Help</div>
                <button class="profile-dropdown-item" type="button" @click="openSupport">
                  Support
                </button>
                <div class="profile-divider"></div>
                <div class="profile-section-title">Social</div>
                <button class="profile-dropdown-item" type="button" @click="openTwitter">
                  Twitter
                </button>
                <button class="profile-dropdown-item" type="button" @click="openDiscord">
                  Discord
                </button>
                <div class="profile-divider"></div>
                <div class="profile-footer">
                  <button class="profile-logout-btn" type="button" @click="(async () => { try { await logout(); router.push('/auth') } catch (_) {} })()">
                    Log Out
                  </button>
                </div>
              </div>
            </Transition>
            </Teleport>
          </div>
        </div>
        <div class="first-row-middle">
          <button
            v-if="!unlockedWallet.bool"
            class="wallet-proc-btn"
            type="button"
            @click="openSpeedUpModal"
            :aria-label="t('common.connect')"
          >
            <Rocket class="proc-icon" />
          </button>
          <SolanaWalletButton v-else @speedup="openSpeedUpModal" />
        </div>
        <div class="first-row-right">
          <!-- @click="tabs.setDashboard(true)" -->
          <div
            class="dashboard"
            :class="{ disabled: !tabs.dashboardOpenable }"
            @click="tabs.dashboardOpenable && tabs.setDashboard(true)"
          >
            <div class="dash-gradient"
              :class="{ energ: tabs.category === 'energizer' || tabs.category === 'boost', mine: tabs.category === 'miner', inv: tabs.category === 'investor' }">
            </div>
            <img class="open-dash" :src="dashboardTailIcon" alt="" />
            <div class="dashboard-info">
              <span class="dashboard-info-name">{{ t('general.top_nav.dashboard') }}</span>
              <span class="dashboard-info-score">{{ getDashboardFrameInfo(tabs.category) }}</span>
            </div>
            <img class="dash-logo" :src="dashLogo" alt="" />
          </div>
        </div>
      </div>
      <div class="second-row-panel">
        <div class="energizer" :class="{ active: tabs.category === 'energizer' }" @click="showSection('energizer')">
          <span class="label">{{ t('general.top_nav.energizer') }}</span>
          <span class="points">+{{ StatEnergizer }} {{ t('common.per_h', { value: 'kW' }) }}</span>
        </div>
        <div class="miner" :class="{ active: tabs.category === 'miner' }" @click="showSection('miner')">
          <span class="label">{{ t('general.top_nav.miner') }}</span>
          <span class="points">+{{ StatMiner }} {{ t('common.per_h', { value: 'sBTC' }) }}</span>
        </div>
        <div class="investor" :class="{ active: tabs.category === 'investor' }" @click="showSection('investor')">
          <span class="label">{{ t('general.top_nav.investor') }}</span>
          <span class="points">+{{ StatInvestor }} {{ t('common.per_d', { value: 'sBTC' }) }}</span>
        </div>
      </div>
    </div>
    <div v-if="tabs.category === 'boost'">
      <Boost />
    </div>
    <div v-if="tabs.category === 'energizer'">
      <Energizer />
    </div>
    <div v-if="tabs.category === 'miner'">
      <Miner />
    </div>
    <div class="relative" v-if="tabs.category === 'investor'">
      <Investor />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.slide-fade-enter-active {
  transition: all 0.7s ease-out;
}

.slide-fade-enter-from {
  transform: translateX(20px);
  opacity: 0;
}

.scale-enter-active {
  transition: all .3s ease-in-out;
  transform: scale(1);
  opacity: 1;
}

.scale-enter-from {
  transform: scale(0);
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

.profile-fade-enter-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
  transform-origin: top center;
}

.profile-fade-enter-from,
.profile-fade-leave-to {
  opacity: 0;
  transform: var(--profile-dropdown-shift) translateY(-6px) scale(0.95);
}

.profile-fade-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
  transform-origin: top center;
}

.game-container {
  width: 100%;
  height: calc(100% - 25px);
  margin: 0 auto;
}

.header {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  width: 90%;
  margin: 0 auto 1rem auto;
  position: relative;
  z-index: 1;

  img {
    width: 50px;
    height: 50px;
    margin-right: 14px;
  }
}

.dashboard {
  position: relative;
  display: flex;
  justify-content: flex-start;
  min-width: fit-content;
  max-width: 135px;
  align-items: center;
  padding: 0 0.05rem;
  background: #00000040;
  border-radius: 5rem;
  gap: .3rem;
  max-height: 40px;
  border: solid 1px #ffffff1A;
  overflow: hidden;
  margin-left: 0.2rem;

  &.disabled {
    cursor: default;
    pointer-events: none;
  }

  .dash-gradient {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    z-index: 0;
    transition: all .4s ease-in-out;

    &.energ {
      background: linear-gradient(to right, #31cfff50, #31cfff25, transparent);
    }

    &.mine {
      background: linear-gradient(to right, #31FF8050, #31FF8025, transparent);
    }

    &.inv {
      background: linear-gradient(to right, #8143FC50, #8143FC25, transparent);
    }
  }

  .dash-logo {
    width: 38px;
    height: 38px;
    margin: 0;
    padding: 0;
    gap: 0;
    z-index: 1;
    transform: scaleX(-1);
    margin-left: auto;
  }

  .dashboard-info {
    font-family: 'Inter' !important;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    line-height: 95%;
    z-index: 1;
    text-wrap: nowrap;
    flex: 0 1 auto;
    text-align: center;

    &-name {
      font-weight: 600;
      font-size: 13px;
      color: #fff;
      opacity: 0.5;
    }

    &-score {
      font-weight: 900;
      font-size: 14px;
      color: #fff;
    }
  }

  .open-dash {
    display: inline-block;
    width: 11px;
    height: 14px;
    z-index: 1;
    transform-origin: center;
    margin-left: 0.5rem;
    margin-right: 0.1rem;
  }
}

.wallet-proc-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background-color: #0000004D;
  border-radius: 50%;
  border: solid 1px #D29E09;
  width: 40px;
  height: 40px;
  padding: 0;
  color: #fff;
  cursor: pointer;
  transition: background-color 0.2s ease, transform 0.2s ease;
  position: relative;
  overflow: visible;
}

.wallet-proc-btn:hover {
  background-color: #00000070;
}

.wallet-proc-btn:active {
  transform: translateY(1px);
}

.wallet-proc-btn::after {
  content: '';
  position: absolute;
  inset: -8px;
  border-radius: 50%;
  border: 2px solid rgba(255, 196, 54, 0.75);
  box-shadow: 0 0 12px rgba(255, 196, 54, 0.45);
  opacity: 0.55;
  animation: walletPulse 2.4s ease-out infinite;
  pointer-events: none;
}

.wallet-proc-btn .proc-icon {
  width: 36px;
  height: 36px;
  min-width: 36px;
  min-height: 36px;
}

@keyframes walletPulse {
  0% {
    transform: scale(0.7);
    opacity: 0.75;
  }
  70% {
    transform: scale(1.25);
    opacity: 0.12;
  }
  100% {
    transform: scale(1.35);
    opacity: 0;
  }
}

.profile-menu {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  min-width: 0;
  z-index: 300;
}

.profile-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #0000004D;
  border-radius: 50px;
  border: solid 1px #ffffff30;
  font-family: 'Inter', sans-serif !important;
  font-size: 14px;
  font-weight: 600;
  color: #fff;
  height: 40px;
  min-width: 0;
  cursor: pointer;
  transition: background-color 0.3s ease, border-color 0.3s ease, transform 0.3s ease, box-shadow 0.3s ease;
  backdrop-filter: blur(6px);
  padding: 0 0.9rem 0 0.7rem;
  gap: 0.45rem;
  overflow: hidden;
}

.profile-gradient {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 0;
  transition: all 0.4s ease-in-out;

  &.energ {
    background: linear-gradient(to left, #31cfff50, #31cfff25, transparent);
  }

  &.mine {
    background: linear-gradient(to left, #31FF8050, #31FF8025, transparent);
  }

  &.inv {
    background: linear-gradient(to left, #8143FC50, #8143FC25, transparent);
  }
}

.profile-btn.profile-btn--compact {
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 50%;
  gap: 0;
  align-items: center;
  justify-content: center;
}

.profile-btn.profile-btn--compact .profile-icon {
  width: 24px;
  height: 24px;
}

.profile-btn:active {
  transform: translateY(1px);
}

.profile-btn:hover {
  background-color: #00000070;
}

.profile-btn.active {
  background-color: #00000080;
}

.profile-btn.is-energizer {
  border-color: rgba(49, 207, 255, 0.45);
  box-shadow: 0 0 0 rgba(49, 207, 255, 0);
}

.profile-btn.is-energizer:hover {
  border-color: rgba(49, 207, 255, 0.7);
  box-shadow: 0 0 14px rgba(49, 207, 255, 0.28);
}

.profile-btn.is-energizer.active {
  border-color: rgba(49, 207, 255, 0.95);
  box-shadow: 0 0 18px rgba(49, 207, 255, 0.45);
}

.profile-btn.is-miner {
  border-color: rgba(49, 255, 128, 0.45);
  box-shadow: 0 0 0 rgba(49, 255, 128, 0);
}

.profile-btn.is-miner:hover {
  border-color: rgba(49, 255, 128, 0.7);
  box-shadow: 0 0 14px rgba(49, 255, 128, 0.24);
}

.profile-btn.is-miner.active {
  border-color: rgba(49, 255, 128, 0.95);
  box-shadow: 0 0 18px rgba(49, 255, 128, 0.4);
}

.profile-btn.is-investor {
  border-color: rgba(129, 67, 252, 0.45);
  box-shadow: 0 0 0 rgba(129, 67, 252, 0);
}

.profile-btn.is-investor:hover {
  border-color: rgba(129, 67, 252, 0.7);
  box-shadow: 0 0 14px rgba(129, 67, 252, 0.28);
}

.profile-btn.is-investor.active {
  border-color: rgba(129, 67, 252, 0.95);
  box-shadow: 0 0 18px rgba(129, 67, 252, 0.45);
}

.profile-icon {
  width: 22px;
  height: 22px;
  color: #fff;
  display: block;
  position: relative;
  z-index: 1;
}

.profile-action-icon {
  width: 18px;
  height: 14px;
  margin-left: auto;
  display: block;
  position: relative;
  z-index: 1;
}

.profile-label {
  font-size: 13px;
  font-weight: 600;
  color: #fff;
  letter-spacing: 0.02em;
  max-width: 96px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  position: relative;
  z-index: 1;
}

.profile-dropdown {
  position: fixed;
  --profile-dropdown-shift: translateX(0);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 200px;
  max-width: min(280px, calc(100vw - 32px));
  padding: 0.75rem;
  background:
    linear-gradient(135deg, #141e36cc 0%, rgba(11, 21, 15, 0.85) 100%);
  border-radius: 1rem;
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 18px 38px rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(16px);
  z-index: 9999;
  overflow: visible;
  transform: var(--profile-dropdown-shift) translateY(0) scale(1);
}

.profile-dropdown::before {
  content: '';
  position: absolute;
  top: -7px;
  left: 14px;
  width: 12px;
  height: 12px;
  transform: rotate(45deg);
  background:
    linear-gradient(135deg, #141e36cc 0%, rgba(11, 21, 15, 0.85) 100%);
  border-top: 1px solid rgba(255, 255, 255, 0.12);
  border-left: 1px solid rgba(255, 255, 255, 0.12);
  z-index: 0;
}

.profile-dropdown--centered {
  left: 50%;
  right: auto;
  --profile-dropdown-shift: translateX(-50%);
}

.profile-dropdown--centered::before {
  left: 50%;
  transform: translateX(-50%) rotate(45deg);
}

.profile-dropdown-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.55rem 0.65rem;
  color: #fff;
  font-family: 'Inter', sans-serif !important;
  font-size: 13px;
  font-weight: 600;
  background: transparent;
  border: none;
  border-radius: 0.9rem;
  cursor: pointer;
  transition: background 0.2s ease, transform 0.2s ease;
}

.profile-dropdown-item:hover {
  background: rgba(255, 255, 255, 0.08);
  transform: translateY(-1px);
}

.profile-dropdown-item[disabled],
.profile-dropdown-item[disabled]:hover {
  color: #fff;
  cursor: default;
  background: transparent;
  transform: none;
  opacity: 1;
  pointer-events: none;
}

.profile-dropdown-item:active {
  transform: translateY(0);
}

.profile-dropdown-item.profile-username {
  align-items: flex-start;
}

.profile-section-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.55);
  padding: 0 0.65rem;
  margin-bottom: -0.05rem;
}

.profile-username-content {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  text-align: left;
}

.profile-username-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  opacity: 0.55;
}

.profile-username-value {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.2;
  word-break: break-word;
}

.profile-wallet-label {
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  opacity: 0.55;
  margin-top: 0.35rem;
}

.profile-wallet-value {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.2;
  word-break: break-all;
  color: #31cfff;
  font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
}

.profile-wallet-value--not-connected {
  color: #f81042;
  font-family: 'Inter', sans-serif;
  text-transform: lowercase;
}

.profile-copy-state {
  font-size: 12px;
  font-weight: 600;
  color: #31cfff;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.profile-copy-state.copied {
  color: #31ff80;
}

.profile-divider {
  width: 100%;
  height: 1px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.35) 50%, rgba(255, 255, 255, 0) 100%);
}

.profile-footer {
  display: flex;
  justify-content: center;
  padding-top: 0.25rem;
}

.profile-logout-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.45rem 1.2rem;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: #ff4444;
  font-size: 13px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  cursor: pointer;
  transition: color 0.2s ease, transform 0.2s ease;
}

.profile-logout-btn:hover {
  color: #ff6666;
  transform: translateY(-1px);
}

.profile-logout-btn:active {
  transform: translateY(0);
}

.first-row-panel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0;
  overflow: visible;
  padding: 0;
  position: relative;
  z-index: 200;
  transition: none;
}

.first-row-left {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 0 0 auto;
  transition: none;
}

.first-row-middle {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1 1 auto;
  min-width: 0;
  max-width: 360px;
  padding: 0 1rem;
  transition: none;
}

.first-row-right {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 0 0 auto;
  transition: none;
}

.first-row-panel.wallet-disconnected {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: clamp(0.5rem, 2vw, 1rem);
  position: relative;
  min-height: 40px;
}

.first-row-panel.wallet-disconnected .first-row-middle,
.first-row-panel.wallet-disconnected .first-row-right,
.first-row-panel.wallet-disconnected .first-row-left {
  display: flex;
  align-items: center;
  height: 40px;
}

.first-row-panel.wallet-disconnected .first-row-middle {
  order: 1;
  flex: 1 1 clamp(220px, 34vw, 320px);
  max-width: clamp(220px, 34vw, 320px);
  justify-content: flex-start;
  min-width: 0;
  padding: 0;
}

.first-row-panel.wallet-disconnected .first-row-left {
  order: 2;
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  justify-content: center;
  z-index: 1;
}

.first-row-panel.wallet-disconnected .first-row-right {
  order: 3;
  flex: 1 1 auto;
  justify-content: flex-end;
}

.first-row-panel.wallet-disconnected .profile-menu {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.first-row-panel.wallet-disconnected .profile-btn.profile-btn--compact {
  align-self: center;
}

.first-row-panel.wallet-disconnected .first-row-right .dashboard {
  width: clamp(220px, 34vw, 320px);
  height: 40px;
}

.first-row-panel.wallet-connected {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: clamp(0.5rem, 2vw, 1rem);
}

.first-row-panel.wallet-connected .first-row-left,
.first-row-panel.wallet-connected .first-row-right {
  flex: 1 1 0;
  display: flex;
  align-items: center;
}

.first-row-panel.wallet-connected .first-row-left {
  justify-content: flex-start;
}

.first-row-panel.wallet-connected .first-row-right {
  justify-content: flex-end;
}

.first-row-panel.wallet-connected .first-row-middle {
  flex: 0 0 auto;
  margin: 0 auto;
  padding: 0;
  max-width: none;
}

.first-row-panel.wallet-connected .first-row-middle .solana-wallet-btn {
  margin: 0;
}

.first-row-panel.wallet-connected .first-row-left .profile-btn {
  width: 135px;
  max-width: 135px;
  border-radius: 50px;
}

.first-row-panel.wallet-connected .first-row-left .profile-btn.profile-btn--compact {
  width: 135px;
  max-width: 135px;
}

@media (max-width: 768px) {
  .profile-label {
    max-width: 80px;
  }
}

@media (max-width: 640px) {
  .first-row-panel {
    grid-template-columns: 1fr auto 1fr;
    gap: 0.75rem;
  }
}
.second-row-panel {
  display: flex;
  width: 100%;
  gap: 0.5rem;
  justify-content: center;
  position: relative;
  z-index: 1;

  .energizer {
    display: flex;
    width: 100%;
    flex-direction: column;
    padding: 0.7rem;
    cursor: pointer;
    color: #fff;
    background:
      url('@/assets/energizer_bg.svg') no-repeat right center,
      #00000040;
    background-size: contain;
    border-radius: 1rem;
    border: 1px solid #31cfff50;
    font-family: 'Inter' !important;

    .label {
      font-weight: 600;
      font-size: 13px;
      opacity: 0.5;
    }

    .points {
      font-weight: 900;
      font-size: clamp(0.3rem, 3.3vw, 0.8rem);
      text-wrap: nowrap;
    }

    &.active {
      background:
        radial-gradient(ellipse 80% 80% at top, #31cfff90, transparent 100%),
        url('@/assets/energizer_bg.svg') no-repeat right center,
        #00000040;
      background-size: contain;
      border: 1px solid #31cfff;
      filter: drop-shadow(0 6px 10px #31cfff50);
    }
  }

  .miner {
    display: flex;
    width: 100%;
    flex-direction: column;
    padding: 0.7rem;
    cursor: pointer;
    color: #fff;
    background:
      url('@/assets/miner_bg.svg') no-repeat right center,
      #00000040;
    background-size: contain;
    border-radius: 1rem;
    border: 1px solid #31ff8050;
    font-family: 'Inter' !important;

    .label {
      font-weight: 600;
      font-size: 13px;
      opacity: 0.5;
    }

    .points {
      font-weight: 900;
      font-size: clamp(0.3rem, 3.3vw, 0.8rem);
      text-wrap: nowrap;
    }

    &.active {
      background:
        radial-gradient(ellipse 80% 80% at top, #31ff8090, transparent 100%),
        url('@/assets/miner_bg.svg') no-repeat right center,
        #00000040;
      background-size: contain;
      border: 1px solid #31ff80;
      filter: drop-shadow(0 6px 10px #31ff8050);
    }
  }

  .investor {
    display: flex;
    width: 100%;
    flex-direction: column;
    padding: 0.7rem;
    cursor: pointer;
    color: #fff;
    background:
      url('@/assets/investor_bg.svg') no-repeat right center,
      #00000040;
    background-size: contain;
    border-radius: 1rem;
    border: 1px solid #8143fc50;
    font-family: 'Inter' !important;

    .label {
      font-weight: 600;
      font-size: 13px;
      opacity: 0.5;
    }

    .points {
      font-weight: 900;
      font-size: clamp(0.3rem, 3.3vw, 0.8rem);
      text-wrap: nowrap;
    }

    &.active {
      background:
        radial-gradient(ellipse 80% 80% at top, #8143fc90, transparent 100%),
        url('@/assets/investor_bg.svg') no-repeat right center,
        #00000040;
      background-size: contain;
      border: 1px solid #8143fc;
      filter: drop-shadow(0 6px 10px #8143fc50);
    }
  }
}
</style>
