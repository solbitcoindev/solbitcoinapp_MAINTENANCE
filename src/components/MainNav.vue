<script setup>
import { defineAsyncComponent, onMounted, computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useTabsStore } from '@/stores/tabs'
import { useI18n } from 'vue-i18n'
import { useTelegram } from '@/services/telegram'
import {
  gemsSaleActive,
  gemsSalePercent,
  asicsSaleActive,
  asicsSalePercent,
  boostersSaleActive,
  boostersSalePercent,
  starterPackSaleActive,
  starterPackSalePercent,
  boostSaleActive,
  boostSalePercent
} from '@/services/data'
const WalletIcon = defineAsyncComponent(() => import('@/assets/wallet-nav.svg'))
const BoostIcon = defineAsyncComponent(() => import('@/assets/boost-nav.svg'))
const HomeIcon = defineAsyncComponent(() => import('@/assets/home-nav.svg'))
const MarketIcon = defineAsyncComponent(() => import('@/assets/market-nav.svg'))
const FriendsIcon = defineAsyncComponent(() => import('@/assets/friends-nav.svg'))
const TasksIcon = defineAsyncComponent(() => import('@/assets/tasks-nav.svg'))

const tab = useTabsStore()
const { tg } = useTelegram()
const { t } = useI18n()

// Проверка активности акций и определение максимального процента
const hasAnySaleActive = computed(() => {
  return gemsSaleActive || asicsSaleActive || boostersSaleActive || starterPackSaleActive || boostSaleActive
})

const maxSalePercent = computed(() => {
  const percents = []
  if (gemsSaleActive) percents.push(gemsSalePercent)
  if (asicsSaleActive) percents.push(asicsSalePercent)
  if (boostersSaleActive) percents.push(boostersSalePercent)
  if (starterPackSaleActive) percents.push(starterPackSalePercent)
  if (boostSaleActive) percents.push(boostSalePercent)
  return percents.length > 0 ? Math.max(...percents) : 0
})

function setNav(navig) {
  const wasOnHome = tab.tab === 'home'
  const wasOnBoost = tab.category === 'boost'

  if (navig !== 'boost') {
    // Сохраняем текущую категорию перед переходом на другие табы
    if (wasOnHome && !wasOnBoost) {
      tab.previousCategory = tab.category
    }
    // Если были на boost, сохраняем previousCategory для правильного цвета
    if (wasOnBoost && tab.previousCategory) {
      // previousCategory уже сохранен, оставляем как есть
    }
    tab.setTab(navig)
  } else {
    // Сохраняем текущую категорию перед переходом в boost
    if (wasOnHome && !wasOnBoost) {
      tab.previousCategory = tab.category
    }
    tab.setTab('home')
    tab.category = navig
  }

  if (navig == 'home') {
    if (tab.category === 'boost') {
      // Возвращаемся к предыдущей категории вместо всегда energizer
      tab.category = tab.previousCategory || 'energizer'
    } else if (!wasOnHome && tab.previousCategory) {
      // Восстанавливаем категорию при возврате на home с других табов
      tab.category = tab.previousCategory
    }
  }
  let categColor =
    tab.category == 'energizer'
      ? '#141e36'
      : tab.category == 'miner'
        ? '#0B150F'
        : tab.category == 'boost'
          ? '#0B150F'
          : '#1b1436'
  switch (navig) {
    case 'home':
      tab.setBackground(categColor)
      document.body.style.background = tab.background
      tg?.setHeaderColor(tab.background)
      break
    case 'wallet':
      tab.setBackground('#000000')
      document.body.style.background = tab.background
      tg?.setHeaderColor(tab.background)
      break
    case 'market':
      tab.setBackground('#000000')
      document.body.style.background = tab.background
      tg?.setHeaderColor(tab.background)
      break
    case 'friends':
      tab.setBackground('#141e36')
      document.body.style.background = tab.background
      tg?.setHeaderColor(tab.background)
      break
    case 'tasks':
      tab.setBackground('#000000')
      document.body.style.background = tab.background
      tg?.setHeaderColor(tab.background)
      break
    case 'boost':
      tab.setBackground('#0B150F')
      document.body.style.background = tab.background
      tg?.setHeaderColor(tab.background)
      break
  }
}

