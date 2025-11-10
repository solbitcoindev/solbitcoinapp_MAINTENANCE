<template>
  <div>
    <!-- Modal for notifications -->
    <ModalNew
      v-if="openModal"
      :status="modalStatus"
      :title="modalTitle"
      :body="modalBody"
      @close="openModal = false"
    />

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
    <WalletDisconnectModal
      :is-open="showDisconnectModal"
      @close="showDisconnectModal = false"
      @confirm="handleDisconnectConfirm"
    />

    <!-- Wallet button -->
    <div
      class="solana-wallet-btn phantom-connect-btn"
      :class="{ 'disconnected': !app.solanaWallet.isConnected && !isConnecting }"
      data-phantom-connect="true"
      @click="handleWalletConnect"
    >
      <span class="wallet-label">
        {{ app.solanaWallet.isConnected && app.solanaWallet.publicKey ? formatWalletAddress(app.solanaWallet.publicKey) : 'Connect wallet' }}
      </span>
      <div v-if="isConnecting" class="loading-spinner"></div>
      <div v-if="app.solanaWallet.isConnected && !isConnecting" class="disconnect-icon" title="Click to disconnect">
       <!-- <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
                Без картинки-->
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { usePhantomWallet } from '@/composables/usePhantomWallet'
import ModalNew from '@/components/ModalNew.vue'
import MobileWalletModal from '@/components/MobileWalletModal.vue'
import WalletSelectionModal from '@/components/WalletSelectionModal.vue'
import WalletDisconnectModal from '@/components/WalletDisconnectModal.vue'

const app = useAppStore()
const { t } = useI18n()
const {
  connected,
  publicKey,
  loading,
  connectPhantom,
  disconnect: phantomDisconnect
} = usePhantomWallet()

const isConnecting = ref(false)
const error = ref('')
const isDisconnecting = ref(false) // Flag to prevent sync during disconnect
const PHANTOM_STATUS_EVENT = 'phantom-connect-status'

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

// Function to format wallet address (first 4 + last 4 characters)
const formatWalletAddress = (address) => {
  if (!address) return 'Connect wallet'
  if (address.length <= 8) return address
  return `${address.slice(0, 4)}...${address.slice(-4)}`
}

// Check wallet status from user profile
const checkWalletStatusFromProfile = () => {
  try {
    // Skip sync if we're currently disconnecting or connecting
    if (isDisconnecting.value || isConnecting.value) {
      console.log('⏸️ Skipping wallet sync - operation in progress')
      return
    }

    console.log('🔍 Checking wallet status from user profile...')
    const tonWallet = app.user?.ton_wallet

    // Only update if there's a change
    const currentWallet = app.solanaWallet.publicKey
    if (tonWallet === currentWallet && app.solanaWallet.isConnected === !!tonWallet) {
      return // No change needed
    }

    if (tonWallet) {
      console.log('✅ Wallet found in user profile:', tonWallet)
      updateWalletState(tonWallet, true)
    } else {
      console.log('ℹ️ No wallet found in user profile')
      updateWalletState(null, false)
    }
  } catch (error) {
    console.error('❌ Error checking wallet status from profile:', error)
    updateWalletState(null, false)
  }
}

// Centralized function to update wallet state
const updateWalletState = (publicKey, isConnected) => {
  // Update app store
  app.setSolanaWallet({ publicKey, isConnected })

  // localStorage is managed by usePhantomWallet composable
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

  // If wallet is connected, show disconnect confirmation
  if (app.solanaWallet.isConnected || connected.value) {
    showDisconnectModal.value = true
    return
  }

  // Show wallet selection modal
  showWalletSelectionModal.value = true
}

// Handle wallet selection from modal
const handleWalletSelected = async (wallet) => {
  console.log('Selected wallet:', wallet.name)

  if (wallet.type === 'phantom') {
    await connectPhantomWallet()
  }
}

