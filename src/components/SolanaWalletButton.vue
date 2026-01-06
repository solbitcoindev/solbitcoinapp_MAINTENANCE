<template>
  <div>
    <!-- Modal for notifications -->
    <Teleport to="body">
      <ModalNew
        v-if="openModal"
        :status="modalStatus"
        :title="modalTitle"
        :body="modalBody"
        @close="openModal = false"
      />
    </Teleport>

    <!-- Mobile wallet selection modal -->
    <MobileWalletModal
      :is-open="showMobileWalletModal"
      @close="showMobileWalletModal = false"
      @wallet-selected="handleMobileWalletSelected"
    />

    <!-- Wallet selection modal -->
    <WalletSelectionModal
      :is-open="showWalletSelectionModal"
      @close="showWalletSelectionModal = false"
      @wallet-selected="handleWalletSelected"
    />


    <!-- Wallet disconnect confirmation modal -->
    <Teleport to="body">
      <WalletDisconnectModal
        :is-open="showDisconnectModal"
        @close="showDisconnectModal = false"
        @confirm="handleDisconnectConfirm"
      />
    </Teleport>

    <!-- Phantom install modal -->
    <Teleport to="body">
      <InfoModal
        v-if="showPhantomInstallModal"
        :confirm-label="t('wallet.modals.phantom_install.install')"
        :cancel-label="t('wallet.modals.phantom_install.cancel')"
        @close="(data) => {
          if (data?.check) {
            handlePhantomInstall()
          } else {
            showPhantomInstallModal = false
          }
        }"
      >
        <template #header>
          {{ t('wallet.modals.phantom_install.title') }}
        </template>
        <template #modal-body>
          {{ phantomInstallMessage }}
        </template>
      </InfoModal>
    </Teleport>

    <!-- Phantom reload modal -->
    <Teleport to="body">
      <InfoModal
        v-if="showPhantomReloadModal"
        :confirm-label="t('wallet.modals.phantom_reload.reload')"
        :cancel-label="t('wallet.modals.phantom_reload.cancel')"
        @close="(data) => {
          if (data?.check) {
            handlePhantomReload()
          } else {
            showPhantomReloadModal = false
          }
        }"
      >
        <template #header>
          {{ t('wallet.modals.phantom_reload.title') }}
        </template>
        <template #modal-body>
          {{ t('wallet.modals.phantom_reload.message') }}
        </template>
      </InfoModal>
    </Teleport>

    <!-- Wallet button -->
    <div
      class="solana-wallet-btn phantom-connect-btn"
      :class="[
        walletThemeClass,
        walletConnected ? 'wallet-btn--compact' : 'wallet-btn--full',
        {
          disconnected: !walletConnected && !isConnecting,
          'is-busy': isConnecting
        }
      ]"
      data-phantom-connect="true"
      @click="handleWalletConnect"
    >
      <div v-if="!walletConnected" class="wallet-inner">
        <span class="wallet-label">Connect wallet</span>
        <div v-if="isConnecting" class="loading-spinner"></div>
      </div>
      <div v-else class="wallet-compact">
        <component :is="walletIconComponent" class="wallet-icon wallet-icon--compact" />
        <div v-if="isConnecting" class="loading-spinner"></div>
        <div v-else class="disconnect-icon" title="Click to disconnect">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, nextTick, ref, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useTabsStore } from '@/stores/tabs'
import { usePhantomWallet } from '@/composables/usePhantomWallet'
import { useWalletConnect, getWalletDisplayName } from '@/composables/useWalletConnect'
import ModalNew from '@/components/ModalNew.vue'
import MobileWalletModal from '@/components/MobileWalletModal.vue'
import WalletSelectionModal from '@/components/WalletSelectionModal.vue'
import WalletDisconnectModal from '@/components/WalletDisconnectModal.vue'
import InfoModal from '@/components/InfoModal.vue'
const WalletEnergIcon = defineAsyncComponent(() => import('@/assets/wallet_energ_logo.svg'))
const WalletMinerIcon = defineAsyncComponent(() => import('@/assets/wallet_miner_logo.svg'))
const WalletInvestIcon = defineAsyncComponent(() => import('@/assets/wallet_invest_logo.svg'))

const app = useAppStore()
const tabs = useTabsStore()
const { t } = useI18n()
const {
  connected,
  publicKey,
  loading,
  connectPhantom,
  disconnect: phantomDisconnect
} = usePhantomWallet()

const {
  connected: wcConnected,
  publicKey: wcPublicKey,
  isAppKitReady: wcAppKitReady,
  connectWalletConnect,
  disconnect: wcDisconnect,
  openAppKitModal
} = useWalletConnect()

// Log AppKit readiness status for debugging
watch(wcAppKitReady, (ready) => {
  if (ready) {
    console.log('✅ WalletConnect AppKit is ready')
  } else {
    console.log('⏳ WalletConnect AppKit is not ready yet')
  }
}, { immediate: true })

const isConnecting = ref(false)
const error = ref('')
const isDisconnecting = ref(false) // Flag to prevent sync during disconnect
const PHANTOM_STATUS_EVENT = 'phantom-connect-status'

