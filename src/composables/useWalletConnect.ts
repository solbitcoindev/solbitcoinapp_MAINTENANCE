import { ref, onMounted, onUnmounted, computed, toRaw, unref, watchEffect } from 'vue'
// According to Reown docs, for Solana in Vue we should use @reown/appkit-solana/vue
// Согласно документации Reown, для Solana в Vue нужно использовать @reown/appkit-solana/vue
// But if that package is not installed, we can use @reown/appkit/vue
// Но если этот пакет не установлен, можно использовать @reown/appkit/vue
import { useAppKit, useAppKitAccount, useAppKitProvider, useDisconnect, useAppKitEvents } from '@reown/appkit/vue'
import { useAppKitConnection } from '@reown/appkit-adapter-solana/vue'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import { host } from '../../axios.config'
import { useAppStore } from '@/stores/app'
import { refreshSolanaClusterPreference } from '@/services/solana-simple'

export function useWalletConnect() {
  const connected = ref(false)
  const publicKey = ref<string | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const app = useAppStore()
  const encryptionKeyPair = ref<{ publicKey: Uint8Array; secretKey: Uint8Array } | null>(null)

  // Helper functions for mobile detection (same as usePhantomWallet)
  // Вспомогательные функции для определения мобильных устройств (как в usePhantomWallet)
  function isMobile() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  }

  function isInAppBrowser() {
    return /FBAN|FBAV|Instagram|Telegram|Line|Messenger/i.test(navigator.userAgent)
  }

  // Generate encryption keypair for mobile Phantom connection
  // Генерируем пару ключей шифрования для мобильного подключения Phantom
  function generateEncryptionKeyPair() {
    const keypair = nacl.box.keyPair()
    encryptionKeyPair.value = {
      publicKey: keypair.publicKey,
      secretKey: keypair.secretKey
    }
    console.log('✅ Generated encryption keypair for mobile connection')
  }

  // AppKit composables - MUST be called at setup() level, not inside functions
  // These composables use Vue lifecycle hooks and must be called during setup()
  let appKitModal: any = null
  let appKitAccount: any = null
  let appKitProvider: any = null
  let appKitConnection: any = null
  let appKitDisconnect: any = null
  let appKitEvents: any = null
  let open: (() => void) | null = null
  let close: (() => void) | null = null
  const isAppKitReady = ref(false)

  // Try to initialize AppKit composables immediately (at setup level)
  try {
    appKitModal = useAppKit()
    appKitAccount = useAppKitAccount()
    appKitProvider = useAppKitProvider('solana')
    // useAppKitConnection doesn't need namespace parameter - it uses the same namespace as useAppKitProvider
    // useAppKitConnection не требует параметр namespace - он использует тот же namespace, что и useAppKitProvider
    appKitConnection = useAppKitConnection()
    appKitDisconnect = useDisconnect()
    appKitEvents = useAppKitEvents()

    if (appKitModal) {
      open = appKitModal.open
      close = appKitModal.close
      isAppKitReady.value = true
      console.log('✅ AppKit composables initialized at setup level')
    }
  } catch (err) {
    console.warn('⚠️ AppKit composables not available at setup:', err)
    // Will retry later
  }

  // Function to check if AppKit is ready (just check, no initialization)
  // Composables are already initialized at setup level
  function checkAppKitReady() {
    if (isAppKitReady.value && appKitModal && appKitAccount && appKitProvider) {
      return true
    }

    // If composables were initialized at setup but not marked as ready
    if (appKitModal && appKitAccount && appKitProvider) {
      open = appKitModal.open
      close = appKitModal.close
      isAppKitReady.value = true
      return true
    }

    return false
  }

  // Function to wait for AppKit to be ready (with retries)
  async function waitForAppKit(maxRetries = 20, delay = 250) {
    // Check if already ready
    if (checkAppKitReady()) {
      return true
    }

    // If not ready, wait and retry
    for (let i = 0; i < maxRetries; i++) {
      await new Promise(resolve => setTimeout(resolve, delay))
      if (checkAppKitReady()) {
        return true
      }
      if (i % 5 === 0) { // Log every 5th attempt to reduce spam
        console.log(`⏳ Waiting for AppKit... (attempt ${i + 1}/${maxRetries})`)
      }
    }

    console.error('❌ AppKit not ready after all retries')
    return false
  }

  // REMOVED: DOM-based wallet filtering - now using AppKit configuration only
  // УДАЛЕНО: Фильтрация кошельков через DOM - теперь используем только конфигурацию AppKit
  // AppKit will automatically show only Solana wallets when namespace: "solana" is used
  // AppKit автоматически покажет только Solana кошельки, когда используется namespace: "solana"
  // Exclude unwanted wallets via excludeWalletIds in main.js createAppKit configuration
  // Исключаем нежелательные кошельки через excludeWalletIds в конфигурации createAppKit в main.js
  // All DOM filtering code has been removed - AppKit handles filtering via configuration
  // Весь код фильтрации через DOM удален - AppKit обрабатывает фильтрацию через конфигурацию

  // Helper function to handle Solflare mobile deeplink connection
  // Вспомогательная функция для обработки мобильного подключения Solflare через deeplink
  // Note: Solflare mobile uses WalletConnect protocol, but we can try direct deeplink as fallback
  // Примечание: Solflare mobile использует протокол WalletConnect, но можем попробовать прямой deeplink как резерв
  async function connectSolflareMobile() {
    console.log('📱 Mobile device detected, attempting Solflare connection via WalletConnect...')

    // For Solflare, we'll let WalletConnect handle the connection
    // For now, just log that we're allowing WalletConnect to proceed
    // Для Solflare мы позволим WalletConnect обработать подключение
    // Пока что просто логируем, что мы позволяем WalletConnect продолжить
    console.log('ℹ️ Solflare mobile connection will use WalletConnect protocol')
    console.log('ℹ️ If it redirects to browser instead of app, this is a known WalletConnect limitation')

    // Note: Solflare mobile app should handle WalletConnect properly
    // If it doesn't, we might need to implement a custom deeplink similar to Phantom
    // Примечание: Мобильное приложение Solflare должно правильно обрабатывать WalletConnect
    // Если не работает, возможно, нужно реализовать кастомный deeplink аналогично Phantom

    // For now, return and let WalletConnect handle it
    // Пока что возвращаемся и позволяем WalletConnect обработать это
    return
  }

  // Helper function to handle Phantom mobile deeplink connection
  // Вспомогательная функция для обработки мобильного подключения Phantom через deeplink
  async function connectPhantomMobile() {
    console.log('📱 Mobile device detected, using Phantom deeplink approach...')

    try {
      // Clean up previous mobile wallet artifacts
      // Очищаем предыдущие артефакты мобильного кошелька
      sessionStorage.removeItem('phantom_encryption_keypair')
      sessionStorage.removeItem('phantom_callback_processed')
      localStorage.removeItem('phantom_encryption_keypair')
      localStorage.removeItem('phantom_shared_secret')
      localStorage.removeItem('phantom_session')
      localStorage.removeItem('solana_wallet_session')
    } catch (cleanupErr) {
      console.warn('⚠️ Failed to clear previous mobile wallet artifacts:', cleanupErr)
    }

    // Generate encryption keypair for mobile connection
    // Генерируем пару ключей шифрования для мобильного подключения
    generateEncryptionKeyPair()

    // Convert public key to base58 for Phantom and persist for later signTransaction calls
    // Конвертируем публичный ключ в base58 для Phantom и сохраняем для последующих вызовов signTransaction
    const dappEncryptionKey = bs58.encode(encryptionKeyPair.value!.publicKey)
    try {
      localStorage.setItem('dapp_encryption_public_key', dappEncryptionKey)
    } catch (e) {
      console.warn('⚠️ Failed saving dapp_encryption_public_key:', e)
    }

    // Prepare keypair data for storage
    // Подготавливаем данные keypair для хранения
    const keypairData = {
      publicKey: Array.from(encryptionKeyPair.value!.publicKey),
      secretKey: Array.from(encryptionKeyPair.value!.secretKey),
      timestamp: Date.now()
    }

    // Store encryption keypair in both sessionStorage and localStorage
    // Сохраняем пару ключей шифрования в sessionStorage и localStorage
    sessionStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))
    localStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))

    // Build redirect URL following official React Native example
    // Создаем redirect URL следуя официальному примеру React Native
    // Use a specific path that Phantom will redirect to
    // Используем конкретный путь, на который Phantom будет редиректить
    const redirectPath = "/phantom-connect"
    const callbackUrl = `${location.origin}${redirectPath}`

    // Sync Solana network preference with backend and build deeplink URL
    // Синхронизируем предпочтения сети Solana с бэкендом и создаем deeplink URL
    const resolvedCluster = await refreshSolanaClusterPreference()
    const selectedCluster = resolvedCluster === 'devnet' ? 'devnet' : 'mainnet-beta'
    const params = new URLSearchParams({
      dapp_encryption_public_key: dappEncryptionKey,
      cluster: selectedCluster,
      app_url: location.origin,
      redirect_link: callbackUrl,
    })

    const deepLink = `https://phantom.app/ul/v1/connect?${params.toString()}`

    console.log('🔗 Mobile deeplink URL:', deepLink)
    console.log('🔗 Redirect URL:', callbackUrl)

    // Mark as pending connection for callback handling
    // Помечаем как ожидающее подключение для обработки callback
    // Use same keys as usePhantomWallet for compatibility
    // Используем те же ключи, что и usePhantomWallet для совместимости
    localStorage.setItem('phantom_connect_pending', '1')
    localStorage.setItem('phantom_connect_meta', JSON.stringify({
      ts: Date.now(),
      origin: location.origin,
      walletType: 'WalletConnect'
    }))

    // If in-app browser likely to block deep links, open in new tab
    // Если in-app браузер может блокировать deep links, открываем в новой вкладке
    if (isInAppBrowser()) {
      const opened = window.open(deepLink, "_blank")
      if (!opened) {
        window.location.href = deepLink
      }
    } else {
      window.location.href = deepLink
    }
  }

  // Connect wallet through WalletConnect
  async function connectWalletConnect() {
    loading.value = true
    error.value = null

    try {
      console.log('🔗 Connecting via WalletConnect...')

      // Check if there's an existing connection that might be invalid
      // Проверяем, есть ли существующее подключение, которое может быть недействительным
      if (appKitAccount) {
        try {
          const accountValue = appKitAccount.value || appKitAccount
          const isConnected = accountValue?.isConnected || (appKitAccount.isConnected?.value ?? appKitAccount.isConnected)
          const address = accountValue?.address || (appKitAccount.address?.value ?? appKitAccount.address)

          if (isConnected && address) {
            console.log('⚠️ Found existing WalletConnect session, checking validity...')
            // Try to verify session is still valid by attempting to sign a test message
            // Пытаемся проверить, действительна ли сессия, пытаясь подписать тестовое сообщение
            if (appKitProvider?.walletProvider && appKitProvider.walletProvider.signMessage) {
              try {
                // Try to sign a small test message - if this fails, session is invalid
                // Пытаемся подписать небольшое тестовое сообщение - если это не удается, сессия недействительна
                const testMessage = new TextEncoder().encode('test')
                await appKitProvider.walletProvider.signMessage(testMessage)
                console.log('✅ Existing session is valid, will reuse it')
              } catch (sessionError: any) {
                console.log('⚠️ Existing session is invalid, clearing it...', sessionError)
                // Clear invalid session using disconnect
                // Очищаем недействительную сессию используя disconnect
                if (appKitDisconnect?.disconnect) {
                  try {
                    await appKitDisconnect.disconnect({ namespace: 'solana' })
                    console.log('✅ Disconnected invalid session')
                  } catch (disconnectError) {
                    console.warn('⚠️ Failed to disconnect invalid session:', disconnectError)
                  }
                }
                // Clear local state
                // Очищаем локальное состояние
                connected.value = false
                publicKey.value = null
                app.clearSolanaWallet()
              }
            }
          }
        } catch (checkError) {
          console.warn('⚠️ Error checking existing session:', checkError)
          // Clear state on error
          // Очищаем состояние при ошибке
          connected.value = false
          publicKey.value = null
        }
      }

      // Always show WalletConnect modal to let user choose wallet
      // Всегда показываем модальное окно WalletConnect, чтобы пользователь мог выбрать кошелек
      // For Phantom on mobile, we'll intercept the connection and use deeplink
      // Для Phantom на мобильных мы перехватим подключение и используем deeplink

      // Wait for AppKit to be ready before connecting
      const appKitReady = await waitForAppKit()
      if (!appKitReady || !open) {
        throw new Error('WalletConnect is not available. Please try again in a moment.')
      }

      console.log('✅ AppKit is ready, opening connection modal...')

      // On mobile, intercept Phantom wallet selection and use deeplink
      // На мобильных перехватываем выбор Phantom кошелька и используем deeplink
      if (isMobile()) {
        console.log('📱 Mobile device detected, setting up Phantom deeplink interceptor...')

        // Set up interceptor for Phantom wallet clicks in modal
        // Настраиваем перехватчик для кликов на Phantom кошелек в модальном окне
        const interceptPhantomClick = () => {
          // Wait for modal to render
          // Ждем рендеринга модального окна
      setTimeout(() => {
            try {
              // Find all wallet buttons in the modal (including shadow DOM)
              // Находим все кнопки кошельков в модальном окне (включая shadow DOM)
              const modal = document.querySelector('w3m-modal')
              if (!modal) {
                console.log('⚠️ Modal not found, retrying...')
                setTimeout(interceptPhantomClick, 500)
                return
              }

              // Access shadow DOM
              // Доступ к shadow DOM
              const shadowRoot = modal.shadowRoot
              if (!shadowRoot) {
                console.log('⚠️ Shadow root not found, retrying...')
                setTimeout(interceptPhantomClick, 500)
          return
        }

              // Find all wallet buttons (they might be in nested shadow DOMs)
              // Находим все кнопки кошельков (они могут быть во вложенных shadow DOM)
              const findAllWalletButtons = (root: Document | ShadowRoot, walletName: string): Element[] => {
                const buttons: Element[] = []

                // Look for buttons with wallet-related attributes or text
                // Ищем кнопки с атрибутами или текстом, связанными с кошельками
                const allButtons = root.querySelectorAll('button, w3m-wallet-button, [data-testid*="wallet"], [class*="wallet"]')
                allButtons.forEach(btn => {
                  const text = btn.textContent?.toLowerCase() || ''
                  const id = btn.id?.toLowerCase() || ''
                  const className = btn.className?.toLowerCase() || ''

                  // Check if this is the target wallet button
                  // Проверяем, является ли это кнопкой нужного кошелька
                  if (text.includes(walletName.toLowerCase()) || id.includes(walletName.toLowerCase()) || className.includes(walletName.toLowerCase())) {
                    buttons.push(btn)
                  }
                })

                // Also check nested shadow DOMs
                // Также проверяем вложенные shadow DOM
                const allElements = root.querySelectorAll('*')
                allElements.forEach(el => {
                  if (el.shadowRoot) {
                    buttons.push(...findAllWalletButtons(el.shadowRoot, walletName))
                  }
                })

                return buttons
              }

              // Intercept Phantom wallet clicks in WalletConnect modal
              // Перехватываем клики на Phantom кошелек в модальном окне WalletConnect
              // For WalletConnect connection, we'll use redirect URL from metadata (same as Solflare)
              // Для подключения через WalletConnect используем redirect URL из metadata (как для Solflare)
              // Note: Direct Phantom connection via deeplink (in usePhantomWallet.ts) remains unchanged
              // Примечание: Прямое подключение Phantom через deeplink (в usePhantomWallet.ts) остается без изменений
              const phantomButtons = findAllWalletButtons(shadowRoot, 'phantom')
              console.log(`🔍 Found ${phantomButtons.length} Phantom wallet button(s)`)

              if (phantomButtons.length > 0) {
                phantomButtons.forEach(btn => {
                  const newBtn = btn.cloneNode(true) as Element
                  btn.parentNode?.replaceChild(newBtn, btn)

                  newBtn.addEventListener('click', async (e) => {
                    // Don't prevent default for Phantom in WalletConnect - let WalletConnect handle it
                    // WalletConnect will use the redirect URL from metadata to open our site
                    // Не предотвращаем по умолчанию для Phantom в WalletConnect - позволяем WalletConnect обработать это
                    // WalletConnect будет использовать redirect URL из metadata для открытия нашего сайта
                    console.log('📱 Phantom selected in WalletConnect modal on mobile')
                    console.log('ℹ️ WalletConnect will redirect to Phantom browser with our site URL')
                    console.log('ℹ️ Our site should open automatically in Phantom browser')

                    // The redirect URL is configured in walletConnectConfig.metadata.redirect
                    // When Phantom opens its browser, it should navigate to our site
                    // Redirect URL настроен в walletConnectConfig.metadata.redirect
                    // Когда Phantom откроет свой браузер, он должен перейти на наш сайт

                    // Store current URL to ensure we can redirect back to the exact page
                    // Сохраняем текущий URL, чтобы убедиться, что можем вернуться на точную страницу
                    if (typeof window !== 'undefined') {
                      const currentUrl = window.location.href
                      try {
                        sessionStorage.setItem('phantom_walletconnect_redirect_url', currentUrl)
                        console.log('✅ Stored redirect URL for WalletConnect Phantom:', currentUrl)
                      } catch (err) {
                        console.warn('⚠️ Failed to store redirect URL:', err)
                      }
                    }
                  }, true)
                })

                console.log('✅ Phantom click interceptor set up (using WalletConnect redirect)')
              }

              // Intercept Solflare wallet clicks
              // Перехватываем клики на Solflare кошелек
              // Note: Solflare mobile uses WalletConnect protocol, but we need to prevent
              // redirect to browser and ensure it opens in the app
              // Примечание: Solflare mobile использует протокол WalletConnect, но нужно предотвратить
              // редирект в браузер и убедиться, что он открывается в приложении
              const solflareButtons = findAllWalletButtons(shadowRoot, 'solflare')
              console.log(`🔍 Found ${solflareButtons.length} Solflare wallet button(s)`)

              if (solflareButtons.length > 0) {
                solflareButtons.forEach(btn => {
                  const newBtn = btn.cloneNode(true) as Element
                  btn.parentNode?.replaceChild(newBtn, btn)

                  newBtn.addEventListener('click', async (e) => {
                    // Don't prevent default for Solflare - let WalletConnect handle it
                    // WalletConnect will use the redirect URL from metadata to open our site in Solflare browser
                    // Не предотвращаем по умолчанию для Solflare - позволяем WalletConnect обработать это
                    // WalletConnect будет использовать redirect URL из metadata для открытия нашего сайта в браузере Solflare
                    console.log('📱 Solflare selected on mobile')
                    console.log('ℹ️ WalletConnect will redirect to Solflare browser with our site URL')
                    console.log('ℹ️ Our site should open automatically in Solflare browser')

                    // The redirect URL is configured in walletConnectConfig.metadata.redirect
                    // When Solflare opens its browser, it should navigate to our site
                    // Redirect URL настроен в walletConnectConfig.metadata.redirect
                    // Когда Solflare откроет свой браузер, он должен перейти на наш сайт

                    // Store current URL to ensure we can redirect back to the exact page
                    // Сохраняем текущий URL, чтобы убедиться, что можем вернуться на точную страницу
                    if (typeof window !== 'undefined') {
                      const currentUrl = window.location.href
                      try {
                        sessionStorage.setItem('solflare_redirect_url', currentUrl)
                        console.log('✅ Stored redirect URL:', currentUrl)
                      } catch (err) {
                        console.warn('⚠️ Failed to store redirect URL:', err)
                      }
                    }
                  }, true)
                })

                console.log('✅ Solflare click interceptor set up (allowing WalletConnect flow)')
              }

              // If no buttons found yet, retry
              // Если кнопки еще не найдены, повторяем попытку
              if (phantomButtons.length === 0 && solflareButtons.length === 0) {
                console.log('⚠️ Wallet buttons not found yet, retrying...')
                setTimeout(interceptPhantomClick, 500)
              }
            } catch (err) {
              console.warn('⚠️ Error setting up Phantom interceptor:', err)
            }
          }, 300) // Wait 300ms for modal to render
        }

        // Set up interceptor after opening modal
        // Настраиваем перехватчик после открытия модального окна
        interceptPhantomClick()
      }

      // For Solana, we need to specify namespace: "solana" to show only Solana wallets
      // Для Solana нужно указать namespace: "solana", чтобы показывать только Solana кошельки
      // AppKit will automatically filter wallets based on namespace and excludeWalletIds configuration
      // AppKit автоматически отфильтрует кошельки на основе namespace и конфигурации excludeWalletIds
      if (open) {
        // Add a small delay to avoid Lit warning about scheduled updates
        // Добавляем небольшую задержку, чтобы избежать предупреждения Lit о запланированных обновлениях
        // This gives AppKit time to fully initialize before opening the modal
        // Это дает AppKit время полностью инициализироваться перед открытием модалки
        await new Promise(resolve => setTimeout(resolve, 50))

        // Open modal with Solana namespace
        // Открываем модалку с namespace Solana
        // Try with options first (for newer AppKit versions)
        // Пробуем сначала с опциями (для новых версий AppKit)
        try {
          (open as any)({ view: 'Connect', namespace: 'solana' })
        } catch (e) {
          // Fallback to simple open() if options not supported
          // Откат к простому open() если опции не поддерживаются
          if (typeof open === 'function') {
            open()
          }
        }
        console.log('✅ Opened WalletConnect modal with Solana namespace')
        console.log('📋 Featured wallets: Phantom (1st), Solflare (2nd), Backpack (3rd)')
        console.log('💡 Solflare should be available in the modal - select it to connect')
      } else {
        throw new Error('AppKit open function is not available')
      }

      // Wait for connection using AppKit reactive state
      // Use the actual refs from AppKit instance to preserve reactivity
      const accounts = await new Promise<any[]>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Connection timeout - wallet did not connect'))
        }, 120000) // 120 seconds timeout (longer for mobile wallets)

        // Use watchEffect or manual checking with the actual AppKit refs
        let checkCount = 0
        const maxChecks = 240 // 120 seconds / 0.5 second intervals

        const checkConnection = () => {
          try {
            checkCount++

            // Use AppKit account composable to get reactive state
            // appKitAccount is a RefImpl, so we need to access .value first
            let isConnected: boolean | undefined
            let walletAddress: string | null | undefined

            if (appKitAccount) {
              // appKitAccount is a ref, so access its value first
              const accountValue = appKitAccount.value || appKitAccount

              // Now access properties from the account object
              if (accountValue) {
                isConnected = accountValue.isConnected
                walletAddress = accountValue.address
              } else {
                // If accountValue is null/undefined, try direct access
                isConnected = appKitAccount.isConnected?.value ?? appKitAccount.isConnected
                walletAddress = appKitAccount.address?.value ?? appKitAccount.address
              }
            }

            // Log full account structure for debugging (only first time and every 10th check)
            if (checkCount === 1 || checkCount % 10 === 0) {
              console.log(`🔍 Checking connection (${checkCount}/${maxChecks}):`, {
                isConnected,
                address: walletAddress ? `${walletAddress.substring(0, 8)}...` : null,
                hasAppKitAccount: !!appKitAccount,
                accountKeys: appKitAccount ? Object.keys(appKitAccount) : [],
                accountStructure: appKitAccount ? {
                  isConnected: appKitAccount.isConnected,
                  address: appKitAccount.address,
                  chainId: appKitAccount.chainId,
                  addressType: typeof appKitAccount.address,
                  isConnectedType: typeof appKitAccount.isConnected,
                  isConnectedValue: appKitAccount.isConnected?.value,
                  addressValue: appKitAccount.address?.value
                } : null
              })
            }

            // Check if AppKit is connected and has an address
            if (isConnected && walletAddress) {
              clearTimeout(timeout)
              // Try to detect which wallet is connected (for logging purposes)
              // Пытаемся определить, какой кошелек подключен (для целей логирования)
              let walletName = 'Unknown'
              try {
                // Check if we can get wallet info from provider
                // Проверяем, можем ли мы получить информацию о кошельке из provider
                if (appKitProvider?.walletProvider) {
                  const provider = appKitProvider.walletProvider
                  // Some wallets expose their name in the provider
                  // Некоторые кошельки раскрывают свое имя в provider
                  walletName = (provider as any).name || (provider as any).walletName || 'WalletConnect'
                }
              } catch (e) {
                // Ignore errors in wallet name detection
                // Игнорируем ошибки при определении имени кошелька
              }
              console.log(`✅ Wallet connected! Address: ${walletAddress}, Wallet: ${walletName}`)
              // AppKit provides address directly
              resolve([{ address: walletAddress }])
              return
            }

            // Continue checking if not connected yet
            if (checkCount < maxChecks) {
              setTimeout(checkConnection, 500)
            } else {
              clearTimeout(timeout)
              reject(new Error('Connection timeout - no address received from wallet'))
            }
          } catch (err) {
            console.error('❌ Error checking connection:', err)
              clearTimeout(timeout)
            reject(err)
          }
        }

        // Start checking
        checkConnection()
      })

      if (!accounts || accounts.length === 0) {
        throw new Error('No accounts returned from wallet')
      }

      const walletAddress = accounts[0].address
      if (!walletAddress) {
        throw new Error('No wallet address provided')
      }

      // Try to detect which wallet is connected (for logging and debugging)
      // Пытаемся определить, какой кошелек подключен (для логирования и отладки)
      let connectedWalletName = 'Unknown Wallet'
      try {
        // Check if we can get wallet info from provider or account
        // Проверяем, можем ли мы получить информацию о кошельке из provider или account
        if (appKitProvider?.walletProvider) {
          const provider = appKitProvider.walletProvider
          connectedWalletName = (provider as any).name ||
                               (provider as any).walletName ||
                               (provider as any).wallet?.name ||
                               'WalletConnect'
        }
        // Also check account for wallet info
        // Также проверяем account для информации о кошельке
        if (appKitAccount) {
          const accountValue = appKitAccount.value || appKitAccount
          if (accountValue?.walletName) {
            connectedWalletName = accountValue.walletName
          }
        }
      } catch (e) {
        // Ignore errors in wallet name detection
        // Игнорируем ошибки при определении имени кошелька
        console.warn('⚠️ Could not detect wallet name:', e)
      }

      console.log(`🔗 Wallet connected via WalletConnect: ${walletAddress} (${connectedWalletName})`)

      // Store wallet name for later use (normalize it)
      // Сохраняем название кошелька для последующего использования (нормализуем его)
      let normalizedWalletName = 'Wallet'
      if (connectedWalletName && connectedWalletName !== 'Unknown Wallet' && connectedWalletName !== 'WalletConnect') {
        // Normalize wallet name (capitalize first letter)
        // Нормализуем название кошелька (делаем первую букву заглавной)
        normalizedWalletName = connectedWalletName.charAt(0).toUpperCase() + connectedWalletName.slice(1).toLowerCase()
        // Handle specific wallet names
        // Обрабатываем конкретные названия кошельков
        if (normalizedWalletName.toLowerCase().includes('solflare')) {
          normalizedWalletName = 'Solflare'
        } else if (normalizedWalletName.toLowerCase().includes('backpack')) {
          normalizedWalletName = 'Backpack'
        } else if (normalizedWalletName.toLowerCase().includes('phantom')) {
          normalizedWalletName = 'Phantom'
        }
      }

      // Update local state
      connected.value = true
      publicKey.value = walletAddress

      // Store wallet name in a way that can be accessed later
      // Сохраняем название кошелька таким образом, чтобы его можно было получить позже
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('last_connected_wallet_name', normalizedWalletName)
      }

      // Verify wallet on backend with proper challenge-response flow
      // Верифицируем кошелек на бэкенде с правильным challenge-response процессом
      try {
        // Step 1: Get nonce from backend
        // Шаг 1: Получаем nonce от бэкенда
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
          throw new Error('User must be logged in to connect wallet')
      }

        const baseURL = host.defaults?.baseURL || (typeof host === 'string' ? host : '')
      const challengeRes = await fetch(`${baseURL}solana-challenge/`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${authToken}`
          }
      })

      if (!challengeRes.ok) {
          throw new Error('Failed to get nonce from backend')
      }

      const { nonce } = await challengeRes.json()
        console.log('✅ Nonce received from backend:', nonce)

        // Step 2: Create challenge message
        // Шаг 2: Создаем challenge сообщение
      const timestamp = Date.now()
        const challenge = `Connect to SolBitcoin\nPublicKey: ${walletAddress}\nNonce: ${nonce}\nTimestamp: ${timestamp}`
        console.log('📝 Challenge message created:', challenge)

        // Step 3: Sign the challenge message using WalletConnect provider
        // Шаг 3: Подписываем challenge сообщение используя WalletConnect provider

        // Get walletProvider - handle Vue reactive wrapper properly
        // Получаем walletProvider - правильно обрабатываем реактивную обертку Vue
      let walletProvider: any = null

        // Check if appKitProvider is a Vue ref (has .value property)
        // Проверяем, является ли appKitProvider Vue ref (имеет свойство .value)
        const providerValue = unref(appKitProvider) || appKitProvider

        if (!providerValue || !providerValue.walletProvider) {
          throw new Error('WalletConnect provider not available for signing')
        }

        // Get walletProvider from the provider value and unwrap any Vue refs
        // Получаем walletProvider из значения провайдера и разворачиваем любые Vue refs
        walletProvider = unref(providerValue.walletProvider) || providerValue.walletProvider

        // Use toRaw() to bypass Vue Proxy and get direct access to the object
        // Используем toRaw() чтобы обойти Vue Proxy и получить прямой доступ к объекту
        // This is necessary for Solflare and other wallets that have private members
        // Это необходимо для Solflare и других кошельков, которые имеют приватные члены
        const rawProvider = toRaw(walletProvider)

        if (!rawProvider || typeof rawProvider.signMessage !== 'function') {
          throw new Error('Wallet does not support message signing')
        }

        console.log('📝 Signing challenge message via WalletConnect...')
        const encodedMessage = new TextEncoder().encode(challenge)

        // Try to sign message - handle different wallet implementations
        // Пытаемся подписать сообщение - обрабатываем разные реализации кошельков
        let signed: any
        try {
          // Use toRaw() provider to bypass Vue Proxy when calling signMessage
          // Используем toRaw() провайдер чтобы обойти Vue Proxy при вызове signMessage
          // This avoids "Cannot read private member" errors with Solflare and similar wallets
          // Это избегает ошибок "Cannot read private member" с Solflare и подобными кошельками
          signed = await rawProvider.signMessage(encodedMessage)
        } catch (signError: any) {
          // If direct call fails, try alternative approaches
          // Если прямой вызов не удался, пробуем альтернативные подходы
          console.warn('⚠️ Direct signMessage call failed, trying alternative approach...', signError.message)

          // Try calling through the provider's connection or adapter
          // Пытаемся вызвать через connection или adapter провайдера
          try {
            // Some wallets require calling through a different interface
            // Некоторые кошельки требуют вызова через другой интерфейс
            const rawAdapter = rawProvider.adapter ? toRaw(rawProvider.adapter) : null
            const rawConnection = rawProvider.connection ? toRaw(rawProvider.connection) : null

            if (rawAdapter && typeof rawAdapter.signMessage === 'function') {
              signed = await rawAdapter.signMessage(encodedMessage)
            } else if (rawConnection && typeof rawConnection.signMessage === 'function') {
              signed = await rawConnection.signMessage(encodedMessage)
            } else {
              // If all else fails, try using call() method if available
              // Если все остальное не удалось, пробуем использовать метод call(), если доступен
              if (typeof rawProvider.call === 'function') {
                signed = await rawProvider.call('signMessage', encodedMessage)
              } else {
                // Re-throw original error if no alternative works
                // Повторно выбрасываем оригинальную ошибку, если альтернативы не работают
                throw signError
              }
            }
          } catch (altError: any) {
            console.error('❌ All signing approaches failed:', altError)
            throw new Error(`Failed to sign message with wallet: ${altError.message || signError.message}`)
          }
        }

        // Extract signature from signed result
        // Извлекаем подпись из результата
        let signature: Uint8Array
        if (signed && typeof signed === 'object' && 'signature' in signed) {
          signature = signed.signature
        } else if (signed instanceof Uint8Array) {
          signature = signed
        } else {
          throw new Error('Invalid signature format from wallet')
        }

        // Encode signature to base58
        // Кодируем подпись в base58
      const signatureBase58 = bs58.encode(signature)
        console.log('✅ Message signed successfully, signature length:', signatureBase58.length)

      // Step 4: Send verification to backend
        // Шаг 4: Отправляем верификацию на бэкенд
      const verificationData = {
          publicKey: walletAddress,
        signatureBase58,
        challenge,
          nonce
      }

        console.log('📤 Sending verification to backend:', {
        endpoint: `${baseURL}add-solana-wallet/`,
        publicKey: verificationData.publicKey,
        challenge: verificationData.challenge.substring(0, 100) + '...',
        nonce: verificationData.nonce,
        signatureLength: signatureBase58.length
      })

      const verifyRes = await fetch(`${baseURL}add-solana-wallet/`, {
          method: 'POST',
        headers: {
            'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
          body: JSON.stringify(verificationData)
      })

      if (!verifyRes.ok) {
          const errorData = await verifyRes.json().catch(() => ({}))
          const errorMessage = errorData?.error || errorData?.message || 'Failed to verify wallet on backend'
          throw new Error(errorMessage)
        }

        const data = await verifyRes.json()
        console.log('✅ Wallet verified on backend:', data)

        // Update store with wallet information
        // Обновляем store с информацией о кошельке
        app.setSolanaWallet({
          publicKey: walletAddress,
          isConnected: true,
          walletType: 'WalletConnect'
        })

        // Sync Solana cluster preference after successful wallet connection
        // Синхронизируем предпочтения кластера Solana после успешного подключения кошелька
        refreshSolanaClusterPreference(true).catch((err) => {
          console.warn('⚠️ Failed to sync Solana cluster after wallet connection:', err);
        });

        // Also save walletType to localStorage for use in solana-simple.js
        // Также сохраняем walletType в localStorage для использования в solana-simple.js
        localStorage.setItem('solana_wallet_type', 'WalletConnect')

        return walletAddress
      } catch (verifyError: any) {
        console.error('❌ Failed to verify wallet:', verifyError)
        throw new Error(`Failed to verify wallet: ${verifyError.message}`)
      }
    } catch (err) {
      console.error('❌ WalletConnect connection error:', err)
      error.value = err.message || 'Failed to connect wallet'

      // Reset state on error
      connected.value = false
      publicKey.value = null

      throw err
    } finally {
      loading.value = false
    }
  }

  // Sign message function for WalletConnect
  async function signMessageWalletConnect(message: string): Promise<string> {
    if (!connected.value || !publicKey.value) {
        throw new Error('Wallet not connected')
      }

    try {
      console.log('📝 Signing message via WalletConnect...')

      if (!appKitProvider || !appKitProvider.walletProvider) {
        throw new Error('WalletConnect provider not available')
      }

      // Get walletProvider - handle Vue reactive wrapper properly
      const providerValue = unref(appKitProvider) || appKitProvider
      if (!providerValue || !providerValue.walletProvider) {
        throw new Error('WalletConnect provider not available')
      }

      let walletProvider = unref(providerValue.walletProvider) || providerValue.walletProvider
      const rawProvider = toRaw(walletProvider)

      if (!rawProvider || typeof rawProvider.signMessage !== 'function') {
        throw new Error('Wallet does not support message signing')
      }

      // Sign the message
      const messageBytes = new TextEncoder().encode(message)
      const signature = await rawProvider.signMessage(messageBytes)

      console.log('✅ Message signed successfully')
      return bs58.encode(signature)
    } catch (err) {
      console.error('❌ Failed to sign message:', err)
      throw err
    }
  }

  // Send transaction function for WalletConnect
  // Функция отправки транзакции для WalletConnect
  // Accepts either a transaction object or transaction + connection
  // Принимает либо объект транзакции, либо транзакцию + connection
  async function sendTransactionWalletConnect(transaction: any, connection?: any): Promise<string> {
    // Check connection state from multiple sources (not just composable refs)
    // Проверяем состояние подключения из нескольких источников (не только refs composable)
    const isConnectedFromStore = app.solanaWallet?.isConnected || false
    const publicKeyFromStore = app.solanaWallet?.publicKey || null
    const isConnectedFromLocalStorage = localStorage.getItem('solana_wallet_connected') === 'true'
    const publicKeyFromLocalStorage = localStorage.getItem('solana_wallet_public_key')
    const walletType = localStorage.getItem('solana_wallet_type')

    const isWalletConnected = (connected.value && publicKey.value) ||
                            (isConnectedFromStore && publicKeyFromStore) ||
                            (isConnectedFromLocalStorage && publicKeyFromLocalStorage)
    const walletPublicKey = publicKey.value || publicKeyFromStore || publicKeyFromLocalStorage

    if (!isWalletConnected || !walletPublicKey) {
      console.error('❌ Wallet not connected:', {
        connectedValue: connected.value,
        publicKeyValue: publicKey.value,
        storeConnected: isConnectedFromStore,
        storePublicKey: publicKeyFromStore,
        localStorageConnected: isConnectedFromLocalStorage,
        localStoragePublicKey: publicKeyFromLocalStorage,
        walletType
      })
        throw new Error('Wallet not connected')
      }

    console.log('✅ Wallet connection verified:', {
      walletType,
      publicKey: walletPublicKey.substring(0, 8) + '...'
    })

    try {
      console.log('📤 Sending transaction via WalletConnect...')

      if (!appKitProvider || !appKitProvider.walletProvider) {
        throw new Error('WalletConnect provider not available')
      }

      // Get walletProvider - handle Vue reactive wrapper properly
      // Получаем walletProvider - правильно обрабатываем реактивную обертку Vue
      const providerValue = unref(appKitProvider) || appKitProvider

      if (!providerValue || !providerValue.walletProvider) {
        throw new Error('WalletConnect provider not available')
      }

      let walletProvider = unref(providerValue.walletProvider) || providerValue.walletProvider

      // Get connection - use provided connection or get from appKitConnection
      // Получаем connection - используем предоставленный connection или получаем из appKitConnection
      let wcConnection = connection
      if (!wcConnection) {
        if (!appKitConnection || !appKitConnection.connection) {
          throw new Error('WalletConnect connection not available')
        }

        const connectionValue = unref(appKitConnection) || appKitConnection
        if (!connectionValue || !connectionValue.connection) {
          throw new Error('WalletConnect connection not available')
        }
        wcConnection = connectionValue.connection
      }

      // Use toRaw() to bypass Vue Proxy
      // Используем toRaw() чтобы обойти Vue Proxy
      const rawProvider = toRaw(walletProvider)

      if (!rawProvider || typeof rawProvider.sendTransaction !== 'function') {
        throw new Error('Wallet does not support transaction sending')
      }

      // Send transaction using WalletConnect provider
      // Отправляем транзакцию используя WalletConnect provider
      const signature = await rawProvider.sendTransaction(transaction, wcConnection)

      console.log('✅ Transaction sent successfully, signature:', signature)
      return signature
    } catch (err) {
      console.error('❌ Failed to send transaction:', err)
      throw err
    }
  }

  // Disconnect function
  async function disconnectWallet() {
    try {
      // Set a flag to prevent wallet sync from restoring state immediately after disconnect
      // Устанавливаем флаг, чтобы предотвратить восстановление состояния кошелька сразу после отключения
      localStorage.setItem('wallet_disconnect_in_progress', '1')

      // Check if already disconnected by AppKit (when user clicks disconnect in modal)
      // Проверяем, не отключен ли уже кошелек AppKit'ом (когда пользователь нажимает disconnect в модалке)
      let alreadyDisconnected = false
      if (appKitAccount) {
        const accountValue = unref(appKitAccount) || appKitAccount
        let isConnected = false
        let address: string | null = null

        if (accountValue) {
          if (typeof accountValue.isConnected === 'boolean') {
            isConnected = accountValue.isConnected
          } else if (accountValue.isConnected?.value !== undefined) {
            isConnected = accountValue.isConnected.value
          } else if (appKitAccount.isConnected?.value !== undefined) {
            isConnected = appKitAccount.isConnected.value
          }

          if (accountValue.address) {
            address = accountValue.address
          } else if (accountValue.address?.value) {
            address = accountValue.address.value
          } else if (appKitAccount.address?.value) {
            address = appKitAccount.address.value
          }
        }

        alreadyDisconnected = !isConnected || !address
        if (alreadyDisconnected) {
          console.log('ℹ️ Wallet already disconnected by AppKit, skipping WalletConnect disconnect, only notifying backend')
        }
      }

      // First, try to disconnect from backend API (same as Phantom disconnect)
      // Сначала пытаемся отключиться от бэкенд API (как при отключении Phantom)
      let backendDisconnected = false
      try {
        console.log('📤 Sending disconnect request to backend...')
        const authToken = localStorage.getItem('auth_token')
        if (authToken) {
          const baseURL = host.defaults?.baseURL || (typeof host === 'string' ? host : '')
          const response = await fetch(`${baseURL}delete-ton-wallet/`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${authToken}`
            }
          })

          if (response.ok) {
            const result = await response.json()
            console.log('✅ Backend disconnect successful:', result)
            backendDisconnected = true
          } else {
            console.warn('⚠️ Backend disconnect failed:', response.status, await response.text())
          }
        } else {
          console.log('ℹ️ No auth token found, skipping backend disconnect')
        }
      } catch (backendError) {
        console.warn('⚠️ Backend disconnect failed:', backendError)
        // Continue with local disconnect even if backend fails
        // Продолжаем локальное отключение, даже если бэкенд не ответил
      }

      // Disconnect from WalletConnect using proper disconnect method (only if not already disconnected)
      // Отключаемся от WalletConnect используя правильный метод disconnect (только если еще не отключен)
      if (!alreadyDisconnected) {
        if (appKitDisconnect?.disconnect) {
          try {
            await appKitDisconnect.disconnect({ namespace: 'solana' })
            console.log('✅ Disconnected from WalletConnect session')
          } catch (disconnectError) {
            console.warn('⚠️ Failed to disconnect via useDisconnect, trying close():', disconnectError)
            // Fallback to close() if disconnect fails
            // Откат к close() если disconnect не удался
        if (close) {
              await close()
            }
          }
        } else if (close) {
          // Fallback if useDisconnect is not available
          // Откат если useDisconnect недоступен
          await close()
        }
      }

      // Clear local state
      // Очищаем локальное состояние
      connected.value = false
      publicKey.value = null

      // Clear wallet from store
      // Очищаем кошелек из store
      app.clearSolanaWallet()

      // Clear localStorage
      // Очищаем localStorage
      localStorage.removeItem('solana_wallet_connected')
      localStorage.removeItem('solana_wallet_public_key')
      localStorage.removeItem('solana_wallet_type')

      // Clear the flag after a delay to allow backend to sync
      // Очищаем флаг после задержки, чтобы позволить бэкенду синхронизироваться
      setTimeout(() => {
        localStorage.removeItem('wallet_disconnect_in_progress')
      }, 10000) // 10 seconds delay

      // Emit custom event to notify component about successful disconnect
      // Отправляем пользовательское событие для уведомления компонента об успешном отключении
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('walletconnect-disconnected', {
          detail: { success: true, backendDisconnected }
        }))
      }
    } catch (err) {
      console.error('❌ Error disconnecting wallet:', err)
      // Even if disconnect fails, reset local state
      // Даже если отключение не удалось, сбрасываем локальное состояние
      connected.value = false
      publicKey.value = null
      app.clearSolanaWallet()

      // Clear localStorage even on error
      // Очищаем localStorage даже при ошибке
      localStorage.removeItem('solana_wallet_connected')
      localStorage.removeItem('solana_wallet_public_key')
      localStorage.removeItem('solana_wallet_type')

      // Clear the flag after a delay
      // Очищаем флаг после задержки
      setTimeout(() => {
        localStorage.removeItem('wallet_disconnect_in_progress')
      }, 10000)

      // Emit error event
      // Отправляем событие об ошибке
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('walletconnect-disconnected', {
          detail: { success: false, error: err }
        }))
      }
    }
  }

  // Watch for account disconnection events
  // Отслеживаем события отключения аккаунта
  onMounted(() => {
    // Subscribe to AppKit events for disconnect detection
    // Подписываемся на события AppKit для обнаружения отключения
    if (appKitEvents && typeof appKitEvents.subscribeEvents === 'function') {
      try {
        const unsubscribeEvents = appKitEvents.subscribeEvents((event: any) => {
          // Check for disconnect events
          // Проверяем события отключения
          if (event?.type === 'DISCONNECT' ||
              event?.type === 'DISCONNECT_SUCCESS' ||
              (event?.type && event.type.toLowerCase().includes('disconnect'))) {
            console.log('🔌 WalletConnect disconnect event detected from modal, calling disconnect handler...')
            // Call disconnect to ensure backend is notified
            // Вызываем disconnect, чтобы убедиться, что бэкенд уведомлен
            disconnectWallet().catch(err => {
              console.warn('⚠️ Error during auto-disconnect from event:', err)
            })
          }
        })
        // Subscribed to AppKit events for disconnect detection
        // Подписаны на события AppKit для обнаружения отключения

        // Clean up on unmount
        // Очищаем при размонтировании
        onUnmounted(() => {
          if (unsubscribeEvents && typeof unsubscribeEvents === 'function') {
            unsubscribeEvents()
          }
        })
      } catch (err) {
        console.warn('⚠️ Failed to subscribe to AppKit events:', err)
      }
    }

    // Watch AppKit account state for disconnection using watchEffect (primary method)
    // Отслеживаем состояние аккаунта AppKit для отключения используя watchEffect (основной метод)
    if (appKitAccount) {
      let wasConnected = false
      let isDisconnecting = false // Flag to prevent multiple disconnect calls
      let lastCheckTime = Date.now()
      let initializationDone = false

      // Helper function to get connection state
      // Вспомогательная функция для получения состояния подключения
      const getConnectionState = () => {
        let isConnected: boolean | undefined = false
        let address: string | null = null
        const accountValue = unref(appKitAccount) || appKitAccount

        if (accountValue) {
          // Try different ways to access isConnected
          // Пробуем разные способы доступа к isConnected
          if (typeof accountValue.isConnected === 'boolean') {
            isConnected = accountValue.isConnected
          } else if (accountValue.isConnected?.value !== undefined) {
            isConnected = accountValue.isConnected.value
          } else if (appKitAccount.isConnected?.value !== undefined) {
            isConnected = appKitAccount.isConnected.value
          } else if (typeof appKitAccount.isConnected === 'boolean') {
            isConnected = appKitAccount.isConnected
          }

          // Also get address to check if account exists
          // Также получаем address чтобы проверить, существует ли аккаунт
          if (accountValue.address) {
            address = accountValue.address
          } else if (accountValue.address?.value) {
            address = accountValue.address.value
          } else if (appKitAccount.address?.value) {
            address = appKitAccount.address.value
          } else if (appKitAccount.address) {
            address = appKitAccount.address
          }
        }

        return { isConnected, address, actuallyConnected: isConnected && !!address }
      }

      // Initialize wasConnected on first run
      // Инициализируем wasConnected при первом запуске
      const initializeConnectionState = () => {
        const state = getConnectionState()
        wasConnected = state.actuallyConnected
        initializationDone = true
        console.log('🔍 Initialized WalletConnect connection state:', {
          wasConnected,
          isConnected: state.isConnected,
          hasAddress: !!state.address,
          address: state.address ? state.address.substring(0, 8) + '...' : null
        })
      }

      // Use watchEffect to reactively watch for disconnection
      // Используем watchEffect для реактивного отслеживания отключения
      const stopWatcher = watchEffect(() => {
        try {
          const state = getConnectionState()
          const { isConnected, address, actuallyConnected } = state

          // Initialize on first run
          // Инициализируем при первом запуске
          if (!initializationDone) {
            initializeConnectionState()
            return
          }

          // Log state changes only when disconnecting (to reduce console noise)
          // Логируем изменения состояния только при отключении (чтобы уменьшить шум в консоли)
          // Removed verbose logging - only log when disconnect is detected
          // Убрано подробное логирование - логируем только когда обнаружено отключение

          // If was connected but now disconnected, handle it
          // Если был подключен, но теперь отключен, обрабатываем это
          // IMPORTANT: Check if walletType is WalletConnect to avoid false positives
          // ВАЖНО: Проверяем, является ли walletType WalletConnect, чтобы избежать ложных срабатываний
          const walletType = app.solanaWallet?.walletType || localStorage.getItem('solana_wallet_type')
          const isWalletConnectType = walletType === 'WalletConnect' || walletType === 'walletconnect'

          // Check if we have any indication that wallet was connected (store, localStorage, or refs)
          // Проверяем, есть ли какие-либо признаки того, что кошелек был подключен (store, localStorage или refs)
          const hasLocalConnectionState = connected.value || publicKey.value ||
                                         app.solanaWallet?.isConnected ||
                                         app.solanaWallet?.publicKey ||
                                         localStorage.getItem('solana_wallet_connected') === 'true'

          // Debug logging removed - only log when disconnect is triggered or condition fails
          // Логирование отладки удалено - логируем только когда отключение срабатывает или условие не выполнено

          // IMPORTANT: Use hasLocalConnectionState instead of just connected.value || publicKey.value
          // because AppKit may have already cleared those refs when disconnecting
          // ВАЖНО: Используем hasLocalConnectionState вместо просто connected.value || publicKey.value
          // потому что AppKit мог уже очистить эти refs при отключении
          if (wasConnected && !actuallyConnected && hasLocalConnectionState && !isDisconnecting && isWalletConnectType) {
            console.log('🔌 WalletConnect account disconnected via modal (detected by watchEffect), calling disconnect handler...')
            isDisconnecting = true // Set flag to prevent multiple calls

            // Call disconnect to ensure backend is notified
            // Вызываем disconnect, чтобы убедиться, что бэкенд уведомлен
            // Note: AppKit already disconnected the session, but we need to notify backend
            // Примечание: AppKit уже отключил сессию, но нам нужно уведомить бэкенд
            disconnectWallet()
              .then(() => {
                console.log('✅ Disconnect handler completed successfully')
                isDisconnecting = false
              })
              .catch(err => {
                console.error('❌ Error during auto-disconnect:', err)
                isDisconnecting = false
              })
          } else if (wasConnected && !actuallyConnected && !isDisconnecting) {
            // Log why disconnect wasn't triggered (only in debug mode or if it's unexpected)
            // Логируем, почему отключение не было вызвано (только в режиме отладки или если это неожиданно)
            // Only log if it's clearly a WalletConnect wallet but condition failed
            // Логируем только если это явно WalletConnect кошелек, но условие не выполнено
            if (isWalletConnectType) {
              console.warn('⚠️ WalletConnect disconnect condition not met:', {
                reason: !hasLocalConnectionState ? 'No local connection state' : 'Unknown'
              })
            }
          }

          wasConnected = actuallyConnected || false
        } catch (err) {
          console.warn('⚠️ Error in watchEffect for disconnection:', err)
        }
      })

      // Also set up periodic check as backup (in case watchEffect doesn't catch changes fast enough)
      // Также настраиваем периодическую проверку как резерв (на случай, если watchEffect не успевает отследить изменения)
      const periodicCheckInterval = setInterval(() => {
        try {
          const state = getConnectionState()
          const { actuallyConnected } = state
          const periodicWalletType = app.solanaWallet?.walletType || localStorage.getItem('solana_wallet_type')
          const periodicIsWalletConnectType = periodicWalletType === 'WalletConnect' || periodicWalletType === 'walletconnect'
          const periodicHasLocalConnectionState = connected.value || publicKey.value ||
                                         app.solanaWallet?.isConnected ||
                                         app.solanaWallet?.publicKey ||
                                         localStorage.getItem('solana_wallet_connected') === 'true'

          if (wasConnected && !actuallyConnected && periodicHasLocalConnectionState && !isDisconnecting && periodicIsWalletConnectType) {
            console.log('🔌 WalletConnect account disconnected via modal (detected by periodic check), calling disconnect handler...')
            isDisconnecting = true

            disconnectWallet()
              .then(() => {
                console.log('✅ Disconnect handler completed successfully (from periodic check)')
                isDisconnecting = false
              })
              .catch(err => {
                console.error('❌ Error during auto-disconnect (from periodic check):', err)
                isDisconnecting = false
              })
          }

          wasConnected = actuallyConnected || false
        } catch (err) {
          console.warn('⚠️ Error in periodic check for disconnection:', err)
        }
      }, 500) // Check every 500ms

      // Clean up on unmount
      // Очищаем при размонтировании
      onUnmounted(() => {
        if (stopWatcher) {
          stopWatcher()
        }
        if (periodicCheckInterval) {
          clearInterval(periodicCheckInterval)
        }
      })
    }
  })

  // Helper function to open AppKit modal (for disconnect)
  // Вспомогательная функция для открытия модалки AppKit (для отключения)
  async function openAppKitModal() {
    if (open) {
      open()
          } else {
      // Fallback: try to get AppKit modal directly
      // Откат: пытаемся получить модалку AppKit напрямую
      const appKitModule = await import('@reown/appkit/vue')
      const appKitModal = appKitModule.useAppKit()
      if (appKitModal && appKitModal.open) {
        appKitModal.open()
        } else {
        throw new Error('AppKit modal not available')
      }
    }
  }

  return {
    connected,
    publicKey,
    loading,
    error,
    isAppKitReady,
    connectWalletConnect,
    signMessageWalletConnect,
    sendTransactionWalletConnect,
    disconnectWallet,
    openAppKitModal
  }
}

