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

    <!-- Wallet button -->
    <div
      class="solana-wallet-btn phantom-connect-btn"
      data-phantom-connect="true"
      @click="handleWalletConnect"
    >
      <span class="wallet-label">
        {{ app.solanaWallet.isConnected && app.solanaWallet.publicKey ? formatWalletAddress(app.solanaWallet.publicKey) : 'Connect wallet' }}
      </span>
      <div v-if="isConnecting" class="loading-spinner"></div>
      <div v-if="app.solanaWallet.isConnected && !isConnecting" class="disconnect-icon" title="Click to disconnect">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { solanaWalletService } from '@/services/solana-simple'
import { solanaWalletAdapterService } from '@/services/solana-wallet-adapter'
import { useAppStore } from '@/stores/app'
import ModalNew from '@/components/ModalNew.vue'
import MobileWalletModal from '@/components/MobileWalletModal.vue'

// Choose which service to use (set to true to use wallet-adapter)
const USE_WALLET_ADAPTER = true
const currentWalletService = USE_WALLET_ADAPTER ? solanaWalletAdapterService : solanaWalletService

const app = useAppStore()

const isConnecting = ref(false)
const error = ref('')
const isDisconnecting = ref(false) // Flag to prevent sync during disconnect

// Modal state
const openModal = ref(false)
const modalStatus = ref('')
const modalTitle = ref('')
const modalBody = ref('')

// Mobile wallet modal state
const showMobileWalletModal = ref(false)

// Function to show modal notification
const showNotification = (status, title, body) => {
  modalStatus.value = status
  modalTitle.value = title
  modalBody.value = body
  openModal.value = true
}

