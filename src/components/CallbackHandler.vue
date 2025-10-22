<template>
  <div class="callback-page">
    <!-- Background with rotating images -->
    <div class="background-container">
      <div
        v-for="(bg, index) in backgroundImages"
        :key="index"
        :class="['background-image', { active: currentBgIndex === index }]"
        :style="{ backgroundImage: `url(${bg})` }"
      ></div>
    </div>

    <!-- Main content -->
    <div class="content-container">
      <!-- Modal -->
      <div class="modal-container">
        <div class="grouping">
          <div class="col-grouping">
            <div class="modal-header">
              <slot name="header">{{ t('wallet.connection.title') }}</slot>
            </div>
            <div class="modal-body">
              {{ currentMessage }}
            </div>
          </div>

          <button v-if="!loading" class="close" @click="goHome">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M18 6L6 18M6 6L18 18" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </button>
        </div>

        <div class="connection-content">
          <div v-if="loading" class="loading-spinner"></div>

          <div v-if="success" class="success-icon">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M9 12L11 14L15 10M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z" stroke="#14F195" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>

          <div v-if="error" class="error-icon">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 9V13M12 17H12.01M21 12C21 16.9706 16.9706 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12Z" stroke="#ff3b59" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>

        <div v-if="error" class="modal-actions">
          <button @click="goHome" class="retry-btn">
            {{ t('wallet.connection.return_home') }}
          </button>
        </div>
      </div>
    </div>

    <!-- Tips section - positioned at bottom -->
    <div class="tips-container">
      <div class="tips-content">
        <h3 class="tips-title">💡 {{ t('wallet.connection.tip_title') }}</h3>
        <p class="tips-text">{{ currentTip }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed, onUnmounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { usePhantomWallet } from '@/composables/usePhantomWallet'
import { useI18n } from 'vue-i18n'
// Background images - using public paths
const bg1 = '/assets/loading_1.webp'
const bg2 = '/assets/loading_2.webp'
const bg3 = '/assets/loading_3.webp'

const router = useRouter()
const route = useRoute()
const { handleReturnFromPhantom } = usePhantomWallet()
const { t } = useI18n()

const loading = ref(true)
const error = ref(null)
const success = ref(false)

// Background images
const backgroundImages = [bg1, bg2, bg3]
const currentBgIndex = ref(0)

// Tips for gameplay
const tips = [
  'Mine Bitcoin with ASIC miners and earn real money!',
  'Upgrade your miners to increase hash rate and profits.',
  'Invest in new mining technologies for maximum efficiency.',
  'Participate in staking and earn passive income from your investments.',
  'Track Bitcoin price and optimize your mining strategy.',
  'Invite friends and get bonuses for referrals.',
  'Use boosters to temporarily increase miner performance.',
  'Study the market and buy miners at the right time.'
]

const currentTipIndex = ref(0)
const currentTip = computed(() => tips[currentTipIndex.value])

let backgroundInterval = null
let tipsInterval = null

const currentMessage = computed(() => {
  if (loading.value) return t('wallet.connection.processing')
  if (error.value) return error.value
  if (success.value) return t('wallet.connection.success')
  return t('wallet.connection.processing')
})

const goHome = () => {
  // Restore navigation before redirect
  restoreNavigation()
  router.push('/')
}

// Start background rotation
const startBackgroundRotation = () => {
  backgroundInterval = setInterval(() => {
    currentBgIndex.value = (currentBgIndex.value + 1) % backgroundImages.length
  }, 5000) // Change every 5 seconds
}

// Start tips rotation
const startTipsRotation = () => {
  tipsInterval = setInterval(() => {
    currentTipIndex.value = (currentTipIndex.value + 1) % tips.length
  }, 3000) // Change every 3 seconds
}

// Stop all intervals
const stopIntervals = () => {
  if (backgroundInterval) {
    clearInterval(backgroundInterval)
    backgroundInterval = null
  }
  if (tipsInterval) {
    clearInterval(tipsInterval)
    tipsInterval = null
  }
}

// Restore bottom navigation
const restoreNavigation = () => {
  const mainNav = document.querySelector('.menu')
  if (mainNav) {
    // Remove all style attributes and force show
    mainNav.removeAttribute('style')
    if ('style' in mainNav) {
      // @ts-ignore
      const navElement = mainNav
      // @ts-ignore
      navElement.style.display = ''
      // @ts-ignore
      navElement.style.visibility = ''
      // @ts-ignore
      navElement.style.opacity = ''
      // @ts-ignore
      navElement.style.setProperty('display', '', 'important')
      // @ts-ignore
      navElement.style.setProperty('visibility', '', 'important')
      // @ts-ignore
      navElement.style.setProperty('opacity', '', 'important')
    }
    console.log('Bottom navigation restored with force show')
  } else {
    console.log('Bottom navigation not found for restoration')
  }
}

// Force restore navigation on home page
const forceRestoreNavigation = () => {
  // Wait a bit for the page to load
  setTimeout(() => {
    const mainNav = document.querySelector('.menu')
    if (mainNav) {
      // Force remove all hiding styles
      mainNav.removeAttribute('style')
      if ('style' in mainNav) {
        // @ts-ignore
        const navElement = mainNav
        // @ts-ignore
        navElement.style.cssText = ''
        // @ts-ignore
        navElement.style.display = 'flex'
        // @ts-ignore
        navElement.style.visibility = 'visible'
        // @ts-ignore
        navElement.style.opacity = '1'
      }
      console.log('Bottom navigation force restored on home page')
    }
  }, 500)
}

onMounted(async () => {
  // Hide bottom navigation
  const hideNavigation = () => {
    const mainNav = document.querySelector('.menu')
    if (mainNav) {
      mainNav.setAttribute('style', 'display: none !important; visibility: hidden !important; opacity: 0 !important;')
      console.log('Bottom navigation hidden')
    } else {
      console.log('Bottom navigation not found, retrying...')
      setTimeout(hideNavigation, 100)
    }
  }

  // Try multiple times to hide navigation
  hideNavigation()
  setTimeout(hideNavigation, 200)
  setTimeout(hideNavigation, 500)

  // Debug background images
  console.log('Background images:', { bg1, bg2, bg3 })
  console.log('Current background index:', currentBgIndex.value)

  // Start background and tips rotation
  startBackgroundRotation()
  startTipsRotation()

  // Force show first background image
  currentBgIndex.value = 0
  try {
    console.log('CallbackHandler: Handling return from Phantom...')

    // Check if we have callback parameters
    const urlParams = new URLSearchParams(window.location.search);
    const hasCallbackParams = urlParams.has('data') || urlParams.has('public_key') || urlParams.has('publicKey') ||
                             urlParams.has('phantom_encryption_public_key') || urlParams.has('nonce');

    console.log('CallbackHandler: URL params:', Object.fromEntries(urlParams.entries()));
    console.log('CallbackHandler: Has callback params:', hasCallbackParams);

    if (!hasCallbackParams) {
      console.log('No callback parameters found, redirecting to home');
      router.push('/');
      return;
    }

    console.log('CallbackHandler: Calling handleReturnFromPhantom...');
    await handleReturnFromPhantom()
    console.log('CallbackHandler: handleReturnFromPhantom completed');
    success.value = true
    loading.value = false

    // Clean up URL parameters after successful processing
    const url = new URL(window.location.href);
    url.searchParams.delete('data');
    url.searchParams.delete('phantom_encryption_public_key');
    url.searchParams.delete('nonce');
    url.searchParams.delete('public_key');
    url.searchParams.delete('publicKey');
    window.history.replaceState({}, document.title, url.pathname);

    // Auto redirect after a short delay
    setTimeout(() => {
      // Restore navigation before redirect
      restoreNavigation()
      // Also restore after redirect with delay
      setTimeout(() => {
        restoreNavigation()
        forceRestoreNavigation()
      }, 100)
      stopIntervals()
      router.push('/')
    }, 2000)
  } catch (err) {
    console.error('CallbackHandler error:', err)
    error.value = err.message || 'Failed to process wallet connection'
    loading.value = false

    // Redirect to home even on error after a delay
    setTimeout(() => {
      // Restore navigation before redirect
      restoreNavigation()
      stopIntervals()
      router.push('/')
    }, 3000)
  }
})

// Watch for route changes to restore navigation
watch(() => route.path, (newPath) => {
  if (newPath !== '/callback' && newPath !== '/phantom-connect') {
    // We're leaving the callback page, restore navigation
    restoreNavigation()
    // Also restore with delay to ensure it works
    setTimeout(() => {
      restoreNavigation()
    }, 100)
    // Force restore on home page
    if (newPath === '/') {
      forceRestoreNavigation()
    }
  }
})

onUnmounted(() => {
  // Restore bottom navigation
  restoreNavigation()
  stopIntervals()
})
</script>

<style lang="scss" scoped>
.callback-page {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  z-index: 9999;
}

// Force hide bottom navigation only when callback page is active
.callback-page :global(.menu) {
  display: none !important;
  visibility: hidden !important;
  opacity: 0 !important;
}

.background-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 1;
}

