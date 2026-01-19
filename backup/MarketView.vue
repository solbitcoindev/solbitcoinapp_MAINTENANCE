<script setup>
import { defineAsyncComponent, onMounted, onUnmounted, ref, computed } from 'vue'
// const UpTrend = defineAsyncComponent(() => import('@/assets/up-trend.svg'))
// const DownTrend = defineAsyncComponent(() => import('@/assets/down-trend.svg'))
const PancakeSwap = defineAsyncComponent(() => import('@/assets/pancakeswap.svg'))
const Raydium = defineAsyncComponent(() => import('@/assets/raydium.svg'))
import { useTelegram } from '@/services/telegram'
import axios from 'axios'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import InfoModal from '@/components/InfoModal.vue'
import CryptoBrowserModal from '@/components/CryptoBrowserModal.vue'
import { shouldShowCryptoBrowserNotification } from '@/utils/browserDetector'


const app = useAppStore()
const { tg } = useTelegram()
const { t } = useI18n()

// Модальное окно для Trade кнопок
const showTradeModal = ref(false)
// Модальное окно для уведомления о крипто-браузере
const showCryptoBrowserModal = ref(false)

// Ссылки на соцсети из переменных окружения (как в HomeView)
const twitterLink = import.meta.env.VITE_SOCIAL_TWITTER_URL || 'https://x.com/sBTC_x'
const discordLink = import.meta.env.VITE_SOCIAL_DISCORD_URL || 'https://discord.gg/vqyG2r2G'

// Обработчик закрытия модального окна
const handleTradeModalClose = (e) => {
  if (e?.check) {
    // Нажата кнопка Discord - открываем ссылку
    if (typeof window !== 'undefined') {
      window.open(discordLink, '_blank', 'noopener,noreferrer')
    }
  }
  showTradeModal.value = false
}

// Обработчик попытки покупки (проверка браузера)
const handleTradeClick = () => {
  // Проверяем, нужно ли показывать уведомление о крипто-браузере
  // forceShow = true - всегда показываем при попытке покупки
  if (shouldShowCryptoBrowserNotification(true)) {
    showCryptoBrowserModal.value = true
    return
  }
  // Если все ок, показываем обычную модалку
  showTradeModal.value = true
}

// Обработчик закрытия модалки крипто-браузера
const handleCryptoBrowserModalClose = () => {
  showCryptoBrowserModal.value = false
}

const raydiumFBTCPrice = ref(0)
const raydiumKwPrice = ref(0)
let controller = null

// Соотношения для расчета цен (только Raydium)
const KW_PER_SOL = 457000 // 1 SOL = 457000 kW
// const SBTC_PER_SOL = 1600 // 1 SOL = 1600 sBTC (временно не используется - статичная цена)

// Курс SOL/USD
const solPriceUsd = ref(0)
const SOL_PRICE_CACHE_KEY = 'sol_price_cache'
const SOL_PRICE_UPDATE_INTERVAL = 300000 // 5 минут
let solPriceUpdateInterval = null

// Загрузить курс SOL из кеша
function loadSolPriceFromCache() {
  try {
    const cached = localStorage.getItem(SOL_PRICE_CACHE_KEY)
    if (cached) {
      const { price, timestamp } = JSON.parse(cached)
      const now = Date.now()
      const cacheAge = now - timestamp

      // Если кеш не старше 5 минут, используем его
      if (cacheAge < SOL_PRICE_UPDATE_INTERVAL) {
        console.log('📦 Loading SOL price from cache:', { price, cacheAge: Math.round(cacheAge / 1000) + 's' })
        return price
      }
    }
  } catch (e) {
    console.warn('⚠️ Failed to load SOL price from cache:', e)
  }
  return null
}

// Сохранить курс SOL в кеш
function saveSolPriceToCache(price) {
  try {
    const cacheData = {
      price,
      timestamp: Date.now()
    }
    localStorage.setItem(SOL_PRICE_CACHE_KEY, JSON.stringify(cacheData))
    console.log('💾 SOL price saved to cache:', price)
  } catch (e) {
    console.warn('⚠️ Failed to save SOL price to cache:', e)
  }
}