onMounted(() => {
  // Ensure navigation is visible when component mounts
  const menuElement = document.querySelector('.menu')
  if (menuElement) {
    // @ts-ignore
    menuElement.style.display = 'flex'
    // @ts-ignore
    menuElement.style.visibility = 'visible'
    // @ts-ignore
    menuElement.style.opacity = '1'
    console.log('MainNav: Navigation restored on mount')
  }
})
</script>

<template>
  <div class="menu">
    <RouterLink to="/wallet" class="button-container" :class="{ active: tab.tab === 'wallet' }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="setNav('wallet')" v-slot="{ isActive, navigate }">
      <WalletIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive }" @click="navigate"
        aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive }">{{ t('general.bottom_nav.wallet') }}</span>
    </RouterLink>
    <RouterLink to="/" class="button-container" :class="{ active: tab.tab === 'home' && tab.category === 'boost' }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="setNav('boost')" v-slot="{ isActive, navigate }">
      <BoostIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive && tab.category === 'boost' }"
        @click="navigate" aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive && tab.category === 'boost' }">{{
        t('general.bottom_nav.boost') }}</span>
    </RouterLink>
    <RouterLink to="/" class="button-container" :class="{ active: tab.tab === 'home' && tab.category !== 'boost' }"
      :data-category="tab.category" @click="setNav('home')" v-slot="{ isActive, navigate }">
      <HomeIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive && tab.category !== 'boost' }"
        @click="navigate" aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive && tab.category !== 'boost' }">{{ t('general.bottom_nav.home')
        }}</span>
    </RouterLink>
    <RouterLink
      to="/market"
      class="button-container"
      :class="{ active: tab.tab === 'market', disabled: !tab.marketEnabled }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="tab.marketEnabled && setNav('market')"
      v-slot="{ isActive, navigate }"
    >
      <MarketIcon :width="20" :height="20" class="menu-button" :class="{
        active: isActive,
        unactive: !tab.marketEnabled,
      }" @click="() => { if (tab.marketEnabled) navigate() }"
        aria-hidden="true" />
      <div v-if="hasAnySaleActive && tab.marketEnabled" class="market-sale-badge">-{{ maxSalePercent }}%</div>
      <span class="menu-label" :class="{
        active: isActive,
        unactive: !tab.marketEnabled,
      }">{{ t('general.bottom_nav.market') }}</span>
    </RouterLink>
    <RouterLink to="/friends" class="button-container" :class="{ active: tab.tab === 'friends' }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="setNav('friends')" v-slot="{ isActive, navigate }">
      <FriendsIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive }" @click="navigate"
        aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive }">{{ t('general.bottom_nav.friends') }}</span>
    </RouterLink>
    <RouterLink to="/tasks" class="button-container" :class="{ active: tab.tab === 'tasks' }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="setNav('tasks')" v-slot="{ isActive, navigate }">
      <TasksIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive }" @click="navigate"
        aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive }">{{ t('general.bottom_nav.tasks') }}</span>
    </RouterLink>
  </div>
</template>

<style lang="scss" scoped>
.menu {
  background: rgba(16, 21, 27, 0.4);
  border: 1px solid rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  display: flex !important;
  align-items: center;
  justify-content: space-around;
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: 12px;
  width: calc(100% - 24px);
  max-width: 600px;
  height: 68px;
  padding: 0 12px;
  padding-bottom: env(safe-area-inset-bottom, 0);
  font-size: 1.5rem;
  z-index: 300;
  visibility: visible !important;
  opacity: 1 !important;
  border-radius: 24px;
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    0 2px 8px rgba(0, 0, 0, 0.2),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.menu-button {
  color: rgba(255, 255, 255, 0.65);
  cursor: pointer;
  transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  transform: scale(1);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.2));
  will-change: transform, filter;

  &:hover,
  &.active {
    color: #fff;
    cursor: pointer;
  }

  &.unactive {
    color: rgba(255, 255, 255, 0.25);
    cursor: default;
    opacity: 0.5;
    filter: none;
  }
}

.menu-label {
  color: rgba(255, 255, 255, 0.65);
  font-size: 0.5rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  letter-spacing: 0.02em;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  will-change: transform, color, font-weight;

  &:hover,
  &.active {
    color: #fff;
    cursor: pointer;
    font-weight: 600;
  }

  &.unactive {
    color: rgba(255, 255, 255, 0.25);
    cursor: default;
    opacity: 0.5;
    text-shadow: none;
  }
}

