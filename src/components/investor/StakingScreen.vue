<script setup>
import { useTelegram } from '@/services/telegram';
import { useAppStore } from '@/stores/app';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalNew from '../ModalNew.vue';
import StakingPercentModal from '../StakingPercentModal.vue';
import ForkModal from '../ForkModal.vue';
import StakingHistoryModal from '../StakingHistoryModal.vue';
import { host, tonapi } from '../../../axios.config';
import { solanaWalletService } from '@/services/solana-simple';

let controller = null
const app = useAppStore()
const emit = defineEmits(['back'])
const { t } = useI18n()
const { networkFee, userAddress } = useTelegram()
const connectedAddressString = ref(null)

// Константы для Solana
const SBTC_MINT_ADDRESS = 'Bed7NA23HErs4AaQuiVbSAuxigb4aDjMGFXDZhWviCL4'
const SBTC_RECEIVER_ADDRESS = '4nw36sLhKp4FVTr6zDip24H2XsEysrxHu5FaUgikDPjK' // Адрес для стейкинга (используем тот же что для пополнения)

const premiumActive = computed(() => new Date(app.user?.premium_sub_expires) >= new Date())
const stakingDays = ref(app?.staking_config?.[0]?.days || 30)
const stakingTBTC = ref(null)

// Баланс sBTC в подключенном кошельке
const blockchainWalletSbtcBalance = ref(0)
const isLoadingSbtcBalance = ref(false)

// Функция для получения баланса sBTC (аналогично WalletView.vue)
async function fetchBlockchainWalletSbtcBalance(useCache = true) {
  const publicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (!publicKey) {
    blockchainWalletSbtcBalance.value = 0
    return
  }

  if (isLoadingSbtcBalance.value) {
    return
  }

  isLoadingSbtcBalance.value = true
  try {
    console.log('🔄 Fetching blockchain wallet sBTC balance for staking:', publicKey.substring(0, 8) + '...')
    const result = await solanaWalletService.getSPLTokenBalance(publicKey, SBTC_MINT_ADDRESS, 9)

    if (result && result.balance !== null && result.balance !== undefined) {
      blockchainWalletSbtcBalance.value = result.balance
      console.log('✅ sBTC balance for staking:', result.balance)
    } else {
      blockchainWalletSbtcBalance.value = 0
    }
  } catch (error) {
    console.error('❌ Error fetching sBTC balance for staking:', error)
    blockchainWalletSbtcBalance.value = 0
  } finally {
    isLoadingSbtcBalance.value = false
  }
}

// Computed для отображения баланса sBTC
const mySBTC = computed(() => {
  return blockchainWalletSbtcBalance.value || 0
})

const stakingConfig = computed(() => {
  return app?.staking_config || [
    { days: 30, apr: 5 },
    { days: 60, apr: 7 },
    { days: 90, apr: 10 }
  ];
});

const openPercentModal = ref(false)
const openForkModal = ref(false)
const openHistoryModal = ref(false)

const openModal = ref(false)
const modalBody = ref('')
const modalTitle = ref('')
const modalStatus = ref('')

const showModal = (status, title, body) => {
  modalStatus.value = status
  modalTitle.value = title
  modalBody.value = body
  openModal.value = true
}

const getFutureDate = (days) => {
  const now = new Date()
  now.setDate(now.getDate() + days)

  const day = String(now.getDate()).padStart(2, '0')
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const year = now.getFullYear()
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const seconds = String(now.getSeconds()).padStart(2, '0')

  return `${day}.${month}.${year} ${hours}:${minutes}:${seconds}`
}

// Удалена функция getJettonWalletAddress - больше не используется для Solana

const isProcessing = ref(false)