// Standalone function to send transaction via WalletConnect without lifecycle hooks
// Отдельная функция для отправки транзакции через WalletConnect без lifecycle hooks
// This can be called from outside Vue component context (e.g., from solana-simple.js)
// Это может быть вызвано вне контекста Vue компонента (например, из solana-simple.js)
// Function to get wallet display name
// Функция для получения отображаемого названия кошелька
export function getWalletDisplayName(walletType: string | null | undefined): string {
  if (!walletType) {
    // Try to get from sessionStorage if available
    // Пытаемся получить из sessionStorage, если доступно
    if (typeof window !== 'undefined') {
      const storedName = sessionStorage.getItem('last_connected_wallet_name')
      if (storedName) {
        return storedName
      }
    }
    return 'Wallet'
  }

  const normalizedType = walletType.toLowerCase()

  // Direct wallet types
  if (normalizedType === 'phantom') {
    return 'Phantom'
  }

  // For WalletConnect, try to get from sessionStorage
  // Для WalletConnect пытаемся получить из sessionStorage
  if (normalizedType === 'walletconnect' || normalizedType === 'wallet connect') {
    if (typeof window !== 'undefined') {
      const storedName = sessionStorage.getItem('last_connected_wallet_name')
      if (storedName) {
        return storedName
      }
    }
    return 'Wallet'
  }

  // Capitalize first letter for other wallet types
  // Делаем первую букву заглавной для других типов кошельков
  return walletType.charAt(0).toUpperCase() + walletType.slice(1).toLowerCase()
}

