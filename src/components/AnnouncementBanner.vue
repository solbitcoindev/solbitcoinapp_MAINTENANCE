<script setup>
import { ref, onMounted, onUnmounted, computed } from 'vue'

const STORAGE_KEY = 'announcement_listing_read'
const TIMER_DURATION = 5 // секунд

const isVisible = ref(false)
const timeLeft = ref(TIMER_DURATION)
const canClose = ref(false)
let timerInterval = null

const timerText = computed(() => {
  return timeLeft.value > 0 ? timeLeft.value : ''
})

const checkShouldShow = () => {
  const isRead = localStorage.getItem(STORAGE_KEY)
  if (!isRead) {
    isVisible.value = true
    startTimer()
  }
}

const startTimer = () => {
  timeLeft.value = TIMER_DURATION
  canClose.value = false

  timerInterval = setInterval(() => {
    timeLeft.value--

    if (timeLeft.value <= 0) {
      clearInterval(timerInterval)
      canClose.value = true
    }
  }, 1000)
}

const handleClose = () => {
  if (!canClose.value) return

  localStorage.setItem(STORAGE_KEY, '1')
  isVisible.value = false

  if (timerInterval) {
    clearInterval(timerInterval)
  }
}

onMounted(() => {
  // Небольшая задержка для плавного появления
  setTimeout(() => {
    checkShouldShow()
  }, 500)
})

onUnmounted(() => {
  if (timerInterval) {
    clearInterval(timerInterval)
  }
})
</script>

<template>
  <Transition name="banner-fade">
    <div v-if="isVisible" class="announcement-banner">
      <div class="banner-content">
        <img
          src="@/assets/announcement/listing_announcement.png"
          alt="Announcement"
          class="banner-image"
        />

        <!-- Таймер и кнопка закрытия в правом верхнем углу -->
        <div class="controls-container">
          <!-- Таймер (показывается пока не истекло время) -->
          <div
            v-if="!canClose"
            class="timer-circle"
            :class="{ 'timer-active': !canClose }"
          >
            <span class="timer-text">{{ timerText }}</span>
          </div>

          <!-- Кнопка закрытия (появляется после завершения таймера) -->
          <button
            v-else
            class="close-button"
            @click="handleClose"
          >
            <svg width="35" height="34" viewBox="0 0 35 34" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12.0714" cy="12.0714" r="11.0714" transform="matrix(-0.710059 0.704142 -0.710059 -0.704142 34.9678 17)" stroke="#8be113" stroke-width="2"></circle>
              <path d="M22.4535 21.5929L17.8181 16.9961M13.1826 12.3993L17.8181 16.9961M17.8181 16.9961L13.1826 21.5929M17.8181 16.9961L22.4535 12.3993" stroke="#8be113" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
            </svg>
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style lang="scss" scoped>
.announcement-banner {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.85);
  backdrop-filter: blur(4px);
}

.banner-content {
  position: relative;
  max-width: 90%;
  max-height: 90vh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.banner-image {
  max-width: 100%;
  max-height: 90vh;
  object-fit: contain;
  border-radius: 1rem;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}

.controls-container {
  position: absolute;
  top: 1rem;
  right: 1rem;
  z-index: 10;
  width: 48px;
  height: 48px;
}

.timer-circle {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(16, 21, 27, 0.9);
  border: 2px solid rgba(255, 255, 255, 0.3);
  transition: all 0.3s ease;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);

  &.timer-active {
    border-color: #8be113;
    animation: pulse 1s ease-in-out infinite;
  }
}

.timer-text {
  color: #fff;
  font-family: 'Inter', sans-serif;
  font-weight: 700;
  font-size: 18px;
  line-height: 1;
}

.close-button {
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(16, 21, 27, 0.9);
  border: 2px solid #8be113;
  border-radius: 50%;
  cursor: pointer;
  transition: all 0.3s ease;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  animation: scaleIn 0.3s ease-out;

  &:hover {
    background: rgba(139, 225, 19, 0.15);
    border-color: #8be113;
    transform: scale(1.05);
    box-shadow: 0 0 0 4px rgba(139, 225, 19, 0.2);
  }

  &:active {
    transform: scale(0.95);
  }

  svg {
    width: 28px;
    height: 28px;
    transition: all 0.3s ease;
  }

  &:hover svg {
    width: 30px;
    height: 30px;
  }
}

@keyframes pulse {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(139, 225, 19, 0.4);
  }
  50% {
    box-shadow: 0 0 0 8px rgba(139, 225, 19, 0);
  }
}

@keyframes scaleIn {
  0% {
    transform: scale(0.8);
    opacity: 0;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

// Анимации появления/исчезновения
.banner-fade-enter-active,
.banner-fade-leave-active {
  transition: opacity 0.3s ease;
}

.banner-fade-enter-from,
.banner-fade-leave-to {
  opacity: 0;
}

// Адаптивность для мобильных устройств
@media (max-width: 768px) {
  .banner-content {
    max-width: 95%;
  }

  .controls-container {
    top: 0.5rem;
    right: 0.5rem;
    width: 40px;
    height: 40px;
  }

  .timer-circle,
  .close-button {
    width: 40px;
    height: 40px;
  }

  .timer-text {
    font-size: 16px;
  }

  .close-button svg {
    width: 24px;
    height: 24px;
  }

  .close-button:hover svg {
    width: 26px;
    height: 26px;
  }
}
</style>
