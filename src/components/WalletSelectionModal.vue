<template>
  <div v-if="isOpen" class="modal-mask" @click="closeModal">
    <div class="modal-wrapper">
      <div class="modal-container">
        <div class="grouping">
          <div class="col-grouping">
            <div class="modal-header">
              <slot name="header">{{ t('modals.wallet_selection.title') }}</slot>
            </div>
            <div class="modal-body">
              {{ t('modals.wallet_selection.description') }}
            </div>
          </div>

          <button class="close" @click="closeModal">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M18 6L6 18M6 6L18 18" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </button>
        </div>

        <div class="wallet-list">
          <div
            v-for="wallet in wallets"
            :key="wallet.name"
            class="wallet-item"
            @click="selectWallet(wallet)"
          >
            <div class="wallet-icon">
              <img
                :src="wallet.icon"
                :alt="wallet.name"
                @error="handleImageError($event, wallet)"
              />
            </div>
            <div class="wallet-info">
              <h4>{{ wallet.name }}</h4>
              <p>{{ wallet.description }}</p>
            </div>
            <div class="wallet-arrow">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M9 18L15 12L9 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <p class="footer-text">
            {{ t('modals.wallet_selection.footer_text') }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

// Импорт иконки Phantom
const phantomIcon = new URL('/src/assets/phantom_icon.svg', import.meta.url).href

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'wallet-selected'])

// Список доступных кошельков
const wallets = computed(() => [
  {
    name: 'Phantom',
    description: t('modals.wallet_selection.connect_via_phantom'),
    icon: phantomIcon,
    type: 'phantom'
  }
])

const closeModal = () => {
  emit('close')
}

const selectWallet = async (wallet) => {
  try {
    console.log('Selected wallet:', wallet.name)
    emit('wallet-selected', wallet)
    closeModal()
  } catch (error) {
    console.error('Error selecting wallet:', error)
  }
}

const handleImageError = (event, wallet) => {
  console.warn(`Failed to load icon for ${wallet.name}`)
  // Set a fallback icon with purple color
  event.target.src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzYiIGhlaWdodD0iMzYiIHZpZXdCb3g9IjAgMCAzNiAzNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjM2IiBoZWlnaHQ9IjM2IiByeD0iOCIgZmlsbD0iIzgxNDNGQyIvPgo8dGV4dCB4PSIxOCIgeT0iMjIiIGZvbnQtZmFtaWx5PSJBcmlhbCIgZm9udC1zaXplPSIxMiIgZmlsbD0id2hpdGUiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkFjY291bnQ8L3RleHQ+Cjwvc3ZnPgo='
}
</script>

<style lang="scss" scoped>
.modal-mask {
  position: fixed;
  z-index: 9998;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: table;
  background-color: #00000050;
  transition: opacity 0.3s ease;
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
  max-width: 450px;
  padding: 25px 0 20px;
  background: #10151b;
  transition: all 0.3s ease;
  box-shadow: inset 0 0 0 1px #fff;
  font-family: Helvetica, Arial, sans-serif;
  border-radius: 1rem;

  .close {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
    background: none;
    border: none;
    cursor: pointer;
    padding: 4px;
    border-radius: 4px;
    transition: background-color 0.3s ease;

    &:hover {
      background-color: rgba(255, 255, 255, 0.1);
    }
  }

  .grouping {
    width: 90%;
    display: flex;
    align-items: start;
    gap: 0.5rem;
    margin-bottom: 1rem;

    .col-grouping {
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: start;
      margin-left: 5px;
    }
  }
}

.modal-header {
  color: #fff;
  font-weight: 600;
  font-size: 18px;
  line-height: 1.3;
  font-family: 'Inter' !important;
  margin-bottom: 0.5rem;
}

.modal-body {
  white-space: pre-wrap;
  text-align: left;
  font-family: 'Inter' !important;
  font-weight: 400;
  font-size: 11px;
  color: #8b898b;
  margin: 0;
}

