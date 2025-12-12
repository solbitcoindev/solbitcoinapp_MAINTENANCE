<script setup>
const Exit = defineAsyncComponent(() => import('@/assets/upg-modal-close.svg'))

import { useAppStore } from '@/stores/app'
import { defineAsyncComponent, ref, computed, onMounted, watch } from 'vue'
import { host } from '../../axios.config'
import ModalNew from './ModalNew.vue'
import { useTelegram } from '@/services/telegram'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = defineProps({
  title: String,
  body: String,
  price: Object,
  kind: String,
})

const app = useAppStore()

const { tg } = useTelegram()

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

// Валидация формата кода на фронтенде
function validateCodeFormat(code) {
  // Формат: 6 символов, только буквы и цифры
  const codeRegex = /^[A-Z0-9]{6}$/
  return codeRegex.test(code.toUpperCase())
}

// Храним последний проверенный код
let lastValidatedCode = ''

// Валидация кода в реальном времени
async function validateCode() {
  const codeUpper = codeInput.value.toUpperCase().trim()
  codeInput.value = codeUpper
  
  // Если код не изменился и уже был проверен - сохраняем состояние валидности
  if (codeUpper === lastValidatedCode && codeUpper.length === 6) {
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
  
  // Проверка формата
  if (!validateCodeFormat(codeUpper)) {
    lastValidatedCode = ''
    codeError.value = t('modals.upgrade_modal.invalid_code_format')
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
      // Сохраняем ошибку, чтобы она не сбрасывалась
      codeError.value = res.data.error || t('modals.upgrade_modal.invalid_code')
    }
  } catch (err) {
    lastValidatedCode = codeUpper // Сохраняем код даже при ошибке
    codeIsValid.value = false
    codeSuccessMessage.value = ''
    // Сохраняем ошибку, чтобы она не сбрасывалась
    codeError.value = err.response?.data?.error || t('modals.upgrade_modal.invalid_code')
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
    if (isTypeChange) {
      // Ищем конфигурацию целевой станции level=1
      const targetConfig = app.stations?.storage_configs?.find(
        config => config.station_type === nextStationType && config.level === 1
      )
      requiresCode = targetConfig?.requires_code === true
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
    const res = await host.post('upgrade-station/', payload)
    
    if (res.status == 200) {
      await app.initUser()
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
    if (err.response?.data?.error?.includes('code') || err.response?.data?.error?.includes('Code')) {
      codeError.value = err.response?.data?.error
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

const emitClose = () => {
  showCodeInput.value = false
  codeInput.value = ''
  codeError.value = ''
  codeSuccessMessage.value = ''
  codeIsValid.value = false
  lastValidatedCode = ''
  emit('close')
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
            <!-- Изображение премиальной станции -->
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
            <!-- Поле ввода кода (показывается только при переходе типа) -->
            <div v-if="showCodeInput && props.kind === 'station'" class="code-input-section">
              <label class="code-label">{{ t('modals.upgrade_modal.enter_code') }}</label>
              <input 
                v-model="codeInput" 
                type="text" 
                :class="codeInputClass"
                :placeholder="t('modals.upgrade_modal.code_placeholder')"
                @input="validateCode"
                @blur="validateCode"
                @keyup.enter="upgradeStation"
                maxlength="6"
                style="text-transform: uppercase;"
              />
              <p v-if="codeError" class="code-error">{{ codeError }}</p>
              <p v-if="codeSuccessMessage && !codeError" class="code-success">{{ codeSuccessMessage }}</p>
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
              <button v-if="props.kind !== 'engineer'" class="cancel" @click="emitClose">{{
                t('modals.upgrade_modal.cancel') }}</button>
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
        width: 70%;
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

      .cancel {
        width: 30%;
        padding: 0.5rem;
        color: #fff;
        border-radius: 5rem;
        box-shadow: 0 0 0 1px #fe3b59;

        &:active {
          background-color: #fe3b59;
        }

        &.disabled {
          filter: grayscale(1);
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
</style>

