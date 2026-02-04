<script setup>
import { defineAsyncComponent, onMounted, computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useTabsStore } from '@/stores/tabs'
import { useAppStore } from '@/stores/app'
import { useI18n } from 'vue-i18n'
import { useTelegram } from '@/services/telegram'
import {
  gemsSaleActive,
  gemsSalePercent,
  asicsSaleActive as asicsSaleActiveFromData,
  asicsSalePercent,
  boostersSaleActive as boostersSaleActiveFromData,
  boostersSalePercent,
  starterPackSaleActive,
  starterPackSalePercent
} from '@/services/data'
const WalletIcon = defineAsyncComponent(() => import('@/assets/wallet-nav.svg'))
const AssetsIcon = defineAsyncComponent(() => import('@/assets/assets-nav.svg'))
const BoostIcon = defineAsyncComponent(() => import('@/assets/boost-nav.svg'))
const HomeIcon = defineAsyncComponent(() => import('@/assets/home-nav.svg'))
const MarketIcon = defineAsyncComponent(() => import('@/assets/market-nav.svg'))
const EarnIcon = defineAsyncComponent(() => import('@/assets/earn-nav.svg'))
const FriendsIcon = defineAsyncComponent(() => import('@/assets/friends-nav.svg'))
const TasksIcon = defineAsyncComponent(() => import('@/assets/tasks-nav.svg'))

const tab = useTabsStore()
const app = useAppStore()
const { tg } = useTelegram()
const { t } = useI18n()

// Динамические флаги акций (как в MarketView)
const asicsSaleActive = computed(() => {
  const userFlag = app?.user?.asic_sale_active
  if (typeof userFlag === 'boolean') {
    return userFlag
  }
  if (typeof window !== 'undefined') {
    const storedFlag = localStorage.getItem('asic_sale_active')
    if (storedFlag !== null) {
      return storedFlag === 'true'
    }
  }
  return asicsSaleActiveFromData
})

const boostersSaleActive = computed(() => {
  const userFlag = app?.user?.booster_sale_active
  if (typeof userFlag === 'boolean') {
    return userFlag
  }
  if (typeof window !== 'undefined') {
    const storedFlag = localStorage.getItem('booster_sale_active')
    if (storedFlag !== null) {
      return storedFlag === 'true'
    }
  }
  return boostersSaleActiveFromData
})

// Проверка активности акций и определение максимального процента
const hasAnySaleActive = computed(() => {
  // Только акции, влияющие на MarketView.vue
  return (
    gemsSaleActive ||
    asicsSaleActive.value ||
    boostersSaleActive.value ||
    starterPackSaleActive
  )
})

const maxSalePercent = computed(() => {
  const percents = []
  if (gemsSaleActive) percents.push(gemsSalePercent)
  if (asicsSaleActive.value) percents.push(asicsSalePercent)
  if (boostersSaleActive.value) percents.push(boostersSalePercent)
  if (starterPackSaleActive) percents.push(starterPackSalePercent)
  return percents.length > 0 ? Math.max(...percents) : 0
})

// Earn активна если мы на friends/tasks и earnSubTab установлен (т.е. мы пришли через Earn)
const isEarnActive = computed(() => {
  return (tab.tab === 'friends' && tab.earnSubTab === 'friends') || (tab.tab === 'tasks' && tab.earnSubTab === 'tasks')
})
const isFriendsActiveInEarn = computed(() => {
  // Friends активна если мы на Earn и earnSubTab === 'friends', или если мы на friends и earnSubTab === 'friends'
  return (isEarnActive.value && tab.earnSubTab === 'friends') || (tab.tab === 'friends' && tab.earnSubTab === 'friends')
})

