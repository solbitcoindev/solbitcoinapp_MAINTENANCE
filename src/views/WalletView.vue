<script setup>
import { useAppStore } from '@/stores/app'
// TON SDK удалён
import { onMounted, onUnmounted, ref, watch, nextTick, computed } from 'vue'
import { host } from '../../axios.config'
// import { Address, beginCell, toNano } from '@ton/core'
// Telegram and TON SDK removed
import ModalNew from '@/components/ModalNew.vue'
import WithdrawModal from '@/components/WithdrawModal.vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'

const app = useAppStore()
const connectedAddressString = ref(null)
const { t } = useI18n()
const networkFee = null
const userAddress = null

const router = useRouter()
let controller = null

const isChecked = ref('kw')
const topUpAmount = ref(null)

// Расчет количества SOL для покупки (будет получаться из админки)
const calculatedSolAmount = ref(0.0031) // Временное значение, будет заменено на расчет из админки

// Computed для отображения количества SOL в кнопке
const buySolText = computed(() => {
  // TODO: Здесь будет расчет на основе topUpAmount и курса из админки
  // Пока возвращаем статическое значение
  return `Buy ${calculatedSolAmount.value} SOL`
})

const modalStatus = ref('')
const modalTitle = ref('')
const modalBody = ref('')
const openModal = ref(false)

const showModal = (status, title, body) => {
  modalStatus.value = status
  modalTitle.value = title
  modalBody.value = body
  openModal.value = true
}

const openWithdraw = ref(false)

async function getJettonWalletAddress(contract) { return null }

async function topup(currency) {
  showModal('warning', t('notification.st_attention'), 'Функционал TON отключен')
  return
}

async function withdrawTBTC() {
  await app.initUser()
  showModal('warning', t('notification.st_attention'), 'Функционал TON отключен')
  return
  if (app.user.tbtc_wallet < app.withdraw_config?.min_tbtc) {
    showModal(
      'error',
      t('notification.st_error'),
      t('notification.min_withdraw_err', { value: app.withdraw_config?.min_tbtc }),
    )
    return
  }

  openWithdraw.value = true
}

const getWithdrawResponse = (val) => {
  openWithdraw.value = false
  modalStatus.value = val.status
  modalTitle.value = val.title
  modalBody.value = val.body
  openModal.value = true
}

const isPaused = ref(false)
const isProcessing = ref(false)
const wasStopped = ref(false)

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let timeoutId = null
async function startInfoUpdate() {
  if (isPaused.value) {
    wasStopped.value = true
    return
  }
  app.setPauseUpdate(true)
  try {
    await app.initUser()
  } catch (err) {
    console.log(err)
  } finally {
    controller = null
    timeoutId = setTimeout(() => startInfoUpdate(), 5000)
  }
}

function stopInfoUpdate() {
  app.setPauseUpdate(false)
}

watch(
  isPaused,
  () => {
    if (isPaused.value == false && wasStopped.value == true) {
      wasStopped.value = false
      startInfoUpdate()
    }
  },
  { immediate: true },
)

const screenBoxRef = ref()
const handleTopUpFocus = async () => {
  const el = screenBoxRef.value
  el.scrollTo({
    top: 550,
    behavior: 'smooth',
  })
}

onMounted(() => {
  startInfoUpdate()
})

onUnmounted(() => {
  if (controller) {
    controller.abort()
  }
  stopInfoUpdate()
  if (timeoutId) {
    clearTimeout(timeoutId)
    timeoutId = null
  }
})
</script>