.wallet-list {
  width: 90%;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.wallet-item {
  position: relative;
  display: flex;
  align-items: center;
  padding: 14px 18px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.3s ease;
  animation: slideInUp 0.3s ease forwards;
  opacity: 0;
  transform: translateY(20px);
  overflow: hidden;

  // Анимированная фиолетовая обводка
  &::before {
    content: '';
    position: absolute;
    top: -2px;
    left: -2px;
    right: -2px;
    bottom: -2px;
    background: linear-gradient(
      90deg,
      #8143FC 0%,
      #B28FF8 25%,
      #D340FF 50%,
      #B28FF8 75%,
      #8143FC 100%
    );
    background-size: 200% 100%;
    border-radius: 8px;
    z-index: -1;
    animation: borderGlow 3s linear infinite;
  }

  // Внутренняя обводка для эффекта "змейки"
  &::after {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: 
      linear-gradient(90deg, transparent, rgba(129, 67, 252, 0.3), transparent),
      linear-gradient(180deg, transparent, rgba(178, 143, 248, 0.3), transparent);
    background-size: 200% 200%;
    border-radius: 8px;
    opacity: 0.6;
    animation: snakeGlow 4s ease-in-out infinite;
    pointer-events: none;
  }

  &:nth-child(1) { animation-delay: 0.1s; }

  &:hover {
    background: rgba(129, 67, 252, 0.15);
    transform: translateY(-1px);
    
    &::before {
      animation-duration: 1.5s;
    }
    
    &::after {
      opacity: 0.9;
    }
  }

  &:active {
    transform: translateY(0);
  }

  .wallet-icon {
    position: relative;
    width: 40px;
    height: 40px;
    margin-right: 14px;
    border-radius: 8px;
    overflow: visible;
    background: linear-gradient(135deg, #8143FC, #B28FF8);
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 0 10px rgba(129, 67, 252, 0.5);
    z-index: 1;
    flex-shrink: 0;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 6px;
      display: block;
    }
  }

  .wallet-info {
    flex: 1;
    z-index: 1;

    h4 {
      color: #fff;
      font-size: 14px;
      font-weight: 600;
      margin: 0 0 2px 0;
      font-family: 'Inter' !important;
    }

    p {
      color: #8b898b;
      font-size: 11px;
      margin: 0;
      font-family: 'Inter' !important;
    }
  }

  .wallet-arrow {
    color: #8143FC;
    margin-left: 8px;
    z-index: 1;
    transition: transform 0.3s ease;
  }

  &:hover .wallet-arrow {
    transform: translateX(3px);
    color: #B28FF8;
  }
}

@keyframes borderGlow {
  0% {
    background-position: 0% 50%;
  }
  100% {
    background-position: 200% 50%;
  }
}

@keyframes snakeGlow {
  0%, 100% {
    background-position: 0% 0%;
  }
  25% {
    background-position: 100% 0%;
  }
  50% {
    background-position: 100% 100%;
  }
  75% {
    background-position: 0% 100%;
  }
}

.modal-footer {
  width: 90%;
  text-align: center;

  .footer-text {
    color: #8b898b;
    font-size: 10px;
    margin: 0;
    font-family: 'Inter' !important;
  }
}

// Responsive adjustments for mobile
@media (max-width: 768px) {
  .modal-wrapper {
    vertical-align: middle;
    padding: 1rem 0;
  }

  .modal-container {
    max-width: 420px;
    padding: 22px 0 18px;
  }
}

@media (max-width: 480px) {
  .modal-wrapper {
    padding: 0.5rem 0;
  }

  .modal-container {
    width: 95%;
    padding: 20px 0 16px;
  }

  .grouping {
    margin-bottom: 1rem;
  }

  .wallet-list {
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  .wallet-item {
    padding: 12px 14px;

    .wallet-icon {
      width: 36px;
      height: 36px;
      margin-right: 12px;
    }

    .wallet-info h4 {
      font-size: 13px;
    }

    .wallet-info p {
      font-size: 10px;
    }
  }
}

@keyframes slideInUp {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
