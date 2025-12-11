<script setup>
import { ref, onMounted, onUnmounted, computed } from 'vue'

const STORAGE_KEY = 'announcement_listing_read'
const TIMER_DURATION = 5 // секунд
const UPDATE_INTERVAL = 16 // миллисекунд (60 FPS для максимальной плавности)

const isVisible = ref(false)
const timeLeft = ref(TIMER_DURATION)
const canClose = ref(false)
let timerInterval = null
let startTime = null

const timerText = computed(() => {
  return Math.ceil(timeLeft.value) > 0 ? Math.ceil(timeLeft.value) : ''
})

const timerProgress = computed(() => {
  return ((TIMER_DURATION - timeLeft.value) / TIMER_DURATION) * 100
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
  startTime = Date.now()

  timerInterval = setInterval(() => {
    const elapsed = (Date.now() - startTime) / 1000
    timeLeft.value = Math.max(0, TIMER_DURATION - elapsed)

    if (timeLeft.value <= 0) {
      clearInterval(timerInterval)
      timeLeft.value = 0
      canClose.value = true
    }
  }, UPDATE_INTERVAL)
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
      <!-- Декоративные элементы фона -->
      <div class="background-effects">
        <div class="glow-effect glow-1"></div>
        <div class="glow-effect glow-2"></div>
        <div class="glow-effect glow-3"></div>
      </div>

      <div class="banner-content">
        <!-- SVG градиенты для прогресс-бара -->
        <svg width="0" height="0" style="position: absolute;">
          <defs>
            <linearGradient id="timerGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" style="stop-color:#9945FF;stop-opacity:1" />
              <stop offset="50%" style="stop-color:#8B5CF6;stop-opacity:1" />
              <stop offset="100%" style="stop-color:#9945FF;stop-opacity:1" />
            </linearGradient>
          </defs>
        </svg>

        <!-- Обертка изображения с эффектами -->
        <div class="image-wrapper">
          <div class="image-glow"></div>
          <div class="image-border-glow"></div>
          <img
            src="@/assets/announcement/listing_announcement.png"
            alt="Announcement"
            class="banner-image"
          />
        </div>

        <!-- Таймер и кнопка закрытия в правом верхнем углу -->
        <div class="controls-container">
          <!-- Таймер с круговым прогресс-баром -->
          <Transition name="control-switch" mode="out-in">
            <div
              v-if="!canClose"
              key="timer"
              class="control-element timer-circle"
              :class="{ 'timer-active': !canClose }"
            >
              <!-- Круговой прогресс-бар -->
              <svg class="timer-svg" viewBox="0 0 56 56">
                <circle
                  class="timer-track"
                  cx="28"
                  cy="28"
                  r="24"
                  fill="none"
                  stroke-width="2.5"
                />
                <circle
                  class="timer-progress"
                  cx="28"
                  cy="28"
                  r="24"
                  fill="none"
                  stroke-width="2.5"
                  :style="{
                    strokeDasharray: `${2 * Math.PI * 24}`,
                    strokeDashoffset: `${2 * Math.PI * 24 * (1 - timerProgress / 100)}`
                  }"
                />
              </svg>
              <span class="timer-text">{{ timerText }}</span>
            </div>

            <!-- Кнопка закрытия (появляется после завершения таймера) -->
            <button
              v-else
              key="close"
              class="control-element close-button"
              @click="handleClose"
              aria-label="Close announcement"
            >
              <div class="close-button-glow"></div>
              <svg width="35" height="34" viewBox="0 0 35 34" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id="closeGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" style="stop-color:#9945FF;stop-opacity:1" />
                    <stop offset="50%" style="stop-color:#8B5CF6;stop-opacity:1" />
                    <stop offset="100%" style="stop-color:#9945FF;stop-opacity:1" />
                  </linearGradient>
                </defs>
                <circle cx="12.0714" cy="12.0714" r="11.0714" transform="matrix(-0.710059 0.704142 -0.710059 -0.704142 34.9678 17)" stroke="url(#closeGradient)" stroke-width="2"></circle>
                <path d="M22.4535 21.5929L17.8181 16.9961M13.1826 12.3993L17.8181 16.9961M17.8181 16.9961L13.1826 21.5929M17.8181 16.9961L22.4535 12.3993" stroke="url(#closeGradient)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
              </svg>
            </button>
          </Transition>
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
  background:
    radial-gradient(
      ellipse at 20% 30%,
      rgba(153, 69, 255, 0.08) 0%,
      transparent 50%
    ),
    radial-gradient(
      ellipse at 80% 70%,
      rgba(49, 207, 255, 0.06) 0%,
      transparent 50%
    ),
    radial-gradient(
      ellipse at center,
      rgba(129, 67, 252, 0.04) 0%,
      rgba(0, 0, 0, 0.92) 50%,
      rgba(0, 0, 0, 0.96) 100%
    );
  backdrop-filter: blur(16px) saturate(180%);
  -webkit-backdrop-filter: blur(16px) saturate(180%);
  overflow: hidden;
}