function setNav(navig) {
  const wasOnHome = tab.tab === 'home'
  const wasOnBoost = tab.category === 'boost'
  const wasOnEarn = tab.tab === 'earn'

  // Если мы на Earn и нажимаем на Friends или Tasks, меняем только earnSubTab
  // но оставляем tab.tab = 'earn' чтобы Earn оставалась активной в навигации
  if (wasOnEarn && (navig === 'friends' || navig === 'tasks')) {
    tab.setEarnSubTab(navig)
    // Устанавливаем tab как friends или tasks для правильного роутинга и отображения контента
    tab.setTab(navig)
    // Устанавливаем фон
    if (navig === 'friends') {
      tab.setBackground('#141e36')
    } else if (navig === 'tasks') {
      tab.setBackground('#000000')
    }
    document.body.style.background = tab.background
    tg?.setHeaderColor(tab.background)
    return
  }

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
    case 'earn':
      tab.setBackground('#141e36')
      document.body.style.background = tab.background
      tg?.setHeaderColor(tab.background)
      // При переходе на Earn сразу переходим на Friends
      tab.setEarnSubTab('friends')
      tab.setTab('friends')
      break
    case 'assets':
      tab.setBackground('#000000')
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
  <div class="menu" :class="{ 'earn-expanded': isEarnActive }">
    <!-- Friends and Tasks shown when Earn is active - сверху -->
    <div v-if="isEarnActive" class="earn-submenu">
      <RouterLink to="/friends" class="button-container earn-submenu-item" :class="{ active: isFriendsActiveInEarn }"
        :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
        @click="() => { tab.setEarnSubTab('friends'); setNav('friends') }" v-slot="{ isActive, navigate }">
        <FriendsIcon :width="20" :height="20" class="menu-button" :class="{ active: isFriendsActiveInEarn }" @click="navigate"
          aria-hidden="true" />
        <span class="menu-label" :class="{ active: isFriendsActiveInEarn }">{{ t('general.bottom_nav.friends') }}</span>
      </RouterLink>
      <RouterLink to="/tasks" class="button-container earn-submenu-item" :class="{ active: tab.earnSubTab === 'tasks' }"
        :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
        @click="() => { tab.setEarnSubTab('tasks'); setNav('tasks') }" v-slot="{ isActive, navigate }">
        <TasksIcon :width="20" :height="20" class="menu-button" :class="{ active: tab.earnSubTab === 'tasks' }" @click="navigate"
          aria-hidden="true" />
        <span class="menu-label" :class="{ active: tab.earnSubTab === 'tasks' }">{{ t('general.bottom_nav.tasks') }}</span>
      </RouterLink>
    </div>
    <!-- Разделитель между верхним и нижним рядом -->
    <div v-if="isEarnActive" class="earn-divider"></div>
    <!-- Main navigation buttons - в один ряд внизу -->
    <div class="main-nav-buttons" :class="{ 'earn-mode': isEarnActive }">
    <RouterLink to="/wallet" class="button-container" :class="{ active: tab.tab === 'wallet' }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="setNav('wallet')" v-slot="{ isActive, navigate }">
      <WalletIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive }" @click="navigate"
        aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive }">{{ t('general.bottom_nav.wallet') }}</span>
    </RouterLink>
    <RouterLink to="/assets" class="button-container" :class="{ active: tab.tab === 'assets' }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="setNav('assets')" v-slot="{ isActive, navigate }">
      <AssetsIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive }" @click="navigate"
        aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive }">{{ t('general.bottom_nav.assets') }}</span>
    </RouterLink>
    <RouterLink to="/" class="button-container" :class="{ active: tab.tab === 'home' && tab.category !== 'boost' }"
      :data-category="tab.category" @click="setNav('home')" v-slot="{ isActive, navigate }">
      <HomeIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive && tab.category !== 'boost' }"
        @click="navigate" aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive && tab.category !== 'boost' }">{{ t('general.bottom_nav.home')
        }}</span>
    </RouterLink>
    <RouterLink to="/" class="button-container" :class="{ active: tab.tab === 'home' && tab.category === 'boost' }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="setNav('boost')" v-slot="{ isActive, navigate }">
      <BoostIcon :width="20" :height="20" class="menu-button" :class="{ active: isActive && tab.category === 'boost' }"
        @click="navigate" aria-hidden="true" />
      <span class="menu-label" :class="{ active: isActive && tab.category === 'boost' }">{{
        t('general.bottom_nav.boost') }}</span>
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
    <RouterLink to="/earn" class="button-container" :class="{ active: isEarnActive }"
      :data-category="tab.category === 'boost' ? (tab.previousCategory || 'energizer') : tab.category"
      @click="setNav('earn')" v-slot="{ isActive, navigate }">
      <EarnIcon :width="23" :height="19" class="menu-button" :class="{ active: isEarnActive }" @click="navigate"
        aria-hidden="true" />
      <span class="menu-label" :class="{ active: isEarnActive }">{{ t('general.bottom_nav.earn') }}</span>
    </RouterLink>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.menu {
  background: rgba(16, 21, 27, 0.4);
  border: 1px solid rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  display: flex !important;
  flex-direction: row;
  align-items: center;
  justify-content: space-around;
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: 12px;
  width: calc(100% - 24px);
  max-width: 600px;
  min-height: 68px;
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
  transition:
    height 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94),
    min-height 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94),
    padding 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94),
    background 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94),
    flex-direction 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94),
    gap 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94),
    box-shadow 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94);
  overflow: visible;

  &.earn-expanded {
    flex-direction: column;
    justify-content: space-between;
    align-items: center;
    min-height: 125px;
    height: auto;
    padding: 14px;
    padding-bottom: calc(14px + env(safe-area-inset-bottom, 0));
    gap: 12px; // Увеличенный отступ между верхним рядом и разделителем
    background: rgba(16, 21, 27, 0.4);
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow:
      0px 2px 8px 0px rgba(0, 0, 0, 0.2),
      0px 8px 32px 0px rgba(0, 0, 0, 0.4),
      inset 0px 1px 0px 1px rgba(255, 255, 255, 0.1);
    // Обрезаем градиент по форме border-radius, чтобы он точно повторял форму stroke
    overflow: hidden;

    // Псевдоэлемент с градиентом, который точно повторяет форму stroke (border-radius: 24px)
    // Градиент под фреймом (под border) - тусклее
    &::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      border-radius: 24px; // Тот же border-radius что и у основного элемента (stroke)
      background: linear-gradient(180deg, rgba(49, 207, 255, 0.25) 0%, transparent 100%);
      pointer-events: none; // Чтобы не блокировать клики
      z-index: 0; // Под контентом, но видимый
      opacity: 1;
      transition: opacity 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94);
    }

    // Поднимаем контент над градиентом
    > * {
      position: relative;
      z-index: 1;
    }
  }
}

