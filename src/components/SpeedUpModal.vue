<script setup>
import { computed, defineAsyncComponent, nextTick, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { host } from '../../axios.config'
import { useTelegram } from '@/services/telegram'
import { useAppStore } from '@/stores/app'
import { usePhantomWallet } from '@/composables/usePhantomWallet'
import { useWalletConnect } from '@/composables/useWalletConnect'

const Exit = defineAsyncComponent(() => import('@/assets/upg-modal-close.svg'))
const ModalNew = defineAsyncComponent(() => import('@/components/ModalNew.vue'))
const { t } = useI18n()
const app = useAppStore()
const { tg } = useTelegram()

// Use Phantom wallet composable
const {
  disconnect: phantomDisconnect,
  connected: phantomConnected,
  publicKey: phantomPublicKey
} = usePhantomWallet()

// Use WalletConnect composable
const {
  disconnectWallet: wcDisconnectWallet
} = useWalletConnect()

// TON disabled
const emit = defineEmits(['close'])

const props = defineProps({
  address: {
    type: String
  },
  wallet: {
    type: Boolean
  },
  tbtcPrice: {
    type: Number,
    default: 0
  }
})

const selectedNft = computed(() => {
  return props.address ? app.timed_nfts?.find(el => el.nft_address == props.address) : null
})

const showConfirmation = ref(false)

// Modal state
const openModal = ref(false)
const modalStatus = ref('')
const modalTitle = ref('')
const modalBody = ref('')

const showModal = (status, title, body) => {
  modalStatus.value = status
  modalTitle.value = title
  modalBody.value = body
  openModal.value = true
}

let timeRemainingInterval = null
const getTimeRemaining = (futureISO) => {
  if (!futureISO) {
    return '00:00:00'
  }

  const timeRemaining = ref('00:00:00')
  const timeRemainingMs = ref(null)
  const updateTime = () => {
    const now = new Date()
    const future = new Date(futureISO)
    const diffMs = future - now
    timeRemainingMs.value = diffMs

    if (diffMs <= 0) {
      return '00:00:00'
    }

    const hours = Math.floor(diffMs / (1000 * 60 * 60))
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))
    const seconds = Math.floor((diffMs % (1000 * 60)) / 1000)

    const formattedHours = String(hours).padStart(2, '0')
    const formattedMinutes = String(minutes).padStart(2, '0')
    const formattedSeconds = String(seconds).padStart(2, '0')

    timeRemaining.value = `${formattedHours}:${formattedMinutes}:${formattedSeconds}`
  }

  // Оновлюємо одразу
  updateTime()

  // Запускаємо таймер для оновлення кожну секунду
  timeRemainingInterval = setInterval(updateTime, 1000)

  return { time: timeRemaining.value, remain: timeRemainingMs.value }
}


