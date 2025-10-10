<template>
  <div
    class="solana-wallet-btn phantom-connect-btn"
    data-phantom-connect="true"
    @click="handleWalletConnect"
  >
    <span class="wallet-label">Connect wallet</span>
    <div v-if="isConnecting" class="loading-spinner"></div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { solanaWalletService } from '@/services/solana'
import { useAppStore } from '@/stores/app'

const app = useAppStore()

const isConnecting = ref(false)
const isConnected = ref(false)
const error = ref('')

// Handle wallet connection
const handleWalletConnect = async () => {
  if (isConnecting.value) return

  isConnecting.value = true
  error.value = ''

  try {
    const result = await solanaWalletService.connectAndAddWallet()

    if (result.success) {
      isConnected.value = true

      // Update app store with wallet info
      app.setSolanaWallet({
        publicKey: result.publicKey,
        isConnected: true
      })

      // Show success message
      console.log('Solana wallet connected successfully:', result.publicKey)

      // Show success message to user
      if (result.message) {
        alert(`✅ ${result.message}`)
      } else {
        alert('✅ Solana wallet connected successfully!')
      }
    } else {
      error.value = result.error
      console.error('Failed to connect wallet:', result.error)

      // Show user-friendly message for different types of errors
      if (result.error.includes('User must be logged in') ||
          result.error.includes('Authentication required')) {
        alert('⚠️ You must be logged in to add Solana wallet.\n\nPlease log in first, then try connecting your Solana wallet.')
      } else if (result.error.includes('Invalid signature')) {
        alert('❌ Invalid signature provided. Please try connecting again.\n\nMake sure you sign the message when prompted.')
      } else if (result.error.includes('Invalid wallet data')) {
        alert('❌ Invalid wallet data. Please make sure your wallet is properly connected.')
      } else if (result.error.includes('Phantom wallet not found')) {
        alert('❌ Phantom wallet not found. Please install Phantom wallet extension.')
      } else if (result.error.includes('Wallet not connected')) {
        alert('❌ Wallet connection failed. Please try again.')
      } else {
        alert(`❌ Failed to connect Solana wallet: ${result.error}`)
      }
    }
  } catch (err) {
    error.value = err.message
    console.error('Unexpected error:', err)
    alert(`❌ Unexpected error: ${err.message}`)
  } finally {
    isConnecting.value = false
  }
}

// Listen for wallet events
const handleWalletChange = () => {
  if (window.solana) {
    window.solana.on('disconnect', () => {
      isConnected.value = false
      app.setSolanaWallet({
        publicKey: null,
        isConnected: false
      })
    })
  }
}

// Check wallet availability and setup listeners on mount
onMounted(async () => {
  const isAvailable = await solanaWalletService.checkWalletAvailability()
  if (!isAvailable) {
    console.warn('Phantom wallet not available')
  }

  handleWalletChange()
})

onUnmounted(() => {
  if (window.solana) {
    window.solana.removeAllListeners('disconnect')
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
  min-width: 140px;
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
}

@keyframes spin {
  0% { transform: translateY(-50%) rotate(0deg); }
  100% { transform: translateY(-50%) rotate(360deg); }
}

// Responsive adjustments
@media (max-width: 768px) {
  .solana-wallet-btn,
  .phantom-connect-btn {
    min-width: 120px;

    .wallet-content {
      padding: 0 0.75rem;
    }

    .wallet-label {
      font-size: 11px !important;
    }
  }
}
</style>