// Function to handle connection errors with user-friendly messages
const handleConnectionError = (error) => {
  const errorMessage = error.toLowerCase()

  if (errorMessage.includes('user must be logged in') ||
      errorMessage.includes('authentication failed') ||
      errorMessage.includes('access denied')) {
    showNotification('warning', 'Authentication Required', 'You must be logged in to add Solana wallet.\n\nPlease log in first, then try connecting your Solana wallet.')
  } else if (errorMessage.includes('wallet already connected')) {
    showNotification('warning', 'Wallet Already Connected', 'This wallet is already connected to your account.\n\nIf you want to connect a different wallet, please disconnect the current one first.')
  } else if (errorMessage.includes('wallet already exists')) {
    showNotification('warning', 'Wallet Exists', 'You already have a wallet connected.\n\nPlease disconnect your current wallet first, then connect the new one.')
  } else if (errorMessage.includes('невірний підпис') || errorMessage.includes('invalid signature')) {
    showNotification('warning', 'Signature Verification Failed', 'Signature verification failed. This can happen sometimes.\n\nPlease try connecting your wallet again - it should work on the second attempt.')
  } else if (errorMessage.includes('wallet verification failed')) {
    showNotification('warning', 'Wallet Verification Failed', 'Wallet verification failed. This can happen sometimes.\n\nPlease try connecting your wallet again - it should work on the second attempt.')
  } else if (errorMessage.includes('неправильні дані') || errorMessage.includes('invalid wallet data')) {
    showNotification('error', 'Invalid Wallet Data', 'Invalid wallet data. Please make sure your wallet is properly connected.')
  } else if (errorMessage.includes('phantom wallet not found')) {
    showNotification('error', 'Phantom Wallet Not Found', 'Phantom wallet not found. Please install Phantom wallet extension.')
  } else if (errorMessage.includes('user rejected')) {
    showNotification('warning', 'Connection Rejected', 'Connection was rejected. Please try again and approve the connection.')
  } else if (errorMessage.includes('connection request already pending')) {
    showNotification('warning', 'Connection Pending', 'Connection request is already pending. Please check your Phantom wallet.')
  } else if (errorMessage.includes('wallet not connected')) {
    showNotification('error', 'Connection Failed', 'Wallet connection failed. Please try again.')
  } else if (errorMessage.includes('failed to get user id')) {
    showNotification('error', 'Authentication Error', 'Authentication error. Please log in again and try connecting your wallet.')
  } else if (errorMessage.includes('connection session expired') || errorMessage.includes('connection failed') ||
             errorMessage.includes('failed to decrypt connection data') || errorMessage.includes('no wallet data received')) {
    showNotification('warning', 'Connection Expired', 'Connection session expired. Please try connecting again.')
  } else if (errorMessage.includes('mobile signing failed') || errorMessage.includes('signing took too long') ||
             errorMessage.includes('phantom returned unexpected error')) {
    showNotification('warning', 'Mobile Signing Issue', 'There was an issue with mobile wallet signing.\n\nPlease try the connection process again. Make sure to:\n1. Approve the connection in Phantom app\n2. Return to this page after signing')
  } else if (errorMessage.includes('timed out')) {
    showNotification('warning', 'Request Timed Out', 'The wallet connection request timed out.\n\nPlease try connecting again.')
  } else {
    showNotification('error', 'Connection Failed', `Failed to connect Solana wallet: ${error}`)
  }
}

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

  // Update localStorage
  if (publicKey && isConnected) {
    localStorage.setItem('solana_wallet_connected', 'true')
    localStorage.setItem('solana_wallet_public_key', publicKey)
  } else {
    localStorage.removeItem('solana_wallet_connected')
    localStorage.removeItem('solana_wallet_public_key')
    localStorage.removeItem('solana_wallet_type')
    localStorage.removeItem('solana_wallet_session')
  }

  // Update service state
  currentWalletService.publicKey = publicKey
  currentWalletService.isConnected = isConnected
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
  if (isConnecting.value) return

  // If wallet is connected, disconnect it
  if (app.solanaWallet.isConnected) {
    await handleWalletDisconnect()
    return
  }

  isConnecting.value = true
  error.value = ''

  try {
    console.log('=== USER CLICKED CONNECT WALLET ===')

    // Use the universal connection function (with wallet-adapter support)
    const result = await currentWalletService.connectPhantomWallet()

    console.log('🔍 Connect result:', result)
    console.log('🔍 Result success:', result.success)
    console.log('🔍 Result publicKey:', result.publicKey)
    console.log('🔍 Result isMobile:', result.isMobile)

    if (result.success) {
      // Handle mobile wallet connection
      if (result.isMobile) {
        console.log('📱 Mobile wallet connection initiated')
        showNotification('info', 'Mobile Wallet', result.message || 'Opening Phantom app...')

        // Show additional instructions for mobile users
        setTimeout(() => {
          showNotification('info', 'Instructions',
            '1. Approve the connection in your Phantom app\n' +
            '2. Return to this page after approval\n' +
            '3. Your wallet will be automatically connected'
          )
        }, 2000)

        isConnecting.value = false
        return
      }

      // Desktop connection successful - proceed with verification
      console.log('✅ Desktop wallet connected, proceeding with verification...')

      // Update state temporarily
      updateWalletState(result.publicKey, true)

      // Verify wallet with backend
      try {
        const verifyResult = await currentWalletService.verifySolanaWallet()
        if (verifyResult.success) {
          console.log('✅ Wallet verified successfully')
          showNotification('success', 'Success', verifyResult.message || 'Solana wallet connected and verified successfully!')
        } else {
          console.error('❌ Wallet verification failed:', verifyResult.error)

          // Disconnect wallet if verification failed
          if (currentWalletService.wallet && currentWalletService.wallet.disconnect) {
            try {
              await currentWalletService.wallet.disconnect()
            } catch (disconnectError) {
              console.warn('Could not disconnect wallet:', disconnectError)
            }
          }

          // Clear state
          updateWalletState(null, false)
          handleConnectionError(verifyResult.error)
        }
      } catch (verifyError) {
        console.error('❌ Verification error:', verifyError)

        // Clear state on error
        updateWalletState(null, false)
        handleConnectionError(verifyError.message)
      }
    } else {
      console.log('❌ Wallet connection failed, NOT updating UI')
      error.value = result.error
      console.error('❌ Failed to connect wallet:', result.error)

      // Don't update UI if verification failed - keep it disconnected
      // The wallet might be connected to Phantom but not verified on backend
      if (window.solana && window.solana.isConnected && window.solana.publicKey) {
        console.log('⚠️ Wallet is connected to Phantom but verification failed')
        console.log('Current Phantom wallet:', window.solana.publicKey.toString())
        console.log('⚠️ NOT updating UI - verification failed')
      }

      // Show user-friendly error message
      handleConnectionError(result.error)
    }
  } catch (err) {
    error.value = err.message
    console.error('❌ Unexpected error:', err)
    showNotification('error', 'Unexpected Error', err.message)
  } finally {
    isConnecting.value = false
  }
}