// Connect Phantom wallet
const connectPhantomWallet = async () => {
  isConnecting.value = true
  error.value = ''

  try {
    console.log('=== USER CLICKED CONNECT WALLET ===')

    // Use new Phantom wallet composable
    await connectPhantom()

    // Update app state with new wallet data
    if (publicKey.value && connected.value) {
      updateWalletState(publicKey.value, true)
      showNotification(
        'success',
        t('wallet.notifications.connectSuccessTitle'),
        t('wallet.notifications.connectSuccessBody')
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
  }
}

// Handle mobile wallet selection - disabled, using new composable
const handleMobileWalletSelected = async (result) => {
  console.log('📱 Mobile wallet selection handled by new composable:', result)
  // Mobile wallet handling is now done through usePhantomWallet composable
}

const handlePhantomStatus = (event) => {
  const detail = event?.detail || {}
  const message = detail.message || t('wallet.notifications.phantomDefaultBody')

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
  }
}

// Handle wallet disconnection confirmation
const handleDisconnectConfirm = async () => {
  if (isConnecting.value || isDisconnecting.value) return

  isConnecting.value = true
  isDisconnecting.value = true
  error.value = ''

  try {
    console.log('=== USER CONFIRMED DISCONNECT WALLET ===')

    // Use new Phantom wallet composable disconnect
    await phantomDisconnect()

    // Use centralized state update
    updateWalletState(null, false)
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
      updateWalletState(null, false)
      console.log('🗑️ Wallet state cleared due to external disconnect')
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
        updateWalletState(publicKey.toString(), true)
        console.log('💾 Wallet state updated for new account')
      } else {
        updateWalletState(null, false)
        console.log('🗑️ Wallet state cleared due to account change')
      }
    })

    // Check if wallet is already connected on mount
    if (window.solana.isConnected && window.solana.publicKey) {
      console.log('🔌 Wallet already connected on mount:', window.solana.publicKey.toString())
      // Only update if different from current state
      const currentWallet = app.solanaWallet.publicKey
      if (currentWallet !== window.solana.publicKey.toString()) {
        updateWalletState(window.solana.publicKey.toString(), true)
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

  // Check wallet status from user profile
  checkWalletStatusFromProfile()

  handleWalletChange()

  // Start periodic wallet state synchronization
  startWalletSync()

  if (typeof window !== 'undefined') {
    window.addEventListener(PHANTOM_STATUS_EVENT, handlePhantomStatus)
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
  align-items: center !important;
  justify-content: center !important;
  background-color: #0000004D !important;
  border-radius: 50px;
  border: solid 1px #14F195 !important;
  font-family: 'Inter', sans-serif !important;
  font-size: 12px;
  font-weight: 600;
  color: #fff !important;
  text-align: center !important;
  height: 40px;
  padding: 0 !important;
  min-width: 110px;
  max-width: fit-content !important;
  cursor: pointer;
  transition: all 0.3s ease;
  margin: 0 !important;
  box-sizing: border-box !important;

  // Animation for disconnected state
  &.disconnected {
    border-color: #FF3B59 !important;
    animation: borderGlow 2s ease-in-out infinite alternate;
  }

  &:hover {
    background-color: #00000080 !important;
    border-color: #14F195 !important;
    transform: translateY(-1px);
  }

  // Hover state for disconnected wallet
  &.disconnected:hover {
    border-color: #FF6B8A !important;
  }

  &:active {
    transform: translateY(0);
  }

  .wallet-content {
    position: relative;
    width: 100%;
    height: 100%;
    padding: 0 1rem;
  }

  .wallet-label {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    font-weight: 600 !important;
    color: #fff !important;
    font-size: 12px !important;
    white-space: nowrap !important;
    text-align: center !important;
    margin: 0 !important;
    padding: 0 !important;
    line-height: 1 !important;
    display: block !important;
    z-index: 1;
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .loading-spinner {
    position: absolute;
    right: 8px;
    top: 50%;
    transform: translateY(-50%);
    width: 16px;
    height: 16px;
    border: 2px solid transparent;
    border-top: 2px solid #14F195;
    border-radius: 50%;
    animation: spin 1s linear infinite;
    z-index: 2;
  }

  .disconnect-icon {
    position: absolute;
    right: 8px;
    top: 50%;
    transform: translateY(-50%);
    width: 16px;
    height: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 2;
    cursor: pointer;
    opacity: 0.7;
    transition: opacity 0.3s ease;
    color: #14F195;

    &:hover {
      opacity: 1;
    }

    svg {
      width: 12px;
      height: 12px;
    }
  }
}

@keyframes spin {
  0% { transform: translateY(-50%) rotate(0deg); }
  100% { transform: translateY(-50%) rotate(360deg); }
}

// Responsive adjustments
@media (max-width: 768px) {
  .solana-wallet-btn,
  .phantom-connect-btn {
    .wallet-content {
      padding: 0 0.75rem;
    }

    .wallet-label {
      font-size: 11px !important;
    }
  }
}

// Keyframes for border glow animation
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