const btnAction = async () => {
  if (props.wallet) {
    try {
      // Get walletType from store to determine connection method
      // Получаем walletType из store для определения метода подключения
      const walletType = app.solanaWallet?.walletType || localStorage.getItem('solana_wallet_type')
      const isWalletConnect = walletType === 'WalletConnect' || walletType === 'walletconnect'
      const isPhantom = walletType === 'phantom' || walletType === 'Phantom'

      // If connected via WalletConnect, use WalletConnect disconnect
      // Если подключен через WalletConnect, используем отключение WalletConnect
      if (isWalletConnect) {
        console.log('🔌 Disconnecting WalletConnect wallet via change wallet button...')
        await wcDisconnectWallet()

        // Wait for Vue to process all reactive updates using nextTick
        // Ждем, пока Vue обработает все реактивные обновления, используя nextTick
        await nextTick()
        await nextTick() // Double nextTick to ensure all watchers have run
        await new Promise(resolve => setTimeout(resolve, 100)) // Small delay for safety

        // Show success notification
        showModal('success', t('wallet.notifications.disconnectSuccessTitle'), t('wallet.notifications.disconnectSuccessBody'))

        // Refresh user data to update wallet_info
        await app.initUser()

        emitClose()
        return
      }

      // If connected via Phantom, use Phantom disconnect (existing logic)
      // Если подключен через Phantom, используем отключение Phantom (существующая логика)
      if (isPhantom) {
        // Use Phantom wallet composable disconnect (same as SolanaWalletButton)
        await phantomDisconnect()

        // Force clear reactive values immediately (in case disconnect didn't clear them)
        // Принудительно очищаем реактивные значения сразу (на случай, если disconnect их не очистил)
        if (phantomConnected) {
          phantomConnected.value = false
        }
        if (phantomPublicKey) {
          phantomPublicKey.value = null
        }

        // Update app store - clear all wallet data including walletType
        // Обновляем store - очищаем все данные кошелька, включая walletType
        app.setSolanaWallet({
          publicKey: null,
          isConnected: false,
          walletType: null
        })

        // Also use clearSolanaWallet to ensure complete cleanup
        // Также используем clearSolanaWallet для полной очистки
        app.clearSolanaWallet()

        // Also clear localStorage to ensure complete cleanup
        // Также очищаем localStorage для полной очистки
        localStorage.removeItem('solana_wallet_connected')
        localStorage.removeItem('solana_wallet_public_key')
        localStorage.removeItem('solana_wallet_type')

        // Set a flag to prevent wallet sync from restoring state immediately after disconnect
        // Устанавливаем флаг, чтобы предотвратить восстановление состояния кошелька сразу после отключения
        localStorage.setItem('wallet_disconnect_in_progress', '1')

        // Wait for Vue to process all reactive updates using nextTick
        // Ждем, пока Vue обработает все реактивные обновления, используя nextTick
        await nextTick()
        await nextTick() // Double nextTick to ensure all watchers have run
        await new Promise(resolve => setTimeout(resolve, 100)) // Small delay for safety

        // Show success notification
        showModal('success', t('wallet.notifications.disconnectSuccessTitle'), t('wallet.notifications.disconnectSuccessBody'))

        // Clear the flag after a delay to allow backend to sync
        setTimeout(() => {
          localStorage.removeItem('wallet_disconnect_in_progress')
        }, 10000) // 10 seconds delay

        // Refresh user data to update wallet_info
        await app.initUser()

        emitClose()
        return
      }

      // Fallback: if walletType is unknown, try Phantom disconnect
      // Откат: если walletType неизвестен, пробуем отключение Phantom
      console.warn('⚠️ Unknown walletType, trying Phantom disconnect as fallback')
      await phantomDisconnect()

      // Clear state
      app.clearSolanaWallet()
      localStorage.removeItem('solana_wallet_connected')
      localStorage.removeItem('solana_wallet_public_key')
      localStorage.removeItem('solana_wallet_type')

      await nextTick()
      await nextTick()

      showModal('success', t('wallet.notifications.disconnectSuccessTitle'), t('wallet.notifications.disconnectSuccessBody'))
      await app.initUser()
      emitClose()
    } catch (err) {
      console.error('❌ Unexpected error during wallet disconnect:', err)
      showModal('error', t('wallet.notifications.disconnectErrorTitle'), err?.message || t('wallet.notifications.disconnectErrorBody'))
      emitClose()
    }
  } else {
    // For non-wallet cases, just close modal
    emitClose()
  }
}

const speedUp = async () => {
  console.log('🚀 SpeedUp clicked!', {
    wallet: props.wallet,
    tbtcPrice: props.tbtcPrice,
    address: props.address
  })

  // Always show confirmation for wallet speed up
  if (props.wallet) {
    console.log('📱 Getting wallet price and showing confirmation')
    await getWalletPrice()
    showConfirmation.value = true
  } else {
    // For NFT speed up, check if we have price
    if (props.tbtcPrice > 0) {
      console.log('🎯 Showing NFT confirmation with price:', props.tbtcPrice)
      showConfirmation.value = true
    } else {
      console.log('⚡ Proceeding directly without confirmation')
      confirmSpeedUp()
    }
  }
}

const walletPrice = ref(0)

const getWalletPrice = async () => {
  try {
    console.log('🔄 Getting wallet price from server...')
    const res = await host.get('user-wallet-info-price/')
    console.log('📡 Price response:', res.data)
    if (res.status === 200) {
      walletPrice.value = res.data?.tbtc_price || 0
      console.log('✅ Wallet price loaded:', walletPrice.value, 'tBTC')
    }
  } catch (error) {
    console.log('❌ Error getting wallet price:', error)
    walletPrice.value = 0
  }
}

const confirmSpeedUp = async () => {
  if (props.wallet) {
    try {
      const res = await host.post('user-wallet-info-stars/')
      if (res.status == 200) {
        showModal('success', t('notification.st_success'), t('notification.wallet_speedup_success'))
        app.initUser()
        emitClose()
      }
    } catch (error) {
      console.log(error)
      const errorMsg = error.response?.data?.error || t('notification.insufficient_funds')
      showModal('error', t('notification.st_error'), errorMsg)
    }
  } else {
    if (props.address) {
      try {
        const res = await host.post('timed-nft-stars/', { timed_nft_id: selectedNft.value?.id})
        if (res.status == 200) {
          showModal('success', t('notification.st_success'), t('notification.nft_speedup_success'))
          app.initUser()
          emitClose()
        }
      } catch (error) {
        console.log(error)
        const errorMsg = error.response?.data?.error || t('notification.insufficient_funds')
        showModal('error', t('notification.st_error'), errorMsg)
      }
    }
  }
}

const cancelConfirmation = () => {
  showConfirmation.value = false
}

const emitClose = () => {
  emit('close')
}

onUnmounted(() => {
  if (timeRemainingInterval) {
    clearInterval(timeRemainingInterval)
  }
})
</script>