// Handle mobile wallet selection
const handleMobileWalletSelected = async (result) => {
  console.log('📱 Mobile wallet selected:', result)
  console.log('📱 Result details:', {
    success: result.success,
    publicKey: result.publicKey,
    wallet: result.wallet,
    message: result.message,
    isMobile: result.isMobile
  })

  if (result.success) {
    // If we have a public key, it means the wallet was actually connected
    if (result.publicKey) {
      console.log('📱 Mobile wallet connected with public key:', result.publicKey)

      // Now verify the wallet with the backend API
      console.log('📱 Verifying mobile wallet with backend...')
      try {
        // Temporarily set state for verification
        currentWalletService.publicKey = result.publicKey
        currentWalletService.isConnected = true

        const verifyResult = await currentWalletService.addWalletToAccount()
        if (verifyResult.success) {
          console.log('✅ Mobile wallet verified successfully with backend')
          // Use centralized state update after successful verification
          updateWalletState(result.publicKey, true)
          showNotification('success', 'Success', 'Mobile wallet connected and verified successfully!')
        } else {
          console.error('❌ Mobile wallet verification failed:', verifyResult.error)
          // Reset state on verification failure
          currentWalletService.publicKey = null
          currentWalletService.isConnected = false
          showNotification('error', 'Verification Failed', `Wallet verification failed: ${verifyResult.error}`)
        }
      } catch (error) {
        console.error('❌ Error verifying mobile wallet:', error)
        // Reset state on error
        currentWalletService.publicKey = null
        currentWalletService.isConnected = false
        showNotification('error', 'Verification Error', `Error verifying wallet: ${error.message}`)
      }
    } else {
      // This is just the initial connection initiation
      showNotification('info', 'Mobile Wallet', result.message)

      // Show additional instructions for mobile users
      setTimeout(() => {
        showNotification('info', 'Instructions',
          '1. Approve the connection in your wallet app\n' +
          '2. Return to this page after approval\n' +
          '3. Your wallet will be automatically connected'
        )
      }, 2000)
    }
  } else {
    showNotification('error', 'Connection Failed', result.error)
  }
}

// Handle wallet disconnection
const handleWalletDisconnect = async () => {
  if (isConnecting.value || isDisconnecting.value) return

  isConnecting.value = true
  isDisconnecting.value = true
  error.value = ''

  try {
    console.log('=== USER CLICKED DISCONNECT WALLET ===')
    const result = await currentWalletService.disconnect()

    if (result.success) {
      // Use centralized state update
      updateWalletState(null, false)
      console.log('✅ Solana wallet disconnected successfully')

      // Show backend message if available, otherwise default message
      const message = result.message || 'Wallet disconnected successfully!'
      showNotification('success', 'Success', message)

      // Keep the disconnect flag for a bit longer to prevent immediate sync
      setTimeout(() => {
        isDisconnecting.value = false
        console.log('🔄 Wallet sync re-enabled after disconnect')
      }, 15000) // 15 seconds delay to allow server to update

    } else {
      error.value = result.error
      console.error('❌ Failed to disconnect wallet:', result.error)
      showNotification('error', 'Disconnect Failed', `Failed to disconnect wallet: ${result.error}`)
      isDisconnecting.value = false // Reset flag on failure
    }
  } catch (err) {
    error.value = err.message
    console.error('❌ Unexpected error during disconnect:', err)
    showNotification('error', 'Unexpected Error', err.message)
    isDisconnecting.value = false // Reset flag on error
  } finally {
    isConnecting.value = false
  }
}

// Listen for wallet events
const handleWalletChange = () => {
  // If using wallet-adapter, it handles events internally
  if (USE_WALLET_ADAPTER) {
    console.log('🔄 Using wallet-adapter - events handled internally')
    return
  }

  // Only set up Phantom wallet listeners on desktop devices for legacy service
  if (!currentWalletService.isMobile && window.solana) {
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
  } else if (currentWalletService.isMobile) {
    console.log('📱 Mobile device detected - skipping Phantom wallet listeners')
  } else {
    console.log('⚠️ Phantom wallet not available')
  }
}