.background-image {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  opacity: 0;
  transition: opacity 2s ease-in-out;
  filter: blur(8px) saturate(90%);
  z-index: 1;

  &.active {
    opacity: 1;
  }
}

.content-container {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 2rem;
}

.modal-container {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  width: 100%;
  max-width: 400px;
  padding: 20px;
  background: rgba(16, 21, 27, 0.95);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 1rem;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
  font-family: 'Inter', sans-serif;

  .close {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    background: none;
    border: none;
    cursor: pointer;
    padding: 6px;
    border-radius: 6px;
    transition: background-color 0.3s ease;

    &:hover {
      background-color: rgba(255, 255, 255, 0.1);
    }
  }

  .grouping {
    width: 100%;
    display: flex;
    align-items: start;
    gap: 0.75rem;
    margin-bottom: 1.5rem;

    .col-grouping {
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: start;
    }
  }
}

.modal-header {
  color: #fff;
  font-weight: 600;
  font-size: 20px;
  line-height: 1.3;
  font-family: 'Inter' !important;
  margin-bottom: 0.5rem;
}

.modal-body {
  white-space: pre-wrap;
  text-align: left;
  font-family: 'Inter' !important;
  font-weight: 400;
  font-size: 14px;
  color: #8b898b;
  margin: 0;
  line-height: 1.4;
}