// Функция для получения курса SOL из CoinGecko API
async function fetchSolPrice(useCache = true) {
  // Загружаем из кеша, если запрошено
  if (useCache) {
    const cachedPrice = loadSolPriceFromCache()
    if (cachedPrice !== null) {
      solPriceUsd.value = cachedPrice
      console.log('✅ Using cached SOL price:', cachedPrice, 'USD')
      return
    }
  }

  try {
    console.log('🔄 Fetching SOL price from CoinGecko...')
    // Используем CoinGecko API для получения курса SOL
    const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd', {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    })

    if (!response.ok) {
      throw new Error(`CoinGecko API error: ${response.status}`)
    }

    const data = await response.json()
    const price = data?.solana?.usd

    if (price && price > 0) {
      const oldPrice = solPriceUsd.value
      solPriceUsd.value = price
      saveSolPriceToCache(price)

      if (oldPrice !== price) {
        console.log('✅ SOL price updated:', { old: oldPrice, new: price })
      } else {
        console.log('✅ SOL price unchanged:', price, 'USD')
      }
    } else {
      throw new Error('Invalid price data from CoinGecko')
    }
  } catch (error) {
    console.error('❌ Error fetching SOL price:', error)
    // При ошибке используем цену из app.prices как fallback
    const fallbackPrice = app.prices?.['SOL'] || 0
    if (fallbackPrice > 0) {
      solPriceUsd.value = fallbackPrice
      console.log('⚠️ Using fallback SOL price from app.prices:', fallbackPrice)
    }
  }
}

// Запустить периодическое обновление курса SOL
function startSolPriceUpdateInterval() {
  // Очищаем существующий интервал
  if (solPriceUpdateInterval) {
    clearInterval(solPriceUpdateInterval)
  }

  console.log('🔄 Starting SOL price update interval (5min)')

  // Обновляем курс каждые 5 минут (без использования кеша)
  solPriceUpdateInterval = setInterval(() => {
    fetchSolPrice(false) // false = не использовать кеш, загружать свежий курс
  }, SOL_PRICE_UPDATE_INTERVAL)
}

// Остановить периодическое обновление курса SOL
function stopSolPriceUpdateInterval() {
  if (solPriceUpdateInterval) {
    clearInterval(solPriceUpdateInterval)
    solPriceUpdateInterval = null
    console.log('⏹️ Stopped SOL price update interval')
  }
}

// Рассчитываем цену за 1000 kW в долларах (Raydium)
const kwPriceUsd = computed(() => {
  if (!solPriceUsd.value || solPriceUsd.value === 0) return 0
  // (1000 kW / 457000 kW) * цена_SOL_USD = цена за 1000 kW в USD
  return (1000 / KW_PER_SOL) * solPriceUsd.value
})

// Рассчитываем цену за 1 sBTC в долларах (Raydium)
// Временно закомментировано - используем статичное значение
// const sbtcPriceUsd = computed(() => {
//   if (!solPriceUsd.value || solPriceUsd.value === 0) return 0
//   // (1 sBTC / 1600 sBTC) * цена_SOL_USD = цена за 1 sBTC в USD
//   return (1 / SBTC_PER_SOL) * solPriceUsd.value
// })
const sbtcPriceUsd = computed(() => {
  return 0.10 // Статичное значение
})

const direct = (link) => {
  if (link.includes('t.me')) {
    return tg?.openTelegramLink(link)
  }
  // Для внешних ссылок (Twitter, Discord) используем window.open
  if (typeof window !== 'undefined') {
    window.open(link, '_blank', 'noopener,noreferrer')
  }
}

let intervalId

const fetchData = async () => {
  let controller1 = new AbortController()
  let controller2 = new AbortController()

  const promises = [
    // Первый запрос
    axios.get('https://api.ston.fi/v1/assets/EQBhF8jWase_Cn1dNTTe_3KMWQQzDbVw_lUUkvW5k6s61ikb', {
      signal: controller1.signal
    }),

    // Второй запрос
    axios.get('https://api.ston.fi/v1/assets/EQBOqBiArR45GUlifxdzZ40ZahdVhjtU7GjY-lVtqruHvQEc', {
      signal: controller2.signal
    })
  ]

  const results = await Promise.allSettled(promises)

  // Обработка результатов
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      switch (index) {
        case 0:
          raydiumKwPrice.value = result.value?.data?.asset?.dex_usd_price
          break
        case 1:
          raydiumFBTCPrice.value = result.value?.data?.asset?.dex_usd_price
          break
      }
    } else {
      console.error(`Ошибка в запросе ${index + 1}:`, result.reason)
    }
  })

  // Очистка контроллеров
  controller1 = null
  controller2 = null
}