<template>
  <ModalNew v-if="openModal" :status="modalStatus" :title="modalTitle" :body="modalBody" @close="openModal = false" />
  <WithdrawModal v-if="openWithdraw" @close="getWithdrawResponse" />

  <div class="screen-box" ref="screenBoxRef">
    <h1 class="title">{{ t('wallet.title') }}</h1>
    <div class="balance">
      <div class="ton">
        <div class="left-side">
          <img src="@/assets/SOL.png" width="35px" height="35px" />
          <div class="grouping">
            <h2 class="label">SOL</h2>
            <span class="price">{{ app?.solBalance / 10 ** 9 }} SOL</span>
          </div>
        </div>
        <span class="current-val">{{ +(+(app?.solBalance / 10 ** 9) * +(app.prices?.['SOL'] || 0)).toFixed(2) }}
          $</span>
      </div>
      <div class="tbit">
        <div class="left-side">
          <img src="@/assets/sBTC.webp" width="35px" height="35px" />
          <div class="grouping">
            <h2 class="label">SolBitcoin</h2>
            <span class="price">{{
              app.jettons?.find((el) => el?.jetton?.symbol == 'fBTC')
                ? app.jettons.find((el) => el.jetton.symbol == 'fBTC')?.balance /
                10 ** app.jettons.find((el) => el.jetton.symbol == 'fBTC')?.jetton.decimals
                : '0'
            }}
              sBTC</span>
          </div>
        </div>
        <span class="current-val">{{
          +(
            +(app.jettons?.find((el) => el?.jetton?.symbol == 'fBTC')
              ? app.jettons.find((el) => el.jetton.symbol == 'fBTC')?.balance /
              10 ** app.jettons.find((el) => el.jetton.symbol == 'fBTC')?.jetton.decimals
              : '0') * (app.prices?.['FBTC'] || +app.stonfi_fbtc || 0)
          ).toFixed(2)
        }}
          $</span>
      </div>
      <div class="energy">
        <div class="left-side">
          <img src="@/assets/kW_token.png" width="35px" height="35px" />
          <div class="grouping">
            <h2 class="label">{{ t('wallet.energy') }}</h2>
            <span class="price">{{
              app.jettons?.find((el) => el?.jetton?.symbol == 'kW')
                ? +(
                  +app.jettons?.find((el) => el?.jetton?.symbol == 'kW')?.balance /
                  10 ** app?.jettons?.find((el) => el?.jetton?.symbol == 'kW')?.jetton?.decimals
                ).toFixed(4)
                : '0'
            }}
              kW</span>
          </div>
        </div>
        <span class="current-val">{{
          +(
            +(app.jettons?.find((el) => el?.jetton?.symbol == 'kW')
              ? app.jettons?.find((el) => el?.jetton?.symbol == 'kW')?.balance /
              10 ** app.jettons?.find((el) => el?.jetton?.symbol == 'kW')?.jetton?.decimals
              : '0') * (app.prices?.['KW'] || +app.stonfi_kw || 0)
          ).toFixed(2)
        }}
          $</span>
      </div>
    </div>
    <div class="top-up">
      <h3>{{ t('wallet.topup_title') }}</h3>
      <div class="switch">
        <input v-model="isChecked" label="kW" type="radio" id="kw" name="currency" value="kw" checked />
        <input v-model="isChecked" label="sBTC" type="radio" id="tbtc" name="currency" value="tbtc" />
      </div>
      <div class="topup-form">
        <input v-model="topUpAmount" type="text" inputmode="decimal" :placeholder="t('wallet.topup_placeholder')"
          id="topup-amount" @focus="handleTopUpFocus" />
      </div>
      <div class="topup-buttons">
        <button class="topup-btn" @click="topup(isChecked)">{{ t('wallet.topup_btn') }}</button>
        <button class="buy-btn" @click="topup(isChecked)">{{ buySolText }}</button>
      </div>
    </div>
    <div class="user-wallet">
      <h3>{{ t('wallet.user_title') }}</h3>
      <div class="grouping">
        <div class="tbit">
          <div class="left-side">
            <img src="@/assets/sBTC.webp" width="40px" height="40px" />
            <h2 class="amount">{{ +(+app.user.tbtc_wallet).toFixed(2) || 0 }} sBTC</h2>
          </div>
          <button @click="() => {
            // modalStatus = 'warning'
            // modalTitle = t('notification.st_attention')
            // modalBody = t('notification.spend_fbtc_discl')
            // openModal = true
            router.push('/wheel')
          }
          ">{{ t('wallet.spend_btn') }}</button>
          <!-- @click="withdrawTBTC" -->
          <!-- router.push('/wheel')-->
        </div>
        <div class="energy">
          <div class="left-side">
            <img src="@/assets/kW_token.png" width="40px" height="40px" />
            <h2 class="amount">{{ +(+app.user.kw_wallet).toFixed(2) || 0 }} kW</h2>
          </div>
          <button @click="() => {
            // modalStatus = 'warning'
            // modalTitle = t('notification.st_attention')
            // modalBody = t('notification.spend_kw_discl')
            // openModal = true
            router.push('/wheel')
          }
          ">{{ t('wallet.spend_btn') }}</button>
          <!--  router.push('/wheel') -->
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.screen-box {
  position: absolute;
  top: 0;
  width: 100%;
  height: 100vh;
  background: radial-gradient(ellipse 80% 40% at top right, #31ff8050, transparent) #000;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-bottom: 160px;
  overflow-y: scroll;
  -ms-overflow-style: none;
  /* Internet Explorer 10+ */
  scrollbar-width: none;
  /* Firefox */

  &::-webkit-scrollbar {
    display: none;
    /* Safari and Chrome */
  }

  h1 {
    color: #fff;
    font-family: 'Inter' !important;
    font-size: 6vw;
    font-weight: 700;
    margin: 1rem 0 0.7rem 0;
  }
}

.balance {
  width: 90%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  background: #15140850;
  border: 1px solid #ffffff25;
  border-radius: 1rem;
  padding: 0.5rem 1rem;
  margin-bottom: 0.5rem;
  gap: 0.2rem;

  .ton,
  .tbit,
  .energy {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .left-side {
    display: flex;
    align-items: center;
    gap: 1rem;

    .grouping {
      display: flex;
      flex-direction: column;
      font-family: 'Inter' !important;

      .label {
        color: #fff;
        font-size: 5vw;
        font-weight: 600;
      }

      .price {
        color: #ffffff60;
        font-size: 3.5vw;
        font-weight: 400;
      }
    }
  }

  .current-val {
    color: #fff;
    font-family: 'Inter' !important;
    font-size: 6vw;
    font-weight: 700;
  }
}

.top-up {
  width: 90%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  background: #15140850;
  border: 1px solid #ffffff25;
  border-radius: 1rem;
  padding: 1rem;
  margin-bottom: 0.5rem;
  gap: 1rem;
  font-family: 'Inter' !important;

  h3 {
    color: #fff;
    font-weight: 600;
    font-size: 18px;
  }

  .switch {
    position: relative;
    background: transparent;
    border-radius: 0.7rem;
    -webkit-box-shadow: inset 0px 0px 0px 1px #ffffff50;
    -moz-box-shadow: inset 0px 0px 0px 1px #ffffff50;
    box-shadow: inset 0px 0px 0px 1px #ffffff50;

    input {
      width: auto;
      height: 100%;
      -webkit-appearance: none;
      -moz-appearance: none;
      appearance: none;
      outline: none;
      cursor: pointer;
      border-radius: 0.7rem;
      padding: 0.5rem 0.8rem;
      color: #fff;
      font-family: 'Inter' !important;
      font-size: 18px;
      font-weight: 600;
      transition: all 100ms linear;

      &:checked {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd909, #fea400);
        color: #000;
      }

      &:before {
        content: attr(label);
        display: inline-block;
        text-align: center;
        width: 100%;
      }
    }
  }

  .topup-form {
    display: flex;
    width: 100%;
    justify-content: center;
    font-family: 'Inter' !important;

    input {
      width: 100%;
      background: #15140850;
      color: #fff;
      border-radius: 5px;
      -webkit-box-shadow: inset 0px 0px 0px 1px #ffffff25;
      -moz-box-shadow: inset 0px 0px 0px 1px #ffffff25;
      box-shadow: inset 0px 0px 0px 1px #ffffff25;
      padding: 0.5rem 0;
      text-align: center;
      font-family: 'Inter' !important;
      font-size: 16px;
      font-weight: 600;
      outline: none !important;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;

      &::placeholder {
        padding: 10px;
        font-size: 14px;
        font-weight: 400;
      }
    }
  }

  .topup-buttons {
    display: flex;
    width: 100%;
    gap: 0.5rem;
    font-family: 'Inter' !important;

    .topup-btn,
    .buy-btn {
      flex: 1;
      font-size: 16px;
      font-weight: 600;
      height: 40px;
      padding: 0;
      border-radius: 5px;
      text-wrap: nowrap;
      min-width: 0;
    }

    .topup-btn {
      background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
        linear-gradient(to bottom, #fcd909, #fea400);
      color: #212121;

      &:active {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd90990, #fea40090);
      }
    }

    .buy-btn {
      color: #fff;
      background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(152, 81, 236, 1) 50%, rgba(94, 124, 234, 1) 100%);
      border: none;
      position: relative;
      isolation: isolate;

      &::after {
        content: '';
        position: absolute;
        inset: -1px;
        border-radius: 5px;
        background: linear-gradient(270deg, rgba(188, 9, 195, 1) 0%, rgba(18, 60, 210, 1) 100%);
        z-index: -1;
        mask: 
          linear-gradient(#fff 0 0) content-box, 
          linear-gradient(#fff 0 0);
        mask-composite: exclude;
        -webkit-mask: 
          linear-gradient(#fff 0 0) content-box, 
          linear-gradient(#fff 0 0);
        -webkit-mask-composite: destination-out;
        padding: 1px;
      }

      &:active {
        opacity: 0.9;
      }
    }
  }
}

.user-wallet {
  width: 90%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  background: #15140850;
  border: 1px solid #ffffff25;
  border-radius: 1rem;
  padding: 1rem;
  gap: 1rem;
  font-family: 'Inter' !important;

  h3 {
    color: #fff;
    font-weight: 600;
    font-size: 18px;
  }

  .grouping {
    width: 100%;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 1rem;

    .tbit,
    .energy {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .left-side {
      display: flex;
      align-items: center;
      gap: 1rem;

      .amount {
        color: #fff;
        font-size: clamp(11px, 4.5vw, 18px);
        font-weight: 600;
      }
    }

    button {
      text-align: center;
      font-size: 16px;
      font-weight: 600;
      height: 40px;
      min-width: 105px;
      width: max-content;
      border-radius: 5px;
      background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
        linear-gradient(to bottom, #fcd909, #fea400);

      &:active {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd90990, #fea40090);
      }

      &.disabled {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd90990, #fea40090);
      }
    }
  }
}
</style>
