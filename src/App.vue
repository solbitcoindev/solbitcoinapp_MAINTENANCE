<script setup>
import { ref, onMounted, watch, onUnmounted, onBeforeMount, computed } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import MainNav from '@/components/MainNav.vue'
// PreLoader теперь маршрутизируется через /preload
import { useAppStore } from './stores/app'
import { host } from '../axios.config'
// TON UI отключён на время регистрации/без TON интеграции
// import {
//   useIsConnectionRestored,
//   useTonAddress,
//   useTonConnectUI,
//   useTonWallet,
// } from '@townsquarelabs/ui-vue'
// import { Address, JettonMaster, TonClient } from '@ton/ton'
import { useTabsStore } from './stores/tabs'
import { useTelegram } from './services/telegram'
// import { useSmartPolling } from './composables/useSmartPolling'
import axios from 'axios'
import { usePeriodicCheck } from './composables/usePeriodicCheck'
import { useGeneratePayload } from './composables/useGeneratePayload'
import { useI18n } from 'vue-i18n'
import InfoModal from './components/InfoModal.vue'
import PreLoader from './views/PreLoader.vue'
import { TECH_MAINTENANCE } from '@/config/maintenance'

// Убрана зависимость от типа устройства (ПК/мобильный)
const isUpdateModalOpen = ref(false)
const app = useAppStore()
const { t } = useI18n()
const loading = ref(false)
const tabs = useTabsStore()
const { generatePayload } = useGeneratePayload()
// const { tonConnectUI, setOptions } = useTonConnectUI()
const route = useRoute()
const router = useRouter()
const isAuthRoute = computed(() => route.path === '/auth')
const isPreloadRoute = computed(() => route.path === '/preload')
const isMaintenance = computed(() => TECH_MAINTENANCE)
const { tg, initUpdate, setUpdate, fetchUpdateMarker, normalizeMarker } = useTelegram()
// const connectedAddressString = useTonAddress(false)
// const connectionRestored = useIsConnectionRestored()
// const wallet = useTonWallet()
let controller = null

// async function getJettonWalletAddress(contract, wallet) {
//   const client = new TonClient({
//     apiKey: '90ff1e63f54f82220c606905fd294f2c0253abf4a16d7bfa159c1c0c48252167',
//     endpoint: 'https://toncenter.com/api/v2/jsonRPC',
//   })
//   const jettonMaster = client.open(JettonMaster.create(Address.parse(contract)))
//   const userJettonWalletAddress = await jettonMaster.getWalletAddress(Address.parse(wallet))
//   return userJettonWalletAddress
// }

const handleProgressComplete = () => {}

// Проверка устройства удалена — приложение работает везде
// const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function checkForUpdates() {
  try {
    const storedMarker = normalizeMarker(localStorage.getItem('updDate'))
    const latestMarker = normalizeMarker(await fetchUpdateMarker())

    if (!latestMarker) {
      if (!storedMarker) {
        setUpdate(new Date().toISOString())
      }
      return
    }

    if (!storedMarker) {
      setUpdate(latestMarker)
      return
    }

    if (storedMarker === latestMarker || isUpdateModalOpen.value) {
      return
    }

    setUpdate(latestMarker)
    app.clearAsicsCache()
    isUpdateModalOpen.value = true
    setTimeout(() => {
      window.location.reload()
    }, 5000)
  } catch (error) {
    console.error('Не вдалося перевірити оновлення:', error);
  }
}

async function loadInitialData() {
  if (controller) {
    controller.abort()
  }
  controller = new AbortController()
  const { signal } = controller;

  // Всегда сбрасываем прогресс в 0 для запуска анимации
  app.setLoadingProgress(0)

  try {
    console.log('🔄 Starting initial data loading with progress bar...')

    // Проверяем наличие токена перед инициализацией пользователя
    const token = localStorage.getItem('auth_token')
    if (token) {
      console.log('🔄 Token found, initializing user...')
      await app.initUser()
    } else {
      console.log('⚠️ No token found, skipping user initialization')
    }
    app.setLoadingProgress(10)
    app.setLoadingProgress(25)

    const promises = []
    const promiseTypes = []

    // Проверяем, нужно ли загружать роадмап
    if (!app.roadmap || Object.keys(app.roadmap).length === 0) {
      promises.push(host.get('roadmap-items/', { signal }));
      promiseTypes.push('roadmap')
    } else {
      console.log('📊 Roadmap already loaded, skipping...')
    }

    // Всегда загружаем dashboard данные
    promises.push(host.get('dashboard-info/', { signal }));
    promiseTypes.push('dashboard_info')
    promises.push(host.get(`all-charts-dashboard/?filter_type=all_time`, { signal }));
    promiseTypes.push('all_charts')

    // Внешние TON-запросы отключены
    // TON-адреса отключена: пропускаем кошелёк и jettons

    console.log('🔄 Making API requests...')
    const initialResults = await Promise.allSettled(promises)
    app.setLoadingProgress(50)

    initialResults.forEach((result, index) => {
      const type = promiseTypes[index]
      if (result.status === 'fulfilled' && result.value.status === 200) {
        console.log(`✅ ${type} data loaded successfully`)
        switch (type) {
          case 'roadmap':
            app.roadmap = result.value.data
            console.log('📊 Roadmap data set:', result.value.data)
            break
          case 'dashboard_info':
            app.setDashboardInfo(result.value.data)
            break
          case 'all_charts':
            app.setDashboard(result.value.data)
            break
          // TON branches removed
          case 'ton_balance':
            app.setSolBalance(result.value.data?.balance)
            break
          case 'jettons':
            app.setJettons(result.value.data?.balances)
            break
        }
      } else {
        console.error(`❌ Failed to load ${type}:`, result.reason)
      }
    })

    // Загрузка ASIC отключена (TON внешний сервис)
    app.setLoadingProgress(90)
    console.log('✅ Initial data loading completed')
  } catch (err) {
    console.error('❌ Error during initial data loading:', err)
  } finally {
    app.setLoadingProgress(100)
    controller = null
  }
}