const walletConnected = computed(() => !!(app.solanaWallet?.isConnected && app.solanaWallet?.publicKey))

const walletThemeClass = computed(() => {
  switch (tabs.category) {
    case 'miner':
      return 'is-miner'
    case 'investor':
      return 'is-investor'
    case 'boost':
    case 'energizer':
    default:
      return 'is-energizer'
  }
})

const walletIconComponent = computed(() => {
  switch (tabs.category) {
    case 'miner':
      return WalletMinerIcon
    case 'investor':
      return WalletInvestIcon
    case 'boost':
    case 'energizer':
    default:
      return WalletEnergIcon
  }
})

// Modal state
const openModal = ref(false)
const modalStatus = ref('')
const modalTitle = ref('')
const modalBody = ref('')

// Mobile wallet modal state
const showMobileWalletModal = ref(false)

// Wallet selection modal state
const showWalletSelectionModal = ref(false)

// Wallet disconnect modal state
const showDisconnectModal = ref(false)

// Function to show modal notification
const showNotification = (status, title, body) => {
  modalStatus.value = status
  modalTitle.value = title
  modalBody.value = body
  openModal.value = true
}

// Function to handle connection errors - disabled, handled by new composable
// const handleConnectionError = (error) => { ... }

// Check wallet status from user profile
// ВАЖНО: Бекенд (user profile) является источником истины
// localStorage используется только для кеширования, но не как источник истины
const checkWalletStatusFromProfile = () => {
  try {
    // Skip sync if we're currently disconnecting or connecting
    if (isDisconnecting.value || isConnecting.value) {
      return
    }

    // Skip sync if wallet disconnect is in progress (prevents restoring state after disconnect)
    // Пропускаем синхронизацию, если отключение кошелька в процессе (предотвращает восстановление состояния после отключения)
    if (localStorage.getItem('wallet_disconnect_in_progress') === '1') {
      return
    }

    // Если user profile еще не загружен, откладываем синхронизацию
    if (!app.user || Object.keys(app.user).length === 0) {
      console.log('⏸️ User profile not loaded yet, skipping wallet sync (will retry after profile loads)')
      return
    }

    const tonWallet = app.user?.ton_wallet
    const currentWallet = app.solanaWallet?.publicKey

    // БЕКЕНД ЯВЛЯЕТСЯ ИСТОЧНИКОМ ИСТИНЫ - всегда используем его, если он загружен
    if (tonWallet) {
      // Если кошелек на бекенде отличается от текущего состояния - синхронизируем с бекендом
      if (currentWallet !== tonWallet || !app.solanaWallet.isConnected) {
        console.log('🔄 Wallet mismatch detected, syncing with backend:', {
          current: currentWallet,
          backend: tonWallet
        })

        // Обновляем состояние из бекенда
        // Сохраняем walletType из текущего состояния, если он есть
        // Также проверяем активное подключение WalletConnect для правильного определения типа
        let currentWalletType = app.solanaWallet?.walletType || localStorage.getItem('solana_wallet_type')
        
        // Если walletType не определен, но есть активное подключение WalletConnect, используем его
        // Это важно для мобильных устройств, где walletType может не сохраниться
        if (!currentWalletType && (wcConnected.value && wcPublicKey.value)) {
          currentWalletType = 'WalletConnect'
          console.log('🔍 Detected WalletConnect connection, setting walletType to WalletConnect')
        }
        
        updateWalletState(tonWallet, true, currentWalletType)

        // CRITICAL: Preserve encryption keys during sync - they are needed for transactions
        // Сохраняем ключи шифрования при синхронизации - они нужны для транзакций
        const existingPhantomEncryptionKey = localStorage.getItem('phantom_encryption_public_key') ||
                                            sessionStorage.getItem('phantom_encryption_public_key')
        const existingDappEncryptionKey = localStorage.getItem('dapp_encryption_public_key')
        const existingSession = localStorage.getItem('solana_wallet_session') ||
                               sessionStorage.getItem('solana_wallet_session')

        // Обновляем localStorage, чтобы он соответствовал бекенду
        localStorage.setItem('solana_wallet_connected', 'true')
        localStorage.setItem('solana_wallet_public_key', tonWallet)
        // ВАЖНО: Сохраняем walletType в localStorage
        // Если walletType был определен (включая автоматическое определение WalletConnect), сохраняем его
        // IMPORTANT: Save walletType to localStorage
        // If walletType was determined (including auto-detection of WalletConnect), save it
        if (currentWalletType) {
          localStorage.setItem('solana_wallet_type', currentWalletType)
          console.log('💾 Saved walletType to localStorage during sync:', currentWalletType)
        }

        // CRITICAL: Restore encryption keys if they exist (they are needed for mobile transactions)
        if (existingPhantomEncryptionKey) {
          // Validate format before restoring
          if (!existingPhantomEncryptionKey.startsWith('{') && !existingPhantomEncryptionKey.startsWith('[')) {
            localStorage.setItem('phantom_encryption_public_key', existingPhantomEncryptionKey)
            sessionStorage.setItem('phantom_encryption_public_key', existingPhantomEncryptionKey)
            console.log('✅ Preserved phantom_encryption_public_key during sync')
          } else {
            console.warn('⚠️ Found invalid phantom_encryption_public_key format during sync, clearing...')
            localStorage.removeItem('phantom_encryption_public_key')
            sessionStorage.removeItem('phantom_encryption_public_key')
          }
        }

        if (existingDappEncryptionKey) {
          localStorage.setItem('dapp_encryption_public_key', existingDappEncryptionKey)
          console.log('✅ Preserved dapp_encryption_public_key during sync')
        }

        if (existingSession) {
          localStorage.setItem('solana_wallet_session', existingSession)
          sessionStorage.setItem('solana_wallet_session', existingSession)
          localStorage.setItem('phantom_session', existingSession)
          sessionStorage.setItem('phantom_session', existingSession)
          console.log('✅ Preserved session during sync')
        }

        // Также обновляем usePhantomWallet composable
        if (publicKey.value !== tonWallet) {
          publicKey.value = tonWallet
          connected.value = true
        }

        console.log('✅ Wallet synced from backend:', tonWallet)
      } else {
        console.log('✅ Wallet already in sync with backend:', tonWallet)
      }
    } else {
      // Бекенд не имеет кошелька - очищаем состояние
      if (currentWallet || app.solanaWallet.isConnected) {
        console.log('🔄 Backend has no wallet, clearing current state')
        updateWalletState(null, false, null)

        // Очищаем localStorage, так как бекенд является источником истины
        localStorage.removeItem('solana_wallet_connected')
        localStorage.removeItem('solana_wallet_public_key')

        // Также очищаем usePhantomWallet composable
        publicKey.value = null
        connected.value = false

        console.log('✅ Wallet state cleared - backend has no wallet')
      }
    }
  } catch (error) {
    console.error('❌ Error checking wallet status from profile:', error)
    // При ошибке не изменяем состояние, чтобы избежать ложных сбросов
    // Следующая синхронизация исправит состояние
  }
}

