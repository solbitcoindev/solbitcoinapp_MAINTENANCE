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
// According to Reown docs, for Solana in Vue we should use @reown/appkit-solana/vue
// Согласно документации Reown, для Solana в Vue нужно использовать @reown/appkit-solana/vue
// But if that package is not installed, we can use @reown/appkit/vue
// Но если этот пакет не установлен, можно использовать @reown/appkit/vue
// Note: @reown/appkit-solana might be a separate package or an export path
// Примечание: @reown/appkit-solana может быть отдельным пакетом или путем экспорта
import { createAppKit } from '@reown/appkit/vue'
import { SolanaAdapter } from '@reown/appkit-adapter-solana'
import { solana, solanaTestnet, solanaDevnet } from '@reown/appkit/networks'
import { walletConnectConfig } from './config/walletconnect'
import { refreshSolanaClusterPreference } from './services/solana-simple'
// Import wallet adapters for Solana wallets filtering
// Импортируем адаптеры кошельков для фильтрации Solana кошельков
// Import popular Solana wallet adapters
// Импортируем популярные адаптеры Solana кошельков
// Note: Only PhantomWalletAdapter is used for direct browser extension connection
// Примечание: Только PhantomWalletAdapter используется для прямого подключения через расширение браузера
// Other wallets (Solflare, Backpack, etc.) work through WalletConnect protocol automatically
// Другие кошельки (Solflare, Backpack и т.д.) работают через протокол WalletConnect автоматически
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

    // Create Solana adapter
    // Создаем адаптер Solana
    // Note: wallets parameter adds additional adapters but doesn't filter WalletConnect modal
    // Примечание: параметр wallets добавляет дополнительные адаптеры, но не фильтрует модальное окно WalletConnect
    // WalletConnect shows all available wallets through its protocol
    // WalletConnect показывает все доступные кошельки через свой протокол
    // We'll filter wallets in the modal using JavaScript (see useWalletConnect.ts)
    // Мы будем фильтровать кошельки в модальном окне с помощью JavaScript (см. useWalletConnect.ts)
    const solanaAdapter = new SolanaAdapter({
      // Optional: add wallet adapters for direct connection (not via WalletConnect)
      // Опционально: добавляем адаптеры кошельков для прямого подключения (не через WalletConnect)
      // These are for injected wallets (like Phantom browser extension)
      // Это для инжектированных кошельков (например, расширение Phantom)
      wallets: [
        new PhantomWalletAdapter()      // Phantom - для прямого подключения через расширение браузера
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
      // Featured wallets - shown first in the modal (order is respected)
      // Рекомендуемые кошельки - показываются первыми в модалке (порядок соблюдается)
      // Phantom first, then Solflare
      // Phantom первым, затем Solflare
      featuredWalletIds: [
        'a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393', // Phantom (Solana) - первый
        '1ca0bdd4747578705b1939af023d120677c64fe6ca76add81fda36e350605e79', // Solflare (Solana) - второй
        '2bd8c14e035c2d48f184aaa168559e86b0e3433228d3c4075900a221785019b0', // Backpack (Solana) - третий
        // Backpack (Solana) - третий
        // Wallet ID для Backpack нужно найти на https://explorer.walletconnect.com/
        // После поиска замените этот комментарий на wallet ID
        // Note: More popular Solana wallets can be added here
        // Примечание: Больше популярных Solana кошельков можно добавить здесь
      ],
      // Exclude unwanted wallets using wallet IDs from WalletConnect registry
      // Исключаем нежелательные кошельки, используя wallet IDs из реестра WalletConnect
      // Note: Wallet IDs can be found at https://explorer.walletconnect.com/
      // Примечание: Wallet IDs можно найти на https://explorer.walletconnect.com/
      excludeWalletIds: [
        // Ethereum/EVM wallets (not Solana)
        // Ethereum/EVM кошельки (не Solana)
        '1ae92b26df02f0abca6304df07debccd18262fdf5fe82daa81593582dac9a369', // MetaMask (EVM only) - primary ID
        'c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96', // MetaMask (EVM only) - alternative ID
        '8b830a2b724a9c3fbab63af6f55ed29c9dfa8a55e732dc88c80a196a2ba136c6', // Magic Eden (EVM only) - alternative ID
        // NFT marketplaces (not wallets)
        // NFT маркетплейсы (не кошельки)
        // Magic Eden wallet ID needs to be found at https://explorer.walletconnect.com/
        // Wallet ID для Magic Eden нужно найти на https://explorer.walletconnect.com/
        // После поиска добавьте wallet ID здесь для исключения Magic Eden
        // Note: More wallet IDs can be added from https://explorer.walletconnect.com/
        // Примечание: Больше wallet IDs можно найти на https://explorer.walletconnect.com/
        // To find wallet IDs: go to https://explorer.walletconnect.com/, search for wallet name, copy the wallet ID
        // Чтобы найти wallet IDs: перейдите на https://explorer.walletconnect.com/, найдите кошелек, скопируйте wallet ID
      ],
      // Hide "All Wallets" button - this should also hide the search input field
      // Скрываем кнопку "All Wallets" - это также должно скрыть поле поиска
      // According to Reown docs: allWallets: 'HIDE' removes the "All Wallets" button
      // Согласно документации Reown: allWallets: 'HIDE' удаляет кнопку "All Wallets"
      // The search input is typically shown in the "All Wallets" view
      // Поле поиска обычно показывается в представлении "All Wallets"
      allWallets: 'HIDE'
      // Note: AppKit will automatically show only Solana wallets when namespace: "solana" is used in open()
      // Примечание: AppKit автоматически покажет только Solana кошельки, когда используется namespace: "solana" в open()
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