const startInterval = () => {
  intervalId = setInterval(fetchData, 10000)
}

const stopInterval = () => {
  clearInterval(intervalId)
}

onMounted(() => {
  // window.addEventListener('focus', startInterval())
  // window.addEventListener('blur', stopInterval())
  fetchData()
  startInterval()

  // Загружаем курс SOL при монтировании компонента
  fetchSolPrice(true) // true = использовать кеш если доступен
  startSolPriceUpdateInterval()
})

onUnmounted(() => {
  clearInterval(intervalId)
  window.removeEventListener('focus', startInterval())
  window.removeEventListener('blur', stopInterval())
  stopSolPriceUpdateInterval()
  if (controller) {
    controller.abort()
  }
})
</script>

<template>
  <div class="screen-box">
    <h1 class="title">{{ t('market.title') }}</h1>

    <div class="market-grid">
      <div class="item">
        <span class="comm">{{ t('common.comming') }}</span>
        <div class="label-group" style="filter: blur(3px); opacity: 0.5">
          <span class="label-text">{{ t('market.rate', { pair: "kW/SOL" }) }}
            <PancakeSwap :width="14" /> PancakeSwap
          </span>
        </div>
        <div class="price-group" style="filter: blur(3px); opacity: 0.5">
          <div class="indicator-row">
            <!-- <UpTrend /> -->
            <!-- <h3>${{ +(+dedustKWPrice * 1000)?.toFixed(6) || '0.000000' }}</h3> -->
            <h3>$0.0000</h3>
            <!-- <p>{{ t('market.per_k') }}</p> -->
          </div>
          <button class="trade-btn">
            {{ t('market.trade_btn') }}<img src="@/assets/kW_token.png" width="18px" height="18px" />
          </button>
        </div>
      </div>
      <div class="item">
        <div class="label-group">
          <span class="label-text">{{ t('market.rate', { pair: "kW/SOL" }) }}
            <Raydium :width="14" />Raydium
          </span>
        </div>
        <div class="price-group">
          <div class="indicator-row" style="line-height: 22px;">
            <!-- <DownTrend /> -->
            <h3>${{ kwPriceUsd.toFixed(4) || '0.0000' }}</h3>
            <p>{{ t('market.per_k') }}</p>
          </div>
          <button class="trade-btn" @click="handleTradeClick">{{ t('market.trade_btn') }}<img src="@/assets/kW_token.png" width="18px" height="18px" /></button>
        </div>
      </div>
      <div class="item">
        <div class="label-group">
          <span class="comm">{{ t('common.comming') }}</span>
          <span class="label-text" style="filter: blur(3px); opacity: 0.5">
            {{ t('market.rate', { pair: "sBTC/SOL" }) }}
            <PancakeSwap :width="14" /> PancakeSwap
          </span>
        </div>
        <div class="price-group" style="filter: blur(3px); opacity: 0.5">
          <div class="indicator-row">
            <!-- <UpTrend /> -->
            <h3>$0.0000</h3>
          </div>
          <button class="trade-btn">
            {{ t('market.trade_btn') }}
            <img src="@/assets/sBTC.png" width="18px" height="18px" />
          </button>
        </div>
      </div>
      <div class="item">
        <div class="label-group">
          <span class="label-text">{{ t('market.rate', { pair: "sBTC/SOL" }) }}
            <Raydium :width="14" />Raydium
          </span>
        </div>
        <div class="price-group">
          <div class="indicator-row">
            <!-- <UpTrend /> -->
            <h3>${{ sbtcPriceUsd.toFixed(4) || '0.0000' }}</h3>
          </div>
          <button class="trade-btn" @click="handleTradeClick">{{
              t('market.trade_btn') }} <img src="@/assets/sBTC.webp" width="18px" height="18px" /></button>
        </div>
      </div>
      <button class="view-btn" disabled>
        {{ t('market.look_chart_btn', { pair: "sBTC/SOL" }) }}
      </button>
      <button class="view-btn" disabled>
        {{ t('market.look_chart_btn', { pair: "kW/SOL" }) }}
      </button>
      <div class="item comming">
        <span>{{ t('market.more_dex') }}</span>
      </div>
      <button class="check-news" @click="direct(twitterLink)">{{ t('market.check_news_btn') }}</button>
    </div>

    <!-- Модальное окно для Trade кнопок -->
    <InfoModal
      v-if="showTradeModal"
      @close="handleTradeModalClose"
      confirm-label="Discord"
    >
      <template #header>
        Coming Soon
      </template>
      <template #modal-body>
        Listing will be available soon, stay tuned for project updates.
      </template>
    </InfoModal>

    <!-- Модальное окно для уведомления о крипто-браузере -->
    <CryptoBrowserModal
      v-if="showCryptoBrowserModal"
      @close="handleCryptoBrowserModalClose"
    />
  </div>