.main-nav-buttons {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-around;
  width: 100%;
  flex-shrink: 0;
  transition: transform 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94) 0.1s;

  .menu.earn-expanded & {
    transform: translateY(0);
  }
}

.earn-submenu {
  display: flex;
  align-items: center;
  justify-content: space-around; // Как у основных кнопок - равномерное распределение с отступами от краев
  gap: 17px; // Отступ между Friends и Tasks (добавляется к пространству space-around)
  width: 100%;
  padding: 0;
  flex-shrink: 0;
  opacity: 0;
  transform: translateY(-10px);
  transition: opacity 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94) 0.1s,
              transform 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94) 0.1s;

  .menu.earn-expanded & {
    opacity: 1;
    transform: translateY(0);
  }
}

.earn-divider {
  width: 100%;
  height: 1px;
  background: rgba(255, 255, 255, 0.5);
  flex-shrink: 0;
  margin: 0;
  opacity: 0;
  transform: scaleX(0);
  transition: opacity 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94) 0.15s,
              transform 0.6s cubic-bezier(0.25, 0.46, 0.45, 0.94) 0.15s;

  .menu.earn-expanded & {
    opacity: 1;
    transform: scaleX(1);
  }
}

.earn-submenu-item {
  flex: 0 0 auto;
  width: 160px;
  padding: 6.4px 12.73px;
  flex-direction: row !important;
  gap: 3px;
  border-radius: 16px;
  justify-content: center;

  // На больших экранах кнопки растягиваются до указанных параметров
  @media (min-width: 600px) {
    flex: 1;
    max-width: 160px;
    min-width: 160px;
  }

  &.active {
    background: linear-gradient(135deg, rgba(49, 207, 255, 0.2) 0%, rgba(49, 207, 255, 0.12) 100%);
    border: 1px solid rgba(49, 207, 255, 1);
    box-shadow:
      0 0 12px rgba(49, 207, 255, 0.6),
      0 2px 8px rgba(49, 207, 255, 0.5),
      inset 0 1px 0 rgba(255, 255, 255, 0.2);
  }

  &:not(.active) {
    background: rgba(16, 21, 27, 0.4);
    border: 1px solid rgba(255, 255, 255, 0.25);
  }

  .menu-label {
    white-space: nowrap;
  }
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

    // Убираем нижнюю тень которая создает синее свечение снизу навигации
    // Применяем только к активным кнопкам, чтобы не влиять на неактивные (например, market)
    .menu.earn-expanded &.active {
      box-shadow:
        0 2px 8px rgba(49, 207, 255, 0.3),
        0 0 8px rgba(49, 207, 255, 0.4),
        inset 0 1px 0 rgba(255, 255, 255, 0.2);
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

  // Стили для неактивного состояния SVG (когда кнопка не активна)
  // Применяем те же стили что и для .unactive - opacity и filter
  // Это делает все неактивные SVG одинаково тусклыми
  &:not(.active) .menu-button:not(.active) {
    opacity: 0.5;
    // Сохраняем базовый filter для единообразия с другими неактивными SVG
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.2));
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
