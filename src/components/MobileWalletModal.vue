<template>
  <div v-if="isOpen" class="modal-mask" @click="closeModal">
    <div class="modal-wrapper">
      <div class="modal-container">
        <div class="grouping">
          <div class="col-grouping">
            <div class="modal-header">
              <slot name="header">Choose Wallet</slot>
            </div>
            <div class="modal-body">
              Select a wallet to connect to this app:
            </div>
          </div>

          <button class="close" @click="closeModal">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M18 6L6 18M6 6L18 18" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </button>
        </div>

        <div class="wallet-list">
          <div
            v-for="wallet in wallets"
            :key="wallet.name"
            class="wallet-item"
            @click="selectWallet(wallet)"
          >
            <div class="wallet-icon">
              <img
                :src="wallet.icon"
                :alt="wallet.name"
                @error="handleImageError($event, wallet)"
              />
            </div>
            <div class="wallet-info">
              <h4>{{ wallet.name }}</h4>
              <p>Connect with {{ wallet.name }}</p>
            </div>
            <div class="wallet-arrow">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M9 18L15 12L9 6" stroke="#14F195" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <p class="footer-text">
            Don't have a wallet? Download one from the app store.
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { solanaWalletService } from '@/services/solana-simple'

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'wallet-selected'])

const wallets = computed(() => solanaWalletService.getMobileWallets())

const closeModal = () => {
  emit('close')
}

const selectWallet = async (wallet) => {
  try {
    console.log('Selected wallet:', wallet.name)
    console.log('📱 Wallet details:', {
      name: wallet.name,
      deepLink: wallet.deepLink,
      appStore: wallet.appStore,
      playStore: wallet.playStore
    })

    // Connect to the selected wallet
    console.log('🚀 CALLING connectMobileWallet for:', wallet.name)
    const result = await solanaWalletService.connectMobileWallet(wallet.name)
    console.log('📱 Connect result:', result)

    if (result.success) {
      console.log('📱 Mobile wallet connection initiated, showing instructions...')

      // Show instructions to user
      emit('wallet-selected', result)

      // Don't close modal immediately - let user see the instructions
      // The modal will be closed when the wallet is actually connected

      // Set up a periodic check for wallet connection
      const checkConnection = setInterval(async () => {
        console.log('📱 Checking for mobile wallet callback...')
        const callbackResult = await solanaWalletService.handleMobileWalletCallback()
        if (callbackResult.success) {
          console.log('📱 Mobile wallet connected successfully!')
          clearInterval(checkConnection)

          // Update the result with the actual connection data
          const finalResult = {
            ...result,
            publicKey: callbackResult.publicKey,
            wallet: callbackResult.wallet,
            message: callbackResult.message
          }

          console.log('📱 Final result with publicKey:', finalResult)
          emit('wallet-selected', finalResult)
          closeModal()
        }
      }, 2000) // Check every 2 seconds

      // Clear interval after 60 seconds to avoid infinite checking
      setTimeout(() => {
        clearInterval(checkConnection)
        console.log('📱 Stopped checking for mobile wallet connection')
      }, 60000)

    } else {
      console.error('Failed to connect to wallet:', result.error)
      emit('wallet-selected', result)
    }
  } catch (error) {
    console.error('Error selecting wallet:', error)
    emit('wallet-selected', { success: false, error: error.message })
  }
}

const handleImageError = (event, wallet) => {
  console.warn(`Failed to load icon for ${wallet.name}`)
  // Set a fallback icon
  event.target.src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzYiIGhlaWdodD0iMzYiIHZpZXdCb3g9IjAgMCAzNiAzNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjM2IiBoZWlnaHQ9IjM2IiByeD0iOCIgZmlsbD0iIzE0RjE5NSIvPgo8dGV4dCB4PSIxOCIgeT0iMjIiIGZvbnQtZmFtaWx5PSJBcmlhbCIgZm9udC1zaXplPSIxMiIgZmlsbD0id2hpdGUiIHRleHQtYW5jaG9yPSJtaWRkbGUiPldhbGxldDwvdGV4dD4KPC9zdmc+Cg=='
}
</script>

