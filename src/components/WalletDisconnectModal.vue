<template>
  <div v-if="isOpen" class="modal-mask" @click="closeModal">
    <div class="modal-wrapper">
      <div class="modal-container">
        <div class="grouping">
          <div class="col-grouping">
            <div class="modal-header">
              <slot name="header">{{ t('modals.wallet_disconnect.title') }}</slot>
            </div>
            <div class="modal-body">
              {{ t('modals.wallet_disconnect.message') }}
            </div>
          </div>

          <button class="close" @click="closeModal">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M18 6L6 18M6 6L18 18" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </button>
        </div>

        <div class="modal-actions">
          <button class="cancel-btn" @click="closeModal">
            {{ t('modals.wallet_disconnect.cancel') }}
          </button>
          <button class="disconnect-btn" @click="confirmDisconnect" :disabled="loading">
            <div v-if="loading" class="loading-spinner-small"></div>
            {{ loading ? t('modals.wallet_disconnect.disconnecting') : t('modals.wallet_disconnect.disconnect') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'confirm'])

const loading = ref(false)

const closeModal = () => {
  if (!loading.value) {
    emit('close')
  }
}

const confirmDisconnect = async () => {
  loading.value = true
  try {
    emit('confirm')
  } finally {
    loading.value = false
  }
}
</script>

<style lang="scss" scoped>
.modal-mask {
  position: fixed;
  z-index: 10000;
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
  max-width: 400px;
  padding: 15px 0 10px;
  background: #10151b;
  transition: all 0.3s ease;
  box-shadow: inset 0 0 0 1px #ff3b59;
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
    margin-bottom: 1.5rem;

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
  line-height: 1.4;
}

.modal-actions {
  width: 90%;
  display: flex;
  gap: 12px;
  justify-content: center;
}

.cancel-btn {
  flex: 1;
  padding: 12px 16px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  color: #fff;
  font-family: 'Inter' !important;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.3);
  }

  &:active {
    transform: translateY(1px);
  }
}

.disconnect-btn {
  flex: 1;
  padding: 12px 16px;
  background: #ff3b59;
  border: 1px solid #ff3b59;
  border-radius: 8px;
  color: #fff;
  font-family: 'Inter' !important;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s ease;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;

  &:hover:not(:disabled) {
    background: #ff2d4f;
    border-color: #ff2d4f;
  }

  &:active:not(:disabled) {
    transform: translateY(1px);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.loading-spinner-small {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top: 2px solid #fff;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

// Responsive adjustments
@media (max-width: 480px) {
  .modal-container {
    width: 95%;
    padding: 12px 0 8px;
  }

  .grouping {
    margin-bottom: 1rem;
  }

  .modal-actions {
    gap: 8px;
  }

  .cancel-btn,
  .disconnect-btn {
    padding: 10px 12px;
    font-size: 13px;
  }
}
</style>