// Centralized function to update wallet state
const updateWalletState = (publicKey, isConnected, walletType = null) => {
  // Update app store
  app.setSolanaWallet({ publicKey, isConnected, walletType })

  // localStorage is managed by composables
}

// Periodic wallet state synchronization
let walletSyncInterval = null

const startWalletSync = () => {
  // Clear existing interval
  if (walletSyncInterval) {
    clearInterval(walletSyncInterval)
  }

  // Check wallet status from user profile every 30 seconds
  // (reduced frequency since profile is fetched periodically and we have watchers)
  walletSyncInterval = setInterval(() => {
    // Only sync if user is authenticated and profile is loaded
    // and we're not currently in any wallet operation
    const authToken = localStorage.getItem('auth_token')
    if (authToken && app.user && !isDisconnecting.value && !isConnecting.value) {
      checkWalletStatusFromProfile()
    }
  }, 30000) // 30 seconds - reduced frequency

  console.log('🔄 Started periodic wallet state synchronization from user profile')
}

const stopWalletSync = () => {
  if (walletSyncInterval) {
    clearInterval(walletSyncInterval)
    walletSyncInterval = null
    console.log('⏹️ Stopped periodic wallet state synchronization')
  }
}

// Handle wallet connection/disconnection
const handleWalletConnect = async () => {
  if (isConnecting.value || loading.value) return

  // Use the computed property walletConnected as primary check (it's reactive and always up-to-date)
  // Используем computed property walletConnected как основную проверку (оно реактивное и всегда актуально)
  // This ensures we check the actual UI state, not stale values
  // Это гарантирует, что мы проверяем фактическое состояние UI, а не устаревшие значения
  const isWalletConnectedFromComputed = walletConnected.value

  // Also check composable refs directly as secondary check
  // Также проверяем composable refs напрямую как вторичную проверку
  const hasStoreConnection = app.solanaWallet?.isConnected && app.solanaWallet?.publicKey
  const hasPhantomConnection = connected.value && publicKey.value
  const hasWalletConnectConnection = wcConnected.value && wcPublicKey.value

  // Final check: use computed property first, then fallback to direct checks
  // Финальная проверка: сначала используем computed property, затем откат к прямым проверкам
  // This ensures we use the most reliable source (computed property) which is always in sync with UI
  // Это гарантирует, что мы используем самый надежный источник (computed property), который всегда синхронизирован с UI
  const isActuallyConnected = isWalletConnectedFromComputed || hasStoreConnection || hasPhantomConnection || hasWalletConnectConnection

  // If wallet is connected, handle disconnection based on wallet type
  // Если кошелек подключен, обрабатываем отключение в зависимости от типа кошелька
  if (isActuallyConnected) {
    // Get walletType from store - this is the source of truth
    // Получаем walletType из store - это источник истины
    const walletType = app.solanaWallet?.walletType

    console.log('🔍 Wallet disconnect check:', {
      walletType,
      isConnected: app.solanaWallet.isConnected,
      wcConnected: wcConnected.value,
      phantomConnected: connected.value,
      solanaWallet: app.solanaWallet
    })

    // If connected via WalletConnect, open WalletConnect modal for disconnect
    // Если подключен через WalletConnect, открываем модалку WalletConnect для отключения
    // Check walletType from store first, then check wcConnected as fallback
    // Проверяем сначала walletType из store, затем wcConnected как резервный вариант
    // Also check if walletType is explicitly 'phantom' to avoid false positives
    // Также проверяем, является ли walletType явно 'phantom', чтобы избежать ложных срабатываний
    // IMPORTANT: For mobile devices, walletType might not be saved, so we check active WalletConnect connection
    // ВАЖНО: Для мобильных устройств walletType может не сохраниться, поэтому проверяем активное подключение WalletConnect
    const hasActiveWalletConnect = wcConnected.value && wcPublicKey.value
    const isWalletConnect = walletType === 'WalletConnect' || walletType === 'walletconnect' ||
                           (hasActiveWalletConnect && !(walletType === 'phantom' || walletType === 'Phantom'))
    const isPhantom = walletType === 'phantom' || walletType === 'Phantom'

    // If walletType is explicitly Phantom, always show standard disconnect modal
    // Если walletType явно Phantom, всегда показываем стандартную модалку отключения
    if (isPhantom) {
      console.log('🔌 Phantom wallet detected, showing standard disconnect modal')
      showDisconnectModal.value = true
      return
    }

    // If connected via WalletConnect, open WalletConnect modal for disconnect
    // Если подключен через WalletConnect, открываем модалку WalletConnect для отключения
    if (isWalletConnect) {
      console.log('🔌 Opening WalletConnect modal for disconnect...')
      try {
        // Use helper function from composable to open AppKit modal
        // Используем вспомогательную функцию из composable для открытия модалки AppKit
        await openAppKitModal()
        console.log('✅ Opened WalletConnect modal')
      } catch (err) {
        console.error('❌ Error opening WalletConnect modal for disconnect:', err)
        // Show error notification instead of fallback modal
        // Показываем уведомление об ошибке вместо резервной модалки
        showNotification(
          'error',
          t('wallet.notifications.disconnectErrorTitle'),
          t('wallet.notifications.disconnectErrorBody')
        )
      }
      return
    }

    // For other cases (no walletType or unknown type), default to standard disconnect modal
    // Для других случаев (нет walletType или неизвестный тип), по умолчанию используем стандартную модалку отключения
    console.log('🔌 Unknown wallet type, showing standard disconnect modal')
    showDisconnectModal.value = true
    return
  }

  // Directly call WalletConnect instead of showing selection modal
  // Прямой вызов WalletConnect вместо показа модального окна выбора
  await connectWalletConnectWallet()
}