<style lang="scss" scoped>
.modal-mask {
  position: fixed;
  z-index: 9998;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: table;
  background-color: #00000050;
  transition: opacity 0.3s ease;
}

.modal-enter {
  opacity: 0;
}

.modal-leave-active {
  opacity: 0;
}

.modal-enter .modal-container,
.modal-leave-active .modal-container {
  -webkit-transform: scale(1.1);
  transform: scale(1.1);
}

.modal-wrapper {
  display: table-cell;
  vertical-align: middle;
}

.modal-container {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  margin: 0px auto;
  width: 90%;
  padding: 15px 0 10px;
  background: #10151b;
  transition: all 0.3s ease;
  box-shadow: inset 0 0 0 1px #ffffff70;
  font-family: Helvetica, Arial, sans-serif;
  border-radius: 1rem;

  .close {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
    background: none;
    border: none;
    cursor: pointer;
    padding: 4px;
    border-radius: 4px;
    transition: background-color 0.3s ease;

    &:hover {
      background-color: rgba(255, 255, 255, 0.1);
    }
  }

  .grouping {
    width: 90%;
    display: flex;
    align-items: start;
    gap: 0.5rem;
    margin-bottom: 1rem;

    .col-grouping {
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: start;
      margin-left: 5px;
    }
  }
}

.modal-header {
  color: #fff;
  font-weight: 600;
  font-size: 18px;
  line-height: 1.3;
  font-family: 'Inter' !important;
  margin-bottom: 0.5rem;
}

.modal-body {
  white-space: pre-wrap;
  text-align: left;
  font-family: 'Inter' !important;
  font-weight: 400;
  font-size: 11px;
  color: #8b898b;
  margin: 0;
}

.wallet-list {
  width: 90%;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.wallet-item {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(20, 241, 149, 0.2);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.3s ease;
  animation: slideInUp 0.3s ease forwards;
  opacity: 0;
  transform: translateY(20px);

  &:nth-child(1) { animation-delay: 0.1s; }
  &:nth-child(2) { animation-delay: 0.2s; }
  &:nth-child(3) { animation-delay: 0.3s; }

  &:hover {
    background: rgba(20, 241, 149, 0.1);
    border-color: #14F195;
    transform: translateY(-1px);
  }

  &:active {
    transform: translateY(0);
  }

  .wallet-icon {
    width: 36px;
    height: 36px;
    margin-right: 12px;
    border-radius: 6px;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;

    img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
  }

  .wallet-info {
    flex: 1;

    h4 {
      color: #fff;
      font-size: 14px;
      font-weight: 600;
      margin: 0 0 2px 0;
      font-family: 'Inter' !important;
    }

    p {
      color: #8b898b;
      font-size: 11px;
      margin: 0;
      font-family: 'Inter' !important;
    }
  }

  .wallet-arrow {
    color: #14F195;
    margin-left: 8px;
  }
}

.modal-footer {
  width: 90%;
  text-align: center;

  .footer-text {
    color: #8b898b;
    font-size: 10px;
    margin: 0;
    font-family: 'Inter' !important;
  }
}

// Responsive adjustments
@media (max-width: 480px) {
  .modal-container {
    width: 95%;
    padding: 12px 0 8px;
  }

  .grouping {
    margin-bottom: 0.75rem;
  }

  .wallet-list {
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }

  .wallet-item {
    padding: 10px 12px;

    .wallet-icon {
      width: 32px;
      height: 32px;
      margin-right: 10px;
    }

    .wallet-info h4 {
      font-size: 13px;
    }

    .wallet-info p {
      font-size: 10px;
    }
  }
}

@keyframes slideInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