// Функция для загрузки данных фонового прелоадера (только роадмап)
async function loadBackgroundPreloaderData() {
  // Проверяем, есть ли уже данные роадмапа
  if (app.roadmap && Object.keys(app.roadmap).length > 0) {
    console.log('📊 Roadmap data already exists, skipping background load')
    return
  }

  try {
    console.log('🔄 Loading roadmap data for background preloader...')
    const response = await host.get('roadmap-items/')

    if (response.status === 200 && response.data) {
      app.roadmap = response.data
      console.log('✅ Background roadmap data loaded successfully')
      console.log('📊 Roadmap items count:', Object.keys(response.data).length)
    } else {
      console.warn('⚠️ Invalid roadmap response for background preloader')
    }
  } catch (error) {
    console.error('❌ Error loading background roadmap data:', error)
    console.error('❌ Response status:', error?.response?.status)
    console.error('❌ Response data:', error?.response?.data)
  }
}

// const {
//   data: upd_data,
// } = useSmartPolling('/updDate.json', {
//   initialInterval: 5000,     // Початкові n секунди
//   maxInterval: 10000,        // Максимум 30 секунд
//   backoffMultiplier: 2,    // Множник збільшення
//   unchangedThreshold: 1,      // Після 3 незмін збільшуємо інтервал
//   checkLastModified: true
// })

onBeforeMount(() => {
  initUpdate()
})

