<script setup>
const Exit = defineAsyncComponent(() => import('@/assets/upg-modal-close.svg'))
const Success = defineAsyncComponent(() => import('@/assets/success.svg'))

import { useAppStore } from '@/stores/app'
import { defineAsyncComponent, ref, computed, onMounted, watch } from 'vue'
import { host } from '../../axios.config'
import ModalNew from './ModalNew.vue'
import { useI18n } from 'vue-i18n'
import { solanaWalletService } from '@/services/solana-simple'
import confetti from 'canvas-confetti'

const { t } = useI18n()

const props = defineProps({
  title: String,
  body: String,
  price: Object,
  kind: String,
})

const app = useAppStore()

const modalStatus = ref(null)
const modalTitle = ref(null)
const modalBody = ref(null)
const openModal = ref(false)

// Код для перехода между типами станций
const codeInput = ref('')
const showCodeInput = ref(false)
const codeError = ref('')
const codeSuccessMessage = ref('')
const codeIsValid = ref(false)
const isValidatingCode = ref(false)

// Состояние обработки транзакции для оплаты SOL
const isProcessing = ref(false)
const upgradeSuccess = ref(false)
const upgradedStationType = ref(null)

// Проверяем, требуется ли код при открытии модального окна
function checkIfCodeRequired() {
  if (props.kind !== 'station') {
    showCodeInput.value = false
    return
  }

  const nextStationType = getNextStationType()
  const isTypeChange = (
    nextStationType &&
    nextStationType !== app.user.station_type &&
    app.user.storage_level === 3 &&
    app.user.generation_level === 3
  )

  console.log('🔍 Code check:', {
    currentStation: app.user.station_type,
    nextStationType,
    storageLevel: app.user.storage_level,
    generationLevel: app.user.generation_level,
    isTypeChange,
    storageConfigs: app.stations?.storage_configs?.map(c => ({
      type: c.station_type,
      level: c.level,
      requires_code: c.requires_code
    }))
  })

  if (isTypeChange) {
    // Ищем конфигурацию целевой станции level=1
    const targetConfig = app.stations?.storage_configs?.find(
      config => config.station_type === nextStationType && config.level === 1
    )

    console.log('🎯 Target config:', {
      nextStationType,
      targetConfig,
      requiresCode: targetConfig?.requires_code
    })

    if (targetConfig?.requires_code === true) {
      console.log('✅ Code required - showing input field')
      showCodeInput.value = true
      // НЕ сбрасываем codeError и codeIsValid, если код уже введен
      // Это позволяет сохранить состояние валидации при обновлении данных
      if (!codeInput.value) {
        codeError.value = ''
      }
      return
    }
  }

  showCodeInput.value = false
}

// Проверяем при монтировании и при изменении данных
onMounted(() => {
  checkIfCodeRequired()
})

// Отслеживаем изменения в данных пользователя или станций
watch(
  () => [app.user?.station_type, app.user?.storage_level, app.user?.generation_level, app.stations?.storage_configs],
  () => {
    checkIfCodeRequired()
  },
  { deep: true }
)

const confirm = () => {
  switch (props.kind) {
    case 'station':
      upgradeStation()
      break
    case 'repair':
      repairStation()
      break
    case 'engineer':
      upgrade('engineer')
      break
  }
}

