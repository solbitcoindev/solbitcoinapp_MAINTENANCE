<template>
  <div class="modal-mask" name="modal">
    <div class="modal-wrapper">
      <div class="modal-container">
        <button class="close" @click="emitClose">
          <Exit style="color: #fff" />
        </button>
        <div class="grouping">
          <div class="modal-header">
            {{ kind == 'mint'
              ? (allStations.indexOf(app.user?.station_type) >= 4 ? t('modals.craft_station.title_craft') :
                t('modals.craft_station.title_mint'))
              : t('modals.craft_station.title_warning')
            }}
          </div>
          <div class="modal-body">
            {{ kind == 'renew' && !skipWarning
              ? t('modals.craft_station.message_renew', { station: app.user.station_type })
              : kind == 'renew' && skipWarning
                ? ''
                : kind == 'mint'
                ? (allStations.indexOf(app.user?.station_type) >= 4 
                  ? t('modals.craft_station.message_craft', {
                      station: t(`stations.${allStations[allStations.indexOf(app.user?.station_type) + 1] || app.user?.station_type}`)
                    })
                  : t('modals.craft_station.message_mint', {
                      station: allStations[allStations.indexOf(app.user?.station_type) + ((!!app.user?.current_mint ||
                        allStations.indexOf(app.user?.station_type) == 3) ? 1 : 0)]
                    }) + (app.stationsNft.length || app.user?.current_mint ? t('modals.craft_station.message_mint_burn') :
                      allStations.indexOf(app.user?.station_type) == 3 ? t('modals.craft_station.message_mint_special') : ''))
                : kind == 'notfound'
                  ? t('modals.craft_station.message_notfound', { station: app.user.station_type })
                  : ''
            }}
          </div>
          <div class="price">
            <!-- Отображаем kW для крафта (5+ уровень) или для минта с NFT -->
            <div
              v-if="props.kw && props.kind == 'mint' && (allStations.indexOf(app.user?.station_type) >= 4 || (app.user?.current_mint && app.stationsNft.length) || allStations.indexOf(app.user?.station_type) == 3)"
              class="tbtc-price">
              <span>{{
                kind == 'mint' ? t('modals.craft_station.cost_kw') : t('modals.craft_station.energy_balance')
                }}</span>
              <span class="font-semibold flex gap-1">{{ props.kw || 0 }}<img class="ml-1" src="@/assets/kW.png"
                  width="16px" height="16px" /></span>
            </div>
            <!-- Отображаем sBTC для крафта (5+ уровень) или для минта -->
            <div v-if="props.tbtc && props.kind == 'mint'" class="tbtc-price">
              <span>{{ t('modals.craft_station.cost_fbtc') }}</span>
              <span class="font-semibold flex gap-1">{{((app.user?.current_mint && app.stationsNft.length) ||
                allStations.indexOf(app.user?.station_type) == 3 || allStations.indexOf(app.user?.station_type) >= 4) ? props.tbtc
                : +(+app.stations?.storage_configs?.find((el) => el?.station_type ==
                  allStations[allStations.indexOf(app.user?.station_type)] && el?.level == 1)?.price_tbtc / 2).toFixed(2)
              }}<img class="ml-1" src="@/assets/sBTC.webp" width="16px" height="16px" /></span>
            </div>
            <div
              v-if="props.nft && props.kind == 'mint' && allStations.indexOf(app.user?.station_type) >= 4 && app.stationsNft.length"
              class="tbtc-price">
              <span>{{ t('modals.craft_station.nft') }}</span>
              <span class="font-semibold flex gap-1">{{ props.nft
              }} x2<img class="ml-1" src="@/assets/mintable.png" width="16px" height="16px" /></span>
            </div>
            <div v-if="props.eng_lost && props.kind !== 'mint'" class="tbtc-price">
              <span>{{ t('modals.craft_station.engineers_lost') }}</span>
              <span class="font-semibold flex gap-1">-{{ props.eng_lost
              }}<img class="ml-1" src="@/assets/engineer.webp" width="16px" height="16px" />
              </span>
            </div>
            <div v-if="props.time" class="tbtc-price">
              <span>{{ props.kind == 'mint' ? t('modals.craft_station.build_time') :
                t('modals.craft_station.rollback_time') }}</span>
              <span class="font-semibold flex gap-1">{{((app.user?.current_mint && app.stationsNft.length) ||
                allStations.indexOf(app.user?.station_type) == 3) ?
                convertTimeFormat(props.time) : convertTimeFormat(app.stations?.storage_configs?.find((el) =>
                  el?.station_type == allStations[allStations.indexOf(app.user?.station_type)] && el?.level ==
                  1)?.duration)}}<img class="ml-1" src="@/assets/time.webp" width="16px" height="16px" />
              </span>
            </div>
          </div>
          
          <!-- Code input field (if required) -->
          <div v-if="showCodeInput && kind === 'mint'" class="code-input-container">
            <label class="code-label">{{ t('modals.upgrade_modal.enter_code') }}</label>
            <input
              v-model="codeInput"
              type="text"
              :class="codeInputClass"
              :placeholder="codePlaceholder"
              @input="validateCode"
              @blur="validateCode"
              @keyup.enter="confirm"
              maxlength="10"
              :disabled="isProcessing"
              style="text-transform: uppercase;"
            />
            <p v-if="codeError" class="code-error">{{ codeError }}</p>
            <p v-if="codeSuccessMessage && !codeError" class="code-success">{{ codeSuccessMessage }}</p>
            <p class="code-help-text">
              {{ t('modals.upgrade_modal.no_code_question') }}
              <a
                href="https://discord.com/channels/1410699929919422481/1436707461393551411"
                target="_blank"
                rel="noopener noreferrer"
                class="discord-link"
              >
                {{ t('modals.upgrade_modal.energizers_chat') }}
              </a>
            </p>
          </div>
          
          <div class="buttons-group">
            <button 
              class="confirm" 
              @click="confirm"
              :disabled="isConfirmDisabled"
            >
              {{ t('modals.craft_station.confirm') }}
            </button>
            <button 
              v-if="showCodeInput && kind === 'mint'"
              class="buy-sol" 
              @click="buyWithSOL"
              :disabled="isProcessing"
            >
              <span class="buy-sol-main">{{ t('modals.upgrade_modal.instant_unlock') }}</span>
              <span class="buy-sol-sub">{{ t('modals.upgrade_modal.instant_unlock_sub') }}</span>
            </button>
            <button 
              v-else
              class="cancel" 
              @click="emitClose"
              :disabled="isProcessing"
            >
              {{ t('modals.craft_station.cancel') }}
            </button>
          </div>
        </div>
      </div>
    </div>
    
    <!-- Transaction processing modal window -->
    <div v-if="isProcessing || upgradeSuccess" class="processing-overlay">
      <div class="processing-modal">
        <div v-if="isProcessing && !upgradeSuccess" class="processing-content">
          <div class="spinner"></div>
          <p class="processing-title">{{ t('modals.upgrade_modal.processing_upgrade') }}</p>
          <p class="processing-description">{{ t('modals.upgrade_modal.processing_description') }}</p>
        </div>
        <div v-if="upgradeSuccess" class="success-content">
          <Success class="success-icon" />
          <p class="success-title">{{ t('modals.upgrade_modal.upgrade_complete') }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
const Exit = defineAsyncComponent(() => import('@/assets/upg-modal-close.svg'))
const Success = defineAsyncComponent(() => import('@/assets/success.svg'))

import { useAppStore } from '@/stores/app'
import { defineAsyncComponent, ref, computed, onMounted, watch } from 'vue'
import { host } from '../../axios.config'
// import { Address, beginCell, toNano } from '@ton/core'
import { useTelegram } from '@/services/telegram'
import { useI18n } from 'vue-i18n'
import { solanaWalletService } from '@/services/solana-simple'
import confetti from 'canvas-confetti'

const app = useAppStore()
const { t } = useI18n()

const { networkFee, userAddress } = useTelegram();
// TON disabled

const props = defineProps({
  kind: String,
  kw: String,
  tbtc: String,
  eng_lost: String,
  nft: String,
  time: String,
  notif_id: Number,
  skipWarning: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close'])

const allStations = [...new Set(app.stations?.storage_configs?.map((el) => el?.station_type))]

// Code for transitioning between station types
const codeInput = ref('')
const showCodeInput = ref(false)
const codeError = ref('')
const codeSuccessMessage = ref('')
const codeIsValid = ref(false)
const isValidatingCode = ref(false)

// Transaction processing state for SOL payment
const isProcessing = ref(false)
const upgradeSuccess = ref(false)
const upgradedStationType = ref(null)

// Store last validated code
let lastValidatedCode = ''

// Functions for working with codes (copied from UpgradeModal)
function getNextStationType() {
  const currentIndex = allStations.indexOf(app.user?.station_type)
  if (currentIndex < allStations.length - 1) {
    return allStations[currentIndex + 1]
  }
  return null
}

function getExpectedPrefix() {
  const next = getNextStationType()
  const prefixMap = {
    "Boiler house": "1s",
    "Coal power plant": "2s",
    "Thermal power plant": "3s",
    "Geothermal power plant": "4s",
    "Nuclear power plant": "5s",
    "Thermonuclear power plant": "6s",
    "Dyson Sphere": "7s",
    "Neutron star": "8s",
    "Antimatter": "9s",
    "Galactic core": "10s",
  }
  return prefixMap[next] || null
}

function getExpectedCodeLength(prefix) {
  // Для префикса "10s" код должен быть 9 символов (3 символа префикса "10s" + 6 цифр)
  // Для остальных префиксов (1s-9s) код должен быть 8 символов (2 символа префикса "Ns" + 6 цифр)
  return prefix === '10s' ? 9 : 8
}

function validateCodeFormat(code) {
  const codeRegex = /^(1s|2s|3s|4s|5s|6s|7s|8s|9s|10s)[0-9]{6}$/i
  return codeRegex.test(code.trim())
}

function extractPrefixFromInput(input) {
  const trimmed = input.trim().toLowerCase()
  const prefixes = ['10s', '9s', '8s', '7s', '6s', '5s', '4s', '3s', '2s', '1s']
  for (const prefix of prefixes) {
    if (trimmed.startsWith(prefix)) {
      return prefix
    }
  }
  if (trimmed.length >= 2) {
    const match = trimmed.match(/^(\d+)s/)
    if (match) {
      return match[0]
    }
  }
  return null
}

async function validateCode() {
  const codeUpper = codeInput.value.toUpperCase().trim()
  codeInput.value = codeUpper
  
  const expectedPrefix = getExpectedPrefix()
  const expectedLength = expectedPrefix ? getExpectedCodeLength(expectedPrefix) : 8
  
  console.log('VALIDATE CODE: Called', { codeUpper, expectedPrefix, expectedLength, codeLength: codeUpper.length })
  
  // Если код уже был проверен и валиден, показываем сообщение об успехе
  if (codeUpper === lastValidatedCode && codeUpper.length === expectedLength) {
    if (codeIsValid.value) {
      codeError.value = ''
      codeSuccessMessage.value = t('modals.upgrade_modal.valid_code')
      console.log('VALIDATE CODE: Already validated, showing success')
    }
    return
  }
  
  if (codeUpper !== lastValidatedCode) {
    codeIsValid.value = false
    codeError.value = ''
    codeSuccessMessage.value = ''
  }
  
  if (!codeUpper) {
    lastValidatedCode = ''
    codeIsValid.value = false
    codeError.value = ''
    codeSuccessMessage.value = ''
    isValidatingCode.value = false
    return
  }
  
  // Не валидируем на бекенде, если код еще неполный
  if (codeUpper.length < expectedLength) {
    isValidatingCode.value = false
    console.log('VALIDATE CODE: Code incomplete, waiting for more input', { codeLength: codeUpper.length, expectedLength })
    return
  }
  
  if (expectedPrefix) {
    const codeLower = codeUpper.toLowerCase()
    const expectedLower = expectedPrefix.toLowerCase()
    
    console.log('VALIDATE CODE: Checking prefix', { codeLower, expectedLower, codeLength: codeLower.length })
    
    if (codeLower.length >= 2) {
      const inputPrefix = extractPrefixFromInput(codeUpper)
      console.log('VALIDATE CODE: Extracted prefix', { inputPrefix, expectedLower })
      
      if (inputPrefix) {
        if (inputPrefix.toLowerCase() !== expectedLower) {
          console.log('VALIDATE CODE: Prefix mismatch', { inputPrefix, expectedLower })
          lastValidatedCode = ''
          codeError.value = t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
          codeSuccessMessage.value = ''
          codeIsValid.value = false
          return
        }
        if (codeLower.length < expectedLength) {
          console.log('VALIDATE CODE: Code incomplete after prefix check', { codeLength: codeLower.length, expectedLength })
          codeError.value = ''
          codeSuccessMessage.value = ''
          codeIsValid.value = false
          return
        }
      } else {
        const firstChar = codeLower[0]
        if (firstChar && /[0-9]/.test(firstChar)) {
          if (expectedLower.length === 2) {
            const expectedFirstDigit = expectedLower[0]
            if (firstChar !== expectedFirstDigit) {
              lastValidatedCode = ''
              codeError.value = t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
              codeSuccessMessage.value = ''
              codeIsValid.value = false
              return
            }
          }
          if (expectedLower === '10s') {
            if (firstChar !== '1') {
              lastValidatedCode = ''
              codeError.value = t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
              codeSuccessMessage.value = ''
              codeIsValid.value = false
              return
            }
          }
        }
      }
    }
  }
  
  if (codeUpper.length === expectedLength && !validateCodeFormat(codeUpper)) {
    console.log('VALIDATE CODE: Invalid format', { codeUpper, expectedLength })
    lastValidatedCode = ''
    codeError.value = t('modals.upgrade_modal.invalid_code_format')
    codeSuccessMessage.value = ''
    codeIsValid.value = false
    return
  }
  
  if (codeUpper.length < expectedLength) {
    console.log('VALIDATE CODE: Code too short', { codeLength: codeUpper.length, expectedLength })
    if (!codeError.value) {
      codeSuccessMessage.value = ''
    }
    codeIsValid.value = false
    return
  }
  
  if (expectedPrefix && !codeUpper.toLowerCase().startsWith(expectedPrefix.toLowerCase())) {
    console.log('VALIDATE CODE: Prefix check failed', { codeUpper, expectedPrefix })
    lastValidatedCode = ''
    codeError.value = t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
    codeSuccessMessage.value = ''
    codeIsValid.value = false
    return
  }
  
  console.log('VALIDATE CODE: All checks passed, proceeding to backend validation')
  
  isValidatingCode.value = true
  try {
    // Определяем, является ли следующая станция 6+ уровня (для крафта требуется другой эндпоинт)
    const nextStationType = getNextStationType()
    const currentIndex = allStations.indexOf(app.user?.station_type)
    const nextIndex = currentIndex + 1
    const isCraftLevel = nextIndex >= 5 // Индекс 5 = 6-я станция (Thermonuclear power plant)
    
    console.log('VALIDATE CODE: Starting validation', { codeUpper, nextStationType, isCraftLevel, expectedLength })
    
    let res
    if (isCraftLevel && nextStationType) {
      // Для крафта 6+ уровня используем эндпоинт validate-craft-code
      console.log('VALIDATE CODE: Using validate-craft-code endpoint')
      res = await host.post('validate-craft-code/', { 
        code: codeUpper,
        target_station_type: nextStationType
      })
    } else {
      // Для апгрейда 5 уровня используем эндпоинт validate-upgrade-code
      console.log('VALIDATE CODE: Using validate-upgrade-code endpoint')
      res = await host.post('validate-upgrade-code/', { code: codeUpper })
    }
    
    console.log('VALIDATE CODE: Response received', { valid: res.data.valid, error: res.data.error })
    
    lastValidatedCode = codeUpper
    if (res.data.valid) {
      codeIsValid.value = true
      codeError.value = ''
      codeSuccessMessage.value = t('modals.upgrade_modal.valid_code')
      console.log('VALIDATE CODE: Code is valid, showing success message')
    } else {
      codeIsValid.value = false
      codeSuccessMessage.value = ''
      const backendError = res.data.error || ''
      if (backendError.toLowerCase().includes('does not match target station type')) {
        const expectedPrefix = getExpectedPrefix()
        codeError.value = expectedPrefix
          ? t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
          : t('modals.upgrade_modal.invalid_code')
      } else {
        codeError.value = backendError || t('modals.upgrade_modal.invalid_code')
      }
      console.log('VALIDATE CODE: Code is invalid', { error: codeError.value })
    }
  } catch (err) {
    lastValidatedCode = codeUpper
    codeIsValid.value = false
    codeSuccessMessage.value = ''
    const backendError = err.response?.data?.error || ''
    if (backendError.toLowerCase().includes('does not match target station type')) {
      const expectedPrefix = getExpectedPrefix()
      codeError.value = expectedPrefix
        ? t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
        : t('modals.upgrade_modal.invalid_code')
    } else {
      codeError.value = backendError || t('modals.upgrade_modal.invalid_code')
    }
  } finally {
    isValidatingCode.value = false
  }
}

const codeInputClass = computed(() => {
  if (!codeInput.value) {
    return 'code-input'
  }
  if (codeIsValid.value) {
    return 'code-input code-input-valid'
  }
  const codeUpper = codeInput.value.toUpperCase().trim()
  if (codeError.value || (lastValidatedCode && lastValidatedCode === codeUpper && !codeIsValid.value)) {
    return 'code-input code-input-invalid'
  }
  return 'code-input code-input-pending'
})

const isConfirmDisabled = computed(() => {
  if (isProcessing.value) {
    return true
  }
  
  if (showCodeInput.value && props.kind === 'mint') {
    const nextStationType = getNextStationType()
    const currentIndex = allStations.indexOf(app.user?.station_type)
    const nextIndex = currentIndex + 1
    const isCraftLevel = nextIndex >= 5
    
    // Для крафта 6+ уровня код обязателен
    if (isCraftLevel) {
      return !codeInput.value || !codeIsValid.value
    }
    
    // Для 5 уровня проверяем requires_code
    const targetConfig = app.stations?.storage_configs?.find(
      config => config.station_type === nextStationType && config.level === 1
    )
    if (targetConfig?.requires_code === true) {
      return !codeInput.value || !codeIsValid.value
    }
  }
  
  return false
})

// Computed for dynamic placeholder
const codePlaceholder = computed(() => {
  const expectedPrefix = getExpectedPrefix()
  if (expectedPrefix) {
    return `${expectedPrefix}XXXXXX`
  }
  return '1sXXXXXX' // Fallback
})

// Check if code is required when opening modal window
function checkIfCodeRequired() {
  if (props.kind !== 'mint') {
    showCodeInput.value = false
    return
  }
  
  const nextStationType = getNextStationType()
  const currentIndex = allStations.indexOf(app.user?.station_type)
  const nextIndex = currentIndex + 1
  const isCraftLevel = nextIndex >= 5 // Индекс 5 = 6-я станция (Thermonuclear power plant)
  
  // Для крафта 6+ уровня код всегда требуется
  if (isCraftLevel && nextStationType) {
    showCodeInput.value = true
    if (!codeInput.value) {
      codeError.value = ''
    }
    return
  }
  
  const isTypeChange = (
    nextStationType && 
    nextStationType !== app.user.station_type &&
    app.user.storage_level === 3 &&
    app.user.generation_level === 3
  )
  
  if (isTypeChange) {
    const targetConfig = app.stations?.storage_configs?.find(
      config => config.station_type === nextStationType && config.level === 1
    )
    
    if (targetConfig?.requires_code === true) {
      showCodeInput.value = true
      if (!codeInput.value) {
        codeError.value = ''
      }
      return
    }
  }
  
  showCodeInput.value = false
}

onMounted(() => {
  checkIfCodeRequired()
})

watch(
  () => [app.user?.station_type, app.user?.storage_level, app.user?.generation_level, app.stations?.storage_configs],
  () => {
    checkIfCodeRequired()
  },
  { deep: true }
)

// Purchase station for SOL
async function buyWithSOL() {
  if (props.kind !== 'mint' || isProcessing.value) return

  // Check Solana wallet connection
  if (!app.solanaWallet.isConnected) {
    emit('close', {
      status: 'warning',
      title: t('notification.st_attention'),
      body: t('notification.unconnected'),
    })
    return
  }

  const nextStationType = getNextStationType()
  if (!nextStationType) {
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: t('modals.upgrade_modal.no_next_station'),
    })
    return
  }

  // Get target station configuration to get SOL price
  const targetConfig = app.stations?.storage_configs?.find(
    config => config.station_type === nextStationType && config.level === 1
  )

  if (!targetConfig) {
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: t('modals.upgrade_modal.no_next_station'),
    })
    return
  }

  // Check resource sufficiency before SOL payment
  let kwPrice = props.kw
  let tbtcPrice = ((app.user?.current_mint && app.stationsNft.length) || allStations.indexOf(app.user?.station_type) == 3) ? props.tbtc : +(+app.stations?.storage_configs?.find((el) => el?.station_type == allStations[allStations.indexOf(app.user?.station_type)] && el?.level == 1)?.price_tbtc / 2)

  if (kwPrice && app?.user?.energy < kwPrice) {
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: t('notification.insufficient_funds'),
    })
    return
  }

  if (tbtcPrice && app?.user?.tbtc_wallet < tbtcPrice) {
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: t('notification.insufficient_funds'),
    })
    return
  }

  // Check that SOL payment is available for this station
  if (!targetConfig.code_bypass_price_sol || targetConfig.code_bypass_price_sol <= 0) {
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: t('modals.upgrade_modal.sol_payment_not_available'),
    })
    return
  }

  // Start processing
  isProcessing.value = true
  upgradeSuccess.value = false
  upgradedStationType.value = null

  try {
    const solPrice = parseFloat(targetConfig.code_bypass_price_sol)
    const recipientAddress = '8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v'

    // Send transaction
    const transactionResult = await solanaWalletService.sendSolanaTransaction(
      recipientAddress,
      solPrice,
      { type: 'station_upgrade', station_type: nextStationType }
    )

    if (!transactionResult.success || !transactionResult.signature) {
      isProcessing.value = false
      emit('close', {
        status: 'error',
        title: t('notification.st_error'),
        body: transactionResult.error || t('notification.transaction_failed'),
      })
      return
    }

    // Send transaction to backend for verification
    try {
      const verifyResponse = await host.post('station-upgrade-sol-payment-success/', {
        target_station_type: nextStationType,
        expected_price_sol: solPrice,
        transaction_signature: transactionResult.signature
      })

      if (verifyResponse.status === 200) {
        // After successful verification, call mint-station with sol_payment_signature
        try {
          let nfts_to_burn = []
          if (allStations.indexOf(app.user?.station_type) >= 4 && app.stationsNft.length >= 2) {
            const nft_list = app.stationsNft.filter(el => el?.metadata?.name?.toLowerCase() == app.user?.station_type.toLowerCase())
            if (nft_list.length >= 2) {
              nfts_to_burn = nft_list.slice(0, 2).map(item => item?.address)
            }
          }

          const mintPayload = {
            sol_payment_signature: transactionResult.signature
          }
          if (nfts_to_burn.length >= 2) {
            mintPayload.burn_nft1 = nfts_to_burn[0]
            mintPayload.burn_nft2 = nfts_to_burn[1]
          }

          const mintResponse = await host.post('mint-station/', mintPayload)

          // Обработка нового формата ответа: {status: "success", message: "..."} или {status: "error", message: "..."}
          if (mintResponse.status === 200 && (mintResponse.data.status === 'success' || (mintResponse.data.status !== 'error' && mintResponse.data.message !== 'Insufficient resources'))) {
            // Save data for success modal display
            upgradedStationType.value = nextStationType

            // Switch to success state
            upgradeSuccess.value = true

            // Start confetti animation
            confetti({
              particleCount: 100,
              spread: 70,
              origin: { y: 0.6 },
              colors: ['#31ff80', '#fcd909', '#14F195'],
              zIndex: 100001
            })

            await app.initUser()

            // Automatically close success modal after 3 seconds
            setTimeout(() => {
              upgradeSuccess.value = false
              isProcessing.value = false
              upgradedStationType.value = null
              showCodeInput.value = ''
              codeError.value = ''
              codeSuccessMessage.value = ''
              codeIsValid.value = false
              lastValidatedCode = ''
              emit('close')
            }, 3000)
          } else {
            // Обработка ошибок с учетом нового формата ответа
            isProcessing.value = false
            const errorMessage = mintResponse.data?.message || mintResponse.data?.error || t('notification.insufficient_funds')
            emit('close', {
              status: 'error',
              title: t('notification.st_error'),
              body: errorMessage,
            })
          }
        } catch (mintErr) {
          isProcessing.value = false
          // Обработка ошибок с учетом нового формата ответа
          const errorMessage = mintErr.response?.data?.message || mintErr.response?.data?.error || mintErr.message || t('notification.transaction_failed')
          emit('close', {
            status: 'error',
            title: t('notification.st_error'),
            body: errorMessage,
          })
        }
      } else {
        isProcessing.value = false
        emit('close', {
          status: 'error',
          title: t('notification.st_error'),
          body: verifyResponse.data?.error || t('notification.transaction_failed'),
        })
      }
    } catch (verifyErr) {
      isProcessing.value = false
      emit('close', {
        status: 'error',
        title: t('notification.st_error'),
        body: verifyErr.response?.data?.error || t('notification.transaction_failed'),
      })
    }
  } catch (err) {
    isProcessing.value = false
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: err.message || t('notification.transaction_failed'),
    })
  }
}