onMounted(async () => {
  const updateChecker = usePeriodicCheck(checkForUpdates, 7500);
  updateChecker.start();

  tg?.setHeaderColor('#000')


  // Проверяем аутентификацию перед загрузкой данных
  const token = localStorage.getItem('auth_token')
  const refreshToken = localStorage.getItem('refresh_token')

  console.log('🚀 App mounted - Token exists:', !!token, 'Refresh token exists:', !!refreshToken)
  console.log('🚀 Current route:', route.path)

  if (token && refreshToken) {
    try {
      // Данные грузим в фоне только для аутентифицированных пользователей
      await loadInitialData()
    } catch (error) {
      console.error('❌ Error during initial data loading:', error)
      // Если произошла ошибка при загрузке данных, проверяем токены
      if (error?.response?.status === 401 || error?.response?.status === 403) {
        console.log('🔑 Token validation failed, clearing tokens')
        localStorage.removeItem('auth_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('auth_scheme')
        // Перенаправляем на авторизацию только если мы не на странице авторизации
        if (route.path !== '/auth') {
          router.push('/auth')
        }
      }
    }
  } else {
    console.log('⚠️ No valid tokens found, checking if we need background data...')

    // Загружаем данные для фонового прелоадера на странице авторизации
    if (route.path === '/auth') {
      console.log('🔄 Loading background preloader data on mount...')
      try {
        await loadBackgroundPreloaderData()
      } catch (error) {
        console.error('❌ Error loading background preloader data on mount:', error)
      }
    }

    // Также загружаем данные роадмапа при первом посещении сайта
    if (!app.roadmap || Object.keys(app.roadmap).length === 0) {
      console.log('🔄 Loading initial roadmap data for first visit...')
      try {
        await loadBackgroundPreloaderData()
      } catch (error) {
        console.error('❌ Error loading initial roadmap data:', error)
      }
    }
  }
  return
})

// Если попадаем на /auth — всегда выключаем прелоадер
watch(() => route.path, async (newPath, oldPath) => {
  console.log('🔄 Route changed from', oldPath, 'to', newPath)

  // Если переходим на /preload и у нас есть токены
  if (newPath === '/preload') {
    const token = localStorage.getItem('auth_token')
    const refreshToken = localStorage.getItem('refresh_token')

    if (token && refreshToken) {
      console.log('🔄 Authenticated user on preload page, starting full data loading...')
      try {
        // Всегда запускаем полную загрузку данных с прогресс-баром для авторизованных пользователей
        await loadInitialData()
      } catch (error) {
        console.error('❌ Error loading data for preloader:', error)
      }
    }
  }

  // Если переходим на /auth, загружаем данные для фонового прелоадера
  if (newPath === '/auth') {
    console.log('🔄 Loading background preloader data for auth page...')
    try {
      // Загружаем только роадмап для фонового прелоадера
      await loadBackgroundPreloaderData()
    } catch (error) {
      console.error('❌ Error loading background preloader data:', error)
    }
  }
})

// Watch for route changes to restore navigation
watch(() => route.path, (newPath) => {
  // If we're not on callback pages, restore navigation
  if (newPath !== '/callback' && newPath !== '/phantom-connect') {
    const menuElement = document.querySelector('.menu')
    if (menuElement) {
      // @ts-ignore
      menuElement.style.display = 'flex'
      // @ts-ignore
      menuElement.style.visibility = 'visible'
      // @ts-ignore
      menuElement.style.opacity = '1'
      console.log('App: Navigation restored on route change to', newPath)
    }
  }
})

// Убираем авто-редирект на /register

onUnmounted(() => {
  if (controller) {
    controller.abort()
  }
})
</script>

<template>
  <InfoModal v-if="isUpdateModalOpen" @close="isUpdateModalOpen = false">
    <template #header>
      {{ t('modals.update.title') }}
    </template>
    <template #modal-body>
      {{ t('modals.update.body') }}
    </template>
  </InfoModal>
  <main v-if="isMaintenance" class="game">
    <div class="relative w-screen h-screen overflow-hidden">
      <PreLoader :key="'maintenance-preloader'" />
    </div>
  </main>
  <main v-else-if="isAuthRoute || isPreloadRoute" class="game">
    <div class="relative w-screen h-screen overflow-hidden">
      <div :class="['absolute inset-0 transition-all', isAuthRoute ? 'blurred' : '']">
        <PreLoader :asBackdrop="isAuthRoute" />
      </div>
      <div v-if="isAuthRoute" class="absolute inset-0 z-10 flex items-center justify-center p-6">
        <div class="auth-overlay">
          <RouterView />
        </div>
      </div>
    </div>
  </main>
  <main v-else class="game">
    <!-- <main v-if="!loading" class="game"> -->
    <!-- <main class="game"> -->
    <div class="page">
      <RouterView v-slot="{ Component, route }">
        <Suspense>
          <component :is="Component" :key="route.path" />
          <template #fallback>
            <div style="display: flex; justify-content: center; align-items: center; height: 100vh; color: white;">
              Loading...
            </div>
          </template>
        </Suspense>
      </RouterView>
    </div>
    <MainNav />
  </main>

</template>

<style lang="scss" scoped>
.blurred {
  filter: blur(8px) saturate(90%);
  pointer-events: none;
}

.auth-overlay {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.error-notice {
  position: relative;
  height: 100vh;
  width: 100vw;
  background:
    url('@/assets/energizer_bg.svg') no-repeat bottom right,
    linear-gradient(45deg, #000, #161616);
  background-size: contain;
  display: flex;
  flex-direction: column;
  font-family: 'Inter' !important;
  justify-content: center;
  align-items: center;

  &:before,
  & :after {
    content: '';
    display: block;
    position: absolute;
    width: 1px;
    height: 1px;
    border-radius: 100%;
    opacity: 0.6;
  }

  &:before {
    box-shadow: 0 0 30vmax 30vmax #f00;
    animation:
      hue 5s 0s linear infinite,
      move1 10s 0s linear infinite;
  }

  &:after {
    box-shadow: 0 0 30vmax 30vmax #0ff;
    animation:
      hue 5s 0s linear infinite,
      move2 20s 0s linear infinite;
  }

  @keyframes hue {
    0% {
      filter: hue-rotate(0deg);
    }

    100% {
      filter: hue-rotate(360deg);
    }
  }

  @keyframes move1 {
    0% {
      top: 0vh;
      left: 50vw;
    }

    25% {
      left: 0vw;
    }

    50% {
      top: 100vh;
    }

    75% {
      left: 100vw;
    }

    100% {
      top: 0vh;
      left: 50vw;
    }
  }

  @keyframes move2 {
    0% {
      top: 50vh;
      left: 100vw;
    }

    25% {
      top: 100vh;
    }

    50% {
      left: 0vw;
    }

    75% {
      top: 0vh;
    }

    100% {
      top: 50vh;
      left: 100vw;
    }
  }
}

// Force show navigation globally
:global(.menu) {
  display: flex !important;
  visibility: visible !important;
  opacity: 1 !important;
}
</style>