const createStaking = async () => {
  if (!stakingDays.value || !stakingTBTC.value) return

  // Валидация минимальной суммы
  if (stakingTBTC.value < app?.withdraw_config?.min_staking) {
    stakingTBTC.value = app?.withdraw_config?.min_staking
  }

  // Проверка подключения кошелька Solana
  if (!app.solanaWallet.isConnected) {
    showModal('warning', t('notification.st_attention'), t('notification.unconnected'))
    return
  }

  // Проверка баланса sBTC
  if (mySBTC.value < stakingTBTC.value) {
    showModal(
      'error',
      t('notification.st_error'),
      t('notification.no_money_to_stake', { value: stakingTBTC.value }),
    )
    return
  }

  if (isProcessing.value) return
  isProcessing.value = true

  try {
    const amount = parseFloat(stakingTBTC.value)
    const decimals = 9

    // Отправка sBTC токенов на кошелек стейкинга
    console.log('🔄 Creating staking:', { amount, days: stakingDays.value })
    const result = await solanaWalletService.sendSPLTokenTransaction(
      SBTC_MINT_ADDRESS,
      SBTC_RECEIVER_ADDRESS,
      amount,
      decimals,
      'tbtc'
    )

    if (result.success) {
      // Ensure signature is a string
      let signature = result.signature
      if (typeof signature !== 'string') {
        signature = signature.signature || signature.toString()
        console.log('Converted staking signature to string:', signature)
      }

      // Создание стейкинга на бекенде
      const staking_data = {
        token_amount: amount,
        staking_period_days: stakingDays.value,
        transaction_signature: signature, // ОБЯЗАТЕЛЬНО для проверки транзакции на бекенде
        payment_method: 'spl', // ОБЯЗАТЕЛЬНО для идентификации метода оплаты
        mint_address: SBTC_MINT_ADDRESS, // ОБЯЗАТЕЛЬНО для проверки типа токена
        receiver_address: SBTC_RECEIVER_ADDRESS, // ОБЯЗАТЕЛЬНО для проверки адреса получателя
      }

      controller = new AbortController()
      const res = await host.post('create-user-staking/', staking_data, { signal: controller.signal })
      
      if (res.status === 200) {
        // Обновляем баланс после успешного стейкинга
        await fetchBlockchainWalletSbtcBalance(false)
        // Обновляем список стейкингов
        await app.initStaking()
        
        showModal(
          'success',
          t('notification.st_success'),
          t('notification.success_stake', { value: amount }),
        )
        
        // Очищаем поле ввода
        stakingTBTC.value = null
      }
    } else {
      // Обработка ошибки транзакции
      let errorMessage = result.error || t('wallet.topup_error_transaction')
      const tokenName = 'sBTC'

      // Если ошибка о недостаточном балансе, показываем правильное сообщение
      if (errorMessage.toLowerCase().includes('insufficient')) {
        if (!errorMessage.includes(tokenName)) {
          const detailsMatch = errorMessage.match(/(Available:[\s\S]*?Required:[\s\S]*?)$/i)
          const details = detailsMatch ? detailsMatch[1] : errorMessage.replace(/Insufficient[^.]*\.?\s*/i, '')
          errorMessage = `Insufficient ${tokenName} balance${details ? '. ' + details : ''}`
        }
      }

      showModal('error', t('notification.st_error'), errorMessage)
    }
  } catch (err) {
    console.error('Staking creation error:', err)
    const errorMsg =
      err.response?.data?.error || err.message || t('notification.was_error')
    showModal('error', t('notification.st_error'), errorMsg)
  } finally {
    controller = null
    isProcessing.value = false
  }
}

let timeoutId = null
async function updateStaking() {
  try {
    await app.initStaking()
    controller = new AbortController()
    // TON disabled
  } catch (err) {
    console.log(err)
  } finally {
    controller = null
    timeoutId = setTimeout(() => updateStaking(), 3000)
  }
}

// Слушаем изменения подключенного кошелька для обновления баланса
watch(() => app.solanaWallet?.publicKey || app.user?.ton_wallet, async (newPublicKey) => {
  if (newPublicKey) {
    await fetchBlockchainWalletSbtcBalance(true)
  } else {
    blockchainWalletSbtcBalance.value = 0
  }
})

onMounted(async () => {
  updateStaking()
  
  // Загружаем баланс sBTC при монтировании
  const walletPublicKey = app.solanaWallet?.publicKey || app.user?.ton_wallet
  if (walletPublicKey) {
    await fetchBlockchainWalletSbtcBalance(true)
  }
})

onUnmounted(() => {
  if (controller) {
    controller.abort()
  }
  if (timeoutId) {
    clearTimeout(timeoutId)
    timeoutId = null
  }
})
</script>