.background-effects {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
}

.glow-effect {
  position: absolute;
  border-radius: 50%;
  filter: blur(60px);
  opacity: 0.3;
  animation: float 8s ease-in-out infinite;
}

.glow-1 {
  width: 300px;
  height: 300px;
  background: radial-gradient(circle, rgba(153, 69, 255, 0.4), transparent);
  top: 10%;
  left: 10%;
  animation-delay: 0s;
}

.glow-2 {
  width: 250px;
  height: 250px;
  background: radial-gradient(circle, rgba(49, 207, 255, 0.3), transparent);
  bottom: 15%;
  right: 15%;
  animation-delay: 2s;
}

.glow-3 {
  width: 200px;
  height: 200px;
  background: radial-gradient(circle, rgba(129, 67, 252, 0.25), transparent);
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  animation-delay: 4s;
}

@keyframes float {
  0%, 100% {
    transform: translate(0, 0) scale(1);
  }
  33% {
    transform: translate(30px, -30px) scale(1.1);
  }
  66% {
    transform: translate(-20px, 20px) scale(0.9);
  }
}

.banner-content {
  position: relative;
  max-width: 90%;
  max-height: 90vh;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1;
}

.image-wrapper {
  position: relative;
  display: inline-block;
}

.image-glow {
  position: absolute;
  inset: -50px;
  background: radial-gradient(
    ellipse at center,
    rgba(153, 69, 255, 0.5) 0%,
    rgba(139, 92, 246, 0.4) 20%,
    rgba(153, 69, 255, 0.3) 40%,
    rgba(139, 92, 246, 0.2) 60%,
    transparent 80%
  );
  border-radius: 1.5rem;
  filter: blur(35px);
  z-index: -2;
  animation: glowPulse 4s ease-in-out infinite;
}

.image-border-glow {
  position: absolute;
  inset: -3px;
  border-radius: 1rem;
  background: linear-gradient(
    135deg,
    rgba(153, 69, 255, 0.8) 0%,
    rgba(139, 92, 246, 0.7) 30%,
    rgba(153, 69, 255, 0.6) 60%,
    rgba(139, 92, 246, 0.5) 100%
  );
  filter: blur(10px);
  z-index: -1;
  opacity: 0.7;
  animation: borderGlow 3s ease-in-out infinite;
}

@keyframes glowPulse {
  0%, 100% {
    opacity: 0.6;
    transform: scale(1);
  }
  50% {
    opacity: 0.9;
    transform: scale(1.08);
  }
}

@keyframes borderGlow {
  0%, 100% {
    opacity: 0.5;
  }
  50% {
    opacity: 0.8;
  }
}

.banner-image {
  max-width: 100%;
  max-height: 90vh;
  object-fit: contain;
  border-radius: 1rem;
  box-shadow:
    0 12px 48px rgba(0, 0, 0, 0.7),
    0 0 0 1px rgba(255, 255, 255, 0.15),
    0 0 0 2px rgba(153, 69, 255, 0.3),
    0 0 60px rgba(153, 69, 255, 0.3),
    0 0 100px rgba(153, 69, 255, 0.2),
    0 0 140px rgba(153, 69, 255, 0.15);
  transition: transform 0.4s cubic-bezier(0.4, 0, 0.2, 1),
              box-shadow 0.4s ease;
  animation: imageSlideIn 0.7s cubic-bezier(0.34, 1.56, 0.64, 1);
  position: relative;
  z-index: 1;
}