// Handle wallet selection from modal
const handleWalletSelected = async (wallet) => {
  console.log('Selected wallet:', wallet.name)

  if (wallet.type === 'phantom') {
    await connectPhantomWallet()
  } else if (wallet.type === 'walletconnect') {
    await connectWalletConnectWallet()
  }
}

// Connect Phantom wallet
const connectPhantomWallet = async () => {
  isConnecting.value = true
  error.value = ''

  try {
    console.log('=== USER CLICKED CONNECT WALLET (PHANTOM) ===')

    // Use new Phantom wallet composable
    await connectPhantom()

    // Update app state with new wallet data
    // Only update if connection was successful (publicKey and connected are set)
    if (publicKey.value && connected.value) {
      updateWalletState(publicKey.value, true, 'phantom')
      const walletName = getWalletDisplayName('phantom')
      showNotification(
        'success',
        t('wallet.notifications.connectSuccessTitle'),
        t('wallet.notifications.connectSuccessBody', { walletName })
      )
    } else {
      // If connectPhantom returned without error but no connection was made,
      // it might have emitted an event (install_required, reload_required, etc.)
      // The event handler will take care of showing the appropriate modal
      // Wait a bit to allow event handler to process the event
      await new Promise(resolve => setTimeout(resolve, 100))

      // If after waiting, no modal was shown and no connection was made,
      // it means the event wasn't handled - show install modal directly
      if (!showPhantomInstallModal.value && !showPhantomReloadModal.value && !publicKey.value && !connected.value) {
        console.warn('⚠️ connectPhantom completed but no modal shown and no connection made, showing install modal directly')
        // Check if provider is available
        const hasProvider = typeof window !== 'undefined' && (window.phantom?.solana || window.solana?.isPhantom)
        if (!hasProvider) {
          isConnecting.value = false
          showPhantomInstallModal.value = true
        }
      }
    }

  } catch (err) {
    error.value = err.message
    console.error('❌ Unexpected error:', err)
    showNotification(
      'error',
      t('wallet.notifications.connectErrorTitle'),
      err?.message || t('wallet.notifications.connectErrorBody')
    )
    isConnecting.value = false
  } finally {
    // Only reset isConnecting if we're not waiting for a modal (install/reload)
    // The event handler will reset it when showing modals
    if (!showPhantomInstallModal.value && !showPhantomReloadModal.value) {
      // Small delay to allow event handlers to process
      setTimeout(() => {
        if (!showPhantomInstallModal.value && !showPhantomReloadModal.value) {
          isConnecting.value = false
        }
      }, 100)
    }
    document.body.classList.remove('modal-open')
  }
}

