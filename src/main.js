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
import { createAppKit } from '@reown/appkit/vue'
import { SolanaAdapter } from '@reown/appkit-adapter-solana'
import { solana, solanaTestnet, solanaDevnet } from '@reown/appkit/networks'
import { walletConnectConfig } from './config/walletconnect'
import { refreshSolanaClusterPreference } from './services/solana-simple'
// Import wallet adapters for Solana wallets filtering
// Импортируем адаптеры кошельков для фильтрации Solana кошельков
// Using only Phantom - most popular Solana wallet
// Используем только Phantom - самый популярный Solana кошелек
// Other wallets (Solflare, Backpack, Trust, Coinbase, Ledger) will be available via WalletConnect protocol
// Другие кошельки (Solflare, Backpack, Trust, Coinbase, Ledger) будут доступны через протокол WalletConnect
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom'

const app = createApp(App)
app.use(createPinia())
// app.use(TonConnectUIPlugin, options)
app.use(autoAnimatePlugin)
app.use(router)
app.use(i18n)

// Initialize Reown AppKit for WalletConnect
async function initializeAppKit() {
  try {
    // Get Solana network preference
    const cluster = await refreshSolanaClusterPreference()
    
    // Map cluster to AppKit network format
    // AppKit uses network objects, not strings
    const networks = cluster === 'devnet' 
      ? [solanaDevnet, solanaTestnet, solana] // devnet first
      : [solana, solanaTestnet, solanaDevnet] // mainnet first

    console.log('🔧 Initializing Reown AppKit with cluster:', cluster)
    console.log('🔧 Using networks:', networks.map(n => n.id))

    // Create Solana adapter with only Phantom wallet
    // Создаем адаптер Solana только с кошельком Phantom
    // Using only Phantom - most popular Solana wallet
    // Используем только Phantom - самый популярный Solana кошелек
    // Other wallets (Solflare, Backpack, Trust, Coinbase, Ledger) will be available via WalletConnect protocol
    // Другие кошельки (Solflare, Backpack, Trust, Coinbase, Ledger) будут доступны через протокол WalletConnect
    // JavaScript filtering in useWalletConnect.ts will hide unwanted wallets (MetaMask, etc.)
    // JavaScript фильтрация в useWalletConnect.ts скроет нежелательные кошельки (MetaMask и т.д.)
    const solanaAdapter = new SolanaAdapter({
      wallets: [
        new PhantomWalletAdapter()      // Phantom - самый популярный Solana кошелек
      ]
    })
    
    console.log('✅ Created Solana adapter with', solanaAdapter.wallets?.length || 'default', 'wallets')

    // Create AppKit instance - this MUST be called before app.mount()
    // createAppKit registers AppKit globally via getAppKit() so useAppKit() can access it
    const appKitInstance = createAppKit({
      adapters: [solanaAdapter],
      networks: networks,
      projectId: walletConnectConfig.projectId,
      metadata: walletConnectConfig.metadata,
      features: {
        analytics: false, // Disable analytics for privacy
        email: false, // Hide email login option
        socials: false, // Hide social login options (Google, Discord, etc.)
      },
      // Filter to show only popular Solana wallets (Phantom first)
      // Фильтруем, чтобы показывать только популярные Solana кошельки (Phantom первым)
      // Note: AppKit may not support wallet filtering via config, so we use CSS instead
      // Примечание: AppKit может не поддерживать фильтрацию кошельков через конфигурацию, поэтому используем CSS
      // Email and social login are also hidden via CSS in main.css
      // Email и социальные входы также скрыты через CSS в main.css
    })

    console.log('✅ Reown AppKit instance created:', appKitInstance)

    // Give AppKit a moment to register globally
    // getAppKit() is called inside createAppKit() to register the instance
    await new Promise(resolve => setTimeout(resolve, 100))

    // Verify AppKit is registered by trying to access it
    try {
      // Import useAppKit to test if it's available
      const { useAppKit: testUseAppKit } = await import('@reown/appkit/vue')
      // This will throw if AppKit is not initialized
      const testInstance = testUseAppKit()
      console.log('✅ AppKit verified - useAppKit() is accessible:', !!testInstance)
    } catch (verifyError) {
      console.warn('⚠️ AppKit verification failed (may still work):', verifyError.message)
    }

    console.log('✅ Reown AppKit initialized successfully')
    return appKitInstance
  } catch (error) {
    console.error('❌ Failed to initialize Reown AppKit:', error)
    // Don't throw - allow app to continue without WalletConnect
    return null
  }
}

// Initialize AppKit BEFORE mounting app
// This is CRITICAL - useAppKit() requires createAppKit() to be called first
// We must wait for initialization to complete before mounting
(async () => {
  try {
    const appKitInstance = await initializeAppKit()
    if (appKitInstance) {
      console.log('✅ AppKit initialized successfully before app mount')
      console.log('✅ AppKit instance:', appKitInstance)
    } else {
      console.warn('⚠️ AppKit initialization returned null, but continuing...')
    }
  } catch (err) {
    console.error('❌ AppKit initialization error (app will continue without WalletConnect):', err)
    console.error('❌ Error details:', err?.message, err?.stack)
    // App can continue without WalletConnect
  }
  
  // Mount app AFTER AppKit initialization (successful or not)
  // This ensures createAppKit() was called before any component tries to use useAppKit()
  console.log('🚀 Mounting Vue app...')
  app.mount('#app')
  console.log('✅ Vue app mounted')
})()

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
