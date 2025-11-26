<script setup>
import { defineAsyncComponent, onMounted, onUnmounted, ref, computed } from 'vue'
// const UpTrend = defineAsyncComponent(() => import('@/assets/up-trend.svg'))
// const DownTrend = defineAsyncComponent(() => import('@/assets/down-trend.svg'))
const Raydium = defineAsyncComponent(() => import('@/assets/raydium.svg'))
import { useTelegram } from '@/services/telegram'
import axios from 'axios'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import InfoModal from '@/components/InfoModal.vue'


const app = useAppStore()
const { tg } = useTelegram()
const { t } = useI18n()

// Модальное окно для Trade кнопок
const showTradeModal = ref(false)
const showStarterPackModal = ref(false)

// Переключение между Mint и P2P Market
const isMintMode = ref(true)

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

const imagePathGems = (path) => {
  if (!path) return null
  const com = computed(() => {
    // Remove @/ prefix if present
    const cleanPath = path.replace(/^@\//, '')
    const fileName = cleanPath.replace(/.*\//, '')
    return new URL(`../assets/market/${fileName}`, import.meta.url).href
  })
  return com
}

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

    <div class="market-toggle-panel">
      <div class="market-toggle-container">
        <button
          class="market-toggle-btn"
          :class="{ active: isMintMode }"
          @click="isMintMode = true"
        >
          {{ t('market.mint') }}
        </button>
        <button
          class="market-toggle-btn"
          :class="{ active: !isMintMode }"
          @click="isMintMode = false"
        >
          {{ t('market.p2p_market') }}
        </button>
      </div>
    </div>

    <div class="market-grid">
      <div class="special-offers-header">
        <h2 class="special-offers-title">Special Offers</h2>
        <span class="special-offers-count">1 Item</span>
      </div>
      <div class="starter-pack-item has-purple-stroke">
        <div class="starter-pack-info-icon" @click="showStarterPackModal = true">i</div>
        <div class="starter-pack-picture">
          <img :src="imagePathGems('@/assets/market/Starter_pack.webp')?.value" class="starter-pack-image" alt="Starter Pack" />
        </div>
        <div class="starter-pack-info">
          <span class="starter-pack-type">Starter Pack</span>
          <span class="starter-pack-description">{{ t('gems.starter_pack_benefit_1') }}</span>
          <span class="starter-pack-description">{{ t('gems.starter_pack_benefit_2') }}</span>
          <span class="starter-pack-description">{{ t('gems.starter_pack_benefit_3') }}</span>
          <span class="starter-pack-description">{{ t('gems.starter_pack_benefit_4') }}</span>
        </div>
        <button class="starter-pack-buy-btn btn-purple" @click="showStarterPackModal = true">
          <span>{{ t('common.buy') }}</span>
          <span class="starter-pack-price">
            <img src="@/assets/TON.png" width="14px" height="14px" />
            99
          </span>
        </button>
        <span class="starter-pack-tag">Special</span>
      </div>
      <h2 class="assets-title">In-App Assets</h2>
      <div class="assets-item">
        <img :src="imagePathGems('@/assets/market/mining_equip_market_icon.webp')?.value" class="assets-icon" alt="Mining Equipment" />
        <div class="assets-content">
          <h3 class="assets-item-title">{{ t('market.assets_mining_equipment') }}</h3>
          <p class="assets-item-desc">{{ t('market.assets_mining_equipment_desc') }}</p>
          <button class="assets-buy-btn">{{ t('market.assets_buy_asics') }}</button>
        </div>
      </div>
      <div class="assets-item">
        <img :src="imagePathGems('@/assets/market/power_plant_market_icon.webp')?.value" class="assets-icon" alt="Power Plants" />
        <div class="assets-content">
          <h3 class="assets-item-title">{{ t('market.assets_power_plants') }}</h3>
          <p class="assets-item-desc">{{ t('market.assets_power_plants_desc') }}</p>
          <button class="assets-buy-btn">{{ t('market.assets_buy_power_plant') }}</button>
        </div>
      </div>
      <div class="assets-item">
        <img :src="imagePathGems('@/assets/market/booster_market_icon.webp')?.value" class="assets-icon" alt="Boosters" />
        <div class="assets-content">
          <h3 class="assets-item-title">{{ t('market.assets_boosters') }}</h3>
          <p class="assets-item-desc">{{ t('market.assets_boosters_desc') }}</p>
          <button class="assets-buy-btn">{{ t('market.assets_buy_boosters') }}</button>
        </div>
      </div>
      <h2 class="tokens-title">Tokens</h2>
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
          <button class="trade-btn" @click="showTradeModal = true">{{ t('market.trade_btn') }}<img src="@/assets/kW_token.png" width="18px" height="18px" /></button>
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
          <button class="trade-btn" @click="showTradeModal = true">{{
              t('market.trade_btn') }} <img src="@/assets/sBTC.webp" width="18px" height="18px" /></button>
        </div>
      </div>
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

    <!-- Модальное окно для Starter Pack -->
    <InfoModal
      v-if="showStarterPackModal"
      @close="showStarterPackModal = false"
      confirm-label="Discord"
    >
      <template #header>
        {{ t('asic_shop.information') }}
      </template>
      <template #modal-body>
        <div class="starter-pack-content">
          <div class="starter-pack-text">
            {{ t('gems.starter_pack_title') }}<br><br>
            • {{ t('gems.starter_pack_item_1') }}<br>
            • {{ t('gems.starter_pack_item_2') }}<br>
            • {{ t('gems.starter_pack_item_3') }}<br>
            • {{ t('gems.starter_pack_item_4') }}<br>
            • {{ t('gems.starter_pack_item_5') }}<br>
            • {{ t('gems.starter_pack_item_6') }}<br>
            • {{ t('gems.starter_pack_item_7') }}<br><br>
            {{ t('gems.starter_pack_price_info') }}<br>
            {{ t('gems.starter_pack_price_offer', { price: 99 }) }}<br><br>
            <span style="color: #ffc300;">{{ t('gems.starter_pack_item_8') }}</span>
          </div>
        </div>
      </template>
    </InfoModal>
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

  .market-toggle-panel {
    display: flex;
    justify-content: center;
    width: 90%;
    margin: 0 auto 1rem;
    align-items: center;
  }

  .market-toggle-container {
    display: flex;
    background: rgba(0, 0, 0, 0.5);
    border-radius: 20px;
    padding: 2px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    max-width: 232px;
    width: 100%;

    .market-toggle-btn {
      flex: 1;
      padding: 8px 20px;
      border-radius: 20px;
      border: none;
      background: transparent;
      color: #fff;
      font-family: 'Inter' !important;
      font-weight: 600;
      font-size: 16px;
      line-height: 1.21em;
      cursor: pointer;
      transition: all 0.3s ease;
      text-align: center;
      white-space: nowrap;

      &.active {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd909, #fea400);
        color: #000;
      }

      &:hover:not(.active) {
        background: rgba(255, 255, 255, 0.1);
      }
    }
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

  .special-offers-header {
    grid-column: 1 / -1;
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
  }

  .special-offers-title {
    color: #fff;
    font-family: 'Inter' !important;
    font-size: 20px;
    font-weight: 600;
    line-height: 1.45em;
    letter-spacing: 2%;
    text-align: left;
    opacity: 0.5;
    margin: 0;
  }

  .special-offers-count {
    color: #fff;
    font-family: 'Inter' !important;
    font-size: 20px;
    font-weight: 700;
    line-height: 1.45em;
    letter-spacing: 2%;
    text-align: right;
    margin: 0;
  }

  .assets-title {
    grid-column: 1 / -1;
    color: #fff;
    font-family: 'Inter' !important;
    font-size: 20px;
    font-weight: 600;
    line-height: 1.45em;
    letter-spacing: 2%;
    text-align: left;
    opacity: 0.5;
    margin: 0;
    align-self: flex-start;
  }

  .assets-item {
    grid-column: 1 / -1;
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    background: rgba(21, 20, 8, 0.5);
    backdrop-filter: blur(10px);
    border: 1px solid rgba(255, 255, 255, 0.25);
    border-radius: 15px;
    padding: 0;
    overflow: hidden;
    min-height: 124px;

    .assets-icon {
      width: 133px;
      height: 124px;
      object-fit: cover;
      flex-shrink: 0;
    }

    .assets-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      padding: 15px 20px;
      gap: 8px;
      min-height: 124px;
      justify-content: space-between;
    }

    .assets-item-title {
      color: #fff;
      font-family: 'Inter' !important;
      font-weight: 700;
      font-size: 15px;
      line-height: 1.21em;
      margin: 0;
      text-align: center;
    }

    .assets-item-desc {
      color: #ffffff70;
      font-family: 'Inter' !important;
      font-weight: 400;
      font-size: 10px;
      line-height: 1.21em;
      margin: 0;
      flex: 1;
      text-align: center;
    }

    .assets-buy-btn {
      align-self: flex-start;
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 5px 20px;
      height: 30px;
      min-width: 184px;
      border: none;
      border-radius: 5px;
      background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
        linear-gradient(to bottom, #fcd909, #fea400);
      color: #000;
      font-family: 'Inter' !important;
      font-weight: 600;
      font-size: 16px;
      line-height: 1.21em;
      cursor: pointer;
      transition: all 0.3s ease;
      text-align: center;
      white-space: nowrap;

      &:active {
        background: radial-gradient(ellipse 100% 30% at bottom center, #ffffff70, transparent),
          linear-gradient(to bottom, #fcd90990, #fea40090);
      }
    }
  }

  .tokens-title {
    grid-column: 1 / -1;
    color: #fff;
    font-family: 'Inter' !important;
    font-size: 20px;
    font-weight: 600;
    line-height: 1.45em;
    letter-spacing: 2%;
    text-align: left;
    opacity: 0.5;
    margin: 0;
    align-self: flex-start;
  }

  .starter-pack-item {
    grid-column: 1 / -1;
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    background: #151408;
    backdrop-filter: blur(5px);
    box-shadow: inset 0 0 0 1px #ffffff25;
    border-radius: 1rem;
    padding: 0.7rem 1rem;
    gap: 1rem;
    overflow: visible;

    &.has-purple-stroke {
      padding: calc(0.7rem - 2px) calc(1rem - 2px);
      position: relative;

      &::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: 1rem;
        padding: 2px;
        background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(152, 81, 236, 1) 50%, rgba(94, 124, 234, 1) 100%);
        -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
        mask-composite: exclude;
        pointer-events: none;
        z-index: -20;
      }
    }

    .starter-pack-info-icon {
      position: absolute;
      top: 5px;
      right: 8px;
      width: 18px;
      height: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #FFFFFF;
      border-radius: 50%;
      cursor: pointer;
      font-family: 'Inter', sans-serif;
      font-weight: 700;
      font-size: 9px;
      color: #000000;
      z-index: 10;
      transition: all 0.2s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.8);
      }
    }

    .starter-pack-picture {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      max-width: 95px;
      gap: 0;

      .starter-pack-image {
        min-width: 115px;
        margin: -25px 0 -10px;
        height: auto;
      }
    }

    .starter-pack-info {
      display: flex;
      flex-direction: column;
      align-items: start;
      justify-content: center;
      width: 100%;
      min-width: 110px;
      line-height: 95%;
      margin-bottom: 10px;

      .starter-pack-type {
        color: #fff;
        font-family: 'Inter' !important;
        font-weight: 700;
        font-size: 1rem;
        margin-bottom: 3px;
        white-space: pre-line;
      }

      .starter-pack-description {
        color: #ffffff70;
        font-family: 'Inter' !important;
        font-weight: 400;
        font-size: 10px;
        text-wrap: nowrap;
      }
    }

    .starter-pack-buy-btn {
      position: absolute;
      top: 50%;
      right: 5px;
      transform: translateY(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      min-width: 75px;
      width: 75px;
      padding: 0.2rem 0.7rem;
      margin-right: 0.2rem;
      margin-left: auto;
      border: none;
      border-radius: 0.7rem;
      overflow: visible;
      background: radial-gradient(ellipse 80% 40% at bottom center, #ffffff90, transparent),
        linear-gradient(180deg, #FCD909 0%, #FEA400 100%);
      cursor: pointer;
      transition: all 0.3s ease;
      z-index: 100;

      &.btn-purple {
        background: radial-gradient(ellipse 80% 40% at bottom center, #ffffff90, transparent),
          linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(152, 81, 236, 1) 50%, rgba(94, 124, 234, 1) 100%);
      }

      &:active {
        background: radial-gradient(ellipse 80% 40% at bottom center, #ffffff90, transparent),
          linear-gradient(to bottom, #fcd90990, #fea40090);
      }

      > span:first-child {
        color: #000;
        font-family: 'Inter' !important;
        font-weight: 700;
        font-size: 10px;
        text-align: center;
        width: 100%;
      }

      .starter-pack-price {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 0.3rem;
        font-size: 12px;
        line-height: 16pt;
        font-weight: 700;
        font-family: 'Inter' !important;
        color: #000;
      }
    }

    .starter-pack-tag {
      position: absolute;
      bottom: -1px;
      left: -1px;
      right: -1px;
      text-align: center;
      color: #fff;
      font-family: 'Inter' !important;
      text-transform: uppercase;
      font-weight: 600;
      font-size: 0.55rem;
      padding: 0.2rem 0;
      z-index: -10;
      border-radius: 0 0 1rem 1rem;
      background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(152, 81, 236, 1) 50%, rgba(94, 124, 234, 1) 100%), #FFC300;
    }
  }
}

.starter-pack-content {
  text-align: left;
  width: 100%;
}

.starter-pack-text {
  font-family: 'Inter' !important;
  font-weight: 500;
  font-size: 13.5px;
  line-height: 1.2;
  color: #8b898b;
  text-align: left;
}
</style>