</template>

<style lang="scss" scoped>
.screen-box {
  position: absolute;
  top: 0;
  width: 100%;
  height: 100vh;
  background: radial-gradient(ellipse 90% 50% at top right, #ffbe3150, transparent) #000;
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

.market-grid {
  display: grid;
  width: 90%;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.7rem;

  .item {
    position: relative;
    width: 100%;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    background: #151408;
    border: 1px solid #ffffff25;
    border-radius: 1rem;
    padding: 0.5rem 1rem;
    gap: 0.5rem;
    overflow: hidden;

    .comm {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      color: #fff;
      font-family: 'Inter' !important;
      font-weight: 700;
      font-size: 20px;
      text-align: center;
      width: 100%;
    }

    .label-group {
      display: flex;

      .label-text {
        color: #fff;
        font-family: 'Inter' !important;
        font-weight: 700;
        font-size: 2.3vw;
        display: flex;
        align-items: center;
        justify-content: center;
        text-wrap: nowrap;
        gap: 0.2rem;
      }
    }

    .price-group {
      display: flex;
      flex-direction: column;
      width: 100%;

      .indicator-row {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0;

        h3 {
          color: #fff;
          font-family: 'Inter' !important;
          font-weight: 700;
          font-size: 27px;
        }

        p {
          color: #ffffff50;
          font-family: 'Inter' !important;
          font-weight: 600;
          font-size: 12px;
        }
      }

      button {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 0.5rem;
        font-family: 'Inter' !important;
        font-size: clamp(11px, 4vw, 16px);
        font-weight: 600;
        height: 30px;
        width: 100%;
        border-radius: 5px;
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd909, #fea400);

        &:active {
          background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
            linear-gradient(to bottom, #fcd90990, #fea40090);
        }
      }
    }
  }

  .view-btn {
    grid-column: span 2 / span 2;
    font-family: 'Inter' !important;
    font-size: clamp(11px, 5vw, 18px);
    font-weight: 700;
    height: 38px;
    width: 100%;
    border-radius: 0.8rem;
    background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
      linear-gradient(to bottom, #fcd909, #fea400);

    &:active {
      background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
        linear-gradient(to bottom, #fcd90990, #fea40090);
    }
  }

  .comming {
    position: relative;
    grid-column: span 2 / span 2;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    width: 100%;
    padding: 1rem 3rem;
    background:
      linear-gradient(to bottom, #15140890, #15140890),
      url('@/assets/comming-trend.svg') no-repeat center,
      linear-gradient(to bottom, #fcd90925, #fea40025);
    background-size: cover;

    span {
      color: #fff;
      font-family: 'Inter' !important;
      font-size: clamp(11px, 5vw, 24px);
      font-weight: 700;
    }
  }

  .check-news {
    grid-column: span 2 / span 2;
    font-family: 'Inter' !important;
    font-size: clamp(11px, 5vw, 24px);
    font-weight: 700;
    height: 69px;
    width: 100%;
    padding-left: 5rem;
    border-radius: 0.8rem;
    background:
      url('@/assets/btn-paper.png') no-repeat left,
      radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
      linear-gradient(to bottom, #fcd909, #fea400);

    &:active {
      background:
        url('@/assets/btn-paper.png') no-repeat left,
        radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
        linear-gradient(to bottom, #fcd90990, #fea40090);
    }
  }
}
</style>