.button-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  border-radius: 16px;
  padding: 0.4rem 0.6rem;
  min-width: 52px;
  position: relative;
  transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  will-change: transform, background, border-color, box-shadow;
  border: 1px solid transparent;
  overflow: visible;

  &.active {
    border: 1px solid;
    box-shadow:
      0 4px 12px,
      inset 0 1px 0 rgba(255, 255, 255, 0.1);
    transform: translateY(-1px);

    .menu-button {
      filter: drop-shadow(0 0 6px);
      transform: scale(1.08);
    }

    .menu-label {
      transform: translateY(-1px);
    }
  }

  // Энергетик (голубой)
  &.active[data-category="energizer"],
  &.active[data-category="boost"] {
    background: linear-gradient(
      135deg,
      rgba(49, 207, 255, 0.2) 0%,
      rgba(49, 207, 255, 0.12) 100%
    );
    border: 1px solid rgba(49, 207, 255, 1);
    box-shadow:
      0 2px 8px rgba(49, 207, 255, 0.5),
      0 0 12px rgba(49, 207, 255, 0.6),
      inset 0 1px 0 rgba(255, 255, 255, 0.2);
    transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);

    .menu-button {
      filter: drop-shadow(0 0 6px rgba(49, 207, 255, 0.8));
      transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
  }

  // Майнер (зеленый)
  &.active[data-category="miner"] {
    background: linear-gradient(
      135deg,
      rgba(49, 255, 128, 0.2) 0%,
      rgba(49, 255, 128, 0.12) 100%
    );
    border: 1px solid rgba(49, 255, 128, 1);
    box-shadow:
      0 2px 8px rgba(49, 255, 128, 0.5),
      0 0 12px rgba(49, 255, 128, 0.6),
      inset 0 1px 0 rgba(255, 255, 255, 0.2);
    transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);

    .menu-button {
      filter: drop-shadow(0 0 6px rgba(49, 255, 128, 0.8));
      transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
  }

  // Инвестор (фиолетовый)
  &.active[data-category="investor"] {
    background: linear-gradient(
      135deg,
      rgba(129, 67, 252, 0.2) 0%,
      rgba(129, 67, 252, 0.12) 100%
    );
    border: 1px solid rgba(129, 67, 252, 1);
    box-shadow:
      0 2px 8px rgba(129, 67, 252, 0.5),
      0 0 12px rgba(129, 67, 252, 0.6),
      inset 0 1px 0 rgba(255, 255, 255, 0.2);
    transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);

    .menu-button {
      filter: drop-shadow(0 0 6px rgba(129, 67, 252, 0.8));
      transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
  }

  // Для других табов (wallet, market, friends, tasks) - используем голубой по умолчанию
  &.active:not([data-category]) {
    background: linear-gradient(
      135deg,
      rgba(49, 207, 255, 0.2) 0%,
      rgba(49, 207, 255, 0.12) 100%
    );
    border: 1px solid rgba(49, 207, 255, 1);
    box-shadow:
      0 2px 8px rgba(49, 207, 255, 0.5),
      0 0 12px rgba(49, 207, 255, 0.6),
      inset 0 1px 0 rgba(255, 255, 255, 0.2);
    transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);

    .menu-button {
      filter: drop-shadow(0 0 6px rgba(49, 207, 255, 0.8));
      transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
  }

  &.disabled {
    pointer-events: none;
  }

  &:active:not(.disabled) {
    transform: scale(0.92);
  }

  &:hover:not(.active):not(.disabled) {
    background: rgba(255, 255, 255, 0.05);
    transform: translateY(-2px);
  }
}

.market-sale-badge {
  position: absolute;
  top: -10px;
  right: -5px;
  width: 22px;
  height: 22px;
  padding: 0;
  border-radius: 50%;
  background: linear-gradient(135deg, #ff3b59 0%, #e00b0b 100%);
  color: #fff;
  font-family: 'Inter', sans-serif;
  font-size: 8px;
  font-weight: 700;
  box-shadow:
    0 2px 6px rgba(255, 59, 89, 0.5),
    0 0 10px rgba(255, 59, 89, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.2);
  z-index: 20;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
  letter-spacing: 0;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: saleBadgePulse 2s ease-in-out infinite;
}

@keyframes saleBadgePulse {
  0%, 100% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.1);
    opacity: 0.9;
  }
}
</style>