<template>
  <ModalNew v-if="openModal" :status="modalStatus" :title="modalTitle" :body="modalBody" @close="openModal = false" />
  <div class="modal-mask" name="modal">
    <div class="modal-wrapper">
      <div class="modal-container">
        <button class="close" @click="emitClose">
          <Exit style="color: #fff" />
        </button>
        <div class="grouping">
          <div class="modal-header">
            <slot name="header">{{ props.wallet ? t('modals.speedup.title') : t('modals.info_modal.title') }}</slot>
          </div>
          <div class="modal-body"
            v-html="props.wallet ? t('modals.speedup.description_1') : t('modals.speedup.description_2')"></div>
          <div class="time-remaining" v-if="props.wallet">
            {{ getTimeRemaining(app.wallet_info.block_until).time }}
          </div>
          <div class="time-remaining" v-else>
            {{ getTimeRemaining(selectedNft?.block_until).time }}
          </div>
          <div class="price" v-if="props.tbtcPrice > 0">
            <div class="tbtc-price">
              <span>{{ t('modals.speedup.cost') }}</span>
              <span class="font-semibold flex gap-1">{{ props.tbtcPrice.toFixed(2) }}<img class="ml-1" src="@/assets/sBTC.webp" width="16px" height="16px" /></span>
            </div>
          </div>
          <div class="buttons-group" v-if="!showConfirmation">
            <button class="change" @click="btnAction">{{ props.wallet ? t('modals.speedup.change') : t('common.confirm')
              }}</button>
            <button class="tbtc" @click="speedUp">
              {{ t('common.speedup') }}
              <img src="@/assets/sBTC.webp" width="18px" height="18px" alt="tBTC" />
            </button>
          </div>
          <div class="confirmation-section" v-if="showConfirmation">
            <div class="confirmation-text">
              {{ props.wallet ?
                  t('modals.speedup.confirmation_text', { amount: walletPrice.toFixed(2) }) :
                  t('modals.speedup.confirmation_text', { amount: props.tbtcPrice.toFixed(2) })
              }}
            </div>
            <div class="buttons-group">
              <button class="change" @click="cancelConfirmation">{{ t('common.cancel') }}</button>
              <button class="tbtc" @click="confirmSpeedUp">
                {{ t('common.confirm') }}
                <img src="@/assets/sBTC.webp" width="18px" height="18px" alt="tBTC" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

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
  }

  .grouping {
    width: 90%;
    display: flex;
    flex-direction: column;
    align-items: start;
    gap: 0.5rem;

    .price {
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: 0.5rem;

      .kw-price,
      .tbtc-price {
        width: 100%;
        display: flex;
        justify-content: space-between;
        align-items: center;
        color: #fff;
        font-family: 'Inter' !important;
        font-size: 11px;
      }
    }

    .confirmation-section {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 1rem;

      .confirmation-text {
        color: #fff;
        font-family: 'Inter' !important;
        font-size: 14px;
        text-align: center;
        padding: 10px;
        background: rgba(255, 255, 255, 0.1);
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.2);
      }
    }

    .buttons-group {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 1rem;
      margin-bottom: 5px;

      .change {
        width: 50%;
        padding: 0.3rem 0.5rem;
        color: #000;
        border-radius: 5rem;
        background: radial-gradient(ellipse 80% 20% at top, #ffffff50, transparent),
          linear-gradient(to bottom, #e2f974, #009600);
        box-shadow:
          inset 0 0 0 2px #10151b,
          0 0 0 1px #8be113;

        &:active {
          background: radial-gradient(ellipse 80% 20% at top, #ffffff50, transparent),
            linear-gradient(to bottom, #e2f97490, #00960090);
        }
      }

      .tbtc {
        width: 50%;
        padding: 0.3rem 0.5rem;
        border-radius: 5rem;
        display: flex;
        gap: 5px;
        justify-content: center;
        align-items: center;
        color: #fff;
        background: radial-gradient(ellipse 80% 20% at bottom, #ffffff50, transparent),
          linear-gradient(to left, #e757ec, #9851ec, #5e7cea);
        box-shadow:
          inset 0 0 0 2px #10151b,
          0 0 0 1px #9851ec;

        &:active {
          background: radial-gradient(ellipse 80% 20% at bottom, #ffffff50, transparent),
            linear-gradient(to left, #e757ec90, #9851ec90, #5e7cea90);
        }
      }
    }
  }
}

.modal-header {
  width: 100%;
  text-align: center;
  color: #fff;
  font-weight: 600;
  font-size: 18px;
  line-height: 1.3;
  font-family: 'Inter' !important;
}

.modal-body {
  white-space: pre-wrap;
  text-align: center;
  font-family: 'Inter' !important;
  font-weight: 500;
  font-size: 13.5px;
  color: #8b898b;
  width: 100%;
}

.time-remaining {
  color: #fff;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 24px;
  width: 100%;
  margin: 0 0 10px;
}

.modal-default-button {
  float: right;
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
</style>