function getNextStationType() {
  const stationTypes = [
    "Boiler house",
    "Coal power plant",
    "Thermal power plant",
    "Geothermal power plant",
    "Nuclear power plant",
    "Thermonuclear power plant",
    "Dyson Sphere",
    "Neutron star",
    "Antimatter",
    "Galactic core",
  ]
  const currentIndex = stationTypes.indexOf(app.user.station_type)
  if (currentIndex < stationTypes.length - 1) {
    return stationTypes[currentIndex + 1]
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

// Валидация формата кода на фронтенде: префикс <Ns> + 6 цифр
function validateCodeFormat(code) {
  const codeRegex = /^(1s|2s|3s|4s|5s|6s|7s|8s|9s|10s)[0-9]{6}$/i
  return codeRegex.test(code.trim())
}

// Извлечение префикса из частично введенного кода
function extractPrefixFromInput(input) {
  const trimmed = input.trim().toLowerCase()
  // Проверяем префиксы от длинных к коротким (10s перед 1s)
  const prefixes = ['10s', '9s', '8s', '7s', '6s', '5s', '4s', '3s', '2s', '1s']
  for (const prefix of prefixes) {
    if (trimmed.startsWith(prefix)) {
      return prefix
    }
  }
  // Если введено минимум 2 символа, пытаемся определить префикс
  if (trimmed.length >= 2) {
    // Проверяем, начинается ли с цифры и 's'
    const match = trimmed.match(/^(\d+)s/)
    if (match) {
      return match[0] // Возвращаем найденный префикс (например, "4s" или "10s")
    }
  }
  return null
}

// Храним последний проверенный код
let lastValidatedCode = ''

// Валидация кода в реальном времени
async function validateCode() {
  const codeUpper = codeInput.value.toUpperCase().trim()
  codeInput.value = codeUpper

  const expectedPrefix = getExpectedPrefix()
  const expectedLength = expectedPrefix ? getExpectedCodeLength(expectedPrefix) : 8
  
  // Если код не изменился и уже был проверен - сохраняем состояние валидности
  if (codeUpper === lastValidatedCode && codeUpper.length === expectedLength) {
    // Восстанавливаем состояние валидности для уже проверенного кода
    if (codeIsValid.value) {
      codeError.value = ''
    }
    return
  }

  // Сбрасываем состояние валидности только если код изменился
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
    return
  }

  // Ранняя проверка префикса (когда введено минимум 2 символа)
  if (expectedPrefix) {
    const codeLower = codeUpper.toLowerCase()
    const expectedLower = expectedPrefix.toLowerCase()

    // Если введено минимум 2 символа, проверяем префикс
    if (codeLower.length >= 2) {
      const inputPrefix = extractPrefixFromInput(codeUpper)

      if (inputPrefix) {
        // Префикс определен (например, "4s" или "10s")
        if (inputPrefix.toLowerCase() !== expectedLower) {
          // Префикс не соответствует ожидаемому
          lastValidatedCode = ''
          codeError.value = t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
          codeSuccessMessage.value = ''
          codeIsValid.value = false
          return
        }
        // Префикс правильный, но код еще неполный - очищаем ошибку и ждем дальнейшего ввода
        if (codeLower.length < expectedLength) {
          codeError.value = ''
          codeSuccessMessage.value = ''
          codeIsValid.value = false
          return
        }
      } else {
        // Префикс еще не определен полностью, но проверяем первую цифру
        const firstChar = codeLower[0]
        if (firstChar && /[0-9]/.test(firstChar)) {
          // Для префиксов 1-9: если первая цифра не та - ошибка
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
          // Для префикса "10s": если введен "1" - это еще ок, но если "2" или другая цифра - ошибка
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

  // Проверка формата (только для полного кода)
  if (codeUpper.length === expectedLength && !validateCodeFormat(codeUpper)) {
    lastValidatedCode = ''
    codeError.value = t('modals.upgrade_modal.invalid_code_format')
    codeSuccessMessage.value = ''
    codeIsValid.value = false
    return
  }

  // Если код неполный (меньше ожидаемой длины), не валидируем дальше
  if (codeUpper.length < expectedLength) {
    // Не очищаем ошибку, если она уже была показана (например, неправильный префикс)
    // Очищаем только если ошибки не было
    if (!codeError.value) {
      codeSuccessMessage.value = ''
    }
    codeIsValid.value = false
    return
  }

  // Финальная проверка префикса для полного кода (на случай, если ранняя проверка пропустила)
  if (expectedPrefix && !codeUpper.toLowerCase().startsWith(expectedPrefix.toLowerCase())) {
    lastValidatedCode = ''
    codeError.value = t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
    codeSuccessMessage.value = ''
    codeIsValid.value = false
    return
  }

  // Проверка на бекенде
  isValidatingCode.value = true
  try {
    const res = await host.post('validate-upgrade-code/', { code: codeUpper })
    lastValidatedCode = codeUpper // Сохраняем проверенный код (даже если невалиден)
    if (res.data.valid) {
      codeIsValid.value = true
      codeError.value = ''
      codeSuccessMessage.value = t('modals.upgrade_modal.valid_code')
    } else {
      codeIsValid.value = false
      codeSuccessMessage.value = ''
      // Проверяем, не связана ли ошибка с несоответствием типа станции
      const backendError = res.data.error || ''
      if (backendError.toLowerCase().includes('does not match target station type')) {
        const expectedPrefix = getExpectedPrefix()
        codeError.value = expectedPrefix
          ? t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
          : t('modals.upgrade_modal.invalid_code')
      } else {
        codeError.value = backendError || t('modals.upgrade_modal.invalid_code')
      }
    }
  } catch (err) {
    lastValidatedCode = codeUpper // Сохраняем код даже при ошибке
    codeIsValid.value = false
    codeSuccessMessage.value = ''
    // Проверяем, не связана ли ошибка с несоответствием типа станции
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

// Computed для определения класса поля ввода
const codeInputClass = computed(() => {
  if (!codeInput.value) {
    return 'code-input'
  }
  // Если код валиден - показываем зеленый
  if (codeIsValid.value) {
    return 'code-input code-input-valid'
  }
  // Если код был проверен и невалиден (даже если codeError сброшен через watch) - показываем красный
  const codeUpper = codeInput.value.toUpperCase().trim()
  if (codeError.value || (lastValidatedCode && lastValidatedCode === codeUpper && !codeIsValid.value)) {
    return 'code-input code-input-invalid'
  }
  return 'code-input code-input-pending'
})

// Computed для динамического placeholder
const codePlaceholder = computed(() => {
  const expectedPrefix = getExpectedPrefix()
  if (expectedPrefix) {
    return `${expectedPrefix}XXXXXX`
  }
  return '1sXXXXXX' // Fallback
})

async function upgradeStation() {
  try {
    // Проверяем, требуется ли код (переход между типами)
    const nextStationType = getNextStationType()
    const isTypeChange = (
      nextStationType &&
      nextStationType !== app.user.station_type &&
      app.user.storage_level === 3 &&
      app.user.generation_level === 3
    )

    // Проверяем настройку целевой станции (требует ли она код)
    let requiresCode = false
    let targetConfig = null
    if (isTypeChange) {
      // Ищем конфигурацию целевой станции level=1
      targetConfig = app.stations?.storage_configs?.find(
        config => config.station_type === nextStationType && config.level === 1
      )
      requiresCode = targetConfig?.requires_code === true
    }

    // Проверяем достаточность ресурсов перед отправкой кода или улучшением
    const requiredEnergy = props.price?.kw || targetConfig?.price_kw || 0
    const requiredTBTC = props.price?.tbtc || targetConfig?.price_tbtc || 0

    if (app.user.energy < requiredEnergy || app.user.tbtc_wallet < requiredTBTC) {
      emit('close', {
        status: 'error',
        title: t('notification.st_error'),
        body: t('notification.insufficient_funds'),
      })
      return
    }

    // Если требуется код, но он не введен или невалиден - показываем ошибку
    if (requiresCode && !codeInput.value) {
      showCodeInput.value = true
      codeError.value = t('modals.upgrade_modal.code_required')
      return
    }

    // Если требуется код, но он невалиден
    if (requiresCode && codeInput.value && !codeIsValid.value) {
      codeError.value = t('modals.upgrade_modal.invalid_code')
      return
    }

    // Отправляем запрос с кодом (если требуется)
    const payload = requiresCode && codeInput.value ? { code: codeInput.value.toUpperCase().trim() } : {}
    
    console.log('🚀 UPGRADE_STATION: Sending request', {
      payload,
      requiresCode,
      codeInput: codeInput.value,
      nextStationType,
      currentStation: app.user.station_type,
      storageLevel: app.user.storage_level,
      generationLevel: app.user.generation_level
    })
    
    const res = await host.post('upgrade-station/', payload)
    
    console.log('✅ UPGRADE_STATION: Response received', {
      status: res.status,
      data: res.data
    })

    if (res.status == 200) {
      console.log('🔄 UPGRADE_STATION: Refreshing user data...')
      await app.initUser()
      
      // Проверяем, что улучшение действительно произошло
      const updatedUser = app.user
      console.log('📊 UPGRADE_STATION: User data after refresh', {
        station_type: updatedUser.station_type,
        storage_level: updatedUser.storage_level,
        generation_level: updatedUser.generation_level,
        building_until: updatedUser.building_until,
        active_upgraded_station_id: updatedUser.active_upgraded_station_id
      })
      
      showCodeInput.value = false
      codeInput.value = ''
      codeError.value = ''
      codeSuccessMessage.value = ''
      codeIsValid.value = false
      lastValidatedCode = ''
      emit('close', {
        status: 'success',
        title: t('notification.st_success'),
        body: t('modals.upgrade_modal.station_upgraded')
      })
    }
  } catch (err) {
    console.log(err)

    // Если требуется код
    if (err.response?.data?.requires_code) {
      showCodeInput.value = true
      codeError.value = err.response?.data?.error || t('modals.upgrade_modal.code_required')
      return
    }

    // Если код невалиден
    const backendError = err.response?.data?.error || ''
    if (backendError.toLowerCase().includes('does not match target station type')) {
      const expectedPrefix = getExpectedPrefix()
      codeError.value = expectedPrefix
        ? t('modals.upgrade_modal.code_prefix_mismatch', { prefix: expectedPrefix })
        : t('modals.upgrade_modal.invalid_code')
      return
    }
    if (backendError?.toLowerCase().includes('code')) {
      codeError.value = backendError
      return
    }

    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: err.response?.data?.error || t('notification.insufficient_funds'),
    })
  }
}

async function repairStation() {
  try {
    const res = await host.post('repair-station/')
    if (res.status == 200) {
      emit('close', {
        status: 'success',
        title: t('notification.st_success'),
        body: t('modals.upgrade_modal.station_repaired'),
      })
    }
  } catch (err) {
    console.log(err)
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: t('notification.insufficient_funds'),
    })
  }
}

async function upgrade(params, eng_side, payment_type = 'energy') {
  try {
    // Оплата энергией (kW) или fBTC токенами
    const res = await host.post(`upgrade-${params}/`, { payment_type })
    if (res.status == 200) {
      await app.initUser()
      switch (params) {
        case 'engineer':
          emit('close', {
            status: 'success',
            title: t('notification.st_success'),
            body: t('modals.upgrade_modal.engineer_hired'),
          })
          break
      }
    }
  } catch (err) {
    console.log(err)
    emit('close', {
      status: 'error',
      title: t('notification.st_error'),
      body: t('notification.insufficient_funds'),
    })
  }
}

const emit = defineEmits(['close'])

// Покупка станции за SOL
const buyWithSOL = async () => {
  if (props.kind !== 'station' || isProcessing.value) return

  // Проверяем подключение Solana кошелька
  if (!app.solanaWallet.isConnected) {
    modalStatus.value = 'warning'
    modalTitle.value = t('notification.st_attention')
    modalBody.value = t('notification.unconnected')
    openModal.value = true
    return
  }

  const nextStationType = getNextStationType()
  if (!nextStationType) {
    modalStatus.value = 'error'
    modalTitle.value = t('notification.st_error')
    modalBody.value = t('modals.upgrade_modal.no_next_station')
    openModal.value = true
    return
  }

  // Получаем конфигурацию целевой станции для получения цены в SOL
  const targetConfig = app.stations?.storage_configs?.find(
    config => config.station_type === nextStationType && config.level === 1
  )

  if (!targetConfig) {
    modalStatus.value = 'error'
    modalTitle.value = t('notification.st_error')
    modalBody.value = t('modals.upgrade_modal.no_next_station')
    openModal.value = true
    return
  }

  // Проверяем достаточность ресурсов перед оплатой SOL
  const requiredEnergy = targetConfig.price_kw || 0
  const requiredTBTC = targetConfig.price_tbtc || 0

  if (app.user.energy < requiredEnergy || app.user.tbtc_wallet < requiredTBTC) {
    modalStatus.value = 'error'
    modalTitle.value = t('notification.st_error')
    modalBody.value = t('notification.insufficient_funds')
    openModal.value = true
    return
  }

  // Проверяем, что для этой станции доступна оплата SOL
  if (!targetConfig.code_bypass_price_sol || targetConfig.code_bypass_price_sol <= 0) {
    modalStatus.value = 'error'
    modalTitle.value = t('notification.st_error')
    modalBody.value = t('modals.upgrade_modal.sol_payment_not_available')
    openModal.value = true
    return
  }

  // Начинаем процесс обработки
  isProcessing.value = true
  upgradeSuccess.value = false
  upgradedStationType.value = null

  try {
    const solPrice = parseFloat(targetConfig.code_bypass_price_sol)
    const recipientAddress = '8F2aYsinzm7hkcR6LBf8Tx5dQStc9h37cFPY8y69Fd4v'

    // Отправляем транзакцию
    const transactionResult = await solanaWalletService.sendSolanaTransaction(
      recipientAddress,
      solPrice,
      { type: 'station_upgrade', station_type: nextStationType }
    )

    if (!transactionResult.success || !transactionResult.signature) {
      isProcessing.value = false
      modalStatus.value = 'error'
      modalTitle.value = t('notification.st_error')
      modalBody.value = transactionResult.error || t('notification.transaction_failed')
      openModal.value = true
      return
    }

    // Отправляем транзакцию на бекенд для верификации
    try {
      const verifyResponse = await host.post('station-upgrade-sol-payment-success/', {
        target_station_type: nextStationType,
        expected_price_sol: solPrice,
        transaction_signature: transactionResult.signature
      })

      if (verifyResponse.status === 200) {
        // После успешной верификации вызываем upgradeStation с sol_payment_signature
        try {
          const upgradeResponse = await host.post('upgrade-station/', {
            sol_payment_signature: transactionResult.signature
          })

          if (upgradeResponse.status === 200) {
            // Сохраняем данные для показа в модалке успеха
            upgradedStationType.value = nextStationType

            // Переключаемся на состояние успеха
            upgradeSuccess.value = true

            // Запускаем confetti анимацию
            confetti({
              particleCount: 100,
              spread: 70,
              origin: { y: 0.6 },
              colors: ['#31ff80', '#fcd909', '#14F195'],
              zIndex: 100001
            })

            await app.initUser()

            // Автоматически закрываем модалку успеха через 3 секунды
            setTimeout(() => {
              upgradeSuccess.value = false
              isProcessing.value = false
              upgradedStationType.value = null
              showCodeInput.value = false
              codeInput.value = ''
              codeError.value = ''
              codeSuccessMessage.value = ''
              codeIsValid.value = false
              lastValidatedCode = ''
              // Закрываем модальное окно без показа стандартного сообщения об успехе
              emit('close')
            }, 3000)
          } else {
            throw new Error(upgradeResponse.data?.error || 'Failed to upgrade station')
          }
        } catch (upgradeErr) {
          console.error('Error upgrading station after SOL payment:', upgradeErr)
          isProcessing.value = false
          upgradeSuccess.value = false
          modalStatus.value = 'error'
          modalTitle.value = t('notification.st_error')
          modalBody.value = upgradeErr.response?.data?.error || t('notification.transaction_failed')
          openModal.value = true
        }
      } else {
        throw new Error(verifyResponse.data?.error || 'Payment verification failed')
      }
    } catch (verifyErr) {
      console.error('Error verifying SOL payment:', verifyErr)
      isProcessing.value = false
      upgradeSuccess.value = false
      modalStatus.value = 'error'
      modalTitle.value = t('notification.st_error')
      modalBody.value = verifyErr.response?.data?.error || t('notification.transaction_failed')
      openModal.value = true
    }
  } catch (err) {
    console.error('Error buying station with SOL:', err)
    isProcessing.value = false
    upgradeSuccess.value = false
    modalStatus.value = 'error'
    modalTitle.value = t('notification.st_error')
    modalBody.value = err.message || t('notification.transaction_failed')
    openModal.value = true
  }
}

// Изображение премиальной станции для модалки
const premiumStationImage = computed(() => {
  // Используем premium_station_type для определения активной премиальной станции
  if (app.user?.premium_station_type) {
    const imageMap = {
      'Hydroelectric Power Plant': 'Hydroelectric power plant.webp',
      'Orbital Power Plant': 'Orbital Power Plant.webp',
      'Singularity Reactor': 'Singularity Reactor.webp',
      'Proton Star': 'Proton Star.webp',
      'Dark Matter': 'Dark Matter.webp',
    }
    const imageName = imageMap[app.user.premium_station_type]
    if (!imageName) return null
    try {
      // Используем тот же подход, что и в StationSlider.vue
      const imageUrl = new URL(`../assets/${imageName}`, import.meta.url).href
      console.log('Premium station image URL:', imageUrl, 'for station:', app.user.premium_station_type)
      return imageUrl
    } catch (error) {
      console.error('Error creating image URL:', error)
      return null
    }
  }
  // Обратная совместимость со старыми флагами
  if (app.user?.has_orbital_station) {
    try {
      return new URL(`../assets/Orbital Power Plant.webp`, import.meta.url).href
    } catch (error) {
      console.error('Error creating orbital station image URL:', error)
      return null
    }
  }
  if (app.user?.has_hydro_station) {
    try {
      return new URL(`../assets/Hydroelectric power plant.webp`, import.meta.url).href
    } catch (error) {
      console.error('Error creating hydro station image URL:', error)
      return null
    }
  }
  return null
})

// Название премиальной станции для заголовка модалки
const premiumStationTitle = computed(() => {
  if (!app.user?.premium_station_type || props.kind !== 'engineer') return null
  return t(`stations.${app.user.premium_station_type}`)
})
</script>

<template>
  <Teleport to="body">
    <ModalNew v-if="openModal" :status="modalStatus" :title="modalTitle" :body="modalBody" @close="openModal = false" />
    <div class="modal-mask" name="modal">
      <div class="modal-wrapper">
        <div class="modal-container">
          <button class="close" @click="emit('close')">
            <Exit style="color: #fff" />
          </button>
          <div class="grouping">
            <!-- Premium station image -->
            <div v-if="premiumStationImage" class="premium-station-image">
              <img :src="premiumStationImage" alt="Premium Station"
                   @error="(e) => { console.error('Image load error:', premiumStationImage, e.target.src); e.target.style.display = 'none'; }"
                   @load="() => console.log('Image loaded successfully:', premiumStationImage)" />
            </div>
            <div class="modal-header">
              <slot name="header">{{ premiumStationTitle || props.title }}</slot>
            </div>
            <div v-if="props.body" class="modal-body">
              <slot name="body"> {{ props.body }} </slot>
            </div>
            <div v-if="props.kind === 'engineer' && app.user?.premium_station_type" class="modal-body premium-station-warning">
              {{ t('modals.upgrade_modal.premium_station_engineer_warning') }}
            </div>
            <!-- Code input field (shown only when changing type) -->
            <div v-if="showCodeInput && props.kind === 'station'" class="code-input-section">
              <label class="code-label">{{ t('modals.upgrade_modal.enter_code') }}</label>
              <input
                v-model="codeInput"
                type="text"
                :class="codeInputClass"
                :placeholder="codePlaceholder"
                @input="validateCode"
                @blur="validateCode"
                @keyup.enter="upgradeStation"
                maxlength="10"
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
                  class="code-discord-link"
                >
                  {{ t('modals.upgrade_modal.energizers_chat') }}
                </a>
              </p>
            </div>
            <div class="price">
              <div v-if="props.price.kw && props.kind !== 'engineer'" class="kw-price">
                <span v-if="props.kind == 'engineer'">{{ app.user?.engineer_level >= 49 ?
                  t('modals.upgrade_modal.cost_in_fbtc') : t('modals.upgrade_modal.cost_in_kw') }}</span>
                <span v-if="props.kind !== 'engineer'">{{ t('modals.upgrade_modal.cost_in_kw') }}</span>
                <span class="font-semibold flex justify-center items-center gap-1">
                  {{ +(+props?.price?.kw).toFixed(6) }}
                  <img v-if="props.kind !== 'engineer'" class="ml-1" src="@/assets/kW.png" width="16px" height="16px" />
                  <img v-if="props.kind == 'engineer' && app.user?.engineer_level < 49" class="ml-1" src="@/assets/kW.png"
                    width="16px" height="16px" />
                  <img v-if="props.kind == 'engineer' && app.user?.engineer_level >= 49" class="ml-1"
                    src="@/assets/sBTC.webp" width="14px" height="14px" />
                </span>
              </div>
              <div v-if="props.price.tbtc && props.kind !== 'engineer'" class="tbtc-price">
                <span>{{ t('modals.upgrade_modal.cost_in_tbtc') }}</span>
                <span class="font-semibold flex gap-1">{{ +(+props?.price?.tbtc).toFixed(6)
                  }}<img class="ml-1" src="@/assets/sBTC.webp" width="16px" height="16px" /></span>
              </div>
              <div v-if="props.kind == 'engineer'" class="eng-container">
                <div
                  v-if="!app.user?.has_hydro_station && !app.user?.has_orbital_station"
                  class="energy-side"
                  :class="{ disabled: !props.price.kw }"
                >
                  <img src="@/assets/kW.png" width="16px" height="16px" />
                  <span>{{ props?.price?.kw }}</span>
                </div>
                <div class="fbtc-side" :class="{ disabled: !props.price.fbtc }">
                  <img src="@/assets/sBTC.webp" width="16px" height="16px" />
                  <span>{{ props?.price?.fbtc }}</span>
                </div>
              </div>
            </div>
            <div class="buttons-group">
              <button v-if="props.kind !== 'engineer'" class="confirm" @click="confirm">{{
                t('modals.upgrade_modal.confirm') }}</button>
              <button
                v-if="props.kind !== 'engineer' && showCodeInput"
                class="buy-sol"
                @click="buyWithSOL"
              >
                <span class="buy-sol-main">{{ t('modals.upgrade_modal.instant_unlock') }}</span>
                <span class="buy-sol-sub">{{ t('modals.upgrade_modal.instant_unlock_sub') }}</span>
              </button>
              <button
                v-if="props.kind == 'engineer' && !app.user?.has_hydro_station && !app.user?.has_orbital_station && !app.user?.premium_station_type"
                class="eng-energy"
                :class="{ disabled: !props.price.kw }"
                @click="upgrade('engineer', 1, 'energy')"
                :disabled="!props.price.kw"
              >
                kW
              </button>
              <button v-if="props.kind == 'engineer'" class="eng-fbtc" :class="{ disabled: !props.price.fbtc }"
                @click="upgrade('engineer', 1, 'fbtc')" :disabled="!props.price.fbtc">sBTC</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal window for SOL transaction processing -->
    <Transition name="fade">
      <div v-if="isProcessing" class="processing-modal-mask" @click.self="false">
        <div class="processing-modal-container" :class="{ 'success-state': upgradeSuccess }">
          <!-- Processing state -->
          <template v-if="!upgradeSuccess">
            <div class="processing-spinner-wrapper">
              <div class="processing-spinner"></div>
              <div class="processing-spinner-ring"></div>
            </div>
            <div class="processing-content">
              <h3 class="processing-title">{{ t('modals.upgrade_modal.processing_upgrade') }}</h3>
              <p class="processing-description">{{ t('modals.upgrade_modal.processing_description') }}</p>
            </div>
            <div class="processing-pulse"></div>
          </template>

          <!-- Success state -->
          <template v-else-if="upgradeSuccess && upgradedStationType">
            <div class="success-animation-wrapper">
              <div class="success-checkmark">
                <Success :width="80" :height="80" style="color: #31ff80" />
              </div>
              <div class="success-rings">
                <div class="success-ring success-ring-1"></div>
                <div class="success-ring success-ring-2"></div>
                <div class="success-ring success-ring-3"></div>
              </div>
            </div>
            <div class="success-content">
              <h3 class="success-title">{{ t('modals.upgrade_modal.upgrade_complete') }}</h3>
              <div class="success-station-info">
                <div class="success-station-name">{{ t(`stations.${upgradedStationType}`) }}</div>
              </div>
            </div>
            <div class="success-particles">
              <div class="particle" v-for="i in 12" :key="i" :style="`--delay: ${i * 0.1}s`"></div>
            </div>
          </template>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
$bar-height: 8px;

.modal-mask {
  position: fixed;
  z-index: 99999;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: table;
  background-color: #00000050;
  transition: opacity 0.3s ease;
  isolation: isolate;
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

      .eng-container {
        width: 100%;
        display: flex;
        align-items: center;

        .energy-side,
        .fbtc-side {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #fff;
          font-size: 16px;
          font-weight: 600;
          gap: 0.2rem;

          &.disabled {
            filter: grayscale(1);
          }
        }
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
        font-weight: 600;
        font-size: 14px;
        transition: all 0.2s ease;

        &:active {
          background: radial-gradient(ellipse 80% 20% at top, #ffffff50, transparent),
            linear-gradient(to bottom, #e2f97490, #00960090);
          transform: scale(0.98);
        }

        &.disabled {
          filter: grayscale(1);
        }
      }

      .eng-energy {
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

        &.disabled {
          filter: grayscale(1);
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

      .eng-fbtc {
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

        &.disabled {
          filter: grayscale(1);
        }
      }
    }
  }
}

.premium-station-image {
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  margin-bottom: 1rem;

  img {
    max-width: 200px;
    max-height: 200px;
    object-fit: contain;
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
  font-weight: 400;
  font-size: 11px;
  color: #8b898b;
  margin: 0 0 10px;
  width: 100%;
}

.premium-station-warning {
  color: #FCD909 !important;
  font-size: 10px !important;
  font-weight: 500 !important;
  line-height: 1.4;
  margin-top: 0.5rem;
  padding: 0.5rem;
  background: rgba(252, 217, 9, 0.1);
  border-radius: 0.5rem;
  border: 1px solid rgba(252, 217, 9, 0.3);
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

.progress-bar {
  width: 90%;
  margin: 0 auto;
  height: $bar-height;
  border-radius: 3px;
  background: linear-gradient(#6fa6d66c, #7db1df54);

  .inner-bar {
    height: 100%;
    border-radius: 3px;
    background: #fff;
    animation: progressAnimation 2s linear forwards;
  }
}

@keyframes progressAnimation {
  from {
    width: 0;
  }

  to {
    width: 100%;
  }
}

.code-input-section {
  width: 100%;
  margin-top: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.code-label {
  color: #fff;
  font-family: 'Inter' !important;
  font-size: 12px;
  font-weight: 500;
}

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

.code-help-text {
  color: #8b898b;
  font-family: 'Inter' !important;
  font-size: 11px;
  margin: 0.5rem 0 0 0;
  text-align: center;
  line-height: 1.5;

  .code-discord-link {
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

// Стили для модального окна обработки транзакции
.processing-modal-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 100000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(8px);
  animation: fadeIn 0.3s ease-out;
}

.processing-modal-container {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 90%;
  max-width: 400px;
  padding: 2.5rem 2rem;
  background: radial-gradient(ellipse 80% 40% at top center, rgba(49, 255, 128, 0.15), transparent),
              linear-gradient(135deg, #10151b 0%, #0a0f14 100%);
  border: 1px solid rgba(49, 255, 128, 0.3);
  border-radius: 1.5rem;
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 40px rgba(49, 255, 128, 0.1);
  overflow: hidden;
}

.processing-spinner-wrapper {
  position: relative;
  width: 80px;
  height: 80px;
  margin-bottom: 1.5rem;
}

.processing-spinner {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 64px;
  height: 64px;
  border: 4px solid rgba(49, 255, 128, 0.2);
  border-top: 4px solid #31ff80;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.processing-spinner-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 80px;
  height: 80px;
  border: 2px solid rgba(49, 255, 128, 0.1);
  border-top: 2px solid rgba(49, 255, 128, 0.4);
  border-radius: 50%;
  animation: spin 1.5s linear infinite reverse;
}

.processing-content {
  text-align: center;
  z-index: 2;
}

.processing-title {
  color: #31ff80;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 20px;
  margin: 0 0 0.75rem 0;
  text-shadow: 0 0 10px rgba(49, 255, 128, 0.5);
  letter-spacing: 0.02em;
}

.processing-description {
  color: rgba(255, 255, 255, 0.7);
  font-family: 'Inter' !important;
  font-weight: 400;
  font-size: 14px;
  line-height: 1.5;
  margin: 0;
}

.processing-pulse {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(49, 255, 128, 0.2) 0%, transparent 70%);
  animation: pulse 2s ease-in-out infinite;
  z-index: 0;
}

.processing-modal-container.success-state {
  border-color: rgba(49, 255, 128, 0.5);
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 60px rgba(49, 255, 128, 0.3);
  background: radial-gradient(ellipse 80% 40% at top center, rgba(49, 255, 128, 0.25), transparent),
              linear-gradient(135deg, #10151b 0%, #0a0f14 100%);
}

.success-animation-wrapper {
  position: relative;
  width: 120px;
  height: 120px;
  margin-bottom: 1.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.success-checkmark {
  position: relative;
  z-index: 3;
  animation: checkmarkScale 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
  filter: drop-shadow(0 0 20px rgba(49, 255, 128, 0.8));
}

.success-rings {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 120px;
  height: 120px;
}

.success-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  border: 2px solid rgba(49, 255, 128, 0.4);
  border-radius: 50%;
  animation: ringExpand 1.5s ease-out infinite;
}

.success-ring-1 {
  width: 80px;
  height: 80px;
  animation-delay: 0s;
}

.success-ring-2 {
  width: 100px;
  height: 100px;
  animation-delay: 0.3s;
}

.success-ring-3 {
  width: 120px;
  height: 120px;
  animation-delay: 0.6s;
}

.success-content {
  text-align: center;
  z-index: 2;
  width: 100%;
}

.success-title {
  color: #31ff80;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 24px;
  margin: 0 0 1.25rem 0;
  text-shadow: 0 0 15px rgba(49, 255, 128, 0.6);
  letter-spacing: 0.02em;
  animation: titleFadeIn 0.5s ease-out 0.3s both;
}

.success-station-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  animation: contentFadeIn 0.6s ease-out 0.5s both;
}

.success-station-name {
  color: #fff;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 20px;
  text-align: center;
  margin-bottom: 0.5rem;
}

.success-message {
  color: rgba(255, 255, 255, 0.8);
  font-family: 'Inter' !important;
  font-weight: 400;
  font-size: 14px;
  text-align: center;
  margin: 0;
}

.success-particles {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
  z-index: 1;
}

.particle {
  position: absolute;
  width: 6px;
  height: 6px;
  background: #31ff80;
  border-radius: 50%;
  opacity: 0;
  animation: particleFloat 2s ease-out infinite;
  animation-delay: var(--delay, 0s);
}

.particle:nth-child(1) { top: 20%; left: 20%; }
.particle:nth-child(2) { top: 30%; left: 80%; }
.particle:nth-child(3) { top: 50%; left: 10%; }
.particle:nth-child(4) { top: 60%; left: 90%; }
.particle:nth-child(5) { top: 80%; left: 30%; }
.particle:nth-child(6) { top: 10%; left: 50%; }
.particle:nth-child(7) { top: 40%; left: 70%; }
.particle:nth-child(8) { top: 70%; left: 20%; }
.particle:nth-child(9) { top: 15%; left: 60%; }
.particle:nth-child(10) { top: 85%; left: 40%; }
.particle:nth-child(11) { top: 25%; left: 15%; }
.particle:nth-child(12) { top: 75%; left: 85%; }

@keyframes spin {
  0% {
    transform: translate(-50%, -50%) rotate(0deg);
  }
  100% {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

@keyframes pulse {
  0%, 100% {
    opacity: 0.4;
    transform: translate(-50%, -50%) scale(1);
  }
  50% {
    opacity: 0.8;
    transform: translate(-50%, -50%) scale(1.2);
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

@keyframes ringExpand {
  0% {
    width: 0;
    height: 0;
    opacity: 1;
  }
  100% {
    width: var(--ring-size, 120px);
    height: var(--ring-size, 120px);
    opacity: 0;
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

@keyframes contentFadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes particleFloat {
  0% {
    opacity: 0;
    transform: translateY(0) scale(0);
  }
  10% {
    opacity: 1;
  }
  90% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translateY(-100px) scale(1);
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>