@keyframes imageSlideIn {
  0% {
    transform: scale(0.9) translateY(20px);
    opacity: 0;
  }
  100% {
    transform: scale(1) translateY(0);
    opacity: 1;
  }
}

.controls-container {
  position: absolute;
  top: 1rem;
  right: 1rem;
  z-index: 10;
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
}

// Базовые стили для обоих элементов управления
.control-element {
  position: absolute;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0;
  padding: 0;
}

.timer-circle {
  position: relative;
  background: linear-gradient(
    135deg,
    rgba(16, 21, 27, 0.98) 0%,
    rgba(16, 21, 27, 0.92) 50%,
    rgba(16, 21, 27, 0.88) 100%
  );
  border: 2px solid rgba(255, 255, 255, 0.15);
  box-shadow:
    0 4px 20px rgba(0, 0, 0, 0.5),
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    inset 0 -1px 0 rgba(0, 0, 0, 0.2);

  &.timer-active {
    border-color: #9945FF;
    position: relative;
    box-shadow:
      0 4px 20px rgba(0, 0, 0, 0.5),
      0 0 0 2px rgba(153, 69, 255, 0.3),
      0 0 25px rgba(153, 69, 255, 0.4),
      0 0 40px rgba(153, 69, 255, 0.3),
      inset 0 1px 0 rgba(255, 255, 255, 0.1);
    transition: box-shadow 0.3s cubic-bezier(0.4, 0, 0.2, 1),
                border-color 0.3s cubic-bezier(0.4, 0, 0.2, 1);

    &::after {
      content: '';
      position: absolute;
      inset: -2px;
      border-radius: 50%;
      background: linear-gradient(
        135deg,
        #9945FF 0%,
        #8B5CF6 50%,
        #9945FF 100%
      );
      z-index: -1;
      opacity: 0.8;
      transition: opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    }
  }
}

.timer-svg {
  position: absolute;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
  filter: drop-shadow(0 0 2px rgba(153, 69, 255, 0.3));
  transition: filter 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  will-change: filter;
}

.timer-track {
  stroke: rgba(255, 255, 255, 0.08);
}

.timer-progress {
  stroke: url(#timerGradient);
  stroke-linecap: round;
  transition: stroke-dashoffset 0.1s cubic-bezier(0.25, 0.46, 0.45, 0.94);
  filter: drop-shadow(0 0 6px rgba(153, 69, 255, 0.7));
  will-change: stroke-dashoffset;
}

.timer-text {
  position: relative;
  color: #fff;
  font-family: 'Inter', sans-serif;
  font-weight: 800;
  font-size: 20px;
  line-height: 1;
  text-shadow:
    0 0 10px rgba(153, 69, 255, 0.6),
    0 0 20px rgba(153, 69, 255, 0.3),
    0 2px 4px rgba(0, 0, 0, 0.5);
  z-index: 1;
  letter-spacing: -0.02em;
  transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1),
              text-shadow 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  will-change: transform, text-shadow;
}


.close-button {
  position: relative;
  background: linear-gradient(
    135deg,
    rgba(16, 21, 27, 0.98) 0%,
    rgba(16, 21, 27, 0.92) 50%,
    rgba(16, 21, 27, 0.88) 100%
  );
  border: 2px solid #9945FF;

  &::before {
    content: '';
    position: absolute;
    inset: -2px;
    border-radius: 50%;
      background: linear-gradient(
        135deg,
        #9945FF 0%,
        #8B5CF6 50%,
        #9945FF 100%
      );
    z-index: -1;
    opacity: 0;
    transition: opacity 0.3s ease;
  }
  cursor: pointer;
  transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
  box-shadow:
    0 4px 20px rgba(0, 0, 0, 0.5),
    0 0 0 2px rgba(153, 69, 255, 0.25),
    0 0 25px rgba(153, 69, 255, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1);
  overflow: visible;

  &::before {
    content: '';
    position: absolute;
    inset: -4px;
    border-radius: 50%;
      background: radial-gradient(
        circle,
        rgba(153, 69, 255, 0.3) 0%,
        transparent 70%
      );
    opacity: 0;
    transition: opacity 0.3s ease;
    z-index: -1;
  }

  &:hover {
    background: linear-gradient(
      135deg,
      rgba(153, 69, 255, 0.15) 0%,
      rgba(139, 92, 246, 0.12) 30%,
      rgba(16, 21, 27, 0.95) 50%,
      rgba(16, 21, 27, 0.9) 100%
    );
    border-color: #9945FF;
    transform: scale(1.12) rotate(90deg);
    box-shadow:
      0 8px 32px rgba(0, 0, 0, 0.6),
      0 0 0 4px rgba(153, 69, 255, 0.4),
      0 0 40px rgba(153, 69, 255, 0.6),
      0 0 60px rgba(153, 69, 255, 0.4),
      0 0 80px rgba(153, 69, 255, 0.2),
      inset 0 1px 0 rgba(255, 255, 255, 0.2);

    &::before {
      opacity: 1;
    }

    .close-button-glow {
      opacity: 1;
      transform: scale(1.6);
    }
  }

  &:active {
    transform: scale(1.05) rotate(90deg);
  }

  svg {
    width: 36px;
    height: 36px;
    transition: all 0.3s ease;
    filter: drop-shadow(0 0 6px rgba(153, 69, 255, 0.7)) drop-shadow(0 0 10px rgba(153, 69, 255, 0.5));
  }

  &:hover svg {
    filter: drop-shadow(0 0 8px rgba(153, 69, 255, 0.8)) drop-shadow(0 0 12px rgba(153, 69, 255, 0.6));
  }
}