// Connect WalletConnect wallet
const connectWalletConnectWallet = async () => {
  isConnecting.value = true
  error.value = ''

  try {
    console.log('=== USER CLICKED CONNECT WALLET (WALLETCONNECT) ===')

    // Use WalletConnect composable
    await connectWalletConnect()

    // Update app state with new wallet data
    if (wcPublicKey.value && wcConnected.value) {
      updateWalletState(wcPublicKey.value, true, 'WalletConnect')
      const walletName = getWalletDisplayName('walletconnect')
      showNotification(
        'success',
        t('wallet.notifications.connectSuccessTitle'),
        t('wallet.notifications.connectSuccessBody', { walletName })
      )
    }

  } catch (err) {
    error.value = err.message
    console.error('❌ Unexpected error:', err)
    showNotification(
      'error',
      t('wallet.notifications.connectErrorTitle'),
      err?.message || t('wallet.notifications.connectErrorBody')
    )
  } finally {
    isConnecting.value = false
    document.body.classList.remove('modal-open')
  }
}

// Handle mobile wallet selection - disabled, using new composable
const handleMobileWalletSelected = async (result) => {
  console.log('📱 Mobile wallet selection handled by new composable:', result)
  // Mobile wallet handling is now done through usePhantomWallet composable
}

// Modal for Phantom installation
const showPhantomInstallModal = ref(false)
// Modal for page reload after installation
const showPhantomReloadModal = ref(false)

// Detect if mobile device
const isMobileDevice = () => {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
}

// Get Phantom install message based on platform
const phantomInstallMessage = computed(() => {
  if (isMobileDevice()) {
    return t('wallet.modals.phantom_install.message_mobile')
  } else {
    return t('wallet.modals.phantom_install.message_desktop')
  }
})

const handlePhantomStatus = (event) => {
  console.log('📥 Phantom status event received:', event);
  const detail = event?.detail || {}
  const message = detail.message || t('wallet.notifications.phantomDefaultBody')
  console.log('📥 Event detail:', detail, 'Message:', message);

  if (detail.type === 'cancelled') {
    console.log('⚠️ Phantom connection cancelled:', detail)
    showNotification(
      'error',
      t('wallet.notifications.phantomCancelledTitle'),
      message || t('wallet.notifications.phantomCancelledBody')
    )
    error.value = message
    isConnecting.value = false
  } else if (detail.type === 'stale') {
    console.log('⚠️ Phantom connection stale, prompting retry:', detail)
    showNotification(
      'warning',
      t('wallet.notifications.phantomStaleTitle'),
      message || t('wallet.notifications.phantomStaleBody')
    )
    error.value = message
    isConnecting.value = false
  } else if (detail.type === 'pending') {
    console.log('ℹ️ Phantom connection still pending:', detail)
    showNotification(
      'info',
      t('wallet.notifications.phantomPendingTitle'),
      message || t('wallet.notifications.phantomPendingBody')
    )
  } else if (detail.type === 'install_required') {
    console.log('⚠️ Phantom extension not installed, showing install modal')
    console.log('📢 Event detail received:', detail)
    isConnecting.value = false
    showPhantomInstallModal.value = true
  } else if (detail.type === 'reload_required') {
    console.log('ℹ️ Phantom extension installed, showing reload modal')
    console.log('📢 Event detail received:', detail)
    isConnecting.value = false
    showPhantomReloadModal.value = true
  } else {
    console.log('⚠️ Unknown Phantom status event type:', detail.type)
  }
}

// Handle Phantom install modal
const handlePhantomInstall = () => {
  showPhantomInstallModal.value = false
  const installUrl = 'https://phantom.com/download'
  // Mark that we're redirecting to install page
  sessionStorage.setItem('phantom_install_redirect', '1')
  sessionStorage.setItem('phantom_install_redirect_time', Date.now().toString())
  // Redirect in the same tab
  window.location.href = installUrl
}

// Handle Phantom reload modal
const handlePhantomReload = () => {
  showPhantomReloadModal.value = false
  // Mark that we need to auto-connect after reload
  sessionStorage.setItem('phantom_auto_connect', '1')
  window.location.reload()
}

