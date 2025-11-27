<script setup>
import { defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'

const Exit = defineAsyncComponent(() => import('@/assets/upg-modal-close.svg'))
const { t } = useI18n()

const props = defineProps({
  confirmLabel: {
    type: String,
    default: null,
  },
  cancelLabel: {
    type: String,
    default: null,
  },
  status: {
    type: String,
    default: null, // 'warning', 'error', 'success'
  },
  bodyHtml: {
    type: String,
    default: null,
  },
})

const emit = defineEmits(['close'])

const emitClose = () => {
  emit('close', { check: false })
}
const emitConfirm = () => {
  emit('close', { check: true })
}
</script>

<template>
  <div class="modal-mask" name="modal">
    <div class="modal-wrapper">
      <div 
        class="modal-container"
        :class="{
          'status-warning': props.status === 'warning',
          'status-error': props.status === 'error',
          'status-success': props.status === 'success',
        }"
      >
        <button class="close" @click="emitClose">
          <Exit style="color: #fff" />
        </button>
        <div class="grouping">
          <div class="modal-header">
            <slot name="header">{{ t('modals.info_modal.title') }}</slot>
          </div>
          <div class="modal-body" v-if="props.bodyHtml" v-html="props.bodyHtml"></div>
          <div class="modal-body" v-else>
            <slot name="modal-body"></slot>
          </div>
          <div class="buttons-group">
            <button class="confirm" :class="{ 'full-width': !props.cancelLabel }" @click="emitConfirm">
              {{ props.confirmLabel || t('modals.info_modal.confirm') }}
            </button>
            <button v-if="props.cancelLabel" class="cancel" @click="emitClose">
              {{ props.cancelLabel }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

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
  padding: 15px 0 10px;
  background: #10151b;
  transition: all 0.3s ease;
  box-shadow: inset 0 0 0 1px #ffffff70;
  font-family: Helvetica, Arial, sans-serif;
  border-radius: 1rem;

  &.status-warning {
    box-shadow: inset 0 0 0 1px #ffd500;
  }

  &.status-error {
    box-shadow: inset 0 0 0 1px #ff3b59;
  }

  &.status-success {
    box-shadow: inset 0 0 0 1px #48b16e;
  }

  .close {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
  }

  .grouping {
    width: 90%;
    display: flex;
    flex-direction: column;
    align-items: start;
    gap: 0.5rem;

    .price {
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      gap: 0.5rem;

      .kw-price,
      .tbtc-price {
        width: 100%;
        display: flex;
        justify-content: space-between;
        align-items: center;
        color: #fff;
        font-family: 'Inter' !important;
        font-size: 11px;
      }
    }

    .buttons-group {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 1rem;
      margin-bottom: 5px;

      .confirm {
        width: 70%;
        padding: 0.3rem 0.5rem;
        color: #000;
        border-radius: 5rem;
        background: radial-gradient(ellipse 80% 20% at top, #ffffff50, transparent),
          linear-gradient(to bottom, #e2f974, #009600);
        box-shadow:
          inset 0 0 0 2px #10151b,
          0 0 0 1px #8be113;

        &:active {
          background: radial-gradient(ellipse 80% 20% at top, #ffffff50, transparent),
            linear-gradient(to bottom, #e2f97490, #00960090);
        }

        &.full-width {
          width: 100%;
        }
      }

      .cancel {
        width: 30%;
        padding: 0.3rem 0.5rem;
        color: #fff;
        border-radius: 5rem;
        box-shadow: 0 0 0 1px #fe3b59;

        &:active {
          background-color: #fe3b59;
        }
      }
    }
  }
}

.modal-header {
  width: 100%;
  text-align: center;
  color: #fff;
  font-weight: 600;
  font-size: 18px;
  line-height: 1.3;
  font-family: 'Inter' !important;
}

.modal-body {
  white-space: pre-wrap;
  text-align: center;
  font-family: 'Inter' !important;
  font-weight: 500;
  font-size: 13.5px;
  color: #8b898b;
  margin: 0 0 10px;
  width: 100%;
}

.modal-default-button {
  float: right;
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
</style>