.close-button-glow {
  position: absolute;
  inset: -8px;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    rgba(153, 69, 255, 0.5) 0%,
    rgba(139, 92, 246, 0.4) 30%,
    rgba(153, 69, 255, 0.3) 70%,
    transparent 100%
  );
  opacity: 0;
  transition: all 0.4s ease;
  z-index: -1;
  filter: blur(10px);
}

// Переходы между таймером и кнопкой закрытия - исправленная версия
.control-switch-enter-active {
  transition: all 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.control-switch-leave-active {
  transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

.control-switch-enter-from {
  transform: scale(0.7) rotate(-180deg);
  opacity: 0;
  filter: blur(4px);
}

.control-switch-leave-to {
  transform: scale(0.7) rotate(180deg);
  opacity: 0;
  filter: blur(4px);
}

.control-switch-enter-to,
.control-switch-leave-from {
  transform: scale(1) rotate(0deg);
  opacity: 1;
  filter: blur(0);
}

// Анимации появления/исчезновения баннера
.banner-fade-enter-active {
  transition: opacity 0.5s cubic-bezier(0.4, 0, 0.2, 1);
}

.banner-fade-leave-active {
  transition: opacity 0.3s ease;
}

.banner-fade-enter-from,
.banner-fade-leave-to {
  opacity: 0;
}

// Адаптивность для мобильных устройств
@media (max-width: 768px) {
  .announcement-banner {
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }

  .glow-effect {
    filter: blur(40px);
  }

  .glow-1,
  .glow-2,
  .glow-3 {
    width: 150px;
    height: 150px;
  }

  .banner-content {
    max-width: 95%;
  }

  .image-glow {
    inset: -40px;
    filter: blur(30px);
  }

  .banner-image {
      box-shadow:
      0 6px 24px rgba(0, 0, 0, 0.6),
      0 0 0 1px rgba(255, 255, 255, 0.1),
      0 0 0 2px rgba(153, 69, 255, 0.25),
      0 0 40px rgba(153, 69, 255, 0.2),
      0 0 60px rgba(153, 69, 255, 0.15);
  }

  .controls-container {
    top: 0.75rem;
    right: 0.75rem;
    width: 48px;
    height: 48px;
  }

  .control-element {
    width: 48px;
    height: 48px;
  }

  .timer-circle,
  .close-button {
    width: 48px;
    height: 48px;
  }

  .timer-text {
    font-size: 18px;
  }

  .close-button svg {
    width: 32px;
    height: 32px;
  }
}

@media (max-width: 480px) {
  .controls-container {
    top: 0.5rem;
    right: 0.5rem;
    width: 44px;
    height: 44px;
  }

  .control-element {
    width: 44px;
    height: 44px;
  }

  .timer-circle,
  .close-button {
    width: 44px;
    height: 44px;
  }

  .timer-text {
    font-size: 16px;
  }

  .close-button svg {
    width: 30px;
    height: 30px;
  }
}
</style>