export async function sendTransactionWalletConnectStandalone(transaction: any, connection?: any): Promise<string> {
  try {
    console.log('📤 Sending transaction via WalletConnect (standalone)...')

    // Import AppKit composables directly without using useWalletConnect()
    // Импортируем AppKit composables напрямую без использования useWalletConnect()
    const { useAppKitProvider } = await import('@reown/appkit/vue')
    const { useAppKitConnection } = await import('@reown/appkit-adapter-solana/vue')

    // Get provider and connection - these will have lifecycle hook warnings but will work
    // Получаем provider и connection - будут предупреждения о lifecycle hooks, но будут работать
    const appKitProvider = useAppKitProvider('solana')
    const appKitConnection = useAppKitConnection()

    // Check connection state from store and localStorage
    // Проверяем состояние подключения из store и localStorage
    const { useAppStore } = await import('@/stores/app')
    const app = useAppStore()
    const isConnectedFromStore = app.solanaWallet?.isConnected || false
    const publicKeyFromStore = app.solanaWallet?.publicKey || null
    const isConnectedFromLocalStorage = localStorage.getItem('solana_wallet_connected') === 'true'
    const publicKeyFromLocalStorage = localStorage.getItem('solana_wallet_public_key')
    const walletType = localStorage.getItem('solana_wallet_type')

    const isWalletConnected = (isConnectedFromStore && publicKeyFromStore) ||
                            (isConnectedFromLocalStorage && publicKeyFromLocalStorage)
    const walletPublicKey = publicKeyFromStore || publicKeyFromLocalStorage

    if (!isWalletConnected || !walletPublicKey) {
      console.error('❌ Wallet not connected:', {
        storeConnected: isConnectedFromStore,
        storePublicKey: publicKeyFromStore,
        localStorageConnected: isConnectedFromLocalStorage,
        localStoragePublicKey: publicKeyFromLocalStorage,
        walletType
      })
      throw new Error('Wallet not connected')
    }

    if (!appKitProvider || !appKitProvider.walletProvider) {
      throw new Error('WalletConnect provider not available')
    }

    // Get walletProvider - handle Vue reactive wrapper properly
    // Получаем walletProvider - правильно обрабатываем реактивную обертку Vue
    const providerValue = unref(appKitProvider) || appKitProvider

    if (!providerValue || !providerValue.walletProvider) {
      throw new Error('WalletConnect provider not available')
    }

    let walletProvider = unref(providerValue.walletProvider) || providerValue.walletProvider

    // Get connection - use provided connection or get from appKitConnection
    // Получаем connection - используем предоставленный connection или получаем из appKitConnection
    let wcConnection = connection
    if (!wcConnection) {
      if (!appKitConnection || !appKitConnection.connection) {
        throw new Error('WalletConnect connection not available')
      }

      const connectionValue = unref(appKitConnection) || appKitConnection
      if (!connectionValue || !connectionValue.connection) {
        throw new Error('WalletConnect connection not available')
      }
      wcConnection = connectionValue.connection
    }

    // Use toRaw() to bypass Vue Proxy
    // Используем toRaw() чтобы обойти Vue Proxy
    const rawProvider = toRaw(walletProvider) as any

    if (!rawProvider || typeof rawProvider.sendTransaction !== 'function') {
      throw new Error('Wallet does not support transaction sending')
    }

    console.log('✅ Wallet connection verified:', {
      walletType,
      publicKey: walletPublicKey.substring(0, 8) + '...'
    })

    // Send transaction using WalletConnect provider
    // Отправляем транзакцию используя WalletConnect provider
    const signature = await rawProvider.sendTransaction(transaction, wcConnection)

    console.log('✅ Transaction sent successfully, signature:', signature)
    return signature
  } catch (err: any) {
    // Обогащаем ошибку логами симуляции, если это SendTransactionError
    try {
      if (err && typeof err.getLogs === 'function') {
        const logs = await err.getLogs()
        console.error('📄 Simulation logs:', logs)
        err.simulationLogs = logs
      }
    } catch (logErr) {
      console.warn('⚠️ Failed to fetch simulation logs:', logErr)
    }

    console.error('❌ Failed to send transaction:', err)
    throw err
  }
}