// Check wallet availability and setup listeners on mount
// Function to handle mobile wallet callback
const handleMobileWalletCallback = async () => {
  console.log('📱 Checking for mobile wallet callback...')

  try {
    const mobileCallbackResult = await currentWalletService.handleMobileWalletCallback()

    if (mobileCallbackResult.success) {
      console.log('📱 Mobile wallet callback successful:', mobileCallbackResult.publicKey)

      // Show processing notification
      showNotification('info', 'Verifying Wallet', 'Verifying your wallet with our servers...')

      // Update service state temporarily for verification
      currentWalletService.publicKey = mobileCallbackResult.publicKey
      currentWalletService.isConnected = true

      // Verify wallet with backend
      try {
        const verifyResult = await currentWalletService.verifySolanaWallet()
        if (verifyResult.success) {
          console.log('✅ Mobile wallet verified successfully')

          // Use centralized state update after successful verification
          updateWalletState(mobileCallbackResult.publicKey, true)

          // Add session info if available
          if (mobileCallbackResult.session) {
            localStorage.setItem('solana_wallet_session', mobileCallbackResult.session)
          }
          localStorage.setItem('solana_wallet_type', 'Phantom')

          // Show success notification
          showNotification('success', 'Wallet Connected!', verifyResult.message || 'Your Phantom wallet has been connected and verified successfully!')
        } else {
          console.error('❌ Mobile wallet verification failed:', verifyResult.error)

          // Clear state if verification failed
          updateWalletState(null, false)
          showNotification('error', 'Verification Failed', verifyResult.error || 'Failed to verify wallet')
          return false
        }
      } catch (verifyError) {
        console.error('❌ Error verifying mobile wallet:', verifyError)

        // Clear state on error
        updateWalletState(null, false)
        showNotification('error', 'Verification Error', `Error verifying wallet: ${verifyError.message}`)
        return false
      }

      // Clean up URL parameters (moved to service function)
      return true

    } else if (mobileCallbackResult.noCallback) {
      console.log('📱 No mobile wallet callback found - this is normal')
      return false // No callback, continue with normal initialization

    } else if (mobileCallbackResult.needsReconnection) {
      console.log('📱 Mobile wallet callback needs reconnection:', mobileCallbackResult.error)
      showNotification('warning', 'Connection Expired', 'Please try connecting your wallet again.')
      return false

    } else {
      console.log('📱 Mobile wallet callback failed:', mobileCallbackResult.error)
      showNotification('error', 'Connection Failed', mobileCallbackResult.error || 'Failed to connect wallet')
      return false
    }

  } catch (error) {
    console.error('❌ Error in handleMobileWalletCallback:', error)
    showNotification('error', 'Connection Error', `Unexpected error: ${error.message}`)
    return false
  }
}

onMounted(async () => {
  // Skip callback handling if we're on the dedicated callback route
  const isCallbackRoute = window.location.pathname === '/callback';
  if (isCallbackRoute) {
    console.log('📍 On callback route, skipping SolanaWalletButton callback handling');
    return;
  }

  // Initialize wallet adapter if using it
  if (USE_WALLET_ADAPTER) {
    await currentWalletService.initialize()
  }

  // First, check for mobile wallet callback (only if not on callback route)
  const callbackHandled = await handleMobileWalletCallback()
  if (callbackHandled) {
    return // If callback was handled successfully, don't proceed with normal initialization
  }

  // Check wallet status from user profile
  checkWalletStatusFromProfile()

  const isAvailable = await currentWalletService.checkWalletAvailability()
  if (!isAvailable) {
    console.warn('Wallet not available')
    return
  }

  handleWalletChange()

  // Start periodic wallet state synchronization
  startWalletSync()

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
  // Only remove Phantom listeners on desktop devices for legacy service
  if (!USE_WALLET_ADAPTER && !currentWalletService.isMobile && window.solana) {
    window.solana.removeAllListeners('disconnect')
    window.solana.removeAllListeners('accountChanged')
  }

  // Stop periodic wallet state synchronization
  stopWalletSync()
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

  &:hover {
    background-color: #00000080 !important;
    border-color: #14F195 !important;
    transform: translateY(-1px);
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
</style>