<template>
  <ModalNew v-if="openModal" :status="modalStatus" :title="modalTitle" :body="modalBody" @close="openModal = false" />
  <StakingPercentModal v-if="openPercentModal" @close="openPercentModal = false" />
  <ForkModal v-if="openForkModal" @close="openForkModal = false" />
  <StakingHistoryModal v-if="openHistoryModal" @close="openHistoryModal = false" />
  <div class="staking">
    <div class="staking-radio-perc">
      <label class="radio" v-for="(day_item, index) in stakingConfig" :key="index">
        <input type="radio" v-model="stakingDays" :value="day_item?.days" />
        <span class="name">{{ t('common.days', { n: day_item?.days }) }}</span>
        <span class="apr">APR {{ day_item?.apr }}%</span>
      </label>
    </div>
    <div class="staking-pannel">
      <div class="staking-pannel-input-labels">
        <label>{{ t('investor.stake_inp_title') }}</label>
        <label>{{ t('investor.stake_inp_avlb') }} <span>{{ mySBTC?.toFixed(2) }} sBTC</span></label>
      </div>
      <div class="input-wrapper">
        <img class="icon" src="@/assets/sBTC.webp" width="24px" />
        <input type="number" inputmode="numeric" :min="app?.withdraw_config?.min_staking" name="text"
          v-model="stakingTBTC" pattern="/d+" autocomplete="off" aria-controls="none" class="input"
          :placeholder="t('common.min') + ' ' + app?.withdraw_config?.min_staking" />
        <button class="max-btn" @click="stakingTBTC = mySBTC?.toFixed(2)">{{ t('common.max') }}</button>
      </div>
      <div class="staking-pannel-input-labels">
        <label>APR:</label>
        <label><span :class="{
          '!text-[#FCD909]': ((app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ||
            (app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) &&
            app?.staking?.filter((item) => item?.status === 'active')?.reduce((sum, item) => sum + item?.token_amount, 0) + stakingTBTC <= 100000
        }">
            {{app?.staking_config?.find((el) => el?.days == stakingDays)?.apr + ((app?.user?.has_silver_sbt &&
              app?.user?.has_silver_sbt_nft ? 2 :
              ((app?.user?.has_gold_sbt && app?.user?.has_gold_sbt_nft) || premiumActive) ? 5 : 0))}}%
            {{(app?.staking?.filter(item =>
              item?.status === "active")?.reduce((sum, item) => sum + item?.token_amount, 0) + stakingTBTC <= 100000) ?
              (app?.user?.has_silver_sbt && app?.user?.has_silver_sbt_nft) ? '(+2% SBT)' : ((app?.user?.has_gold_sbt &&
                app?.user?.has_gold_sbt_nft) || premiumActive) ? `(+5% ${premiumActive ? t('boost.king') : 'SBT'})` : ''
              : ''}}</span></label>
      </div>
      <div class="staking-pannel-input-labels">
        <label>{{ t('investor.stake_inp_unlock') }}</label>
        <label><span>{{ getFutureDate(stakingDays) }}</span></label>
      </div>
      <div class="staking-pannel-input-labels">
        <label>{{ t('investor.stake_inp_perc') }}</label>
        <label><span>{{
          (
            ((stakingTBTC *
              ((app?.staking_config?.find((el) => el?.days == stakingDays)?.apr + (app?.user?.has_silver_sbt &&
                app?.user?.has_silver_sbt_nft && (app?.staking?.filter(item => item?.status === "active")?.reduce((sum,
                  item) => sum + item?.token_amount, 0) + stakingTBTC <= 100000) ? 2 : ((app?.user?.has_gold_sbt &&
                    app?.user?.has_gold_sbt_nft) || premiumActive) && (app?.staking?.filter(item => item?.status ===
                      "active")?.reduce((sum,
                        item) => sum + item?.token_amount, 0) + stakingTBTC <= 100000) ? 5 : 0)) / 100)) / 12) * (stakingDays /
                          30)).toFixed(2) || 0}} sBTC</span></label>
      </div>
      <button class="staking-pannel-btn" :class="{ disabled: stakingTBTC < app?.withdraw_config?.min_staking }"
        @click="createStaking" :disabled="stakingTBTC < app?.withdraw_config?.min_staking">
        {{ t('investor.stake_btn') }}
      </button>
      <div class="staking-pannel-btn-group">
        <button @click="openPercentModal = true">
          {{ t('investor.perc_tab') }} <img src="@/assets/percent.png" width="22px" />
        </button>
        <button class="fire" @click="openForkModal = true">
          <img src="@/assets/fire.png" width="22px" />
        </button>
        <button @click="openHistoryModal = true">
          {{ t('investor.history_tab') }} <img src="@/assets/history.png" width="22px" />
        </button>
      </div>
      <button class="back-btn" @click="emit('back')">
        {{ t('investor.back') }}
      </button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.staking {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;

  &-radio-perc {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    border-radius: 1rem;
    box-sizing: border-box;
    background: #00000050;
    margin-bottom: 1rem;
    box-shadow: 0 0 0px 1px rgba(0, 0, 0, 0.06);
    width: 100%;
    font-family: 'Inter';
    font-weight: 600;
    font-size: 13px;
    letter-spacing: 0px;

    .radio {
      position: relative;
      flex: 1 1 auto;
      text-align: center;

      input {
        display: none;

        &:checked+.name {
          background-color: #8143fc;
          font-weight: 600;
        }
      }

      .name {
        display: flex;
        cursor: pointer;
        align-items: center;
        justify-content: center;
        border-radius: 1rem;
        border: none;
        padding: 0.7rem 0;
        color: #fff;
        transition: all 0.15s ease-in-out;
      }

      .apr {
        position: absolute;
        top: 130%;
        color: #8143fc;
        font-family: 'Inter';
        font-weight: 600;
        font-size: 13px;
        letter-spacing: 0px;
        left: 50%;
        right: 50%;
        width: max-content;
        transform: translate(-50%, -50%);
      }
    }
  }

  &-pannel {
    width: 100%;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.2em;

    &-input-labels {
      display: flex;
      justify-content: space-between;
      color: #ffffff50;
      font-family: 'Inter';
      font-size: 14px;
      font-weight: 600;

      label {
        span {
          color: #fff;
        }
      }
    }

    &-btn {
      background: #8143fc;
      color: #fff;
      font-family: 'Inter';
      font-weight: 600;
      font-size: 20px;
      letter-spacing: 0px;
      padding: 1rem 0;
      border-radius: 10px;
      margin: 10px 0;
      transition: all 0.3s ease;

      &:active {
        opacity: 0.5;
        scale: 0.95;
      }

      &.disabled {
        opacity: 0.5;
      }
    }

    &-btn-group {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 10px;

      button {
        flex-grow: 1;
        width: 100%;
        height: 48px;
        padding: 10px 0;
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 8px;
        border: 1px solid #8143fc;
        border-radius: 10px;
        color: #fff;
        font-family: 'Inter';
        font-weight: 600;
        font-size: clamp(14px, 4dvw, 18px);
        letter-spacing: 0px;
        transition: all 100ms ease;

        &.fire {
          min-width: 58px;
          flex: 1;
          background: #8143fc;
        }

        &:active {
          opacity: 0.5;
          scale: 0.95;
        }
      }
    }

    .back-btn {
      margin-top: 8px;
      width: 100%;
      height: 48px;
      padding: 10px 0;
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 8px;
      border: 1px solid #8143fc;
      border-radius: 10px;
      color: #fff;
      font-family: 'Inter';
      font-weight: 600;
      font-size: clamp(14px, 4dvw, 18px);
      letter-spacing: 0px;
      transition: all 100ms ease;

      &:active {
        opacity: 0.5;
        scale: 0.95;
      }
    }

    .input-wrapper {
      height: 45px;
      border-radius: 20px;
      border: 1px solid #fff;
      padding: 5px;
      box-sizing: content-box;
      display: flex;
      align-items: center;
      gap: 3px;
      margin: 5px 0;
    }

    .icon {
      width: 30px;
      margin-left: 8px;
      transition: all 0.3s;
    }

    .input {
      height: 100%;
      width: 100%;
      border: none;
      outline: none;
      padding-left: 15px;
      background-color: transparent;
      color: white;
      font-size: 1em;
    }

    .max-btn {
      height: 100%;
      min-width: 95px;
      border: none;
      border-radius: 1rem;
      border: 3px solid #8143fc;
      color: #fff;
      cursor: pointer;
      font-weight: 500;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      transition: all 0.3s;
    }

    .input-wrapper:active .icon {
      transform: scale(1.3);
    }

    .max-btn:active {
      transform: scale(0.9);
    }
  }
}
</style>