// Handle wallet disconnection confirmation
// This function should ONLY handle Phantom wallets
// WalletConnect wallets should be disconnected exclusively through WalletConnect modal
// Эта функция должна обрабатывать ТОЛЬКО Phantom кошельки
// WalletConnect кошельки должны отключаться исключительно через модалку WalletConnect
const handleDisconnectConfirm = async () => {
  if (isConnecting.value || isDisconnecting.value) return

  // Check if this is a WalletConnect wallet - if so, prevent disconnect from standard modal
  // Проверяем, является ли это WalletConnect кошельком - если да, предотвращаем отключение из стандартной модалки
  const walletType = app.solanaWallet?.walletType
  const isWalletConnect = walletType === 'WalletConnect' || walletType === 'walletconnect'

  if (isWalletConnect) {
    console.warn('⚠️ Attempted to disconnect WalletConnect wallet via standard modal - this should not happen')
    console.warn('⚠️ WalletConnect wallets must be disconnected exclusively through WalletConnect modal')
    showDisconnectModal.value = false
    showNotification(
      'error',
      t('wallet.notifications.disconnectErrorTitle'),
      'WalletConnect wallets must be disconnected through WalletConnect modal'
    )
    return
  }

  isConnecting.value = true
  isDisconnecting.value = true
  error.value = ''

  try {
    console.log('=== USER CONFIRMED DISCONNECT WALLET (PHANTOM) ===')

    // This function only handles Phantom wallets
    // Эта функция обрабатывает только Phantom кошельки
    console.log('🔌 Disconnecting Phantom wallet via standard modal...')
    await phantomDisconnect()

    // Use centralized state update
    updateWalletState(null, false, null)
    console.log('✅ Solana wallet disconnected successfully')

    // Close disconnect modal
    showDisconnectModal.value = false

    showNotification(
      'success',
      t('wallet.notifications.disconnectSuccessTitle'),
      t('wallet.notifications.disconnectSuccessBody')
    )

    // Keep the disconnect flag for a bit longer to prevent immediate sync
    setTimeout(() => {
      isDisconnecting.value = false
      console.log('🔄 Wallet sync re-enabled after disconnect')
    }, 15000) // 15 seconds delay to allow server to update

  } catch (err) {
    error.value = err.message
    console.error('❌ Unexpected error during disconnect:', err)
    showNotification(
      'error',
      t('wallet.notifications.disconnectErrorTitle'),
      err?.message || t('wallet.notifications.disconnectErrorBody')
    )
    isDisconnecting.value = false // Reset flag on error
  } finally {
    isConnecting.value = false
  }
}


// Listen for wallet events - simplified for new composable
const handleWalletChange = () => {
  // Wallet events are now handled by usePhantomWallet composable
  // Keep desktop listeners for compatibility
  if (window.solana) {
    console.log('🖥️ Setting up Phantom wallet listeners for desktop (legacy)')

    // Listen for disconnect events from Phantom wallet
    window.solana.on('disconnect', () => {
      console.log('🔌 Wallet disconnected by Phantom')
      // Only clear if it was a Phantom wallet
      if (app.solanaWallet?.walletType === 'phantom' || !app.solanaWallet?.walletType) {
        updateWalletState(null, false, null)
        console.log('🗑️ Wallet state cleared due to external disconnect')
      }
    })

    // Listen for account changes (user switches wallet)
    window.solana.on('accountChanged', (publicKey) => {
      console.log('🔄 Wallet account changed:', publicKey)

      // During connection process, only log the change but don't update state
      if (isConnecting.value || isDisconnecting.value) {
        console.log('⚠️ Account change detected during operation - will be handled by operation flow')
        return
      }

      if (publicKey) {
        // Preserve walletType when account changes
        const currentWalletType = app.solanaWallet?.walletType || 'phantom'
        updateWalletState(publicKey.toString(), true, currentWalletType)
        console.log('💾 Wallet state updated for new account')
      } else {
        updateWalletState(null, false, null)
        console.log('🗑️ Wallet state cleared due to account change')
      }
    })

    // Check if wallet is already connected on mount
    if (window.solana.isConnected && window.solana.publicKey) {
      console.log('🔌 Wallet already connected on mount:', window.solana.publicKey.toString())
      // Only update if different from current state
      const currentWallet = app.solanaWallet.publicKey
      if (currentWallet !== window.solana.publicKey.toString()) {
        // Preserve walletType or default to phantom
        const currentWalletType = app.solanaWallet?.walletType || 'phantom'
        updateWalletState(window.solana.publicKey.toString(), true, currentWalletType)
        console.log('💾 Wallet state updated for already connected wallet')
      }
    }
  } else {
    console.log('⚠️ Phantom wallet not available')
  }
}

// Check wallet availability and setup listeners on mount
// Function to handle mobile wallet callback - disabled, using new composable
const handleMobileWalletCallback = async () => {
  console.log('📱 Mobile wallet callback handled by new composable')
  return false // No callback handling needed, usePhantomWallet handles it
}

