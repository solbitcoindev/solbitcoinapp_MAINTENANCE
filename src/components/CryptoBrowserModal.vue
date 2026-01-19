<script setup>
import { defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { dismissCryptoBrowserNotification } from '@/utils/browserDetector'

const Exit = defineAsyncComponent(() => import('@/assets/upg-modal-close.svg'))
const { t } = useI18n()

// Props для определения открытого магазина
const props = defineProps({
  openShop: {
    type: String,
    default: null,
    validator: (value) => !value || ['asics', 'boosters', 'powerplants'].includes(value)
  }
})

const emit = defineEmits(['close', 'openWallet'])

const handleClose = () => {
  // Сохраняем флаг, что пользователь закрыл уведомление
  dismissCryptoBrowserNotification()
  emit('close')
}

const handleOpenWallet = () => {
  // Открываем Phantom браузер с текущим сайтом
  // Если Phantom установлен, откроется браузер с сайтом (логин или главная, в зависимости от авторизации)
  // Если не установлен, откроется страница загрузки
  if (typeof window !== 'undefined') {
    // Создаем URL с учетом открытого магазина
    const url = new URL(window.location.href)

    // Добавляем query параметр для открытия нужного магазина
    if (props.openShop === 'asics') {
      url.searchParams.set('openAsics', 'true')
    } else if (props.openShop === 'boosters') {
      url.searchParams.set('openBoosters', 'true')
    } else if (props.openShop === 'powerplants') {
      url.searchParams.set('openPowerPlants', 'true')
    }

    const currentUrl = url.toString()

    // Используем deep link для открытия Phantom браузера с текущим сайтом
    // Формат: https://phantom.app/ul/browse/<encoded_url>
    // Phantom использует путь, а не query параметр для URL
    const encodedUrl = encodeURIComponent(currentUrl)
    const phantomBrowserUrl = `https://phantom.app/ul/browse/${encodedUrl}`

    console.log('🔗 Opening Phantom browser with URL:', currentUrl)
    console.log('🔗 Shop to open:', props.openShop)
    console.log('🔗 Phantom deep link:', phantomBrowserUrl)

    try {
      // Пытаемся открыть через deep link (откроет Phantom браузер, если установлен)
      // Phantom браузер откроет сайт с указанным URL, и сайт сам определит, показывать ли логин или главную
      window.location.href = phantomBrowserUrl
    } catch (error) {
      console.error('Failed to open Phantom browser:', error)
      // Fallback: открываем страницу загрузки Phantom
      window.open('https://phantom.com/download', '_blank', 'noopener,noreferrer')
    }
  }
  emit('openWallet')
}
</script>

<template>
  <div class="modal-mask" name="modal">
    <div class="modal-wrapper">
      <div class="modal-container">
        <button class="close" @click="handleClose">
          <Exit style="color: #fff" />
        </button>
        <div class="grouping">
          <div class="modal-header">
            {{ t('crypto_browser_modal.title') }}
          </div>
          <div class="modal-body">
            {{ t('crypto_browser_modal.body') }}
          </div>
          <div class="buttons-group">
            <button class="confirm" @click="handleOpenWallet">
              {{ t('crypto_browser_modal.open_wallet_btn') }}
            </button>
            <button class="cancel" @click="handleClose">
              {{ t('crypto_browser_modal.close_btn') }}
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

    .buttons-group {
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 1rem;
      margin-bottom: 5px;

      .confirm {
        width: 60%;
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
      }

      .cancel {
        width: 40%;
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
</style>