const emitClose = () => {
  showCodeInput.value = false
  codeInput.value = ''
  codeError.value = ''
  codeSuccessMessage.value = ''
  codeIsValid.value = false
  lastValidatedCode = ''
  isProcessing.value = false
  upgradeSuccess.value = false
  upgradedStationType.value = null
  emit('close')
}

function convertTimeFormat(timeStr) {
  if (!timeStr) return;

  let days, hours, minutes, seconds;
  if (timeStr.includes(' ')) {
    const [daysPart, timePart] = timeStr.split(' ');
    days = parseInt(daysPart);
    [hours, minutes, seconds] = timePart.split(':');
  } else {
    days = 0; // No days
    [hours, minutes, seconds] = timeStr.split(':');
  }
  // const [days, time] = timeStr.split(' ');
  // const [hours, minutes, seconds] = time.split(':');

  // Convert everything to seconds
  const daysInSeconds = parseInt(days) * 24 * 60 * 60;
  const hoursInSeconds = parseInt(hours) * 60 * 60;
  const minutesInSeconds = parseInt(minutes) * 60;
  const secondsTotal = parseInt(seconds);

  // Sum all seconds
  const totalSeconds = daysInSeconds + hoursInSeconds + minutesInSeconds + secondsTotal;

  // Convert back to HH:MM:SS format
  const newHours = Math.floor(totalSeconds / 3600);
  const remainingSeconds = totalSeconds % 3600;
  const newMinutes = Math.floor(remainingSeconds / 60);
  const newSeconds = remainingSeconds % 60;

  // Format with leading zeros
  const formattedHours = String(newHours).padStart(2, '0');
  const formattedMinutes = String(newMinutes).padStart(2, '0');
  const formattedSeconds = String(newSeconds).padStart(2, '0');

  return `${formattedHours}:${formattedMinutes}:${formattedSeconds}`;
}