onMounted(async () => {
  // Skip callback handling if we're on the dedicated callback route
  const isCallbackRoute = window.location.pathname === '/callback';
  if (isCallbackRoute) {
    console.log('📍 On callback route, skipping SolanaWalletButton callback handling');
    return;
  }

  // Check wallet status from user profile (will sync with backend if user profile is loaded)
  // Если user profile еще не загружен, функция просто вернется, и синхронизация произойдет
  // после загрузки user profile через watcher
  checkWalletStatusFromProfile()

  handleWalletChange()

  // Start periodic wallet state synchronization
  startWalletSync()

  if (typeof window !== 'undefined') {
    window.addEventListener(PHANTOM_STATUS_EVENT, handlePhantomStatus)

    // Listen for WalletConnect disconnect events to show notification
    // Слушаем события отключения WalletConnect для показа уведомления
    const handleWalletConnectDisconnect = (event) => {
      const detail = event?.detail || {}
      const success = detail.success
      const error = detail.error

      if (success) {
        console.log('✅ WalletConnect disconnected successfully')
        showNotification(
          'success',
          t('wallet.notifications.disconnectSuccessTitle'),
          t('wallet.notifications.disconnectSuccessBody')
        )
      } else {
        console.error('❌ WalletConnect disconnect failed:', error)
        showNotification(
          'error',
          t('wallet.notifications.disconnectErrorTitle'),
          error?.message || t('wallet.notifications.disconnectErrorBody')
        )
      }
    }

    window.addEventListener('walletconnect-disconnected', handleWalletConnectDisconnect)

    // Store handler for cleanup
    // Сохраняем обработчик для очистки
    window.__walletConnectDisconnectHandler = handleWalletConnectDisconnect
  }

  // Add visibility change listener to check for mobile wallet callback when returning from app
  const handleVisibilityChange = async () => {
    if (document.visibilityState === 'visible') {
      // Skip callback handling if we're on the dedicated callback route
      const isCallbackRoute = window.location.pathname === '/callback';
      if (isCallbackRoute) {
        console.log('📍 On callback route during visibility change, skipping SolanaWalletButton callback handling');
        return;
      }

      console.log('📱 Page became visible, checking for mobile wallet callback...')
      console.log('📱 Current URL on visibility change:', window.location.href)
      console.log('📱 Document referrer on visibility change:', document.referrer)

      const callbackHandled = await handleMobileWalletCallback()
      if (!callbackHandled) {
        console.log('📱 No callback handled, checking if user might have returned from Phantom without callback...')
        // Check if we have any Phantom-related data in localStorage
        const phantomKeypair = localStorage.getItem('phantom_encryption_keypair')
        if (phantomKeypair) {
          console.log('📱 Found Phantom keypair in localStorage - user might have returned from Phantom')
          // Don't show error, just log for debugging
        }
      }
    }
  }

  document.addEventListener('visibilitychange', handleVisibilityChange)

  // Also check on focus (for some mobile browsers)
  window.addEventListener('focus', handleVisibilityChange)

  // Cleanup
  onUnmounted(() => {
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    window.removeEventListener('focus', handleVisibilityChange)
    if (typeof window !== 'undefined') {
      window.removeEventListener(PHANTOM_STATUS_EVENT, handlePhantomStatus)

      // Remove WalletConnect disconnect handler
      // Удаляем обработчик отключения WalletConnect
      const handler = window.__walletConnectDisconnectHandler
      if (handler) {
        window.removeEventListener('walletconnect-disconnected', handler)
        delete window.__walletConnectDisconnectHandler
      }
    }
  })
})

// Watch for changes in user profile ton_wallet
watch(() => app.user?.ton_wallet, (newTonWallet, oldTonWallet) => {
  console.log('🔄 User profile ton_wallet changed:', { old: oldTonWallet, new: newTonWallet })

  if (newTonWallet !== oldTonWallet) {
    checkWalletStatusFromProfile()
  }
}, { immediate: false })

// Watch for user profile loading - синхронизируем кошелек после загрузки профиля
watch(() => app.user && Object.keys(app.user).length > 0, (isLoaded, wasLoaded) => {
  // Если user profile только что загрузился (wasLoaded = false, isLoaded = true)
  if (!wasLoaded && isLoaded) {
    console.log('🔄 User profile loaded, syncing wallet state with backend...')
    // Небольшая задержка, чтобы убедиться, что все данные загружены
    setTimeout(() => {
      checkWalletStatusFromProfile()
    }, 100)
  }
}, { immediate: false })

onUnmounted(() => {
  // Remove Phantom listeners on desktop devices
  if (window.solana) {
    window.solana.removeAllListeners('disconnect')
    window.solana.removeAllListeners('accountChanged')
  }

  // Stop periodic wallet state synchronization
  stopWalletSync()

  if (typeof window !== 'undefined') {
    window.removeEventListener(PHANTOM_STATUS_EVENT, handlePhantomStatus)
  }
})
</script>