.connection-content {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.5rem;
  margin-bottom: 1rem;
}

.loading-spinner {
  width: 56px;
  height: 56px;
  border: 4px solid rgba(20, 241, 149, 0.3);
  border-top: 4px solid #14F195;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.success-icon,
.error-icon {
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal-actions {
  width: 100%;
  display: flex;
  justify-content: center;
}

.retry-btn {
  padding: 14px 28px;
  background: #14F195;
  border: 1px solid #14F195;
  border-radius: 8px;
  color: #000;
  font-family: 'Inter' !important;
  font-size: 16px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;

  &:hover {
    background: #12d885;
    border-color: #12d885;
  }

  &:active {
    transform: translateY(1px);
  }
}

.tips-container {
  position: fixed;
  bottom: 2rem;
  left: 50%;
  transform: translateX(-50%);
  width: 100%;
  max-width: 400px;
  z-index: 3;
  padding: 0 2rem;
}

.tips-content {
  background: rgba(20, 241, 149, 0.1);
  border: 1px solid rgba(20, 241, 149, 0.3);
  border-radius: 12px;
  padding: 1.5rem;
  text-align: center;
  backdrop-filter: blur(10px);
  animation: fadeInUp 0.5s ease-out;
}

.tips-title {
  color: #14F195;
  font-size: 16px;
  font-weight: 600;
  margin: 0 0 0.75rem 0;
  font-family: 'Inter' !important;
}

.tips-text {
  color: #fff;
  font-size: 14px;
  line-height: 1.5;
  margin: 0;
  font-family: 'Inter' !important;
  animation: fadeIn 0.3s ease-in-out;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

// Responsive adjustments
@media (max-width: 480px) {
  .content-container {
    padding: 1rem;
  }

  .modal-container {
    padding: 16px;
  }

  .grouping {
    margin-bottom: 1rem;
  }

  .connection-content {
    gap: 1rem;
    margin-bottom: 0.75rem;
  }

  .loading-spinner {
    width: 48px;
    height: 48px;
  }

  .success-icon,
  .error-icon {
    svg {
      width: 40px;
      height: 40px;
    }
  }

  .tips-container {
    bottom: 1rem;
    padding: 0 1rem;
  }

  .tips-content {
    padding: 1rem;
  }

  .tips-title {
    font-size: 14px;
  }

  .tips-text {
    font-size: 13px;
  }
}
</style>