async function confirm() {
  console.log("=== CONFIRM CALLED ===", {
    kind: props.kind,
    codeInput: codeInput.value,
    codeIsValid: codeIsValid.value,
    showCodeInput: showCodeInput.value,
    isProcessing: isProcessing.value,
    isConfirmDisabled: isConfirmDisabled.value,
    currentStation: app.user?.station_type
  })
  
  if (props.kind == 'mint') {
    // Сначала определяем уровень крафта
    const curr_station = app.user?.station_type
    const nextStationType = getNextStationType()
    const currentIndex = allStations.indexOf(app.user?.station_type)
    const nextIndex = currentIndex + 1
    const isCraftLevel = nextIndex >= 5 // Индекс 5 = 6-я станция (Thermonuclear power plant)
    
    console.log("CONFIRM: Station info", {
      curr_station,
      nextStationType,
      currentIndex,
      nextIndex,
      isCraftLevel
    })
    
    // Для крафта 6+ уровня используем другую логику
    if (isCraftLevel) {
      console.log("CONFIRM: Processing craft level (6+)")
      
      // Проверяем ресурсы
      const targetConfig = app.stations?.storage_configs?.find(
        config => config.station_type === nextStationType && config.level === 1
      )
      
      if (!targetConfig) {
        console.error("CONFIRM: Target config not found")
        emit('close', {
          status: 'error',
          title: t('notification.st_error'),
          body: 'Configuration not found',
        })
        return
      }
      
      const kwPrice = targetConfig.price_kw
      const tbtcPrice = targetConfig.price_tbtc
      
      if (kwPrice && app?.user?.energy < kwPrice) {
        console.log("CONFIRM: Insufficient kW", { required: kwPrice, have: app?.user?.energy })
        emit('close', {
          status: 'error',
          title: t('notification.st_error'),
          body: t('notification.insufficient_funds'),
        })
        return;
      }
      
      if (tbtcPrice && app?.user?.tbtc_wallet < tbtcPrice) {
        console.log("CONFIRM: Insufficient sBTC", { required: tbtcPrice, have: app?.user?.tbtc_wallet })
        emit('close', {
          status: 'error',
          title: t('notification.st_error'),
          body: t('notification.insufficient_funds'),
        })
        return;
      }
      
      // Проверяем код (обязателен для крафта 6+ уровня)
      if (!codeInput.value) {
        console.log("CONFIRM: Code not entered")
        codeError.value = t('modals.upgrade_modal.code_required')
        showCodeInput.value = true
        return
      }
      
      if (!codeIsValid.value) {
        console.log("CONFIRM: Code not valid", { codeInput: codeInput.value })
        codeError.value = t('modals.upgrade_modal.invalid_code')
        return
      }
      
      // Отправляем запрос на крафт
      try {
        const craftPayload = {
          target_station_type: nextStationType,
          code: codeInput.value.toUpperCase().trim()
        }
        
        console.log("CONFIRM: Sending craft request", craftPayload)
        
        const res = await host.post('craft-station/', craftPayload)
        console.log("CONFIRM: Craft response", res)
        
        if (res.status === 200 && res.data.status === 'success') {
          await app.initUser()
          emit('close', {
            status: 'success',
            title: t('notification.st_success'),
            body: res.data.message || t('modals.craft_station.process_started', { station: nextStationType })
          })
        } else {
          const errorMsg = res.data?.error || res.data?.message || t('notification.st_error')
          console.error("CONFIRM: Craft error response", res.data)
          emit('close', {
            status: 'error',
            title: t('notification.st_error'),
            body: errorMsg,
          })
        }
      } catch (err) {
        console.error("CONFIRM: Craft exception", err)
        console.error("CONFIRM: Craft exception response", err.response?.data)
        const errorMessage = err.response?.data?.error || err.response?.data?.message || err.message || t('notification.st_error')
        emit('close', {
          status: 'error',
          title: t('notification.st_error'),
          body: errorMessage,
        })
      }
      return // Важно: выходим здесь для крафта 6+ уровня
    }
    
    // Для апгрейда 5 уровня и ниже - используем старую логику
    console.log("CONFIRM: Processing upgrade level (5 or below)")
    
    // Check resource sufficiency
    let kwPrice = props.kw
    let tbtcPrice = ((app.user?.current_mint && app.stationsNft.length) || allStations.indexOf(app.user?.station_type) == 3) ? props.tbtc : +(+app.stations?.storage_configs?.find((el) => el?.station_type == allStations[allStations.indexOf(app.user?.station_type)] && el?.level == 1)?.price_tbtc / 2)
    if (kwPrice && app?.user?.energy < kwPrice) {
      emit('close', {
        status: 'error',
        title: t('notification.st_error'),
        body: t('notification.insufficient_funds'),
      })
      return;
    }
    if (tbtcPrice && app?.user?.tbtc_wallet < tbtcPrice) {
      emit('close', {
        status: 'error',
        title: t('notification.st_error'),
        body: t('notification.insufficient_funds'),
      })
      return;
    }

    // Check if code is required
    if (nextStationType) {
      const targetConfig = app.stations?.storage_configs?.find(
        config => config.station_type === nextStationType && config.level === 1
      )
      
      if (targetConfig?.requires_code === true) {
        // If code is required but not entered or invalid - show error
        if (!codeInput.value) {
          showCodeInput.value = true
          codeError.value = t('modals.upgrade_modal.code_required')
          return
        }

        // If code is required but invalid
        if (codeInput.value && !codeIsValid.value) {
          codeError.value = t('modals.upgrade_modal.invalid_code')
          return
        }
      }
    }
    let nfts_to_burn = []
    try {
      if (allStations.indexOf(app.user?.station_type) >= 4) {
        console.log("Burn Stations")
        const receiveWallet = 'UQASp_CpNEoFI-HvTurh74NTxdV_vuXGGd1PzsJsinnJjUkp'
        const receiveWalletAddress = Address.parse(receiveWallet)
        const nft_list = app.stationsNft.filter(el => el?.metadata?.name?.toLowerCase() == app.user?.station_type.toLowerCase())
        if (nft_list.length >= 2) {
          const messages = nft_list.slice(0, 2).map(item => {
            let nftAddress = Address.parse(item.address)
            nfts_to_burn.push(item?.address)
            const nftMsg = beginCell()
              .storeUint(0x5fcc3d14, 32)     // Correct op code for NFT transfer
              .storeUint(0, 64)              // query_id
              .storeAddress(receiveWalletAddress) // new_owner_address
              .storeAddress(Address.parse(userAddress)) // response_address
              .storeBit(0)                   // No custom_payload
              .storeCoins(toNano(0.01))      // forward_amount
              .storeBit(0)                   // No forward_payload
              .endCell()
            return {
              address: nftAddress.toString(),
              amount: toNano(networkFee).toString(), // Amount to send to NFT contract
              stateInit: null,
              payload: nftMsg.toBoc().toString('base64'),
            };
          })
          console.log("NFTS to BURN: ", nfts_to_burn)
          const transData = {
            validUntil: Date.now() + 1000 * 60 * 5,
            messages: messages, // Array with two messages
          };
          try {
            // TON disabled
          } catch (err) {
            // If user cancelled transaction, don't show error
            if (err.message && err.message.includes('User rejected')) {
              console.log('User cancelled transaction')
              return
            }
            throw err
          }
        } else {
          if (app.user?.current_mint) {
            return;
          }
        }
      }
      const curr_station = app.user?.station_type
      const nextStationType = getNextStationType()
      const currentIndex = allStations.indexOf(app.user?.station_type)
      const nextIndex = currentIndex + 1
      
      // Определяем, является ли следующая станция 6+ уровня (для крафта требуется другой эндпоинт)
      const isCraftLevel = nextIndex >= 5 // Индекс 5 = 6-я станция (Thermonuclear power plant)
      
      console.log("CRAFT DEBUG:", {
        currentStation: app.user?.station_type,
        currentIndex,
        nextIndex,
        nextStationType,
        isCraftLevel,
        codeInput: codeInput.value,
        codeIsValid: codeIsValid.value
      })
      
      if (isCraftLevel) {
        // Для крафта 6+ уровня используем эндпоинт craft-station
        if (!nextStationType) {
          emit('close', {
            status: 'error',
            title: t('notification.st_error'),
            body: t('modals.upgrade_modal.no_next_station'),
          })
          return
        }
        
        // Проверяем, что код введен и валиден
        // Для крафта 6+ уровня код ВСЕГДА требуется
        const targetConfig = app.stations?.storage_configs?.find(
          config => config.station_type === nextStationType && config.level === 1
        )
        
        // Для крафта 6+ уровня код обязателен
        if (!codeInput.value) {
          codeError.value = t('modals.upgrade_modal.code_required')
          showCodeInput.value = true
          return
        }
        
        if (!codeIsValid.value) {
          codeError.value = t('modals.upgrade_modal.invalid_code')
          return
        }
        
        try {
          const craftPayload = {
            target_station_type: nextStationType,
            code: codeInput.value.toUpperCase().trim()  // Код всегда передается для крафта 6+ уровня
          }
          
          console.log("CRAFT Payload:", craftPayload)
          
          const res = await host.post('craft-station/', craftPayload)
          console.log("CRAFT Response: ", res)
          
          if (res.status === 200 && res.data.status === 'success') {
            await app.initUser()
            emit('close', {
              status: 'success',
              title: t('notification.st_success'),
              body: res.data.message || t('modals.craft_station.process_started', { station: nextStationType })
            })
          } else {
            const errorMsg = res.data?.error || res.data?.message || t('notification.st_error')
            console.error("CRAFT Error Response:", res.data)
            emit('close', {
              status: 'error',
              title: t('notification.st_error'),
              body: errorMsg,
            })
          }
        } catch (err) {
          console.error("CRAFT Exception:", err)
          console.error("CRAFT Exception Response:", err.response?.data)
          const errorMessage = err.response?.data?.error || err.response?.data?.message || err.message || t('notification.st_error')
          emit('close', {
            status: 'error',
            title: t('notification.st_error'),
            body: errorMessage,
          })
        }
      } else {
        // Для уровня 5 (Nuclear power plant, nextIndex === 4) используем upgrade-station
        if (nextIndex === 4) {
          console.log("UPGRADE LEVEL 5: Processing upgrade to Nuclear power plant")
          
          const targetConfig = app.stations?.storage_configs?.find(
            config => config.station_type === nextStationType && config.level === 1
          )
          
          if (!targetConfig) {
            console.error("UPGRADE LEVEL 5: Target config not found")
            emit('close', {
              status: 'error',
              title: t('notification.st_error'),
              body: 'Configuration not found',
            })
            return
          }
          
          // Проверяем ресурсы
          const kwPrice = targetConfig.price_kw
          const tbtcPrice = targetConfig.price_tbtc
          
          if (kwPrice && app?.user?.energy < kwPrice) {
            console.log("UPGRADE LEVEL 5: Insufficient kW", { required: kwPrice, have: app?.user?.energy })
            emit('close', {
              status: 'error',
              title: t('notification.st_error'),
              body: t('notification.insufficient_funds'),
            })
            return
          }
          
          if (tbtcPrice && app?.user?.tbtc_wallet < tbtcPrice) {
            console.log("UPGRADE LEVEL 5: Insufficient sBTC", { required: tbtcPrice, have: app?.user?.tbtc_wallet })
            emit('close', {
              status: 'error',
              title: t('notification.st_error'),
              body: t('notification.insufficient_funds'),
            })
            return
          }
          
          // Проверяем код (если требуется)
          if (targetConfig?.requires_code === true) {
            if (!codeInput.value) {
              console.log("UPGRADE LEVEL 5: Code required but not entered")
              codeError.value = t('modals.upgrade_modal.code_required')
              showCodeInput.value = true
              return
            }
            if (!codeIsValid.value) {
              console.log("UPGRADE LEVEL 5: Code not valid", { codeInput: codeInput.value })
              codeError.value = t('modals.upgrade_modal.invalid_code')
              return
            }
          }
          
          // Для уровня 5 используем upgrade-station
          try {
            const upgradePayload = (targetConfig?.requires_code === true && codeInput.value && codeIsValid.value)
              ? { code: codeInput.value.toUpperCase().trim() }
              : {}
            
            console.log("UPGRADE LEVEL 5: Sending upgrade-station request", {
              payload: upgradePayload,
              nextStationType,
              requiresCode: targetConfig?.requires_code
            })
            
            const res = await host.post('upgrade-station/', upgradePayload)
            console.log("UPGRADE LEVEL 5: Response received", {
              status: res.status,
              data: res.data
            })
            
            if (res.status == 200) {
              console.log("UPGRADE LEVEL 5: Success, refreshing user data...")
              await app.initUser()
              
              // Проверяем, что улучшение действительно произошло
              const updatedUser = app.user
              console.log("UPGRADE LEVEL 5: User data after refresh", {
                station_type: updatedUser.station_type,
                storage_level: updatedUser.storage_level,
                generation_level: updatedUser.generation_level,
                building_until: updatedUser.building_until,
                active_upgraded_station_id: updatedUser.active_upgraded_station_id
              })
              
              emit('close', {
                status: 'success',
                title: t('notification.st_success'),
                body: t('modals.craft_station.process_started', { station: nextStationType })
              })
            } else {
              const errorMsg = res.data?.error || res.data?.message || t('notification.st_error')
              console.error("UPGRADE LEVEL 5: Error response", res.data)
              emit('close', {
                status: 'error',
                title: t('notification.st_error'),
                body: errorMsg,
              })
            }
          } catch (err) {
            console.error("UPGRADE LEVEL 5: Exception", err)
            console.error("UPGRADE LEVEL 5: Exception response", err.response?.data)
            const errorMessage = err.response?.data?.error || err.response?.data?.message || err.message || t('notification.st_error')
            emit('close', {
              status: 'error',
              title: t('notification.st_error'),
              body: errorMessage,
            })
          }
          return // Важно: выходим здесь для уровня 5
        }
        
        // Для апгрейда уровней 1-4 используем эндпоинт mint-station
        // Prepare payload for mint-station
        const mintPayload = {}
        if (nfts_to_burn.length >= 2) {
          mintPayload.burn_nft1 = nfts_to_burn[0]
          mintPayload.burn_nft2 = nfts_to_burn[1]
        }
        
        // If code is required and valid, add it to payload
        if (nextStationType) {
          const targetConfig = app.stations?.storage_configs?.find(
            config => config.station_type === nextStationType && config.level === 1
          )
          
          console.log("MINT: Code check", {
            nextStationType,
            targetConfig: targetConfig ? { requires_code: targetConfig.requires_code, price_kw: targetConfig.price_kw, price_tbtc: targetConfig.price_tbtc } : null,
            codeInput: codeInput.value,
            codeIsValid: codeIsValid.value,
            hasCode: !!(codeInput.value && codeIsValid.value)
          })
          
          if (targetConfig?.requires_code === true && codeInput.value && codeIsValid.value) {
            mintPayload.code = codeInput.value.toUpperCase().trim()
          }
        }
        
        console.log("MINT: Sending payload", mintPayload)
        const res = await host.post('mint-station/', mintPayload)
        console.log("MINT Response: ", res)
        
        // Обработка нового формата ответа: {status: "success", message: "..."} или {status: "error", message: "..."}
        if (res.status == 200) {
          // Проверяем новый формат ответа
          if (res.data.status === 'success' || (res.data.status !== 'error' && res.data.message !== 'Insufficient resources')) {
            await app.initUser()
            if (!app.stationsNft.length) {
              emit('close', {
                status: 'success',
                title: t('notification.st_success'),
                body: t('modals.craft_station.process_started', { station: nextStationType || allStations[allStations.indexOf(curr_station) + 1] })
              })
            } else {
              emit('close', {
                status: 'success',
                title: t('notification.st_success'),
                body: t('modals.craft_station.nft_sent_burn', { station: nextStationType || allStations[allStations.indexOf(curr_station) + 1] })
              })
            }
          } else if (res.data.status === 'error' || res.data.message == 'Insufficient resources') {
            emit('close', {
              status: 'error',
              title: t('notification.st_error'),
              body: res.data.message || t('notification.insufficient_funds'),
            })
          }
        }
      }
    } catch (err) {
      console.log(err)
      // Обработка ошибок с учетом нового формата
      const errorMessage = err.response?.data?.message || err.response?.data?.error || err.message || t('notification.st_error')
      emit('close', {
        status: 'error',
        title: t('notification.st_error'),
        body: errorMessage,
      })
    }
  }
  if (props.kind == 'renew') {
    try {
      const res = await host.post('rollback-station/')
      if (res.status == 200) {
        await app.initUser()
        emit('close', {
          status: 'success',
          title: t('notification.st_success'),
          body: t('modals.craft_station.progress_reset')
        })
      }
    } catch (err) {
      console.log(err)
      emit('close', {
        status: 'error',
        title: t('notification.st_error'),
        body: err.response.data.error,
      })
    }
  }
  if (props.kind == 'notfound') {
    emit('close', {
      status: 'success',
      title: t('notification.st_success'),
      body: t('modals.craft_station.progress_reset'),
      notif_id: props.notif_id
    })
  }
}
</script>