<style lang="scss" scoped>
.solana-wallet-btn,
.phantom-connect-btn {
  position: relative;
  display: flex !important;
  align-items: center;
  justify-content: center;
  background-color: #0000004D !important;
  border-radius: 50px;
  border: solid 1px #f81042 !important;
  font-family: 'Inter', sans-serif !important;
  font-size: 12px;
  font-weight: 600;
  color: #fff !important;
  text-align: center !important;
  height: 40px;
  padding: 0 1rem;
  min-width: 135px;
  max-width: fit-content;
  cursor: pointer;
  transition: background-color 0.3s ease, border-color 0.3s ease, transform 0.3s ease, box-shadow 0.3s ease;
  transition-property: background-color, border-color, transform, box-shadow;
  margin: 0 !important;
  box-sizing: border-box !important;
  gap: 0.55rem;
  width: auto;
  border-radius: 50px;

  &.disconnected {
    border-color: #f81042 !important;
    animation: borderGlow 2s ease-in-out infinite alternate;
  }

  &:hover {
    background-color: #00000080 !important;
    border-color: #f81042 !important;
    transform: translateY(-1px);
  }

  &.disconnected:hover {
    border-color: #ff6b8a !important;
  }

  &:active {
    transform: translateY(0);
  }

  &.wallet-btn--full {
    padding: 0 1rem !important;
    min-width: 135px;
    max-width: fit-content !important;
    justify-content: center;
    gap: 0.55rem;
    width: auto !important;
    height: 40px !important;
    border-radius: 50px !important;
  }

  &.wallet-btn--compact {
    width: 40px !important;
    min-width: 40px !important;
    max-width: 40px !important;
    height: 40px !important;
    padding: 0 !important;
    justify-content: center;
    gap: 0;
    border-radius: 50% !important;
  }

  // Явно отключаем transitions для размерных свойств
  &.wallet-btn--full,
  &.wallet-btn--compact {
    transition: background-color 0.3s ease, border-color 0.3s ease, transform 0.3s ease, box-shadow 0.3s ease !important;
    transition-property: background-color, border-color, transform, box-shadow !important;
  }
}

.solana-wallet-btn .wallet-inner {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  gap: 0;
}

.solana-wallet-btn .wallet-label {
  position: relative;
  font-weight: 600 !important;
  color: #fff !important;
  font-size: 12px !important;
  white-space: nowrap !important;
  text-align: center !important;
  margin: 0 !important;
  padding: 0 !important;
  line-height: 1 !important;
  display: block !important;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.wallet-icon-wrap {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.35);
  flex: 0 0 auto;
}

.wallet-icon {
  width: 20px;
  height: 20px;
  display: block;
  object-fit: contain;
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.wallet-icon--hidden {
  opacity: 0.25;
  transform: scale(0.9);
}

.wallet-compact {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
}

.wallet-icon--compact {
  width: 20px;
  height: 20px;
}

.solana-wallet-btn .loading-spinner {
  position: absolute;
  width: 18px;
  height: 18px;
  border: 2px solid transparent;
  border-top: 2px solid #14f195;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  z-index: 2;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

.solana-wallet-btn .wallet-icon-wrap .loading-spinner {
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}

.solana-wallet-btn .disconnect-icon {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
  opacity: 0;
  transition: opacity 0.25s ease;
  color: #14f195;
  pointer-events: none;
}

.solana-wallet-btn:hover .disconnect-icon {
  opacity: 0.85;
}

.solana-wallet-btn .disconnect-icon svg {
  width: 12px;
  height: 12px;
}

.solana-wallet-btn.is-busy {
  pointer-events: none;
}

.solana-wallet-btn.is-energizer.wallet-btn--compact,
.solana-wallet-btn.is-miner.wallet-btn--compact,
.solana-wallet-btn.is-investor.wallet-btn--compact {
  border-radius: 50%;
  width: 40px;
  min-width: 40px;
  height: 40px;
}

.solana-wallet-btn.is-energizer.wallet-btn--compact {
  border-color: rgba(49, 207, 255, 0.95) !important;
}

.solana-wallet-btn.is-energizer.wallet-btn--compact:hover {
  border-color: rgba(49, 207, 255, 1) !important;
  box-shadow: 0 0 14px rgba(49, 207, 255, 0.28);
}

.solana-wallet-btn.is-miner.wallet-btn--compact {
  border-color: rgba(49, 255, 128, 0.95) !important;
}

.solana-wallet-btn.is-miner.wallet-btn--compact:hover {
  border-color: rgba(49, 255, 128, 1) !important;
  box-shadow: 0 0 14px rgba(49, 255, 128, 0.24);
}

.solana-wallet-btn.is-investor.wallet-btn--compact {
  border-color: rgba(129, 67, 252, 0.95) !important;
}

.solana-wallet-btn.is-investor.wallet-btn--compact:hover {
  border-color: rgba(129, 67, 252, 1) !important;
  box-shadow: 0 0 14px rgba(129, 67, 252, 0.28);
}

@keyframes spin {
  0% {
    transform: translate(-50%, -50%) rotate(0deg);
  }
  100% {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

@media (max-width: 768px) {
  .solana-wallet-btn,
  .phantom-connect-btn {
    padding: 0 0.75rem 0 0.6rem !important;

    .wallet-label {
      font-size: 11px !important;
    }
  }
}

@keyframes borderGlow {
  0% {
    border-color: #f81042;
    box-shadow: 0 0 8px rgba(255, 59, 89, 0.6);
  }
  50% {
    border-color: #f81042;
    box-shadow: 0 0 35px rgba(253, 9, 62, 0.93);
  }
  100% {
    border-color: #f81042;
    box-shadow: 0 0 8px rgba(255, 59, 89, 0.6);
  }
}
</style>
