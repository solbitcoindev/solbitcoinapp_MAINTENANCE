import './assets/main.css'
import 'web-animations-js'
import { autoAnimatePlugin } from '@formkit/auto-animate/vue'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
// import { TonConnectUIPlugin, THEME } from '@townsquarelabs/ui-vue'

import App from './App.vue'
import router from './router'
import i18n from './utils/i18n'
import { startTokenAutoRefresh } from './services/auth'
import { setupMobileErrorHandling } from './utils/mobileErrorHandler'
import { solanaWalletService } from './services/solana-simple'

const app = createApp(App)
app.use(createPinia())
// app.use(TonConnectUIPlugin, options)
app.use(autoAnimatePlugin)
app.use(router)
app.use(i18n)

app.mount('#app')

// Запускаем периодическое обновление токена после монтирования приложения
startTokenAutoRefresh()

// Настраиваем обработку ошибок для мобильных устройств
setupMobileErrorHandling()

// Handle Phantom mobile callbacks after returning to the page
const tryHandlePhantomCallback = async () => {
  try {
    await solanaWalletService.handleMobileWalletCallback()
  } catch (e) {
    console.error('Phantom mobile callback handling error:', e)
  }
}

// On initial load (in case Phantom redirected back to a fresh page)
setTimeout(tryHandlePhantomCallback, 0)

// When page becomes visible after returning from Phantom
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    tryHandlePhantomCallback()
  }
})