<style lang="scss" scoped>
.modal-mask {
  position: fixed;
  z-index: 105;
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
        font-weight: 400;
      }
    }

    .buttons-group {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      margin-top: 1rem;
      gap: 1rem;

      .confirm {
        width: 50%;
        padding: 0.5rem;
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

        &:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
      }

      .cancel {
        width: 30%;
        padding: 0.5rem;
        color: #fff;
        border-radius: 5rem;
        box-shadow: 0 0 0 1px #fe3b59;

        &:active {
          background-color: #fe3b59;
        }
      }

      .buy-sol {
        width: 50%;
        padding: 0.5rem;
        color: #fff;
        border-radius: 5rem;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.08rem;
        background: radial-gradient(ellipse 80% 20% at top, #ffffff20, transparent),
          linear-gradient(135deg, #9945ff, #14f195);
        box-shadow:
          inset 0 0 0 2px #10151b,
          0 0 0 1px #9945ff;
        font-weight: 600;
        font-size: 14px;
        transition: all 0.2s ease;
        border: none;
        cursor: pointer;
        line-height: 1.1;

        .buy-sol-main {
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 0.01em;
        }

        .buy-sol-sub {
          font-size: 8px;
          font-weight: 500;
          opacity: 0.9;
          letter-spacing: 0.02em;
        }

        &:active {
          background: radial-gradient(ellipse 80% 20% at top, #ffffff20, transparent),
            linear-gradient(135deg, #9945ff90, #14f19590);
          transform: scale(0.98);
        }

        &:hover {
          box-shadow:
            inset 0 0 0 2px #10151b,
            0 0 0 2px #9945ff;
          
          .buy-sol-sub {
            opacity: 1;
          }
        }

        &:disabled {
          filter: grayscale(1);
          cursor: not-allowed;
          opacity: 0.6;
        }
      }
    }

    .code-input-container {
      width: 100%;
      margin-top: 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;

      .code-input {
        width: 100%;
        padding: 0.7rem;
        border-radius: 0.5rem;
        background: #1a1f26;
        border: 1px solid #ffffff30;
        color: #fff;
        font-family: 'Inter' !important;
        font-size: 14px;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        text-align: center;
        transition: border-color 0.3s ease, box-shadow 0.3s ease;

        &:focus {
          outline: none;
        }

        &:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        &::placeholder {
          color: #8b898b;
          text-transform: none;
        }
      }

      .code-input-pending {
        border-color: #ffffff50;

        &:focus {
          border-color: #ffffff70;
          box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.1);
        }
      }

      .code-input-invalid {
        border-color: #fe3b59;
        box-shadow: 0 0 0 2px rgba(254, 59, 89, 0.2);

        &:focus {
          border-color: #fe3b59;
          box-shadow: 0 0 0 2px rgba(254, 59, 89, 0.3);
        }
      }

      .code-input-valid {
        border-color: #4ade80;
        box-shadow: 0 0 0 2px rgba(74, 222, 128, 0.2);

        &:focus {
          border-color: #4ade80;
          box-shadow: 0 0 0 2px rgba(74, 222, 128, 0.3);
        }
      }

      .code-error {
        color: #fe3b59;
        font-family: 'Inter' !important;
        font-size: 11px;
        margin: 0;
        text-align: center;
      }

      .code-success {
        color: #4ade80;
        font-family: 'Inter' !important;
        font-size: 11px;
        margin: 0;
        text-align: center;
      }

      .code-label {
        color: #fff;
        font-family: 'Inter' !important;
        font-size: 12px;
        font-weight: 500;
      }

      .code-help-text {
        color: #8b898b;
        font-family: 'Inter' !important;
        font-size: 11px;
        margin: 0.5rem 0 0 0;
        text-align: center;
        line-height: 1.5;

        .discord-link {
          color: #5865f2;
          text-decoration: none;
          font-weight: 500;
          transition: color 0.2s ease;

          &:hover {
            color: #7289da;
            text-decoration: underline;
          }

          &:active {
            color: #4752c4;
          }
        }
      }
    }
  }
}

.modal-header {
  width: 100%;
  text-align: center;
  color: #fff;
  font-weight: 700;
  font-size: 18px;
  line-height: 1.3;
  font-family: 'Inter' !important;
}

.modal-body {
  white-space: pre-wrap;
  width: 100%;
  text-align: center;
  font-family: 'Inter' !important;
  font-weight: 500;
  letter-spacing: -0.5px;
  font-size: 14px;
  color: #8b898b;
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

// Styles for transaction processing modal window
.processing-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(8px);
  z-index: 100000;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: fadeIn 0.3s ease;
}

.processing-modal {
  background: radial-gradient(ellipse 80% 40% at top center, rgba(49, 255, 128, 0.15), transparent),
              linear-gradient(135deg, #10151b 0%, #0a0f14 100%);
  border: 1px solid rgba(49, 255, 128, 0.3);
  border-radius: 1.5rem;
  padding: 2.5rem 2rem;
  max-width: 90%;
  width: 400px;
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 60px rgba(49, 255, 128, 0.2);
  position: relative;
  overflow: hidden;
}

.processing-content {
  text-align: center;
  z-index: 2;
  width: 100%;
}

.spinner {
  width: 60px;
  height: 60px;
  border: 3px solid rgba(49, 255, 128, 0.2);
  border-top-color: #31ff80;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin: 0 auto 1.5rem;
}

.processing-title {
  color: #31ff80;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 20px;
  margin: 0 0 0.75rem 0;
  text-shadow: 0 0 15px rgba(49, 255, 128, 0.6);
}

.processing-description {
  color: rgba(255, 255, 255, 0.7);
  font-family: 'Inter' !important;
  font-weight: 400;
  font-size: 14px;
  margin: 0;
  line-height: 1.5;
}

.success-content {
  text-align: center;
  z-index: 2;
  width: 100%;
}

.success-icon {
  width: 80px;
  height: 80px;
  margin: 0 auto 1.5rem;
  animation: checkmarkScale 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
  filter: drop-shadow(0 0 20px rgba(49, 255, 128, 0.8));
}

.success-title {
  color: #31ff80;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 24px;
  margin: 0;
  text-shadow: 0 0 15px rgba(49, 255, 128, 0.6);
  letter-spacing: 0.02em;
  animation: titleFadeIn 0.5s ease-out 0.3s both;
}

@keyframes spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes checkmarkScale {
  0% {
    transform: scale(0);
    opacity: 0;
  }
  50% {
    transform: scale(1.2);
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

@keyframes titleFadeIn {
  from {
    opacity: 0;
    transform: translateY(-10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
