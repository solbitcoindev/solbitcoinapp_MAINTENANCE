<script setup>
import CraftScreen from '@/components/investor/CraftScreen.vue'
import RentScreen from '@/components/investor/RentScreen.vue'
import StakingScreen from '@/components/investor/StakingScreen.vue'
import ModalNew from '@/components/ModalNew.vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const currInvestorScreen = ref(null) // 'staking', 'rent', 'craft'

// Investor access control
const investorAccessEnabled = ref(false)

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

const handleStakingClick = () => {
  if (investorAccessEnabled.value) {
    currInvestorScreen.value = 'staking'
  } else {
    showModal('warning', t('notification.st_attention'), 'This functionality is under development, stay tuned for updates.')
  }
}

const handleRentClick = () => {
  if (investorAccessEnabled.value) {
    currInvestorScreen.value = 'rent'
  } else {
    showModal('warning', t('notification.st_attention'), 'This functionality is under development, stay tuned for updates.')
  }
}

const handleCraftClick = () => {
  if (investorAccessEnabled.value) {
    currInvestorScreen.value = 'craft'
  } else {
    showModal('warning', t('notification.st_attention'), 'This functionality is under development, stay tuned for updates.')
  }
}
</script>

<template>
  <div class="screen-box">
    <div class="investor">
      <div v-if="!currInvestorScreen" class="select-pannel">
        <div class="staking-pan" :class="{ disabled: !investorAccessEnabled }" @click="handleStakingClick">
          <h1>{{ t('investor.staking_tab') }}</h1>
        </div>
        <div class="rent-pan" :class="{ disabled: !investorAccessEnabled }" @click="handleRentClick">
          <h1>{{ t('investor.rental_tab') }}</h1>
        </div>
        <div class="unk-pan spoiler" :class="{ disabled: !investorAccessEnabled }" @click="handleCraftClick">
          <div class="spoiler"></div>
          <h1>{{ !investorAccessEnabled ? "UNKNOWN" : t('investor.craft_tab') }}</h1>
        </div>
      </div>
      <StakingScreen v-if="currInvestorScreen == 'staking'" @back="currInvestorScreen = null" />
      <RentScreen v-else-if="currInvestorScreen == 'rent'" @back="currInvestorScreen = null" />
      <CraftScreen v-else-if="currInvestorScreen == 'craft'" @back="currInvestorScreen = null" />
    </div>

    <!-- Modal for disabled functionality -->
    <ModalNew v-if="openModal" :status="modalStatus" :title="modalTitle" :body="modalBody" @close="openModal = false" />
  </div>
</template>

<style lang="scss" scoped>
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.3s ease;
}

.slide-up-enter-from,
.slide-up-leave-to {
  transform: translateY(100vh);
  opacity: 0;
}

.screen-box {
  position: absolute;
  top: 0;
  width: 100%;
  height: 100vh;
  margin: 0 auto;
  padding: 0 0 300px 0;
  display: flex;
  flex-direction: column;
  justify-content: start;
  align-items: center;
  overflow-y: scroll;
  -ms-overflow-style: none;
  /* Internet Explorer 10+ */
  scrollbar-width: none;
  /* Firefox */

  &::-webkit-scrollbar {
    display: none;
    /* Safari and Chrome */
  }

  .investor {
    width: 90%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;

    .select-pannel {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: clamp(10px, 2.2vh, 20px);
      padding: 17px 0 0;

      .staking-pan,
      .rent-pan,
      .unk-pan {
        position: relative;
        width: 100%;
        height: min(17dvh, 140px);
        display: flex;
        justify-content: center;
        align-items: center;
        border: 2px solid #8143FC;
        border-radius: 15px;
        overflow: hidden;
        box-shadow: 0px 0px 7px #8143FC;
        transition: all 150ms ease-in-out;

        &::before {
          position: absolute;
          content: '';
          width: 100%;
          height: 100%;
          background: #8143FC33;
          top: 0;
          left: 0;
          z-index: 10;
        }

        &:active {
          opacity: 0.8;
          scale: 0.97;
          box-shadow: none;
        }

        &.disabled {
          opacity: 0.6;
          cursor: pointer;

          &::before {
            background: #8143FC66;
          }

          &:hover {
            opacity: 0.8;
          }

          &:active {
            opacity: 0.7;
            scale: 0.98;
          }
        }

        >h1 {
          width: 100%;
          text-align: center;
          color: #fff;
          font-family: 'Inter', sans-serif;
          font-weight: bold;
          font-size: 30px;
          letter-spacing: 0px;
          z-index: 11;
        }
      }

      .staking-pan {
        background:
          linear-gradient(to bottom, #00000055, #00000055),
          url('@/assets/staking_pan.webp') no-repeat center;
        background-size: cover;
      }

      .rent-pan {
        background:
          linear-gradient(to bottom, #00000055, #00000055),
          url('@/assets/rent_pan.webp') no-repeat center;
        background-size: cover;
      }

      .unk-pan {
        background:
          url('@/assets/unk_pan.webp') no-repeat center;
        background-size: cover;

        &.spoiler{
          border-radius: 15px;
          overflow: hidden;
          &::before {
          position: absolute;
          content: '';
          width: 100%;
          height: 100%;
          background: #8143FC33;
          border-radius: 15px;
          top: 0;
          left: 0;
          z-index: 50;
          backdrop-filter: blur(8px);
        }
        }

        .spoiler {
  transition: 200ms;
  z-index: 51;
  width:300px;
  height: 300px;
  background-image: url("@/assets/turbulence.png");
  background-size: 300px;
  position:absolute;
  height: 100%;
  width: 100%;
  border-radius: 15px;
  overflow: hidden;
  background-position-x: 0px;
  background-position-y: 0px;
  animation: down 20s linear infinite ;

  &::before {
  content:'';
  top:0;
  left:0;
  background-image: url("@/assets/turbulence.png");
  position:absolute;
  background-size: 300px;
  height: 100%;
  width: 100%;
  background-position-x: 0px;
  background-position-y: 0px;
  border-radius: 15px;
  animation: up 21s linear infinite;
}
&::after {
  content:'';
  top:0;
  left:0;
  background-image: url("https://web.telegram.org/a/turbulence_1x.29559632f446607390d2.png");
  position:absolute;
  background-size: 300px;
  height: 100%;
  width: 100%;
  background-position-x: 0px;
  background-position-y: 0px;
  border-radius: 15px;
  animation: right 22s linear infinite;
}
}

@keyframes down {
  0% {
    background-position: 0% 0%;
  }
  100% {
    background-position: 0px 300px;
  }
}

@keyframes right {
  0% {
    background-position: 0% 0%;
  }
  100% {
    background-position: 300px 0px;
  }
}

@keyframes up {
  0% {
    background-position: 0% 0%;
  }
  100% {
    background-position: -300px -300px;
  }
}
      }
    }
  }
}
</style>
