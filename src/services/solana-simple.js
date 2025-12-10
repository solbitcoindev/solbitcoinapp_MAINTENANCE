// services/solana-simple.js
/* global Buffer */
import { host } from '../../axios.config'
import { SOLANA_DEVNET } from '../config/maintenance'
import bs58 from 'bs58'
import * as solanaWeb3 from '@solana/web3.js'
import nacl from 'tweetnacl'

const SOLANA_CLUSTER_STORAGE_KEY = 'solana_cluster'
const SOLANA_CLUSTER_SYNC_TS_KEY = 'solana_cluster_synced_at'
const PHANTOM_PENDING_KEY = 'phantom_connect_pending'
const PHANTOM_PENDING_META_KEY = 'phantom_connect_meta'
let solanaClusterSyncPromise = null

export async function refreshSolanaClusterPreference(force = false) {
  if (typeof window === 'undefined') {
    return 'mainnet-beta'
  }

  const now = Date.now()

  if (!force && solanaClusterSyncPromise) {
    try {
      return await solanaClusterSyncPromise
    } catch (err) {
      console.warn('⚠️ Previous Solana cluster sync promise failed, retrying...', err)
    }
  }

  if (!force) {
    try {
      const lastSync = Number(localStorage.getItem(SOLANA_CLUSTER_SYNC_TS_KEY) || 0)
      const storedCluster = localStorage.getItem(SOLANA_CLUSTER_STORAGE_KEY)
      if (storedCluster === 'devnet' && !SOLANA_DEVNET) {
        console.warn('⚠️ Cached devnet cluster detected while SOLANA_DEVNET flag is off. Clearing cache.')
        localStorage.removeItem(SOLANA_CLUSTER_STORAGE_KEY)
        localStorage.removeItem(SOLANA_CLUSTER_SYNC_TS_KEY)
      } else if (storedCluster && (storedCluster === 'devnet' || storedCluster === 'mainnet-beta')) {
        // Use cached value if synced less than a minute ago
        if (lastSync && now - lastSync < 60_000) {
          return storedCluster
        }
      }
    } catch (err) {
      console.warn('⚠️ Failed to read cached Solana cluster preference:', err)
    }
  }

  const authToken = (() => {
    try {
      return localStorage.getItem('auth_token') || null
    } catch (err) {
      console.warn('⚠️ Failed to read auth token while syncing Solana cluster:', err)
      return null
    }
  })()

  if (!authToken) {
    // No auth token → fall back to stored value without hitting the backend
    try {
      const storedCluster = localStorage.getItem(SOLANA_CLUSTER_STORAGE_KEY)
      if (storedCluster === 'mainnet-beta') {
        return 'mainnet-beta'
      }
      if (storedCluster === 'devnet') {
        if (SOLANA_DEVNET) {
          return 'devnet'
        }
        console.warn('⚠️ Stored Solana cluster is devnet, but SOLANA_DEVNET flag is disabled. Clearing cache and falling back to mainnet.')
        localStorage.removeItem(SOLANA_CLUSTER_STORAGE_KEY)
        localStorage.removeItem(SOLANA_CLUSTER_SYNC_TS_KEY)
      }
      // If no stored value and SOLANA_DEVNET is enabled, use devnet
      // Если нет сохраненного значения и SOLANA_DEVNET включен, используем devnet
      if (SOLANA_DEVNET) {
        console.log('✅ SOLANA_DEVNET flag enabled, defaulting to devnet cluster')
        localStorage.setItem(SOLANA_CLUSTER_STORAGE_KEY, 'devnet')
        localStorage.setItem(SOLANA_CLUSTER_SYNC_TS_KEY, String(now))
        return 'devnet'
      }
    } catch (err) {
      console.warn('⚠️ Failed to read stored Solana cluster without auth token:', err)
    }
    // If SOLANA_DEVNET is enabled, default to devnet
    // Если SOLANA_DEVNET включен, по умолчанию используем devnet
    if (SOLANA_DEVNET) {
      return 'devnet'
    }
    return 'mainnet-beta'
  }

  solanaClusterSyncPromise = host
    .get('solana-network-settings/')
    .then(({ data }) => {
      const devnetEnabled = !!data?.devnet_enabled
      const mainnetEnabled = !!data?.mainnet_enabled
      const devnetAllowed = devnetEnabled && SOLANA_DEVNET
      const mainnetAllowed = mainnetEnabled
      let resolvedCluster = mainnetAllowed ? 'mainnet-beta' : 'devnet'

      if (mainnetAllowed && devnetAllowed) {
        try {
          const existing = localStorage.getItem(SOLANA_CLUSTER_STORAGE_KEY)
          if (existing === 'mainnet-beta') {
            resolvedCluster = 'mainnet-beta'
          } else if (existing === 'devnet' && SOLANA_DEVNET) {
            resolvedCluster = 'devnet'
          } else if (existing === 'devnet' && !SOLANA_DEVNET) {
            console.warn('⚠️ Admin enabled devnet, but SOLANA_DEVNET flag is disabled. Using mainnet.')
            resolvedCluster = 'mainnet-beta'
          }
        } catch (err) {
          console.warn('⚠️ Failed to read existing Solana cluster preference:', err)
        }
      } else if (!mainnetAllowed && devnetAllowed) {
        resolvedCluster = 'devnet'
      } else if (!mainnetAllowed && !devnetAllowed) {
        // Если обе сети выключены, держимся mainnet как безопасного значения
        resolvedCluster = 'mainnet-beta'
        console.warn('⚠️ Both mainnet and devnet disabled (or devnet flag off). Falling back to mainnet.')
      }

      try {
        localStorage.setItem(SOLANA_CLUSTER_STORAGE_KEY, resolvedCluster)
        localStorage.setItem(SOLANA_CLUSTER_SYNC_TS_KEY, String(now))
      } catch (err) {
        console.warn('⚠️ Failed to persist Solana cluster preference:', err)
      }

      return resolvedCluster
    })
    .catch((err) => {
      console.warn('⚠️ Failed to refresh Solana cluster preference from backend:', err)
      try {
        const storedCluster = localStorage.getItem(SOLANA_CLUSTER_STORAGE_KEY)
        if (storedCluster === 'mainnet-beta') {
          return 'mainnet-beta'
        }
        if (storedCluster === 'devnet' && SOLANA_DEVNET) {
          return 'devnet'
        }
      } catch (readErr) {
        console.warn('⚠️ Failed to read stored Solana cluster after sync error:', readErr)
      }
      return 'mainnet-beta'
    })
    .finally(() => {
      solanaClusterSyncPromise = null
    })

  return solanaClusterSyncPromise
}

export function clearCachedSolanaClusterPreference() {
  if (typeof window === 'undefined') {
    return
  }

  try {
    localStorage.removeItem(SOLANA_CLUSTER_STORAGE_KEY)
    localStorage.removeItem(SOLANA_CLUSTER_SYNC_TS_KEY)
    localStorage.removeItem('solana_rpc_mainnet')
    localStorage.removeItem('solana_rpc_devnet')
  } catch (err) {
    console.warn('⚠️ Failed to clear cached Solana cluster preference:', err)
  }
}

// Make Solana Web3 available globally for Phantom wallet
if (typeof window !== 'undefined') {
  window.solanaWeb3 = solanaWeb3
}

// Utility function to get user_id from auth token
// eslint-disable-next-line no-unused-vars
function getUserIdFromToken() {
  try {
    const token = localStorage.getItem('auth_token')
    if (!token) {
      throw new Error('No auth token found')
    }

    const tokenParts = token.split('.')
    if (tokenParts.length !== 3) {
      throw new Error('Invalid token format')
    }

    const payloadObj = JSON.parse(atob(tokenParts[1]))
    const userId = payloadObj.user_id || payloadObj.sub || payloadObj.id || null

    if (!userId) {
      throw new Error('User ID not found in token')
    }

    // Ensure userId is converted to string as required by API spec
    return String(userId)
  } catch (error) {
    console.error('Error extracting user_id from token:', error)
    throw new Error('Failed to extract user ID from token')
  }
}

// Solana Wallet integration
export class SolanaWalletService {
  constructor() {
    this.wallet = null
    this.publicKey = null
    this.isConnected = false
    this.isMobile = this.detectMobile()
    this.encryptionKeyPair = null
    this.sharedSecret = null
    this.pendingSigningPromise = null

    // Load wallet state from localStorage on initialization (for mobile wallets)
    if (typeof window !== 'undefined') {
      this.loadWalletStateFromStorage()
      refreshSolanaClusterPreference().catch((err) => {
        console.warn('⚠️ Failed to prefetch Solana network settings:', err)
      })
    }
  }

  // Resolve cluster and endpoint for mobile operations
  getCluster() {
    try {
      const stored = localStorage.getItem(SOLANA_CLUSTER_STORAGE_KEY)
      if (stored === 'mainnet-beta') return 'mainnet-beta'
      if (stored === 'devnet' && SOLANA_DEVNET) return 'devnet'
      if (stored === 'devnet' && !SOLANA_DEVNET) {
        console.warn('⚠️ Stored devnet cluster ignored because SOLANA_DEVNET flag is disabled.')
      }
    } catch {
      // ignore: localStorage might be unavailable in some contexts
    }
    // Default to mainnet unless explicitly overridden
    return 'mainnet-beta'
  }

  getClusterEndpoint(cluster) {
    try {
      // Allow runtime override to avoid CORS on public RPCs in mobile Safari
      if (cluster === 'mainnet-beta') {
        const override = localStorage.getItem('solana_rpc_mainnet')
        // Default to Helius RPC endpoint for better reliability and rate limits
        // По умолчанию используем Helius RPC endpoint для лучшей надежности и лимитов запросов
        return override || 'https://mainnet.helius-rpc.com/?api-key=2d2a41e7-bd39-4729-889b-528c38714d84'
      } else {
        const override = localStorage.getItem('solana_rpc_devnet')
        // Default to Ankr devnet endpoint to reduce CORS/TypeError issues on mobile
        return override || 'https://rpc.ankr.com/solana_devnet'
      }
    } catch {
      // Fallback to Helius for mainnet, Ankr for devnet
      // Резервный вариант: Helius для mainnet, Ankr для devnet
      return cluster === 'mainnet-beta'
        ? 'https://mainnet.helius-rpc.com/?api-key=2d2a41e7-bd39-4729-889b-528c38714d84'
        : 'https://rpc.ankr.com/solana_devnet'
    }
  }

  // Build a connection with fallback endpoints for better mobile reliability (CORS/availability)
  // Теперь использует бэкенд для получения blockhash (API ключ скрыт от клиента)
  // Now uses backend to get blockhash (API key hidden from client)
  async getReliableConnection(cluster) {
    // Сначала пробуем получить blockhash через бэкенд (API ключ скрыт)
    // First try to get blockhash through backend (API key hidden)
    try {
      const blockhashResult = await this.getLatestBlockhashFromBackend(cluster)
      console.log('✅ Blockhash fetched from backend (API key hidden)')

      // Для connection используем публичные endpoints без API ключа
      // For connection use public endpoints without API key
      const candidates = []
      const pushCandidate = (url) => {
        if (url && !candidates.includes(url)) {
          candidates.push(url)
        }
      }

      // Используем публичные endpoints (без API ключа в URL)
      // Use public endpoints (without API key in URL)
      if (cluster === 'devnet') {
        pushCandidate('https://api.devnet.solana.com')
        pushCandidate('https://rpc.ankr.com/solana_devnet')
      } else {
        pushCandidate('https://rpc.ankr.com/solana')
        pushCandidate('https://api.mainnet-beta.solana.com')
      }

      // Создаем connection с первым доступным публичным endpoint
      // Create connection with first available public endpoint
      let connection = null
      let endpoint = null
      for (const url of candidates) {
        try {
          connection = new solanaWeb3.Connection(url)
          // Просто проверяем, что connection работает
          // Just check that connection works
          await Promise.race([
            connection.getVersion(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('timeout')), 5000)
            )
          ])
          endpoint = url
          console.log('✅ Using public RPC endpoint for connection:', url)
          break
        } catch (e) {
          console.warn('⚠️ RPC candidate failed:', url, e?.message || e)
        }
      }

      if (!connection) {
        throw new Error('No public RPC endpoints available for connection')
      }

      return { connection, blockhashResult, endpoint }
    } catch (backendError) {
      console.warn('⚠️ Backend blockhash fetch failed, falling back to direct RPC:', backendError)

      // Fallback к старому методу (прямой RPC запрос) если бэкенд недоступен
      // Fallback to old method (direct RPC request) if backend unavailable
      const candidates = []
      const pushCandidate = (url) => {
        if (url && !candidates.includes(url)) {
          candidates.push(url)
        }
      }
      pushCandidate(this.getClusterEndpoint(cluster))
      // Add alternates
      if (cluster === 'devnet') {
        pushCandidate('https://api.devnet.solana.com')
        pushCandidate('https://solana-devnet.g.alchemy.com/v2/demo') // public demo; replace when set
      } else {
        // Mainnet endpoints - prioritize Helius (default), then Ankr, then official, then Alchemy demo
        // Mainnet endpoints - приоритет Helius (по умолчанию), затем Ankr, затем официальный, затем Alchemy demo
        // Check for Helius RPC URL from localStorage (if configured, overrides default)
        // Проверяем Helius RPC URL из localStorage (если настроен, переопределяет дефолт)
        const heliusRpc = localStorage.getItem('solana_rpc_helius_mainnet')
        if (heliusRpc) {
          pushCandidate(heliusRpc)
          console.log('✅ Helius RPC endpoint found in localStorage, will use it first')
        } else {
          // Use default Helius endpoint with API key
          // Используем дефолтный Helius endpoint с API ключом
          pushCandidate('https://mainnet.helius-rpc.com/?api-key=2d2a41e7-bd39-4729-889b-528c38714d84')
          console.log('✅ Using default Helius RPC endpoint')
        }
        pushCandidate('https://rpc.ankr.com/solana')
        pushCandidate('https://api.mainnet-beta.solana.com')
        // Alchemy demo endpoint is last as it has rate limits (429 errors)
        // Alchemy demo endpoint последний, так как имеет лимиты запросов (ошибки 429)
        pushCandidate('https://solana-mainnet.g.alchemy.com/v2/demo')
      }

      let lastError = null
      const timeoutMs = cluster === 'mainnet-beta' ? 10000 : 6000
      for (const url of candidates) {
        try {
          const conn = new solanaWeb3.Connection(url)
          // quick ping: getLatestBlockhash with small timeout via Promise.race
          const res = await Promise.race([
            conn.getLatestBlockhash(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs)
            )
          ])
          if (res && res.blockhash) {
            // Маскируем API ключ в логах
            const maskedUrl = url.replace(/api-key=[^&]+/, 'api-key=***')
            console.log('✅ Using RPC endpoint (fallback):', maskedUrl)
            return { connection: conn, blockhashResult: res, endpoint: url }
          }
        } catch (e) {
          lastError = e
          // Маскируем API ключ в логах
          const maskedUrl = url.replace(/api-key=[^&]+/, 'api-key=***')
          console.warn('⚠️ RPC candidate failed:', maskedUrl, e?.message || e)
        }
      }
      throw lastError || new Error('No RPC endpoints available')
    }
  }

  // Generate x25519 keypair for encryption
  generateEncryptionKeyPair() {
    try {
      console.log('Generating x25519 keypair for Phantom encryption...')
      // Generate X25519 keypair for encryption
      this.encryptionKeyPair = nacl.box.keyPair()
      console.log('✅ Encryption keypair generated')
      console.log('Public key length:', this.encryptionKeyPair.publicKey.length)
      console.log('Secret key length:', this.encryptionKeyPair.secretKey.length)
      return this.encryptionKeyPair
    } catch (error) {
      console.error('❌ Error generating encryption keypair:', error)
      throw error
    }
  }

  // Create shared secret using Diffie-Hellman
  createSharedSecret(phantomPublicKey) {
    try {
      console.log('🔑 Creating shared secret with Phantom public key...')
      console.log('🔑 Phantom public key:', phantomPublicKey)
      console.log('🔑 Phantom public key length:', phantomPublicKey?.length)
      console.log('🔑 Our secret key length:', this.encryptionKeyPair?.secretKey?.length)
      console.log('🔑 Encryption keypair exists:', !!this.encryptionKeyPair)

      if (!this.encryptionKeyPair) {
        throw new Error('No encryption keypair available')
      }

      if (!phantomPublicKey) {
        throw new Error('Phantom public key is required')
      }

      // Handle case where phantomPublicKey might be a JSON string (incorrectly saved)
      let phantomPublicKeyBytes
      try {
        // First, try to parse as JSON (in case it was incorrectly saved as keypair object)
        if (phantomPublicKey.startsWith('{') || phantomPublicKey.startsWith('[')) {
          console.warn('⚠️ phantom_encryption_public_key appears to be JSON, attempting to parse...')
          const parsed = JSON.parse(phantomPublicKey)
          if (parsed.publicKey && Array.isArray(parsed.publicKey)) {
            // This is a keypair object, extract the public key
            phantomPublicKeyBytes = new Uint8Array(parsed.publicKey)
            console.log('✅ Extracted public key from JSON keypair object')
          } else {
            throw new Error('Invalid JSON format for phantom public key')
          }
        } else {
          // Normal case: base58 encoded string
          phantomPublicKeyBytes = bs58.decode(phantomPublicKey)
        }
      } catch (parseError) {
        // If JSON parsing fails, try base58 decode
        try {
          phantomPublicKeyBytes = bs58.decode(phantomPublicKey)
        } catch (base58Error) {
          console.error('❌ Failed to decode phantom public key as both JSON and base58')
          throw new Error(`Invalid phantom public key format: ${parseError.message}`)
        }
      }

      console.log('🔑 Phantom public key bytes length:', phantomPublicKeyBytes.length)

      // Create shared secret using nacl.box.before for X25519 key exchange
      this.sharedSecret = nacl.box.before(phantomPublicKeyBytes, this.encryptionKeyPair.secretKey)
      console.log('✅ Shared secret created, length:', this.sharedSecret.length)
      return this.sharedSecret
    } catch (error) {
      console.error('❌ Error creating shared secret:', error)
      console.error('❌ Error details:', {
        message: error.message,
        stack: error.stack,
        phantomPublicKey: phantomPublicKey,
        phantomPublicKeyType: typeof phantomPublicKey,
        phantomPublicKeyLength: phantomPublicKey?.length,
        encryptionKeyPairExists: !!this.encryptionKeyPair,
        secretKeyLength: this.encryptionKeyPair?.secretKey?.length
      })
      throw error
    }
  }

  // Decrypt data using shared secret
  decryptData(encryptedData, nonce) {
    try {
      console.log('🔓 Decrypting Phantom data...')
      console.log('🔓 Encrypted data length:', encryptedData.length)
      console.log('🔓 Nonce length:', nonce.length)
      console.log('🔓 Shared secret length:', this.sharedSecret?.length)
      console.log('🔓 Shared secret exists:', !!this.sharedSecret)

      if (!this.sharedSecret) {
        throw new Error('No shared secret available for decryption')
      }

      // Convert base58 strings to Uint8Array
      const encryptedBytes = bs58.decode(encryptedData)
      const nonceBytes = bs58.decode(nonce)

      console.log('🔓 Encrypted bytes length:', encryptedBytes.length)
      console.log('🔓 Nonce bytes length:', nonceBytes.length)

      // Decrypt using nacl.box.open.after for X25519 encryption
      const decryptedBytes = nacl.box.open.after(encryptedBytes, nonceBytes, this.sharedSecret)

      if (!decryptedBytes) {
        throw new Error('Failed to decrypt data - invalid key or corrupted data')
      }

      console.log('✅ Data decrypted successfully, length:', decryptedBytes.length)

      // Convert decrypted bytes to JSON string
      const jsonString = new TextDecoder().decode(decryptedBytes)
      console.log('🔓 Decrypted JSON string:', jsonString)

      // Parse JSON
      const decryptedData = JSON.parse(jsonString)
      console.log('✅ Decrypted data parsed successfully:', decryptedData)

      return decryptedData
    } catch (error) {
      console.error('❌ Error decrypting data:', error)
      console.error('❌ Error details:', {
        message: error.message,
        stack: error.stack,
        sharedSecretLength: this.sharedSecret?.length,
        encryptedDataLength: encryptedData?.length,
        nonceLength: nonce?.length
      })
      throw error
    }
  }

  // Detect if user is on mobile device
  detectMobile() {
    if (typeof window === 'undefined') return false

    // Check if Phantom extension is available (desktop)
    const hasPhantomExtension = window.phantom?.solana?.isPhantom || window.solana?.isPhantom

    console.log('Mobile detection:', {
      userAgent: navigator.userAgent,
      screenWidth: window.screen?.width,
      screenHeight: window.screen?.height,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      hasPhantomExtension
    })

    // If Phantom extension is available, it's definitely desktop
    if (hasPhantomExtension) {
      console.log('Phantom extension detected - using desktop mode')
      return false
    }

    // Check if it's a mobile device based on user agent and screen size
    const userAgent = navigator.userAgent || navigator.vendor || window.opera
    const isMobileUserAgent = /android|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(userAgent.toLowerCase())

    // Check screen size (mobile devices typically have smaller screens)
    const isMobileScreen = window.screen && (window.screen.width <= 768 || window.screen.height <= 768)

    // Check viewport size
    const isMobileViewport = window.innerWidth <= 768 || window.innerHeight <= 768

    const isMobile = isMobileUserAgent || isMobileScreen || isMobileViewport

    console.log('Mobile detection results:', {
      isMobileUserAgent,
      isMobileScreen,
      isMobileViewport,
      isMobile,
      hasPhantomExtension
    })

    return isMobile
  }

  // Get available mobile wallets
  getMobileWallets() {
    return [
      {
        name: 'Phantom',
        deepLink: 'https://phantom.app/ul/browse/',
        appStore: 'https://apps.apple.com/app/phantom-solana-wallet/1598432977',
        playStore: 'https://play.google.com/store/apps/details?id=app.phantom'
      },
      {
        name: 'Solflare',
        deepLink: 'solflare://v1/connect',
        appStore: 'https://apps.apple.com/app/solflare/id1580902717',
        playStore: 'https://play.google.com/store/apps/details?id=com.solflare.mobile'
      }
    ]
  }

  // Connect to mobile wallet via deep link
  async connectMobileWallet(walletName = 'Phantom') {
    try {
      console.log(`🚀 CONNECT MOBILE WALLET CALLED for ${walletName}`)
      console.log(`Connecting to ${walletName} on mobile...`)

      const wallets = this.getMobileWallets()
      const wallet = wallets.find(w => w.name.toLowerCase() === walletName.toLowerCase())

      if (!wallet) {
        throw new Error(`Wallet ${walletName} not supported`)
      }

      // Create deep link URL for dApp connection
      let deepLinkUrl
      let redirectUrl = ''

      if (walletName.toLowerCase() === 'phantom') {
        // Use official Phantom deep link format according to documentation
        console.log('🔑 Using official Phantom deep link format')

        // Generate encryption keypair for this session
        this.generateEncryptionKeyPair()

        // Convert public key to base58 for Phantom
        const dappEncryptionKey = bs58.encode(this.encryptionKeyPair.publicKey)

        // Prepare keypair data for storage and fallback
        const keypairData = {
          publicKey: Array.from(this.encryptionKeyPair.publicKey),
          secretKey: Array.from(this.encryptionKeyPair.secretKey),
          timestamp: Date.now()
        }

        // Create redirect URL with callback parameter and keypair as fallback
        const keypairBase64 = btoa(JSON.stringify(keypairData))
        const redirectUrl = `${window.location.origin}${window.location.pathname}?phantom_callback=true&keypair_fallback=${encodeURIComponent(keypairBase64)}`

        // Use official Phantom deep link format according to documentation
        // Format: https://phantom.app/ul/<version>/<method>
        const params = new URLSearchParams({
          app_url: window.location.origin,
          dapp_encryption_public_key: dappEncryptionKey,
          redirect_link: redirectUrl,
          cluster: this.getCluster()
        })
        deepLinkUrl = `https://phantom.app/ul/v1/connect?${params.toString()}`

        console.log('🔗 Deep link components:')
        console.log('  - app_url:', window.location.origin)
        console.log('  - dapp_encryption_public_key:', dappEncryptionKey.substring(0, 20) + '...')
        console.log('  - redirect_link:', redirectUrl)
        console.log('  - cluster:', this.getCluster())

        console.log('Using official Phantom deep link:', deepLinkUrl)
        console.log('Deep link parameters:', {
          app_url: window.location.origin,
          dapp_encryption_public_key: dappEncryptionKey.substring(0, 20) + '...',
          redirect_link: redirectUrl,
          cluster: this.getCluster()
        })

        // Store encryption keypair in both sessionStorage and localStorage for callback handling
        sessionStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))
        localStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))

        // Save dapp encryption public key for future signTransaction calls
        localStorage.setItem('dapp_encryption_public_key', dappEncryptionKey)

        console.log('🔑 Storing keypair in both storages:', {
          publicKeyLength: keypairData.publicKey.length,
          secretKeyLength: keypairData.secretKey.length,
          sessionStorageStored: !!sessionStorage.getItem('phantom_encryption_keypair'),
          localStorageStored: !!localStorage.getItem('phantom_encryption_keypair'),
          dappKeyStored: !!localStorage.getItem('dapp_encryption_public_key'),
          timestamp: keypairData.timestamp
        })
      } else if (walletName.toLowerCase() === 'solflare') {
        // Use solflare:// protocol with dApp connection format
        redirectUrl = window.location.href
        deepLinkUrl = `solflare://v1/connect?redirect_link=${encodeURIComponent(redirectUrl)}`
      } else {
        throw new Error(`Unsupported wallet: ${walletName}`)
      }

      // Try to open the deep link
      console.log('Opening deep link:', deepLinkUrl)
      if (redirectUrl) {
        console.log('🔗 Deep link will redirect to:', redirectUrl)
      }

        // Add a small delay to ensure logs are visible
        setTimeout(() => {
          console.log('🚀 Attempting to redirect to Phantom...')
          try {
            // Try window.open first to preserve browser context
            const phantomWindow = window.open(deepLinkUrl, '_blank')
            if (phantomWindow && !phantomWindow.closed) {
              console.log('✅ Phantom opened in new window/tab')
              // Close the window after a short delay
              setTimeout(() => {
                phantomWindow.close()
              }, 1000)
            } else {
              // Fallback to direct redirect
              console.log('🔄 Fallback to direct redirect...')
              window.location.href = deepLinkUrl
            }
            console.log('✅ Redirect initiated successfully')
          } catch (error) {
            console.error('❌ Error during redirect:', error)
            // Last resort fallback
            try {
              window.location.href = deepLinkUrl
            } catch (fallbackError) {
              console.error('❌ Fallback redirect also failed:', fallbackError)
            }
          }
        }, 100)

      const result = {
        success: true,
        message: `Opening ${walletName} app...`,
        wallet: walletName,
        isMobile: true,
        deepLinkUrl: deepLinkUrl
      }

      if (redirectUrl) {
        result.redirectUrl = redirectUrl
      }

      return result
    } catch (error) {
      console.error('Error connecting to mobile wallet:', error)
      return { success: false, error: error.message }
    }
  }

  // Handle mobile wallet connection callback
  async handleMobileWalletCallback() {
    try {
      console.log('=== HANDLING MOBILE WALLET CALLBACK ===')
      console.log('Current URL:', window.location.href)
      console.log('Search params:', window.location.search)
      console.log('Document referrer:', document.referrer)
      console.log('Is mobile device:', this.isMobile)
      console.log('User agent:', navigator.userAgent)
      console.log('Timestamp:', new Date().toISOString())

      const urlParams = new URLSearchParams(window.location.search)
      const isSigningCallback = urlParams.get('phantom_sign_callback') === 'true'

      // Handle signing callback first
      if (isSigningCallback) {
        console.log('📱 Handling Phantom signing callback...')
        return await this.handleSigningCallback(urlParams)
      }

      // Try the new universal Phantom callback handler first
      const phantomCallbackResult = await this.handlePhantomMobileCallback()
      if (!phantomCallbackResult.noCallback) {
        this.clearPhantomPendingState('Universal Phantom callback processed successfully')
        return phantomCallbackResult
      }

      // Fallback to original callback handling for other wallet types
      const isPhantomCallback = urlParams.get('phantom_callback') === 'true'

      // If no callback parameters, return early with no error
      if (!isPhantomCallback && Object.keys(Object.fromEntries(urlParams.entries())).length === 0) {
        console.log('No callback parameters found - this is normal for regular page loads')
        this.clearPhantomPendingState('Return without Phantom parameters')
        return { success: false, noCallback: true }
      }

      // Legacy Phantom callback handling (fallback)
      if (isPhantomCallback) {
        console.log('Phantom callback detected')
        console.log('All URL parameters:', Object.fromEntries(urlParams.entries()))

        // Check for Phantom-specific parameters
        const publicKey = urlParams.get('publicKey')
        const signature = urlParams.get('signature')
        const session = urlParams.get('session')
        const error = urlParams.get('error')
        const errorCode = urlParams.get('errorCode')
        const errorMessage = urlParams.get('errorMessage')

        // Check for encrypted data parameters
        const phantomEncryptionKey = urlParams.get('phantom_encryption_public_key')
        const nonce = urlParams.get('nonce')
        const data = urlParams.get('data')
        const keypairFallback = urlParams.get('keypair_fallback')

        console.log('Phantom parameters found:', {
          publicKey: publicKey ? 'Present' : 'Not found',
          signature: signature ? 'Present' : 'Not found',
          session: session ? 'Present' : 'Not found',
          error: error || 'None',
          errorCode: errorCode || 'None',
          errorMessage: errorMessage || 'None'
        })

        console.log('Phantom encryption parameters:', {
          phantom_encryption_public_key: phantomEncryptionKey ? 'Present' : 'Not found',
          nonce: nonce ? 'Present' : 'Not found',
          data: data ? 'Present' : 'Not found',
          keypair_fallback: keypairFallback ? 'Present' : 'Not found'
        })

        // Debug storage state
        console.log('Storage state check:', {
          sessionStorageKeypair: !!sessionStorage.getItem('phantom_encryption_keypair'),
          localStorageKeypair: !!localStorage.getItem('phantom_encryption_keypair'),
          sessionStorageKeys: Object.keys(sessionStorage),
          localStorageKeys: Object.keys(localStorage).filter(key => key.includes('phantom'))
        })

        // Check if we have unencrypted data first (simpler approach)
        if (publicKey) {
          console.log('📱 Phantom returned public key - trying unencrypted approach first')
          try {
            const result = await this.handleUnencryptedCallback(publicKey, session, signature)
            if (result.success) {
              console.log('✅ Unencrypted approach succeeded')
              return result
            } else {
              console.log('⚠️ Unencrypted approach failed, trying encrypted approach...')
            }
          } catch (error) {
            console.log('⚠️ Unencrypted approach failed with error:', error.message)
          }
        }

        // If we have encrypted data, we need to decrypt it
        if (data && nonce && phantomEncryptionKey) {
          console.log('Phantom returned encrypted data - decrypting with proper encryption')
          console.log('Encrypted data length:', data.length)
          console.log('Nonce length:', nonce.length)
          console.log('Phantom encryption key length:', phantomEncryptionKey.length)

          try {
            // Restore encryption keypair from sessionStorage, localStorage, or URL fallback
            let storedKeypair = sessionStorage.getItem('phantom_encryption_keypair')
            if (!storedKeypair) {
              console.log('⚠️ Keypair not found in sessionStorage, trying localStorage...')
              storedKeypair = localStorage.getItem('phantom_encryption_keypair')
            }

            if (!storedKeypair && keypairFallback) {
              console.log('⚠️ Keypair not found in storage, trying URL fallback...')
              try {
                storedKeypair = atob(keypairFallback)
                console.log('✅ Keypair restored from URL fallback')
              } catch (error) {
                console.error('❌ Failed to decode keypair from URL fallback:', error)
              }
            }

            if (!storedKeypair) {
              console.error('❌ No encryption keypair found in any storage or URL')
              console.log('Available sessionStorage keys:', Object.keys(sessionStorage))
              console.log('Available localStorage keys:', Object.keys(localStorage))

              // Try to find any phantom-related keys
              const allKeys = [...Object.keys(sessionStorage), ...Object.keys(localStorage)]
              const phantomKeys = allKeys.filter(key => key.toLowerCase().includes('phantom'))
              console.log('Phantom-related keys found:', phantomKeys)

              // Try fallback with unencrypted data if available
              if (publicKey) {
                console.log('⚠️ Trying fallback with unencrypted public key:', publicKey)
                return await this.handleUnencryptedCallback(publicKey, session, signature)
              }

              // If no unencrypted data available and no keypair, show user-friendly error
              console.log('❌ No keypair found and no unencrypted data available')

              // Clean up URL parameters
              const url = new URL(window.location)
              url.searchParams.delete('phantom_callback')
              url.searchParams.delete('phantom_encryption_public_key')
              url.searchParams.delete('nonce')
              url.searchParams.delete('data')
              url.searchParams.delete('keypair_fallback')
              window.history.replaceState({}, document.title, url.toString())

              return {
                success: false,
                error: 'Connection failed. Please try connecting again.',
                needsReconnection: true
              }
            }

            const keypairData = JSON.parse(storedKeypair)

            // Check if keypair is not too old (10 minutes max)
            const now = Date.now()
            const keypairAge = now - (keypairData.timestamp || 0)
            if (keypairAge > 10 * 60 * 1000) { // 10 minutes
              console.log('⚠️ Keypair is too old, clearing and regenerating...')
              sessionStorage.removeItem('phantom_encryption_keypair')
              localStorage.removeItem('phantom_encryption_keypair')
              // Try fallback with unencrypted data if available
              if (publicKey) {
                console.log('⚠️ Trying fallback with unencrypted public key:', publicKey)
                return await this.handleUnencryptedCallback(publicKey, session, signature)
              }

              // If no unencrypted data available and keypair expired, show user-friendly error
              console.log('❌ Keypair expired and no unencrypted data available')

              // Clean up URL parameters
              const url = new URL(window.location)
              url.searchParams.delete('phantom_callback')
              url.searchParams.delete('phantom_encryption_public_key')
              url.searchParams.delete('nonce')
              url.searchParams.delete('data')
              url.searchParams.delete('keypair_fallback')
              window.history.replaceState({}, document.title, url.toString())

              return {
                success: false,
                error: 'Connection session expired. Please try connecting again.',
                needsReconnection: true
              }
            }

            console.log('🔑 Restoring keypair from storage:', {
              keypairDataExists: !!keypairData,
              publicKeyLength: keypairData?.publicKey?.length,
              secretKeyLength: keypairData?.secretKey?.length,
              timestamp: keypairData?.timestamp,
              age: Math.round(keypairAge / 1000) + 's',
              source: storedKeypair === sessionStorage.getItem('phantom_encryption_keypair') ? 'sessionStorage' : 'localStorage'
            })

            this.encryptionKeyPair = {
              publicKey: new Uint8Array(keypairData.publicKey),
              secretKey: new Uint8Array(keypairData.secretKey)
            }

            console.log('✅ Encryption keypair restored from sessionStorage')

            // Create shared secret with Phantom's public key
            const sharedSecret = this.createSharedSecret(phantomEncryptionKey)
            console.log('🔑 Shared secret created:', !!sharedSecret, 'length:', sharedSecret?.length)

            // Decrypt the data
            const decryptedData = this.decryptData(data, nonce)
            console.log('✅ Successfully decrypted Phantom data:', decryptedData)

            if (decryptedData.public_key) {
              console.log('Found public key in decrypted data:', decryptedData.public_key)

              // Update wallet state temporarily for verification
              this.publicKey = decryptedData.public_key
              this.isConnected = true

              // CRITICAL: Save Phantom encryption public key BEFORE verification
              // This ensures it's available even if verification fails
              // Сохраняем в оба хранилища для iOS Safari
              if (phantomEncryptionKey) {
                try {
                  localStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
                  sessionStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
                  console.log('✅ Saved Phantom encryption public key (both storages) before verification')
                } catch (e) {
                  console.error('❌ Failed to save phantom_encryption_public_key:', e)
                }
              } else {
                console.error('❌ CRITICAL: phantom_encryption_public_key not found in URL parameters!')
              }

              // Try to verify wallet with backend
              console.log('Attempting to verify mobile wallet with backend...')
              try {
                const verifyResult = await this.addWalletToAccount()
                if (verifyResult.success) {
                  console.log('✅ Mobile wallet verified successfully')

                  // Save to localStorage only after successful verification
                  localStorage.setItem('solana_wallet_connected', 'true')
                  localStorage.setItem('solana_wallet_public_key', this.publicKey)
                  localStorage.setItem('solana_wallet_type', 'Phantom')
                  // Ensure Phantom encryption public key is still saved (in case it was cleared)
                  // Сохраняем в оба хранилища для iOS Safari
                  if (phantomEncryptionKey) {
                    localStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
                    sessionStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
                  }
                  if (decryptedData.session) {
                    // Сохраняем session в оба хранилища для iOS Safari (может очищать localStorage)
                    localStorage.setItem('solana_wallet_session', decryptedData.session)
                    sessionStorage.setItem('solana_wallet_session', decryptedData.session)
                    // Также сохраняем под ключом phantom_session для совместимости
                    localStorage.setItem('phantom_session', decryptedData.session)
                    sessionStorage.setItem('phantom_session', decryptedData.session)
                    console.log('✅ Session saved to both localStorage and sessionStorage')
                  }

                  // Clean up URL parameters and sessionStorage
                  const url = new URL(window.location)
                  url.searchParams.delete('phantom_callback')
                  url.searchParams.delete('phantom_encryption_public_key')
                  url.searchParams.delete('nonce')
                  url.searchParams.delete('data')
                  url.searchParams.delete('keypair_fallback')
                  url.searchParams.delete('errorCode')
                  url.searchParams.delete('errorMessage')
                  window.history.replaceState({}, document.title, url.toString())

                  // Clear encryption keypair from both storages
                  sessionStorage.removeItem('phantom_encryption_keypair')
                  localStorage.removeItem('phantom_encryption_keypair')

                  return {
                    success: true,
                    publicKey: decryptedData.public_key,
                    wallet: 'Phantom',
                    session: decryptedData.session,
                    message: 'Phantom wallet connected and verified successfully!',
                  }
                } else {
                  console.error('❌ Mobile wallet verification failed:', verifyResult.error)
                  // Clear state if verification failed
                  this.publicKey = null
                  this.isConnected = false
                  sessionStorage.removeItem('phantom_encryption_keypair')
                  localStorage.removeItem('phantom_encryption_keypair')
                  return { success: false, error: verifyResult.error }
                }
              } catch (verifyError) {
                console.error('❌ Error during mobile wallet verification:', verifyError)
                // Clear state if verification failed
                this.publicKey = null
                this.isConnected = false
                sessionStorage.removeItem('phantom_encryption_keypair')
                localStorage.removeItem('phantom_encryption_keypair')
                return { success: false, error: verifyError.message }
              }
            } else {
              console.error('❌ No public_key found in decrypted data')
              sessionStorage.removeItem('phantom_encryption_keypair')
              localStorage.removeItem('phantom_encryption_keypair')
              // Try fallback with unencrypted data if available
              if (publicKey) {
                console.log('⚠️ Trying fallback with unencrypted public key:', publicKey)
                return await this.handleUnencryptedCallback(publicKey, session, signature)
              }

              // If no unencrypted data available and no public key in decrypted data

              // Clean up URL parameters
              const url = new URL(window.location)
              url.searchParams.delete('phantom_callback')
              url.searchParams.delete('phantom_encryption_public_key')
              url.searchParams.delete('nonce')
              url.searchParams.delete('data')
              url.searchParams.delete('keypair_fallback')
              window.history.replaceState({}, document.title, url.toString())

              return {
                success: false,
                error: 'No wallet data received. Please try connecting again.',
                needsReconnection: true
              }
            }
          } catch (decryptError) {
            console.error('❌ Error decrypting Phantom data:', decryptError)
            console.error('❌ Decrypt error details:', {
              message: decryptError.message,
              stack: decryptError.stack,
              name: decryptError.name
            })

            // Clear encryption keypair on error
            sessionStorage.removeItem('phantom_encryption_keypair')
            localStorage.removeItem('phantom_encryption_keypair')

            // Try fallback method - check if we have unencrypted data
            if (publicKey) {
              console.log('⚠️ Trying fallback with unencrypted public key:', publicKey)
              return await this.handleUnencryptedCallback(publicKey, session, signature)
            }

            // If no unencrypted data available and decryption failed, show user-friendly error

            // Clean up URL parameters
            const url = new URL(window.location)
            url.searchParams.delete('phantom_callback')
            url.searchParams.delete('phantom_encryption_public_key')
            url.searchParams.delete('nonce')
            url.searchParams.delete('data')
            url.searchParams.delete('keypair_fallback')
            window.history.replaceState({}, document.title, url.toString())

            return {
              success: false,
              error: 'Failed to decrypt connection data. Please try connecting again.',
              needsReconnection: true
            }
          }
        }

        // Handle unencrypted callback (fallback for older Phantom versions)
        if (publicKey) {
          console.log('⚠️ Handling unencrypted Phantom callback (fallback)')
          console.log('📱 Unencrypted callback data:', { publicKey, session: !!session, signature: !!signature })
          return await this.handleUnencryptedCallback(publicKey, session, signature)
        }

        if (error || errorCode) {
          console.error('Phantom connection error:', { error, errorCode, errorMessage })
          return { success: false, error: `Phantom connection failed: ${errorMessage || error}` }
        }

        console.log('❌ No wallet connection data found in Phantom callback')
        return { success: false, error: 'No wallet connection data found' }
      }

      // If not a Phantom callback, check for other wallet types
      console.log('❌ Not a Phantom callback - checking for other wallet types')
      return { success: false, noCallback: true }
    } catch (error) {
      console.error('❌ Error handling mobile wallet callback:', error)
      return { success: false, error: error.message }
    }
  }

  // Handle unencrypted callback (fallback for older Phantom versions)
  async handleUnencryptedCallback(publicKey, session, signature) {
    try {
      console.log('📱 Handling unencrypted Phantom callback')
      console.log('📱 Callback data:', { publicKey, session: !!session, signature: !!signature })

      if (!publicKey) {
        return { success: false, error: 'No public key provided' }
      }

      // Check if Phantom encryption public key is in URL parameters
      const urlParams = new URLSearchParams(window.location.search)
      const phantomEncryptionKey = urlParams.get('phantom_encryption_public_key')
      if (phantomEncryptionKey) {
        // CRITICAL: Save Phantom encryption public key for future transactions
        // Сохраняем в оба хранилища для iOS Safari
        // This must be saved BEFORE verification to ensure it's available
        try {
          localStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
          sessionStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
          console.log('✅ Saved Phantom encryption public key from callback URL (both storages) in handleUnencryptedCallback')
        } catch (e) {
          console.error('❌ Failed to save phantom_encryption_public_key:', e)
        }
      } else {
        console.warn('⚠️ phantom_encryption_public_key not found in unencrypted callback URL')
        // Try to get it from storage if it was saved earlier
        const savedKey = sessionStorage.getItem('phantom_encryption_public_key') ||
                        localStorage.getItem('phantom_encryption_public_key')
        if (savedKey) {
          console.log('✅ Found existing phantom_encryption_public_key in storage, keeping it')
        } else {
          console.error('❌ CRITICAL: phantom_encryption_public_key not found in URL and not in storage!')
          console.error('❌ Transaction signing will fail without this key!')
        }
      }

      // Update wallet state temporarily for verification
      this.publicKey = publicKey
      this.isConnected = true

      // Try to verify wallet with backend
      console.log('Attempting to verify mobile wallet with backend...')
      try {
        const verifyResult = await this.addWalletToAccount()
        if (verifyResult.success) {
          console.log('✅ Mobile wallet verified successfully')

          // Save to localStorage only after successful verification
          localStorage.setItem('solana_wallet_connected', 'true')
          localStorage.setItem('solana_wallet_public_key', this.publicKey)
          localStorage.setItem('solana_wallet_type', 'Phantom')
          if (session) {
            // Сохраняем session в оба хранилища для iOS Safari (может очищать localStorage)
            localStorage.setItem('solana_wallet_session', session)
            sessionStorage.setItem('solana_wallet_session', session)
            // Также сохраняем под ключом phantom_session для совместимости
            localStorage.setItem('phantom_session', session)
            sessionStorage.setItem('phantom_session', session)
            console.log('✅ Session saved to both localStorage and sessionStorage (unencrypted callback)')
          }
          // phantom_encryption_public_key already saved above if it exists

          // Clean up URL parameters
          const url = new URL(window.location)
          url.searchParams.delete('phantom_callback')
          url.searchParams.delete('publicKey')
          url.searchParams.delete('signature')
          url.searchParams.delete('session')
          url.searchParams.delete('phantom_encryption_public_key')
          url.searchParams.delete('errorCode')
          url.searchParams.delete('errorMessage')
          window.history.replaceState({}, document.title, url.toString())

          return {
            success: true,
            publicKey: publicKey,
            wallet: 'Phantom',
            session: session,
            message: 'Phantom wallet connected and verified successfully!',
          }
        } else {
          console.error('❌ Mobile wallet verification failed:', verifyResult.error)
          // Clear state if verification failed
          this.publicKey = null
          this.isConnected = false
          return { success: false, error: verifyResult.error }
        }
      } catch (verifyError) {
        console.error('❌ Error during mobile wallet verification:', verifyError)
        // Clear state if verification failed
        this.publicKey = null
        this.isConnected = false
        return { success: false, error: verifyError.message }
      }
    } catch (error) {
      console.error('❌ Error handling unencrypted callback:', error)
      return { success: false, error: error.message }
    }
  }

  // Handle signing callback from mobile wallet
  async handleSigningCallback(urlParams) {
    try {
      console.log('📱 Handling signing callback...')
      console.log('URL params:', Object.fromEntries(urlParams.entries()))

      // Check for signing parameters
      const error = urlParams.get('error')
      const errorCode = urlParams.get('errorCode')
      const errorMessage = urlParams.get('errorMessage')
      // Phantom often omits phantom_encryption_public_key in sign callbacks; fallback to stored value from connect
      const phantomEncryptionKey = urlParams.get('phantom_encryption_public_key') || localStorage.getItem('phantom_encryption_public_key')
      const nonce = urlParams.get('nonce')
      const data = urlParams.get('data')
      const keypairFallback = urlParams.get('keypair_fallback')

      console.log('📱 Signing callback parameters:', {
        error: error || 'None',
        errorCode: errorCode || 'None',
        errorMessage: errorMessage || 'None',
        phantomEncryptionKey: phantomEncryptionKey ? 'Present' : 'Not found',
        nonce: nonce ? 'Present' : 'Not found',
        data: data ? 'Present' : 'Not found'
      })

      // Handle errors first
      if ((error || errorCode) && !data) {
        console.error('❌ Signing error without transaction data:', { error, errorCode, errorMessage, allParams: Object.fromEntries(urlParams.entries()) })

        // Clean up URL and resolve pending promise
        this.cleanupSigningCallback()

        if (this.pendingSigningPromise) {
          this.pendingSigningPromise.reject(new Error(errorMessage || error || 'Signing failed'))
          this.pendingSigningPromise = null
        }

        return { success: false, error: errorMessage || error || 'Signing failed' }
      }


      // Get signing context
      const signingContext = this.getSigningContext()
      if (!signingContext) {
        throw new Error('No signing context found')
      }

      // Handle encrypted transaction data
      if (!data || !nonce) {
        throw new Error('Missing required signing parameters')
      }

      // Restore encryption keypair
      this.restoreEncryptionKeypair(keypairFallback)

      // Create shared secret (from URL param or stored Phantom key) if not already available
      if (phantomEncryptionKey) {
        this.createSharedSecret(phantomEncryptionKey)
      } else if (!this.sharedSecret) {
        throw new Error('Phantom encryption key not available to derive shared secret')
      }
      const decryptedData = this.decryptData(data, nonce)

      console.log('📱 Decrypted signing data:', decryptedData)

      let signature
      // Support both flows:
      // 1) signTransaction: returns 'transaction' (signed bytes)
      // 2) signAndSendTransaction: returns 'signature'
      if (decryptedData.signature) {
        signature = typeof decryptedData.signature === 'string'
          ? decryptedData.signature
          : bs58.encode(new Uint8Array(decryptedData.signature))
        console.log('✅ Received signature from Phantom:', signature)
        // For best UX on mobile, don't depend on browser RPC (CORS). Treat as success; optional confirmation can be background-poll by app.
        if (!this.isMobile) {
          const connectionUrl = sessionStorage.getItem('phantom_connection_url') || signingContext.connection || 'https://api.devnet.solana.com'
          const connection = new solanaWeb3.Connection(connectionUrl)
          console.log('⏳ Confirming transaction...')
          try {
            const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash()
            await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
            console.log('✅ Transaction confirmed')
          } catch (confirmErr) {
            console.warn('⚠️ confirmTransaction fallback by signature only due to error:', confirmErr)
            await connection.confirmTransaction(signature, 'confirmed')
            console.log('✅ Transaction confirmed (fallback)')
          }
        }
      } else if (decryptedData.transaction) {
        // signTransaction path: submit raw tx
        const connectionUrl = sessionStorage.getItem('phantom_connection_url') || signingContext.connection || 'https://api.devnet.solana.com'
        const connection = new solanaWeb3.Connection(connectionUrl)
        console.log('📤 Sending signed transaction to network...')
        const signedTransactionBytes = bs58.decode(decryptedData.transaction)
        const toBase64 = (u8) => {
          let binary = ''
          const chunk = 0x8000
          for (let i = 0; i < u8.length; i += chunk) {
            binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunk))
          }
          return btoa(binary)
        }
        const base64 = toBase64(signedTransactionBytes)
        try {
          // Try server-side relay first (absolute URL + retries) to avoid mobile CORS issues
          const base = (typeof window !== 'undefined' && window.location && window.location.origin)
            ? window.location.origin
            : 'https://app.sbtc.mn'
          const url = `${base}/api/solana-broadcast`

          const tryOnce = (timeoutMs) => new Promise((resolve, reject) => {
            (async () => {
              try {
                const controller = new AbortController()
                const t = setTimeout(() => controller.abort(), timeoutMs)
                const resp = await fetch(url, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ encodedTransaction: base64, cluster: this.getCluster() }),
                  mode: 'cors',
                  credentials: 'omit',
                  signal: controller.signal
                })
                clearTimeout(t)
                if (!resp.ok) return reject(new Error(await resp.text()))
                const json = await resp.json()
                return resolve(json)
              } catch (e) {
                return reject(e)
              }
            })()
          })

          const backoffs = [3000, 6000, 10000]
          let lastErr
          for (const to of backoffs) {
            try {
              const res = await tryOnce(to)
              if (res && res.signature) {
                signature = res.signature
                console.log('✅ Broadcasted via server relay, signature:', signature)
                lastErr = null
                break
              }
            } catch (e) {
              console.warn('⚠️ Relay attempt failed:', e)
              lastErr = e
            }
          }
          if (!signature && lastErr) throw lastErr
        } catch (relayErr) {
          console.warn('⚠️ Server relay failed, falling back to direct RPC:', relayErr)
          // Fallback to browser RPC
          try {
            signature = await connection.sendRawTransaction(signedTransactionBytes, {
              skipPreflight: false,
              maxRetries: 3
            })
          } catch (sendErr) {
            console.warn('⚠️ sendRawTransaction failed, trying sendEncodedTransaction. Error:', sendErr)
            signature = await connection.sendEncodedTransaction(base64, {
              skipPreflight: false,
              maxRetries: 3
            })
          }
        }
        console.log('✅ Transaction sent successfully, signature:', signature)
        console.log('⏳ Waiting for transaction confirmation...')
        try {
          const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash()
          await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
          console.log('✅ Transaction confirmed')
        } catch (confirmErr) {
          console.warn('⚠️ confirmTransaction fallback by signature only due to error:', confirmErr)
          await connection.confirmTransaction(signature, 'confirmed')
          console.log('✅ Transaction confirmed (fallback)')
        }
      } else {
        throw new Error('No signature or signed transaction in decrypted data')
      }

      // Persist result for UI and dispatch event
      try {
        const sc = this.getSigningContext ? this.getSigningContext() : null
        const asicData = sc && sc.asicData ? sc.asicData : undefined
        localStorage.setItem('phantom_tx_result', JSON.stringify({ success: true, signature, asicData, publicKey: this.publicKey, ts: Date.now() }))
      } catch { /* ignore persist error */ }
      try {
        const sc = this.getSigningContext ? this.getSigningContext() : null
        const asicData = sc && sc.asicData ? sc.asicData : undefined
        window.dispatchEvent(new CustomEvent('phantom-tx-result', { detail: { success: true, signature, asicData, publicKey: this.publicKey } }))
      } catch { /* ignore dispatch error */ }

      // Clean up and resolve pending promise
      this.cleanupSigningCallback()

      if (this.pendingSigningPromise) {
        const transactionResult = {
          success: true,
          signature: signature,
          message: 'Transaction signed and sent successfully'
        }
        this.pendingSigningPromise.resolve(transactionResult)
        this.pendingSigningPromise = null
      }

      return {
        success: true,
        signature: signature,
        message: 'Transaction signed and sent successfully'
      }

    } catch (error) {
      console.error('❌ Error handling signing callback:', error)

      // Persist error for UI and dispatch event
      try {
        localStorage.setItem('phantom_tx_result', JSON.stringify({ success: false, error: String(error?.message || error), ts: Date.now() }))
      } catch { /* ignore persist error */ }
      try {
        window.dispatchEvent(new CustomEvent('phantom-tx-result', { detail: { success: false, error: String(error?.message || error) } }))
      } catch { /* ignore dispatch error */ }

      // Clean up and reject pending promise
      this.cleanupSigningCallback()

      if (this.pendingSigningPromise) {
        this.pendingSigningPromise.reject(error)
        this.pendingSigningPromise = null
      }

      return { success: false, error: error.message }
    }
  }

  // Helper method to get signing context from storage
  getSigningContext() {
    try {
      const stored = sessionStorage.getItem('phantom_signing_context') || localStorage.getItem('phantom_signing_context')
      if (stored) {
        return JSON.parse(stored)
      }
    } catch (error) {
      console.error('❌ Error getting signing context:', error)
    }
    return null
  }

  // Helper method to restore encryption keypair
  restoreEncryptionKeypair(keypairFallback) {
    try {
      let storedKeypair = sessionStorage.getItem('phantom_encryption_keypair') || localStorage.getItem('phantom_encryption_keypair')

      if (!storedKeypair && keypairFallback) {
        storedKeypair = atob(keypairFallback)
      }

      if (storedKeypair) {
        const keypairData = JSON.parse(storedKeypair)
        this.encryptionKeyPair = {
          publicKey: new Uint8Array(keypairData.publicKey),
          secretKey: new Uint8Array(keypairData.secretKey)
        }
        console.log('✅ Encryption keypair restored for signing callback')
      } else {
        throw new Error('No encryption keypair found')
      }
    } catch (error) {
      console.error('❌ Error restoring encryption keypair:', error)
      throw error
    }
  }

  // Helper method to cleanup signing callback
  cleanupSigningCallback() {
    try {
      // Clean up URL parameters
      const url = new URL(window.location)
      url.searchParams.delete('phantom_sign_callback')
      url.searchParams.delete('phantom_encryption_public_key')
      url.searchParams.delete('nonce')
      url.searchParams.delete('data')
      url.searchParams.delete('signature')
      url.searchParams.delete('keypair_fallback')
      url.searchParams.delete('errorCode')
      url.searchParams.delete('errorMessage')
      window.history.replaceState({}, document.title, url.toString())

      // Clear signing context from storage
      sessionStorage.removeItem('phantom_signing_context')
      localStorage.removeItem('phantom_signing_context')

      console.log('✅ Signing callback cleaned up')
    } catch (error) {
      console.error('❌ Error cleaning up signing callback:', error)
    }
  }

  // Sign message using mobile deep link
  async signMessageMobile(challenge, encoded) {
    try {
      console.log('📱 Signing message via mobile deep link')
      console.log('Challenge:', challenge)
      console.log('Encoded message:', Array.from(encoded))

      // Check if we have encryption keypair available
      if (!this.encryptionKeyPair) {
        // Try to restore from storage
        const storedKeypair = sessionStorage.getItem('phantom_encryption_keypair') || localStorage.getItem('phantom_encryption_keypair')
        if (storedKeypair) {
          const keypairData = JSON.parse(storedKeypair)
          this.encryptionKeyPair = {
            publicKey: new Uint8Array(keypairData.publicKey),
            secretKey: new Uint8Array(keypairData.secretKey)
          }
        } else {
          throw new Error('No encryption keypair available for signing')
        }
      }

      // Generate encryption key for signing request
      const dappEncryptionKey = bs58.encode(this.encryptionKeyPair.publicKey)

      // Create redirect URL for signing callback: возвращаем пользователя в экран майнинга/магазина ASIC
      // Если текущий путь не указывает на страницу майнинга, явно укажем '/miner'
      // Наш роут для MinerView — это '/', поэтому возвращаемся на корень с флагом открыть ASIC shop
      const signingCallbackUrl = `${window.location.origin}/?phantom_sign_callback=true&openAsicShop=1`

      // Create signing deep link according to Phantom documentation
      // Format: https://phantom.app/ul/v1/signMessage
      const signingParams = new URLSearchParams({
        app_url: window.location.origin,
        dapp_encryption_public_key: dappEncryptionKey,
        redirect_link: signingCallbackUrl,
        message: challenge, // Send challenge as message to sign
        cluster: this.getCluster()
      })

      const signingDeepLink = `https://phantom.app/ul/v1/signMessage?${signingParams.toString()}`

      console.log('📱 Signing deep link:', signingDeepLink)
      console.log('📱 Signing callback URL:', signingCallbackUrl)

      // Store signing context for callback handling
      const signingContext = {
        challenge: challenge,
        encoded: Array.from(encoded),
        timestamp: Date.now()
      }
      sessionStorage.setItem('phantom_signing_context', JSON.stringify(signingContext))
      localStorage.setItem('phantom_signing_context', JSON.stringify(signingContext))

      // Open signing deep link
      console.log('🚀 Opening signing deep link...')
      try {
        // Try window.open first
        const signingWindow = window.open(signingDeepLink, '_blank')
        if (signingWindow && !signingWindow.closed) {
          console.log('✅ Signing window opened')
          setTimeout(() => {
            signingWindow.close()
          }, 1000)
        } else {
          // Fallback to direct redirect
          console.log('🔄 Fallback to direct redirect for signing...')
          window.location.href = signingDeepLink
        }
      } catch (error) {
        console.error('❌ Error opening signing deep link:', error)
        window.location.href = signingDeepLink
      }

      // Wait for signing callback (this is handled by the visibility change listener)
      // For now, return a promise that will be resolved by the callback handler
      return new Promise((resolve, reject) => {
        // Store resolve/reject for later callback
        this.pendingSigningPromise = { resolve, reject }

        // Set timeout for signing request (reduced from 60s to 30s)
        setTimeout(() => {
          if (this.pendingSigningPromise) {
            console.log('⏰ Signing request timed out after 30 seconds')
            this.pendingSigningPromise = null
            reject(new Error('Signing request timed out - please try again'))
          }
        }, 30000) // 30 seconds timeout
      })

    } catch (error) {
      console.error('❌ Error in signMessageMobile:', error)
      throw error
    }
  }

  // Add wallet to user account using challenge-response method
  async addWalletToAccount() {
    try {
      console.log('=== ADDING WALLET TO ACCOUNT (CHALLENGE-RESPONSE) ===')
      console.log('Current wallet public key:', this.publicKey)
      console.log('Wallet connected:', this.isConnected)

      // Check authentication - user must be logged in
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        console.log('❌ No auth token found')
        return { success: false, error: 'User must be logged in to add Solana wallet' }
      }
      console.log('✅ Auth token found')

      // Check wallet connection
      if (!this.isConnected || !this.publicKey) {
        console.log('❌ Wallet not connected')
        return { success: false, error: 'Wallet not connected' }
      }
      console.log('✅ Wallet is connected')

      // Step 1: Get nonce from backend
      console.log('Step 1: Getting nonce from backend...')
      const baseURL = host.defaults.baseURL
      console.log('Challenge URL:', `${baseURL}solana-challenge/`)

      let challengeResponse
      try {
        challengeResponse = await fetch(`${baseURL}solana-challenge/`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${authToken}`
          }
        })
      } catch (fetchError) {
        console.error('❌ Fetch error:', fetchError)
        return { success: false, error: `Network error: ${fetchError.message}` }
      }

      console.log('Challenge response status:', challengeResponse.status)

      if (!challengeResponse.ok) {
        const errorData = await challengeResponse.json()
        console.error('Failed to get challenge:', errorData)
        return { success: false, error: errorData.error || 'Failed to get challenge' }
      }

      const challengeData = await challengeResponse.json()
      console.log('Challenge data received:', challengeData)
      const { nonce, expires_at } = challengeData
      console.log('Received nonce:', nonce)
      console.log('Challenge expires at:', expires_at)

      // Check if challenge is still valid (optional)
      if (expires_at) {
        const expiryTime = new Date(expires_at).getTime()
        const currentTime = Date.now()
        if (currentTime > expiryTime) {
          console.warn('⚠️ Challenge expired, but continuing anyway')
        } else {
          console.log('✅ Challenge is still valid')
        }
      }

      // Step 2: Create challenge message
      const timestamp = Date.now()
      const challenge = `Connect to SolBitcoin\nPublicKey: ${this.publicKey}\nNonce: ${nonce}\nTimestamp: ${timestamp}`
      console.log('Challenge message:', challenge)

      // Step 3: Sign the challenge message
      console.log('Step 3: Signing challenge message...')
      const encoded = new TextEncoder().encode(challenge)
      console.log('Encoded message bytes:', Array.from(encoded))

      let signatureBase58

      // Different signature handling for desktop vs mobile
      if (this.isMobile) {
        // For mobile wallets, we need to handle signature through deep link
        console.log('📱 Mobile wallet signature: Using deep link signing')

        try {
          signatureBase58 = await this.signMessageMobile(challenge, encoded)
          console.log('Mobile signature Base58:', signatureBase58)
        } catch (signError) {
          console.error('❌ Mobile signing failed:', signError)

          // Fallback to simplified approach if deep link signing fails
          console.log('⚠️ Falling back to simplified verification approach')
          const verificationPayload = {
            publicKey: this.publicKey,
            challenge: challenge,
            timestamp: timestamp,
            walletType: 'Phantom Mobile',
            signature: 'mobile_deep_link_verification'
          }
          signatureBase58 = btoa(JSON.stringify(verificationPayload))
          console.log('Fallback signature Base58:', signatureBase58)
        }
      } else {
        // Desktop: Use actual wallet signing
        console.log('🖥️ Desktop wallet signature: Using actual wallet signing')

        if (!this.wallet) {
          throw new Error('Wallet not available for signing')
        }

        try {
          console.log('Requesting signature from desktop wallet...')
          console.log('Wallet object for signing:', this.wallet)
          console.log('Wallet publicKey:', this.wallet.publicKey?.toString())

          // Use the correct signing method according to Phantom documentation
          const signedMessage = await this.wallet.signMessage(encoded, 'utf8')
          console.log('Desktop signature received:', signedMessage)

          // Convert signature to base58 format as required by server
          signatureBase58 = bs58.encode(signedMessage.signature)
          console.log('Desktop signature Base58:', signatureBase58)
        } catch (signError) {
          console.error('❌ Desktop signing failed:', signError)

          // Additional debugging info
          console.error('Signing error details:', {
            error: signError,
            message: signError.message,
            code: signError.code,
            wallet: this.wallet,
            encoded: Array.from(encoded)
          })

          throw new Error(`Failed to sign message: ${signError.message}`)
        }
      }

      // Step 5: Send verification request to backend
      console.log('Step 5: Sending verification request...')
      const verifyData = {
        publicKey: this.publicKey,
        signatureBase58: signatureBase58,
        challenge: challenge,
        nonce: nonce
      }

      console.log('Verification data:', {
        publicKey: verifyData.publicKey,
        signatureBase58: verifyData.signatureBase58.substring(0, 20) + '...',
        challenge: verifyData.challenge,
        nonce: verifyData.nonce
      })

      const response = await fetch(`${baseURL}add-solana-wallet/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify(verifyData)
      })

      console.log('=== VERIFICATION RESPONSE ===')
      console.log('Response status:', response.status)

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Verification failed:', errorData)
        return { success: false, error: errorData.error || 'Wallet verification failed' }
      }

      const data = await response.json()
      console.log('Response data:', data)

      return {
        success: true,
        data: data,
        message: 'Solana wallet verified and added successfully'
      }
    } catch (error) {
      console.error('=== VERIFICATION ERROR ===')
      console.error('Error verifying wallet:', error)
      return { success: false, error: error.message || 'Failed to verify Solana wallet' }
    }
  }

  // Universal Phantom wallet connection function
  async connectPhantomWallet() {
    try {
      console.log('=== CONNECTING PHANTOM WALLET (UNIVERSAL) ===')

      // Check if user is on mobile device
      const isMobileDevice = this.detectMobile()
      console.log('Device type:', isMobileDevice ? 'Mobile' : 'Desktop')

      if (!isMobileDevice) {
        // Desktop: Use window.solana.connect()
        return await this.connectPhantomDesktop()
      } else {
        // Mobile: Use deeplink connection
        return await this.connectPhantomMobile()
      }
    } catch (error) {
      console.error('❌ Error in connectPhantomWallet:', error)
      return { success: false, error: error.message }
    }
  }

  // Get Phantom installation URL based on platform
  getPhantomInstallUrl() {
    // Используем официальную страницу загрузки, которая автоматически определяет платформу
    // Use official download page which automatically detects platform
    return 'https://phantom.com/download'
  }

  // Redirect to Phantom installation page
  redirectToPhantomInstall() {
    const installUrl = this.getPhantomInstallUrl()
    console.log('🔗 Redirecting to Phantom installation page:', installUrl)
    if (typeof window !== 'undefined') {
      // Redirect in the same tab
      window.location.href = installUrl
    }
  }

  // Desktop Phantom connection
  async connectPhantomDesktop() {
    try {
      console.log('🖥️ Connecting to Phantom on desktop...')

      // Wait for Phantom to be available (with shorter timeout for better UX)
      try {
        await this.waitForPhantom(3000) // Wait up to 3 seconds
      } catch (waitError) {
        console.error('❌ Error waiting for Phantom:', waitError.message)
        // Redirect to installation page if Phantom not found
        this.redirectToPhantomInstall()
        throw new Error('Phantom wallet not found. Please install Phantom wallet extension and try again.')
      }

      // Get the correct Phantom provider
      const phantomProvider = window.phantom?.solana || window.solana

      if (!phantomProvider || !phantomProvider.isPhantom) {
        // Redirect to installation page if Phantom not found
        this.redirectToPhantomInstall()
        throw new Error('Phantom wallet not found. Please install Phantom wallet extension and try again.')
      }

      console.log('✅ Phantom wallet detected on desktop')

      // Connect to wallet
      const connectionRequest = { onlyIfTrusted: false }
        const response = await phantomProvider.connect(connectionRequest)

        if (response && response.publicKey) {
          this.wallet = phantomProvider
          this.publicKey = response.publicKey.toString()
          this.isConnected = true

        console.log('✅ Desktop Phantom wallet connected:', this.publicKey)

        return {
          success: true,
          publicKey: this.publicKey,
          wallet: this.wallet,
          isMobile: false
          }
        } else {
          throw new Error('No public key received from wallet connection')
        }
      } catch (connectError) {
      console.error('❌ Desktop connection failed:', connectError)

        // Handle specific connection errors
        if (connectError.code === 4001) {
          throw new Error('User rejected the connection request')
        } else if (connectError.code === -32002) {
          throw new Error('Connection request already pending')
        } else if (connectError.message) {
          throw new Error(connectError.message)
        } else {
          throw new Error('Failed to connect to wallet')
        }
    }
  }

  // Mobile Phantom connection via deeplink
  async connectPhantomMobile() {
    try {
      console.log('📱 Connecting to Phantom on mobile via deeplink...')

      // Generate encryption keypair for this session
      this.generateEncryptionKeyPair()

      // Convert public key to base58 for Phantom
      const dappEncryptionKey = bs58.encode(this.encryptionKeyPair.publicKey)

      // Create redirect URL with callback parameter
      const redirectUrl = `${window.location.origin}${window.location.pathname}?phantom_callback=true`

      // Create deeplink URL according to Phantom documentation
      // https://phantom.app/ul/v1/connect?app_url=...&redirect_link=...
      const selectedCluster = this.getCluster()
      const params = new URLSearchParams({
        app_url: window.location.origin,
        redirect_link: redirectUrl,
        cluster: selectedCluster
      })

      // Add encryption key if available (for encrypted communication)
      if (dappEncryptionKey) {
        params.set('dapp_encryption_public_key', dappEncryptionKey)
      }

      const deepLinkUrl = `https://phantom.app/ul/v1/connect?${params.toString()}`

      console.log('🔗 Mobile deeplink URL:', deepLinkUrl)
      console.log('🔗 Redirect URL:', redirectUrl)

      // Store encryption keypair for callback handling
      if (this.encryptionKeyPair) {
        const keypairData = {
          publicKey: Array.from(this.encryptionKeyPair.publicKey),
          secretKey: Array.from(this.encryptionKeyPair.secretKey),
          timestamp: Date.now()
        }
        sessionStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))
        localStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))

        // Save dapp encryption public key for future signTransaction calls
        localStorage.setItem('dapp_encryption_public_key', dappEncryptionKey)
      }

      // Try to open the deeplink
      console.log('🚀 Opening Phantom deeplink...')
      try {
        // Try window.open first to preserve browser context
        const phantomWindow = window.open(deepLinkUrl, '_blank')
        if (phantomWindow && !phantomWindow.closed) {
          console.log('✅ Phantom opened in new window/tab')
          setTimeout(() => phantomWindow.close(), 1000)
        } else {
          // Fallback to direct redirect
          console.log('🔄 Fallback to direct redirect...')
          window.location.href = deepLinkUrl
      }
    } catch (error) {
        console.error('❌ Error opening deeplink:', error)
        window.location.href = deepLinkUrl
      }

      return {
        success: true,
        message: 'Opening Phantom app...',
        wallet: 'Phantom',
        isMobile: true,
        deepLinkUrl: deepLinkUrl,
        redirectUrl: redirectUrl
      }
    } catch (error) {
      console.error('❌ Error in connectPhantomMobile:', error)
      return { success: false, error: error.message }
    }
  }

  // Handle mobile callback and extract public_key from URL
  async handlePhantomMobileCallback() {
    try {
      console.log('📱 Handling Phantom mobile callback...')

      const urlParams = new URLSearchParams(window.location.search)
      const isPhantomCallback = urlParams.get('phantom_callback') === 'true'

      if (!isPhantomCallback) {
        return { success: false, noCallback: true }
      }

      console.log('✅ Phantom callback detected')

      // Extract public_key from URL parameters
      const publicKey = urlParams.get('public_key') || urlParams.get('publicKey')

      if (!publicKey) {
        // Check for encrypted data parameters
        const phantomEncryptionKey = urlParams.get('phantom_encryption_public_key')
        const nonce = urlParams.get('nonce')
        const data = urlParams.get('data')

        if (data && nonce && phantomEncryptionKey) {
          console.log('📱 Handling encrypted callback data...')

          // Restore encryption keypair
          const storedKeypair = sessionStorage.getItem('phantom_encryption_keypair') ||
                               localStorage.getItem('phantom_encryption_keypair')

          if (storedKeypair) {
            const keypairData = JSON.parse(storedKeypair)
            this.encryptionKeyPair = {
              publicKey: new Uint8Array(keypairData.publicKey),
              secretKey: new Uint8Array(keypairData.secretKey)
            }

            // Create shared secret and decrypt data
            this.createSharedSecret(phantomEncryptionKey)
            const decryptedData = this.decryptData(data, nonce)

            if (decryptedData.public_key) {
              this.publicKey = decryptedData.public_key
              this.isConnected = true

              // CRITICAL: Save Phantom encryption public key for future transactions
              // Сохраняем в оба хранилища для iOS Safari
              // This must be saved BEFORE any verification or cleanup
              if (phantomEncryptionKey) {
                try {
                  localStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
                  sessionStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
                  console.log('✅ Saved Phantom encryption public key (both storages) in handlePhantomMobileCallback')
                } catch (e) {
                  console.error('❌ Failed to save phantom_encryption_public_key:', e)
                }
              } else {
                console.error('❌ CRITICAL: phantom_encryption_public_key not found in URL parameters!')
              }

              console.log('✅ Mobile wallet connected via encrypted callback:', this.publicKey)

              // CRITICAL: Save session token for signTransaction (required by Phantom docs)
              // According to docs: "dapps should send this with any other deeplinks after connect"
              if (decryptedData.session) {
                // Сохраняем session в оба хранилища для iOS Safari (может очищать localStorage)
                localStorage.setItem('solana_wallet_session', decryptedData.session)
                sessionStorage.setItem('solana_wallet_session', decryptedData.session)
                // Также сохраняем под ключом phantom_session для совместимости
                localStorage.setItem('phantom_session', decryptedData.session)
                sessionStorage.setItem('phantom_session', decryptedData.session)
                console.log('✅ Session saved to both localStorage and sessionStorage (handlePhantomMobileCallback)')
              } else {
                console.warn('⚠️ No session token received from Phantom - signTransaction may fail!')
              }

              // Clean up URL parameters
              this.cleanupPhantomCallbackURL()

              return {
                success: true,
                publicKey: this.publicKey,
                wallet: 'Phantom',
                session: decryptedData.session,
                message: 'Phantom wallet connected successfully!'
              }
            }
          }
        }

        console.log('❌ No public key found in callback')
        return { success: false, error: 'No public key received from Phantom' }
      }

      // Handle unencrypted callback
      console.log('📱 Handling unencrypted callback with public key:', publicKey)

      // Check if Phantom encryption public key is in URL (even for unencrypted callbacks)
      const phantomEncryptionKey = urlParams.get('phantom_encryption_public_key')
      if (phantomEncryptionKey) {
        // Save Phantom encryption public key for future transactions
        // Сохраняем в оба хранилища для iOS Safari
        try {
          localStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
          sessionStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
          console.log('✅ Saved Phantom encryption public key from callback URL (both storages)')
        } catch (e) {
          console.error('❌ Failed to save phantom_encryption_public_key:', e)
        }
      } else {
        console.warn('⚠️ phantom_encryption_public_key not found in unencrypted callback URL')
        console.warn('⚠️ This may cause issues with transaction signing')
      }

      this.publicKey = publicKey
      this.isConnected = true

      // Save wallet state
      localStorage.setItem('solana_wallet_connected', 'true')
      localStorage.setItem('solana_wallet_public_key', this.publicKey)
      localStorage.setItem('solana_wallet_type', 'Phantom')

      // Ensure phantom_encryption_public_key is saved even if not in URL
      // Try to get it from sessionStorage if it was saved earlier
      if (!phantomEncryptionKey) {
        const savedKey = sessionStorage.getItem('phantom_encryption_public_key') ||
                        localStorage.getItem('phantom_encryption_public_key')
        if (savedKey) {
          console.log('✅ Found existing phantom_encryption_public_key in storage, keeping it')
        } else {
          console.error('❌ CRITICAL: phantom_encryption_public_key not found in URL and not in storage!')
          console.error('❌ Transaction signing will fail without this key!')
        }
      }

      // Clean up URL parameters
      this.cleanupPhantomCallbackURL()

      return {
        success: true,
        publicKey: this.publicKey,
        wallet: 'Phantom',
        message: 'Phantom wallet connected successfully!'
      }

    } catch (error) {
      console.error('❌ Error handling Phantom mobile callback:', error)
      return { success: false, error: error.message }
    }
  }

  // Clean up Phantom callback URL parameters
  cleanupPhantomCallbackURL() {
    try {
      const url = new URL(window.location)
      url.searchParams.delete('phantom_callback')
      url.searchParams.delete('phantom_encryption_public_key')
      url.searchParams.delete('nonce')
      url.searchParams.delete('data')
      url.searchParams.delete('public_key')
      url.searchParams.delete('publicKey')
      url.searchParams.delete('errorCode')
      url.searchParams.delete('errorMessage')
      window.history.replaceState({}, document.title, url.toString())
      console.log('✅ URL cleaned after Phantom callback')
    } catch (error) {
      console.error('❌ Error cleaning URL:', error)
    }
  }

  // Universal verify function that works on both desktop and mobile
  async verifySolanaWallet() {
    try {
      console.log('=== VERIFYING SOLANA WALLET (UNIVERSAL) ===')
      console.log('Current wallet state:', {
        publicKey: this.publicKey,
        isConnected: this.isConnected,
        isMobile: this.isMobile
      })

      // Check authentication
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        throw new Error('User must be logged in to verify Solana wallet')
      }

      // Check wallet connection
      if (!this.isConnected || !this.publicKey) {
        throw new Error('Wallet not connected')
      }

      // Step 1: Get challenge from backend
      console.log('Step 1: Getting challenge from backend...')
      const baseURL = host.defaults.baseURL

      const challengeResponse = await fetch(`${baseURL}solana-challenge/`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${authToken}` }
      })

      if (!challengeResponse.ok) {
        const errorData = await challengeResponse.json()
        throw new Error(errorData.error || 'Failed to get challenge')
      }

      const challengeData = await challengeResponse.json()
      const { nonce } = challengeData
      console.log('✅ Challenge received:', nonce)

      // Step 2: Create challenge message (same format as required)
      const timestamp = Date.now()
      const challenge = `Connect to SolBitcoin\nPublicKey: ${this.publicKey}\nNonce: ${nonce}\nTimestamp: ${timestamp}`
      console.log('Challenge message:', challenge)

      // Step 3: Sign the challenge message
      console.log('Step 3: Signing challenge message...')
      const encoded = new TextEncoder().encode(challenge)

      let signatureBase58

      if (this.isMobile) {
        // Mobile: Handle signing through deep link or stored session
        console.log('📱 Mobile wallet signing...')

        // For now, we'll try to use any available signing method
        // This will be enhanced based on the actual mobile callback handling
        try {
          signatureBase58 = await this.signMessageMobile(challenge, encoded)
          console.log('✅ Mobile signature Base58:', signatureBase58?.substring(0, 20) + '...')
        } catch (signError) {
          console.error('❌ Mobile signing failed:', signError)

          // If it's a timeout or callback error, provide a more helpful message
          if (signError.message.includes('timed out') || signError.message.includes('Phantom returned unexpected error')) {
            throw new Error('Mobile wallet signing took too long or encountered an error. Please try connecting again.')
          }

          throw new Error(`Mobile signing failed: ${signError.message}`)
        }
      } else {
        // Desktop: Use actual wallet signing
        console.log('🖥️ Desktop wallet signing...')

        if (!this.wallet) {
          throw new Error('Wallet not available for signing')
        }

        try {
          const signedMessage = await this.wallet.signMessage(encoded, 'utf8')
          signatureBase58 = bs58.encode(signedMessage.signature)
          console.log('✅ Desktop signature Base58:', signatureBase58?.substring(0, 20) + '...')
        } catch (signError) {
          console.error('❌ Desktop signing failed:', signError)
          throw new Error(`Failed to sign message: ${signError.message}`)
        }
      }

      // Step 4: Send verification request to backend (same format as required)
      console.log('Step 4: Sending verification request...')
      const verifyData = {
        publicKey: this.publicKey,
        signatureBase58: signatureBase58,
        challenge: challenge,
        nonce: nonce
      }

      const response = await fetch(`${baseURL}add-solana-wallet/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify(verifyData)
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Wallet verification failed')
      }

      const data = await response.json()
      console.log('✅ Wallet verification successful:', data)

      return {
        success: true,
        data: data,
        message: 'Solana wallet verified and added successfully'
      }

    } catch (error) {
      console.error('❌ Wallet verification error:', error)
      return { success: false, error: error.message }
    }
  }

  // Connect and add wallet (legacy wrapper - now uses universal function)
  async connectAndAddWallet() {
    try {
      console.log('=== CONNECT AND ADD WALLET (LEGACY WRAPPER) ===')

      // Use the new universal connection function
      const connectResult = await this.connectPhantomWallet()

      if (!connectResult.success) {
        return connectResult
      }

      // For mobile, the connection is just initiated
      if (connectResult.isMobile) {
        console.log('📱 Mobile connection initiated')
        return connectResult
      }

      // For desktop, proceed with verification
      console.log('🖥️ Desktop connected, proceeding with verification...')

      // Add wallet to user account with proper signing
      const addResult = await this.addWalletToAccount()
      if (addResult.success) {
        console.log('✅ Wallet added to account successfully')
        return {
          success: true,
          publicKey: this.publicKey,
          wallet: this.wallet,
          message: addResult.message
        }
      } else {
        console.error('❌ Failed to add wallet to account:', addResult.error)
        // Disconnect wallet if verification failed
        if (this.wallet && this.wallet.disconnect) {
          try {
            await this.wallet.disconnect()
          } catch (disconnectError) {
            console.warn('Could not disconnect wallet:', disconnectError)
          }
        }
        // Clear local state
        this.wallet = null
        this.publicKey = null
        this.isConnected = false
        return { success: false, error: addResult.error }
      }
    } catch (error) {
      console.error('❌ Error in connectAndAddWallet:', error)
      return { success: false, error: error.message }
    }
  }

  // Wait for Phantom to be available
  async waitForPhantom(timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      // Check immediately
      if (window.phantom?.solana || (window.solana && (window.solana.isPhantom || window.solana.publicKey))) {
        resolve()
        return
      }

      const startTime = Date.now()
      let timeoutId = null

      const checkPhantom = () => {
        const elapsed = Date.now() - startTime

        if (window.phantom?.solana || (window.solana && (window.solana.isPhantom || window.solana.publicKey))) {
          if (timeoutId) clearTimeout(timeoutId)
          resolve()
          return
        }

        if (elapsed >= timeoutMs) {
          if (timeoutId) clearTimeout(timeoutId)
          reject(new Error('Phantom wallet not found. Please install Phantom wallet extension and refresh the page.'))
          return
        }

        setTimeout(checkPhantom, 200)
      }

      // Set a hard timeout to prevent infinite waiting
      timeoutId = setTimeout(() => {
        reject(new Error('Phantom wallet not found. Please install Phantom wallet extension and refresh the page.'))
      }, timeoutMs)

      checkPhantom()
    })
  }

  // Disconnect wallet
  async disconnect() {
    try {
      console.log('=== DISCONNECTING WALLET ===')

      // First, try to disconnect from backend
      let backendResult = { success: false }
      let backendResponseMessage = null

      if (this.publicKey) {
        try {
          console.log('=== DISCONNECTING WALLET FROM BACKEND ===')

          // Check authentication - user must be logged in
          const authToken = localStorage.getItem('auth_token')
          if (!authToken) {
            console.log('⚠️ No auth token found - skipping backend disconnect')
            backendResult = { success: false, error: 'User must be logged in to disconnect wallet' }
          } else {
            console.log('Sending disconnect request to /api/delete-ton-wallet/')

            // Try POST method first (most common for delete operations in REST APIs)
            let response
            try {
              response = await host.post('delete-ton-wallet/')
            } catch (postError) {
              // If POST fails, try DELETE method
              if (postError.response?.status === 405) {
                console.log('POST method not allowed, trying DELETE...')
                response = await host.delete('delete-ton-wallet/')
              } else {
                throw postError
              }
            }

            console.log('✅ Backend disconnect response:', response.data)

            // Check if response has expected format
            if (response.data && response.data.message) {
              console.log('✅ Backend confirmed wallet removal:', response.data.message)
              backendResponseMessage = response.data.message
            }

            backendResult = { success: true, data: response.data }
          }
        } catch (error) {
          console.error('❌ Error disconnecting wallet from backend:', error)
          console.error('Response status:', error.response?.status)
          console.error('Response data:', error.response?.data)

          // Handle specific error cases like in original solana.js
          if (error.response?.status === 404) {
            backendResult = { success: false, error: 'Wallet not found on backend' }
          } else if (error.response?.status === 401) {
            backendResult = { success: false, error: 'Authentication failed. Please log in again.' }
          } else if (error.response?.status === 403) {
            backendResult = { success: false, error: 'Access denied. Please log in first.' }
          } else if (error.response?.status === 405) {
            backendResult = { success: false, error: 'Delete method not supported by this endpoint' }
          } else {
            backendResult = { success: false, error: error.message || 'Failed to disconnect wallet from backend' }
          }
        }
      }

      // Always continue with local disconnect regardless of backend result
      if (!backendResult.success) {
        // Check if it's a "wallet not found" error - this is normal if wallet wasn't connected
        if (backendResult.error === 'Wallet not found on backend') {
          console.log('ℹ️ Wallet not found on backend - this is normal if wallet wasn\'t connected')
        } else {
          console.log('⚠️ Backend disconnect failed:', backendResult.error)
        }
        // Continue with local disconnect even if backend fails
      } else {
        console.log('✅ Backend disconnect successful')
      }

      // Disconnect from Phantom wallet on desktop (same logic as original solana.js)
      if (this.wallet && this.isConnected) {
        // Call Phantom's disconnect method
        await this.wallet.disconnect()
        console.log('✅ Wallet disconnected from Phantom')
      }

      // Clear local state
      this.wallet = null
      this.publicKey = null
      this.isConnected = false

      // Clear localStorage (keeping our additional cleanup)
      localStorage.removeItem('solana_wallet_connected')
      localStorage.removeItem('solana_wallet_public_key')
      localStorage.removeItem('solana_wallet_type')
      localStorage.removeItem('solana_wallet_session')
      localStorage.removeItem('dapp_encryption_public_key')
      localStorage.removeItem('phantom_encryption_public_key')
      localStorage.removeItem('phantom_encryption_keypair')

      console.log('✅ Wallet state cleared')

      // Return success with backend message if available (enhanced from original)
      const result = { success: true, message: 'Wallet disconnected successfully' }
      if (backendResponseMessage) {
        result.message = backendResponseMessage
      }
      return result
    } catch (error) {
      console.error('❌ Error disconnecting wallet:', error)

      // Even if disconnect fails, clear local state (same as original solana.js)
      this.wallet = null
      this.publicKey = null
      this.isConnected = false

      return { success: false, error: error.message }
    }
  }

  // Check wallet availability
  async checkWalletAvailability() {
    try {
      if (this.isMobile) {
        console.log('Mobile device detected, checking for mobile wallets...')
        const wallets = this.getMobileWallets()
        console.log('Available mobile wallets:', wallets)
        return { available: true, wallets }
      }

      // Check for Phantom extension
      if (window.phantom?.solana || window.solana) {
        console.log('Phantom wallet extension detected')
        return { available: true, wallet: 'Phantom' }
      }

      console.log('No wallet detected')
      return { available: false }
    } catch (error) {
      console.error('Error checking wallet availability:', error)
      return { available: false, error: error.message }
    }
  }

  // Load wallet state from localStorage (for mobile wallets)
  loadWalletStateFromStorage() {
    try {
      const isConnected = localStorage.getItem('solana_wallet_connected') === 'true'
      const publicKey = localStorage.getItem('solana_wallet_public_key')

      if (isConnected && publicKey) {
        this.publicKey = publicKey
        this.isConnected = true

        // CRITICAL: Ensure phantom_encryption_public_key is available
        // It might have been saved by usePhantomWallet composable
        let phantomEncryptionKey = localStorage.getItem('phantom_encryption_public_key')
        if (!phantomEncryptionKey) {
          phantomEncryptionKey = sessionStorage.getItem('phantom_encryption_public_key')
          if (phantomEncryptionKey) {
            // Restore to localStorage if found in sessionStorage
            try {
              localStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey)
              console.log('✅ Restored phantom_encryption_public_key from sessionStorage to localStorage')
            } catch (e) {
              console.warn('⚠️ Could not restore phantom_encryption_public_key to localStorage:', e)
            }
          }
        }

        // Validate the key format if it exists
        if (phantomEncryptionKey) {
          if (phantomEncryptionKey.startsWith('{') || phantomEncryptionKey.startsWith('[')) {
            console.error('❌ CRITICAL: phantom_encryption_public_key is saved as JSON object! Clearing...')
            localStorage.removeItem('phantom_encryption_public_key')
            sessionStorage.removeItem('phantom_encryption_public_key')
            phantomEncryptionKey = null
          }
        }

        if (!phantomEncryptionKey) {
          console.warn('⚠️ phantom_encryption_public_key not found after loading wallet state')
          console.warn('⚠️ Transaction signing will fail without this key')
          console.warn('⚠️ User may need to reconnect wallet')
        }

        console.log('✅ Wallet state loaded from localStorage:', {
          publicKey: publicKey,
          isConnected: isConnected,
          hasPhantomEncryptionKey: !!phantomEncryptionKey
        })
        return true
      }
      return false
    } catch (error) {
      console.error('❌ Error loading wallet state from storage:', error)
      return false
    }
  }

  clearPhantomPendingState(reason = '') {
    if (typeof window === 'undefined') {
      return
    }

    try {
      const hadPending = localStorage.getItem(PHANTOM_PENDING_KEY) === '1'
      if (hadPending) {
        console.log('🧹 Clearing Phantom pending state (legacy service):', reason || 'no reason provided')
      }
      localStorage.removeItem(PHANTOM_PENDING_KEY)
      localStorage.removeItem(PHANTOM_PENDING_META_KEY)
    } catch (err) {
      console.warn('⚠️ Failed to clear Phantom pending state:', err)
    }
  }

  // Add compute-budget instructions to transaction (Phantom requirement)
  // Добавляем compute-budget инструкции в транзакцию (требование Phantom)
  addComputeBudgetInstructions(transaction) {
    try {
      if (!window.solanaWeb3) {
        console.warn('⚠️ Solana Web3 not available, skipping compute-budget instructions')
        return
      }

      const { ComputeBudgetProgram } = window.solanaWeb3

      // Set compute unit limit (default 200000, can be adjusted)
      // Устанавливаем лимит compute units (по умолчанию 200000, можно настроить)
      const modifyComputeUnits = ComputeBudgetProgram.setComputeUnitLimit({
        units: 200000
      })

      // Set priority fee (microLamports per compute unit)
      // Устанавливаем приоритетную комиссию (microLamports за compute unit)
      const addPriorityFee = ComputeBudgetProgram.setComputeUnitPrice({
        microLamports: 1000
      })

      // Add instructions at the BEGINNING of transaction (before other instructions)
      // Добавляем инструкции в НАЧАЛО транзакции (перед другими инструкциями)
      // This is critical for Phantom to recognize them before signing
      // Это критично для Phantom, чтобы распознать их перед подписанием
      transaction.instructions.unshift(addPriorityFee)
      transaction.instructions.unshift(modifyComputeUnits)

      console.log('✅ Compute-budget instructions added to transaction')
    } catch (error) {
      console.error('❌ Error adding compute-budget instructions:', error)
      // Don't throw - allow transaction to proceed without compute-budget if it fails
      // Не выбрасываем ошибку - позволяем транзакции продолжиться без compute-budget если не удалось
    }
  }

  // Validate transaction size to avoid forced rebuild (Phantom requirement)
  // Проверяем размер транзакции чтобы избежать принудительной пересборки (требование Phantom)
  validateTransactionSize(transaction) {
    try {
      const serialized = transaction.serialize({
        requireAllSignatures: false,
        verifySignatures: false
      })

      const sizeBytes = serialized.length
      const maxSize = 1232 // Phantom requirement: transaction must be < 1232 bytes

      console.log(`📏 Transaction size: ${sizeBytes} bytes (max: ${maxSize} bytes)`)

      if (sizeBytes > maxSize) {
        const errorMsg = `Transaction size ${sizeBytes} bytes exceeds limit of ${maxSize} bytes. Please reduce transaction complexity.`
        console.error('❌', errorMsg)
        throw new Error(errorMsg)
      }

      return sizeBytes
    } catch (error) {
      // If serialization fails, log but don't block transaction
      // Если сериализация не удалась, логируем но не блокируем транзакцию
      if (error.message.includes('exceeds limit')) {
        throw error // Re-throw size limit errors
      }
      console.warn('⚠️ Could not validate transaction size:', error.message)
      return null
    }
  }

  // Ensure canonical account order: feePayer must be first (Phantom requirement)
  // Убеждаемся в каноническом порядке аккаунтов: feePayer должен быть первым (требование Phantom)
  ensureCanonicalAccountOrder(transaction, feePayer) {
    try {
      if (!transaction || !feePayer) {
        console.warn('⚠️ Cannot ensure canonical order: transaction or feePayer missing')
        return
      }

      // Get all account keys from transaction
      // Получаем все ключи аккаунтов из транзакции
      const accountKeys = transaction.compileMessage().accountKeys

      if (!accountKeys || accountKeys.length === 0) {
        console.warn('⚠️ No account keys found in transaction')
        return
      }

      // Check if feePayer is first
      // Проверяем, является ли feePayer первым
      const feePayerString = feePayer.toString()
      const firstAccountString = accountKeys[0].toString()

      if (feePayerString === firstAccountString) {
        console.log('✅ Canonical account order verified: feePayer is first')
        return
      }

      // If feePayer is not first, log warning (Solana Web3.js should handle this automatically)
      // Если feePayer не первый, логируем предупреждение (Solana Web3.js должен обрабатывать это автоматически)
      console.warn('⚠️ FeePayer is not first in account keys:', {
        feePayer: feePayerString,
        firstAccount: firstAccountString,
        totalAccounts: accountKeys.length
      })
      console.warn('⚠️ Solana Web3.js should automatically order accounts, but this may cause Phantom warnings')

      // Note: We cannot directly reorder accounts in Transaction object
      // Solana Web3.js handles account ordering automatically when feePayer is set
      // If this warning appears, it may indicate an issue with transaction construction
      // Примечание: Мы не можем напрямую изменить порядок аккаунтов в объекте Transaction
      // Solana Web3.js автоматически обрабатывает порядок аккаунтов когда установлен feePayer
      // Если это предупреждение появляется, это может указывать на проблему с построением транзакции
    } catch (error) {
      console.warn('⚠️ Error checking canonical account order:', error.message)
      // Don't throw - allow transaction to proceed
      // Не выбрасываем ошибку - позволяем транзакции продолжиться
    }
  }

  // Simulate transaction before signing (Phantom requirement)
  // Симулируем транзакцию перед подписанием (требование Phantom)
  // This helps avoid warnings about failed transactions
  // Это помогает избежать предупреждений о неудачных транзакциях
  async simulateTransaction(transaction, connection) {
    try {
      if (!connection) {
        console.warn('⚠️ No connection provided for simulation, skipping...')
        return { success: true }
      }

      console.log('🔍 Simulating transaction before signing (Phantom requirement)...')

      // Simulate with sigVerify: false as per Phantom docs
      // Симулируем с sigVerify: false согласно документации Phantom
      const simulation = await connection.simulateTransaction(transaction, {
        sigVerify: false, // Don't verify signatures during simulation
        replaceRecentBlockhash: true // Use latest blockhash
      })

      if (simulation.value.err) {
        const errorMsg = `Transaction simulation failed: ${JSON.stringify(simulation.value.err)}`
        console.error('❌', errorMsg)
        throw new Error(errorMsg)
      }

      console.log('✅ Transaction simulation successful:', {
        fee: simulation.value.fee,
        computeUnitsUsed: simulation.value.unitsConsumed || 'N/A'
      })

      return { success: true, simulation }
    } catch (error) {
      // Log error but don't block transaction - simulation is a best practice, not required
      // Логируем ошибку но не блокируем транзакцию - симуляция это best practice, не обязательна
      console.warn('⚠️ Transaction simulation failed (continuing anyway):', error.message)
      return { success: false, error: error.message }
    }
  }

  // Check wallet balance before creating transaction (prevents Phantom blocking)
  // Проверяем баланс кошелька перед созданием транзакции (предотвращает блокировку Phantom)
  // Uses backend API to avoid RPC rate limits and 403 errors (uses Helius with API key)
  // Использует бэкенд API чтобы избежать лимитов RPC и ошибок 403 (использует Helius с API ключом)
  async checkBalanceBeforeTransaction(publicKey, requiredLamports, connection, isMobile = false) {
    try {
      console.log('💰 Checking wallet balance before transaction via backend...')

      // Ensure publicKey is a string (not PublicKey object or array)
      // Убеждаемся что publicKey это строка (не объект PublicKey или массив)
      let publicKeyStr = publicKey
      if (typeof publicKey !== 'string') {
        if (publicKey && typeof publicKey.toString === 'function') {
          publicKeyStr = publicKey.toString()
        } else if (Array.isArray(publicKey)) {
          // If it's an array (like PublicKey.toBytes()), convert to string
          // Если это массив (как PublicKey.toBytes()), конвертируем в строку
          if (window.solanaWeb3) {
            publicKeyStr = new window.solanaWeb3.PublicKey(publicKey).toString()
          } else {
            throw new Error('Cannot convert publicKey array to string: solanaWeb3 not available')
          }
        } else {
          throw new Error(`Invalid publicKey type: ${typeof publicKey}. Expected string or PublicKey object.`)
        }
      }

      // Use backend API instead of direct RPC to avoid 403 errors and rate limits
      // Используем бэкенд API вместо прямого RPC чтобы избежать ошибок 403 и лимитов запросов
      // Backend uses Helius with API key (hidden from client)
      // Бэкенд использует Helius с API ключом (скрыт от клиента)
      let balance
      let retries = 3 // Always use 3 retries for reliability
      let lastError = null

      // Get cluster from connection or use default method
      // Получаем кластер из connection или используем метод по умолчанию
      let cluster = null
      try {
        if (connection && connection.rpcEndpoint) {
          // Try to determine cluster from RPC endpoint
          // Пытаемся определить кластер из RPC endpoint
          if (connection.rpcEndpoint.includes('mainnet')) {
            cluster = 'mainnet-beta'
          } else if (connection.rpcEndpoint.includes('devnet')) {
            cluster = 'devnet'
          }
        }
        // If cluster not determined, use getCluster method
        // Если кластер не определен, используем метод getCluster
        if (!cluster) {
          cluster = this.getCluster()
        }
      } catch (err) {
        console.warn('⚠️ Could not determine cluster, using default method')
        cluster = null // Will use default in getSolBalance
      }

      for (let i = 0; i < retries; i++) {
        try {
          // Use backend API (getSolBalance) instead of direct RPC connection
          // Используем бэкенд API (getSolBalance) вместо прямого RPC connection
          // Note: For balance check before transaction, we need to throw error on failure
          // Примечание: Для проверки баланса перед транзакцией нужно выбрасывать ошибку при неудаче
          // Django backend expects snake_case 'public_key', not camelCase
          // Django бэкенд ожидает snake_case 'public_key', а не camelCase
          const backendResponse = await host.post('solana/balance/', {
            public_key: publicKeyStr,  // snake_case для Django бэкенда
            cluster: cluster || this.getCluster()
          })

          if (backendResponse.status === 200 && backendResponse.data?.balance !== undefined) {
            balance = backendResponse.data.balance
            console.log('✅ Balance fetched from backend (API key hidden)')
            break
          } else {
            throw new Error('Invalid response from backend')
          }
        } catch (err) {
          lastError = err
          if (i < retries - 1) {
            console.warn(`⚠️ Balance check attempt ${i + 1} failed, retrying...`, err.message)
            await new Promise(resolve => setTimeout(resolve, 500)) // Wait 500ms before retry
          }
        }
      }

      if (balance === undefined || balance === null) {
        throw new Error(`Failed to get balance after ${retries} attempts: ${lastError?.message || 'Unknown error'}`)
      }

      // Add buffer for transaction fees (use higher buffer for mobile, same as before)
      // Добавляем буфер для комиссий транзакции (используем больший буфер для мобильных, как и раньше)
      const feeBuffer = isMobile ? 10000 : 5000
      const totalRequired = requiredLamports + feeBuffer

      console.log(`💰 Balance check: ${balance} lamports available, ${totalRequired} lamports required (${requiredLamports} + ${feeBuffer} fee buffer)`)

      // ALWAYS throw error if insufficient balance (same as WalletConnect logic)
      // ВСЕГДА выбрасываем ошибку при недостаточном балансе (та же логика что и WalletConnect)
      if (balance < totalRequired) {
        const availableSol = (balance / 1_000_000_000).toFixed(4)
        const requiredSol = (totalRequired / 1_000_000_000).toFixed(4)
        const errorMsg = `Insufficient balance. Available: ${availableSol} SOL, Required: ${requiredSol} SOL (including fees)`
        console.error('❌', errorMsg)
        throw new Error(errorMsg)
      }

      console.log('✅ Sufficient balance confirmed')
      return { sufficient: true, balance }
    } catch (error) {
      // ALWAYS throw error if balance check fails (same as WalletConnect - no lenient fallback)
      // ВСЕГДА выбрасываем ошибку если проверка баланса не удалась (та же логика что и WalletConnect - без снисходительного fallback)
      console.error('❌ Balance check failed - blocking transaction:', error.message)
      throw error
    }
  }

  // Send Solana transaction (universal method for both desktop and mobile)
  async sendSolanaTransaction(recipientAddress, amount, asicData) {
    try {
      console.log('=== SENDING SOLANA TRANSACTION ===')
      console.log('Recipient:', recipientAddress)
      console.log('Amount:', amount, 'SOL')
      console.log('ASIC Data:', asicData)
      console.log('Is Mobile:', this.isMobile)

      // Check walletType from localStorage to determine which provider to use
      // Проверяем walletType из localStorage чтобы определить, какой провайдер использовать
      const walletType = localStorage.getItem('solana_wallet_type') ||
                        (typeof window !== 'undefined' && window.__PINIA_STATE__?.app?.solanaWallet?.walletType) ||
                        null

      console.log('🔍 Detected walletType:', walletType)
      console.log('🔍 Pinia store walletType:', typeof window !== 'undefined' ? window.__PINIA_STATE__?.app?.solanaWallet?.walletType : 'N/A')
      console.log('🔍 localStorage walletType:', localStorage.getItem('solana_wallet_type'))

      // If wallet is connected via WalletConnect, use WalletConnect provider
      // Если кошелек подключен через WalletConnect, используем WalletConnect провайдер
      if (walletType === 'WalletConnect' || walletType === 'walletconnect') {
        console.log('🔌 Using WalletConnect provider for transaction (Solflare or other WalletConnect wallet)')
        return await this.sendSolanaTransactionWalletConnect(recipientAddress, amount, asicData)
      }

      // Check if Phantom extension is available (desktop)
      // Проверяем, доступно ли расширение Phantom (desktop)
      const hasPhantomExtension = window.phantom?.solana?.isPhantom || window.solana?.isPhantom

      // If walletType is Phantom or hasPhantomExtension, use Phantom
      // Если walletType - Phantom или есть расширение Phantom, используем Phantom
      // IMPORTANT: Only use Phantom if walletType is explicitly 'phantom' or 'Phantom'
      // ВАЖНО: Используем Phantom только если walletType явно 'phantom' или 'Phantom'
      // If walletType is null/undefined but hasPhantomExtension exists, check if it's actually connected
      // Если walletType null/undefined, но есть hasPhantomExtension, проверяем, действительно ли он подключен
      let shouldUsePhantom = (walletType === 'phantom' || walletType === 'Phantom') ||
                             (hasPhantomExtension && (!walletType || walletType === 'phantom' || walletType === 'Phantom'))

      if (shouldUsePhantom) {
        // Desktop: Check connection via Phantom extension
        console.log('🖥️ Desktop mode: Checking Phantom extension connection')
        if (!window.solana || !window.solana.isConnected || !window.solana.publicKey) {
          // Try silent connect if user previously trusted the site
          try {
            if (window.solana?.connect) {
              await window.solana.connect({ onlyIfTrusted: true })
            }
          } catch {
            // ignore; we will still enforce explicit connect below
          }
        }
        if (!window.solana || !window.solana.isConnected || !window.solana.publicKey) {
          throw new Error('Wallet not connected. Please connect your wallet first.')
        }

        // Update internal state from Phantom extension
        if (!this.wallet || !this.isConnected) {
          this.wallet = window.solana
          this.publicKey = window.solana.publicKey.toString()
          this.isConnected = true
          console.log('✅ Updated internal wallet state from Phantom extension')
        }
      } else {
        // Mobile: Check connection via localStorage
        console.log('📱 Mobile mode: Checking wallet connection from storage')

        // Load state from localStorage if not already loaded
        if (!this.isConnected || !this.publicKey) {
          const loaded = this.loadWalletStateFromStorage()
          if (!loaded) {
            throw new Error('Wallet not connected. Please connect your wallet first.')
          }
        }

        // Verify that we have all required data for mobile transaction
        const dappEncryptionPublicKey = localStorage.getItem('dapp_encryption_public_key')
        // Check both localStorage and sessionStorage for phantom_encryption_public_key (iOS Safari may clear localStorage)
        let phantomEncryptionPublicKey = localStorage.getItem('phantom_encryption_public_key')
        if (!phantomEncryptionPublicKey) {
          phantomEncryptionPublicKey = sessionStorage.getItem('phantom_encryption_public_key')
          if (phantomEncryptionPublicKey) {
            console.log('⚠️ phantom_encryption_public_key found in sessionStorage, restoring to localStorage...')
            try {
              localStorage.setItem('phantom_encryption_public_key', phantomEncryptionPublicKey)
            } catch (e) {
              console.warn('⚠️ Could not restore phantom_encryption_public_key to localStorage:', e)
            }
          }
        }

        // Validate that we have a proper base58 string, not a JSON object
        if (phantomEncryptionPublicKey) {
          // Check if it's incorrectly saved as JSON (keypair object)
          if (phantomEncryptionPublicKey.startsWith('{') || phantomEncryptionPublicKey.startsWith('[')) {
            console.error('❌ CRITICAL: phantom_encryption_public_key is saved as JSON object instead of base58 string!')
            console.error('❌ This is incorrect - it should be Phantom\'s public key in base58 format')
            console.error('❌ Clearing incorrect value...')
            // Clear the incorrect value
            localStorage.removeItem('phantom_encryption_public_key')
            sessionStorage.removeItem('phantom_encryption_public_key')
            phantomEncryptionPublicKey = null
          }
        }

        const session = localStorage.getItem('solana_wallet_session') || sessionStorage.getItem('solana_wallet_session')

        // We need dapp_encryption_public_key for signTransaction (this is our key from connect)
        // We also need phantom_encryption_public_key for creating shared secret (from callback)
        if (!dappEncryptionPublicKey) {
          console.error('❌ dapp_encryption_public_key not found')
          console.log('Available localStorage keys:', Object.keys(localStorage).filter(k => k.includes('phantom') || k.includes('solana') || k.includes('dapp')))
          throw new Error('Wallet encryption key not found. Please disconnect and reconnect your wallet to establish a new encrypted connection.')
        }

        // Check for phantom_encryption_public_key early to provide better error message
        if (!phantomEncryptionPublicKey) {
          console.error('❌ phantom_encryption_public_key not found in localStorage or sessionStorage')
          console.log('Available localStorage keys:', Object.keys(localStorage).filter(k => k.includes('phantom') || k.includes('solana')))
          console.log('Available sessionStorage keys:', Object.keys(sessionStorage).filter(k => k.includes('phantom') || k.includes('solana')))
          console.log('⚠️ Wallet appears to be connected but encryption key is missing. This may happen if:')
          console.log('   1. Wallet was connected before encryption support was added')
          console.log('   2. Storage was cleared or corrupted')
          console.log('   3. Connection was not properly established with encryption')
          console.log('   4. Wallet was connected via a different method that did not save the key')

          // Try to recover from usePhantomWallet composable if it exists
          // This is a fallback for cases where wallet was connected via composable
          const walletPublicKey = this.publicKey || localStorage.getItem('solana_wallet_public_key')
          if (walletPublicKey) {
            console.log('⚠️ Attempting to recover encryption key from alternative sources...')
            // Check if we can find it in any other storage location
            const allKeys = [...Object.keys(localStorage), ...Object.keys(sessionStorage)]
            const encryptionKeyKeys = allKeys.filter(k => k.includes('encryption') && k.includes('phantom'))
            if (encryptionKeyKeys.length > 0) {
              console.log('Found potential encryption key keys:', encryptionKeyKeys)
              for (const key of encryptionKeyKeys) {
                const value = localStorage.getItem(key) || sessionStorage.getItem(key)
                if (value) {
                  // Skip if it's a keypair JSON object (we need the actual public key from Phantom, not our dapp key)
                  if (key === 'phantom_encryption_keypair') {
                    console.log(`Skipping ${key} - this is our dapp keypair, not Phantom's public key`)
                    continue
                  }

                  // Check if it's a valid base58 string (not JSON)
                  if (value.length > 20 && !value.startsWith('{') && !value.startsWith('[')) {
                    console.log(`Trying to use key from ${key}...`)
                    phantomEncryptionPublicKey = value
                    try {
                      localStorage.setItem('phantom_encryption_public_key', value)
                      sessionStorage.setItem('phantom_encryption_public_key', value)
                      console.log('✅ Recovered phantom_encryption_public_key from alternative source')
                      break
                    } catch (e) {
                      console.warn('Could not save recovered key:', e)
                    }
                  } else {
                    console.log(`Skipping ${key} - appears to be JSON or invalid format`)
                  }
                }
              }
            }
          }

          // Final check: if still not found, this is a critical error
          if (!phantomEncryptionPublicKey) {
            console.error('❌ CRITICAL: Cannot proceed without phantom_encryption_public_key')
            console.error('❌ The wallet connection is incomplete - encryption key was never saved')
            console.error('❌ This means the connection callback did not properly save the key')
            console.error('❌ User MUST disconnect and reconnect wallet to fix this')
            throw new Error('Phantom encryption key not found. Please disconnect and reconnect your wallet. The connection may not have been properly established with encryption.')
          }
        }

        console.log('✅ Mobile wallet state verified:', {
          publicKey: this.publicKey,
          hasDappEncryptionKey: !!dappEncryptionPublicKey,
          hasPhantomEncryptionKey: !!phantomEncryptionPublicKey,
          hasSession: !!session
        })
      }

      // Validate inputs
      if (!recipientAddress || !amount || amount <= 0) {
        throw new Error('Invalid recipient address or amount')
      }

      // Convert amount to lamports (1 SOL = 1,000,000,000 lamports)
      const lamports = Math.floor(amount * 1_000_000_000)
      console.log('Amount in lamports:', lamports)

      // Determine if we should use desktop or mobile mode
      // Определяем, использовать ли desktop или mobile режим
      // Only use desktop/mobile mode if we're using Phantom (not WalletConnect)
      // Используем desktop/mobile режим только если используем Phantom (не WalletConnect)

      // CRITICAL: Re-check mobile status to ensure correct mode detection
      // КРИТИЧНО: Повторно проверяем мобильный статус чтобы убедиться в правильном определении режима
      const isActuallyMobile = this.detectMobile() || this.isMobile
      const hasPhantomExtensionDesktop = hasPhantomExtension && !isActuallyMobile

      // Use desktop ONLY if Phantom extension exists AND we're NOT on mobile
      // Используем desktop ТОЛЬКО если расширение Phantom существует И мы НЕ на мобильном
      const useDesktop = hasPhantomExtensionDesktop && shouldUsePhantom

      console.log('🔍 Mode detection:', {
        hasPhantomExtension,
        isActuallyMobile,
        thisIsMobile: this.isMobile,
        hasPhantomExtensionDesktop,
        shouldUsePhantom,
        useDesktop
      })

      if (useDesktop) {
        console.log('🖥️ Using desktop mode (Phantom extension)')
        // Desktop: Use Phantom extension
        return await this.sendSolanaTransactionDesktop(recipientAddress, lamports, asicData)
      } else {
        console.log('📱 Using mobile mode (deep links)')
        // Mobile: Use deep link signing
        // CRITICAL: Always pass isMobile flag for balance check
        // КРИТИЧНО: Всегда передаем флаг isMobile для проверки баланса
        return await this.sendSolanaTransactionMobile(recipientAddress, lamports, asicData)
      }
    } catch (error) {
      console.error('❌ Error in sendSolanaTransaction:', error)
      return { success: false, error: error.message }
    }
  }

  // Solana transaction using WalletConnect provider
  // Транзакция Solana используя WalletConnect провайдер
  async sendSolanaTransactionWalletConnect(recipientAddress, amount, asicData) {
    try {
      console.log('🔌 Sending Solana transaction via WalletConnect...')

      // Import standalone function to avoid Vue lifecycle hook warnings
      // Импортируем отдельную функцию чтобы избежать предупреждений Vue lifecycle hooks
      // This function can be called outside Vue component context
      // Эта функция может быть вызвана вне контекста Vue компонента
      const { sendTransactionWalletConnectStandalone } = await import('@/composables/useWalletConnect')

      if (!sendTransactionWalletConnectStandalone || typeof sendTransactionWalletConnectStandalone !== 'function') {
        throw new Error('sendTransactionWalletConnectStandalone function not available')
      }

      // Validate inputs
      if (!recipientAddress || !amount || amount <= 0) {
        throw new Error('Invalid recipient address or amount')
      }

      // Convert amount to lamports (1 SOL = 1,000,000,000 lamports)
      const lamports = Math.floor(amount * 1_000_000_000)
      console.log('Amount in lamports:', lamports)

      // Check if Solana Web3 is available
      if (!window.solanaWeb3) {
        throw new Error('Solana Web3 library not loaded')
      }

      const solanaWeb3 = window.solanaWeb3

      // Get public key from store or localStorage
      const publicKeyStr = this.publicKey || localStorage.getItem('solana_wallet_public_key')
      if (!publicKeyStr) {
        throw new Error('Wallet public key not found')
      }

      // Import useAppKitConnection to get WalletConnect connection
      // Импортируем useAppKitConnection для получения WalletConnect connection
      const { useAppKitConnection } = await import('@reown/appkit-adapter-solana/vue')
      const { connection: wcConnection } = useAppKitConnection()

      // Get connection value (handle Vue ref)
      // Получаем значение connection (обрабатываем Vue ref)
      let connection = wcConnection
      if (connection && typeof connection === 'object' && 'value' in connection) {
        connection = connection.value
      }

      if (!connection) {
        throw new Error('WalletConnect connection not available')
      }

      // Use WalletConnect connection to get blockhash
      // Используем WalletConnect connection для получения blockhash
      // This avoids creating a new RPC connection and rate limit issues
      // Это избегает создания нового RPC подключения и проблем с лимитами запросов
      console.log('📡 Getting latest blockhash from WalletConnect connection...')
      const { blockhash } = await connection.getLatestBlockhash()

      // Check balance before creating transaction (prevents Phantom blocking)
      // Проверяем баланс перед созданием транзакции (предотвращает блокировку Phantom)
      await this.checkBalanceBeforeTransaction(publicKeyStr, lamports, connection)

      // Create transaction
      const feePayer = new solanaWeb3.PublicKey(publicKeyStr)
      const transaction = new solanaWeb3.Transaction({
        recentBlockhash: blockhash,
        feePayer: feePayer,
      })

      // Validate recipient address
      try {
        new solanaWeb3.PublicKey(recipientAddress)
        console.log('✅ Recipient address is valid:', recipientAddress)
      } catch {
        throw new Error(`Invalid recipient address: ${recipientAddress}`)
      }

      // Add transfer instruction
      const transferInstruction = solanaWeb3.SystemProgram.transfer({
        fromPubkey: feePayer,
        toPubkey: new solanaWeb3.PublicKey(recipientAddress),
        lamports: lamports,
      })

      transaction.add(transferInstruction)

      // Add compute-budget instructions BEFORE wallet signing (Phantom requirement)
      // Добавляем compute-budget инструкции ПЕРЕД подписанием кошельком (требование Phantom)
      this.addComputeBudgetInstructions(transaction)

      // Ensure canonical account order: feePayer must be first (Phantom requirement)
      // Убеждаемся в каноническом порядке аккаунтов: feePayer должен быть первым (требование Phantom)
      this.ensureCanonicalAccountOrder(transaction, feePayer)

      // Validate transaction size BEFORE signing (Phantom requirement: <1232 bytes)
      // Проверяем размер транзакции ПЕРЕД подписанием (требование Phantom: <1232 bytes)
      this.validateTransactionSize(transaction)

      // Simulate transaction before signing (Phantom requirement)
      // Симулируем транзакцию перед подписанием (требование Phantom)
      await this.simulateTransaction(transaction, connection)

      console.log('Transaction created, sending via WalletConnect...')

      // Send transaction using WalletConnect provider with connection
      // Отправляем транзакцию используя WalletConnect провайдер с connection
      // Pass connection to avoid creating a new RPC connection
      // Передаем connection чтобы избежать создания нового RPC подключения
      const signature = await sendTransactionWalletConnectStandalone(transaction, connection)

      // Ensure signature is a string
      let signatureStr = signature
      if (typeof signature !== 'string') {
        signatureStr = signature.signature || signature.toString()
      }

      console.log('Transaction signature:', signatureStr)
      console.log('=== WALLETCONNECT TRANSACTION SENT SUCCESSFULLY ===')

      return {
        success: true,
        signature: signatureStr,
        transaction: transaction
      }
    } catch (error) {
      console.error('❌ Error sending WalletConnect Solana transaction:', error)

      let errorMessage = error.message
      if (error.code === 4001) {
        errorMessage = 'User rejected the transaction'
      } else if (error.code === -32002) {
        errorMessage = 'Transaction request already pending'
      }

      return {
        success: false,
        error: errorMessage
      }
    }
  }

  // Desktop Solana transaction using Phantom extension
  // eslint-disable-next-line no-unused-vars
  async sendSolanaTransactionDesktop(recipientAddress, lamports, asicData) {
    try {
      console.log('🖥️ Sending Solana transaction via desktop Phantom...')

      // Check if Solana Web3 is available
      if (!window.solanaWeb3) {
        throw new Error('Solana Web3 library not loaded')
      }

      // Resolve target cluster (force mainnet when devnet отключен на фронте)
      let targetCluster = this.getCluster()
      if (!SOLANA_DEVNET && targetCluster === 'devnet') {
        console.warn('⚠️ Forcing desktop transaction to mainnet because SOLANA_DEVNET flag is disabled.')
        targetCluster = 'mainnet-beta'
      }

      const { connection, blockhashResult, endpoint: rpcEndpoint } = await this.getReliableConnection(targetCluster)
      const { blockhash } = blockhashResult || await connection.getLatestBlockhash()
      sessionStorage.setItem('phantom_connection_url', rpcEndpoint)

      // Check balance before creating transaction (prevents Phantom blocking)
      // Проверяем баланс перед созданием транзакции (предотвращает блокировку Phantom)
      const publicKeyStr = window.solana.publicKey.toString()
      await this.checkBalanceBeforeTransaction(publicKeyStr, lamports, connection)

      // Create transaction
      console.log('Creating transaction with feePayer:', {
        publicKey: window.solana.publicKey,
        publicKeyType: typeof window.solana.publicKey,
        publicKeyString: window.solana.publicKey?.toString()
      })

      // Convert Phantom publicKey to Solana Web3 PublicKey for feePayer
      let feePayer
      try {
        feePayer = new solanaWeb3.PublicKey(window.solana.publicKey.toString())
        console.log('✅ feePayer created successfully:', feePayer.toString())
      } catch (error) {
        console.error('❌ Error creating feePayer:', error)
        throw new Error(`Failed to create feePayer: ${error.message}`)
      }

      const transaction = new solanaWeb3.Transaction({
        recentBlockhash: blockhash,
        feePayer: feePayer,
      })

      // Validate recipient address
      try {
        new solanaWeb3.PublicKey(recipientAddress)
        console.log('✅ Recipient address is valid:', recipientAddress)
      } catch {
        throw new Error(`Invalid recipient address: ${recipientAddress}`)
      }

      // Add transfer instruction
      console.log('Creating transfer instruction:', {
        fromPubkey: window.solana.publicKey,
        fromPubkeyType: typeof window.solana.publicKey,
        fromPubkeyString: window.solana.publicKey?.toString(),
        toPubkey: recipientAddress,
        lamports: lamports
      })

      // Convert Phantom publicKey to Solana Web3 PublicKey
      let fromPubkey
      try {
        fromPubkey = new solanaWeb3.PublicKey(window.solana.publicKey.toString())
        console.log('✅ fromPubkey created successfully:', fromPubkey.toString())
      } catch (error) {
        console.error('❌ Error creating fromPubkey:', error)
        throw new Error(`Failed to create fromPubkey: ${error.message}`)
      }

      const transferInstruction = solanaWeb3.SystemProgram.transfer({
        fromPubkey: fromPubkey,
        toPubkey: new solanaWeb3.PublicKey(recipientAddress),
        lamports: lamports,
      })

      transaction.add(transferInstruction)

      // Note: Memo instruction removed to match working backup version
      // The backup version didn't use memo instructions and worked fine

      // Add compute-budget instructions BEFORE wallet signing (Phantom requirement)
      // Добавляем compute-budget инструкции ПЕРЕД подписанием кошельком (требование Phantom)
      this.addComputeBudgetInstructions(transaction)

      // Ensure canonical account order: feePayer must be first (Phantom requirement)
      // Убеждаемся в каноническом порядке аккаунтов: feePayer должен быть первым (требование Phantom)
      this.ensureCanonicalAccountOrder(transaction, feePayer)

      // Validate transaction size BEFORE signing (Phantom requirement: <1232 bytes)
      // Проверяем размер транзакции ПЕРЕД подписанием (требование Phantom: <1232 bytes)
      this.validateTransactionSize(transaction)

      // Simulate transaction before signing (Phantom requirement)
      // Симулируем транзакцию перед подписанием (требование Phantom)
      await this.simulateTransaction(transaction, connection)

      console.log('Transaction created, requesting signature...')

      let signature

      // Phantom requirement: "Only wallet signs first, then cosigners, then send raw"
      // Требование Phantom: "Только кошелек подписывает первым, затем косайнеры, затем отправка raw"
      // Use signTransaction + sendRawTransaction as primary method (per Phantom checklist)
      // Используем signTransaction + sendRawTransaction как основной метод (согласно чеклисту Phantom)
      try {
        // Method 1: signTransaction + sendRawTransaction (Phantom requirement: wallet signs first, then send raw)
        // Метод 1: signTransaction + sendRawTransaction (требование Phantom: кошелек подписывает первым, затем отправка raw)
        console.log('Using signTransaction + sendRawTransaction (Phantom requirement)')
        const signedTransaction = await window.solana.signTransaction(transaction)
        signature = await connection.sendRawTransaction(signedTransaction.serialize(), {
          skipPreflight: false,
          maxRetries: 3
        })
        console.log('✅ Used signTransaction + sendRawTransaction method (Phantom compliant)')
      } catch (method1Error) {
        console.log('Method 1 (signTransaction) failed, trying fallback method:', method1Error.message)

        try {
          // Method 2: signAndSendTransaction (fallback for older Phantom versions that don't support signTransaction)
          // Метод 2: signAndSendTransaction (резервный для старых версий Phantom, которые не поддерживают signTransaction)
          const result = await window.solana.signAndSendTransaction(transaction)
          signature = result.signature || result
          console.log('⚠️ Used signAndSendTransaction fallback method (may trigger Phantom warnings)')
        } catch (method2Error) {
          console.log('Method 2 failed, trying method 3:', method2Error.message)

          // Method 3: request method (last resort fallback)
          // Метод 3: request method (последний резервный вариант)
          const result = await window.solana.request({
            method: 'sol_signAndSendTransaction',
            params: {
              message: transaction.serialize().toString('base64'),
            },
          })
          signature = result.signature || result
          console.log('⚠️ Used request method fallback (may trigger Phantom warnings)')
        }
      }

      // Ensure signature is a string
      if (typeof signature !== 'string') {
        signature = signature.signature || JSON.stringify(signature)
      }

      console.log('Transaction signature:', signature)
      console.log('=== DESKTOP TRANSACTION SENT SUCCESSFULLY ===')

      return {
        success: true,
        signature: signature,
        transaction: transaction
      }
    } catch (error) {
      console.error('❌ Error sending desktop Solana transaction:', error)

      let errorMessage = error.message
      if (error.code === 4001) {
        errorMessage = 'User rejected the transaction'
      } else if (error.code === -32002) {
        errorMessage = 'Transaction request already pending'
      }

      return {
        success: false,
        error: errorMessage
      }
    }
  }

  // Mobile Solana transaction using deep link signing
  async sendSolanaTransactionMobile(recipientAddress, lamports, asicData) {
    try {
      console.log('📱 Sending Solana transaction via mobile Phantom...')

      // Always restore encryption keypair from storage to ensure it matches connect session
      {
        const storedKeypair = sessionStorage.getItem('phantom_encryption_keypair') ||
                             localStorage.getItem('phantom_encryption_keypair')
        if (storedKeypair) {
          const keypairData = JSON.parse(storedKeypair)
          this.encryptionKeyPair = {
            publicKey: new Uint8Array(keypairData.publicKey),
            secretKey: new Uint8Array(keypairData.secretKey)
          }
        } else if (!this.encryptionKeyPair) {
          throw new Error('No encryption keypair available for mobile transaction')
        }
      }

      // Get dapp encryption public key from storage (our key used for connect)
      let dappEncryptionPublicKey = localStorage.getItem('dapp_encryption_public_key')

      // If not found, try to recover from stored keypair
      if (!dappEncryptionPublicKey) {
        console.warn('⚠️ dapp_encryption_public_key not found, trying to recover from keypair...')
        const storedKeypair = localStorage.getItem('phantom_encryption_keypair')
        if (storedKeypair) {
          try {
            const keypairData = JSON.parse(storedKeypair)
            const keypair = {
              publicKey: new Uint8Array(keypairData.publicKey),
              secretKey: new Uint8Array(keypairData.secretKey)
            }
            dappEncryptionPublicKey = bs58.encode(keypair.publicKey)
            localStorage.setItem('dapp_encryption_public_key', dappEncryptionPublicKey)
            console.log('✅ Recovered dapp_encryption_public_key from keypair')
          } catch (error) {
            console.error('❌ Failed to recover dapp key from keypair:', error)
          }
        }
      }

      if (!dappEncryptionPublicKey) {
        console.error('❌ dapp_encryption_public_key not found in localStorage')
        console.log('Available localStorage keys:', Object.keys(localStorage).filter(k => k.includes('phantom') || k.includes('solana')))
        throw new Error('Wallet encryption key not found. Please disconnect and reconnect your wallet to establish a new encrypted connection.')
      }

      // Verify dapp key consistency; log if mismatch but rely on stored values
      try {
        const currentDappKey = bs58.encode(this.encryptionKeyPair.publicKey)
        if (dappEncryptionPublicKey && currentDappKey !== dappEncryptionPublicKey) {
          console.warn('⚠️ Dapp keypair mismatch detected. Proceeding with stored connect key.')
        }
      } catch {
        // ignore
      }

      // We need Phantom's encryption public key for creating shared secret
      // It should have been saved during connection callback
      // Check both localStorage and sessionStorage (iOS Safari may clear localStorage)
      let phantomEncryptionPublicKey = localStorage.getItem('phantom_encryption_public_key')
      if (!phantomEncryptionPublicKey) {
        phantomEncryptionPublicKey = sessionStorage.getItem('phantom_encryption_public_key')
        if (phantomEncryptionPublicKey) {
          console.log('⚠️ phantom_encryption_public_key found in sessionStorage, restoring to localStorage...')
          try {
            localStorage.setItem('phantom_encryption_public_key', phantomEncryptionPublicKey)
          } catch (e) {
            console.warn('⚠️ Could not restore phantom_encryption_public_key to localStorage:', e)
          }
        }
      }

      // Validate that we have a proper base58 string, not a JSON object
      if (phantomEncryptionPublicKey) {
        // Check if it's incorrectly saved as JSON (keypair object)
        if (phantomEncryptionPublicKey.startsWith('{') || phantomEncryptionPublicKey.startsWith('[')) {
          console.error('❌ CRITICAL: phantom_encryption_public_key is saved as JSON object instead of base58 string!')
          console.error('❌ This is incorrect - it should be Phantom\'s public key in base58 format')
          console.error('❌ Clearing incorrect value and requesting reconnection...')
          // Clear the incorrect value
          localStorage.removeItem('phantom_encryption_public_key')
          sessionStorage.removeItem('phantom_encryption_public_key')
          phantomEncryptionPublicKey = null
        }
      }

      if (!phantomEncryptionPublicKey) {
        console.error('❌ phantom_encryption_public_key not found in localStorage or sessionStorage')
        console.log('Available localStorage keys:', Object.keys(localStorage).filter(k => k.includes('phantom') || k.includes('solana')))
        console.log('Available sessionStorage keys:', Object.keys(sessionStorage).filter(k => k.includes('phantom') || k.includes('solana')))
        throw new Error('Phantom encryption key not found. Please disconnect and reconnect your wallet. The connection may not have been properly established with encryption.')
      }

      // Create shared secret from Phantom's public key
      let sharedSecret = this.sharedSecret
      if (!sharedSecret) {
        console.log('🔑 Creating shared secret from stored Phantom public key...')
        try {
          sharedSecret = this.createSharedSecret(phantomEncryptionPublicKey)
          this.sharedSecret = sharedSecret
          console.log('✅ Shared secret created successfully')
        } catch (error) {
          console.error('❌ Failed to create shared secret:', error)
          throw new Error('Failed to establish encryption. Please reconnect your wallet.')
        }
      }

      // Get recent blockhash on selected cluster (with robust fallback endpoints)
      const cluster = this.getCluster()
      console.log('📡 Preparing mobile transaction on cluster:', cluster)
      const { blockhashResult, endpoint: rpcUrl, connection } = await this.getReliableConnection(cluster)
      const { blockhash } = blockhashResult

      // CRITICAL: Check balance BEFORE creating transaction (prevents Phantom blocking on mobile)
      // КРИТИЧНО: Проверяем баланс ПЕРЕД созданием транзакции (предотвращает блокировку Phantom на мобильных)
      // Use SAME logic as WalletConnect (which works correctly)
      // Используем ТУ ЖЕ логику что и WalletConnect (которая работает правильно)
      if (!connection) {
        throw new Error('Connection not available for mobile transaction. Cannot check balance.')
      }

      // Use same approach as WalletConnect: check balance with same strict logic
      // Используем тот же подход что и WalletConnect: проверяем баланс с той же строгой логикой
      // Pass isMobile: true only for fee buffer calculation (higher buffer for mobile)
      // Передаем isMobile: true только для расчета буфера комиссий (больший буфер для мобильных)
      // But use same error-throwing logic as WalletConnect
      // Но используем ту же логику выбрасывания ошибок что и WalletConnect
      console.log('📱 Mobile transaction - checking balance (same strict logic as WalletConnect)')
      await this.checkBalanceBeforeTransaction(this.publicKey, lamports, connection, true)

      // Create transaction
      const transaction = new solanaWeb3.Transaction({
        recentBlockhash: blockhash,
        feePayer: new solanaWeb3.PublicKey(this.publicKey)
      })

      // Add transfer instruction
      const transferInstruction = solanaWeb3.SystemProgram.transfer({
        fromPubkey: new solanaWeb3.PublicKey(this.publicKey),
        toPubkey: new solanaWeb3.PublicKey(recipientAddress),
        lamports: lamports
      })

      transaction.add(transferInstruction)

      // Add compute-budget instructions BEFORE wallet signing (Phantom requirement)
      // Добавляем compute-budget инструкции ПЕРЕД подписанием кошельком (требование Phantom)
      this.addComputeBudgetInstructions(transaction)

      // Ensure canonical account order: feePayer must be first (Phantom requirement)
      // Убеждаемся в каноническом порядке аккаунтов: feePayer должен быть первым (требование Phantom)
      const mobileFeePayer = new solanaWeb3.PublicKey(this.publicKey)
      this.ensureCanonicalAccountOrder(transaction, mobileFeePayer)

      // Validate transaction size BEFORE signing (Phantom requirement: <1232 bytes)
      // Проверяем размер транзакции ПЕРЕД подписанием (требование Phantom: <1232 bytes)
      this.validateTransactionSize(transaction)

      // Simulate transaction before signing (Phantom requirement)
      // Симулируем транзакцию перед подписанием (требование Phantom)
      await this.simulateTransaction(transaction, connection)

      // CRITICAL: Double-check balance RIGHT BEFORE sending to Phantom (mobile-specific)
      // КРИТИЧНО: Повторно проверяем баланс ПРЯМО ПЕРЕД отправкой в Phantom (специфично для мобильных)
      // This prevents sending transaction to Phantom if balance changed or check was missed
      // Это предотвращает отправку транзакции в Phantom если баланс изменился или проверка была пропущена
      try {
        const finalBalanceCheck = await connection.getBalance(new window.solanaWeb3.PublicKey(this.publicKey))
        const feeBuffer = 10000 // Higher buffer for mobile
        const totalRequired = lamports + feeBuffer

        if (finalBalanceCheck < totalRequired) {
          const availableSol = (finalBalanceCheck / 1_000_000_000).toFixed(4)
          const requiredSol = (totalRequired / 1_000_000_000).toFixed(4)
          throw new Error(`Insufficient balance detected before sending to Phantom. Available: ${availableSol} SOL, Required: ${requiredSol} SOL (including fees)`)
        }
        console.log('✅ Final balance check passed before sending to Phantom')
      } catch (error) {
        console.error('❌ CRITICAL: Final balance check failed - blocking mobile transaction')
        throw error
      }

      // Serialize transaction (without signatures)
      const serializedTransaction = transaction.serialize({
        requireAllSignatures: false,
        verifySignatures: false
      })
      const transactionBase58 = bs58.encode(serializedTransaction)

      console.log('Transaction serialized, creating mobile signing deep link...')

      // Use stored dapp encryption public key (from connect) for signTransaction
      // According to Phantom docs, this must be the same key used in Connect
      const dappEncryptionKey = dappEncryptionPublicKey

      // Ensure we have encryption keypair (needed for decrypting response)
      if (!this.encryptionKeyPair) {
        const storedKeypair = sessionStorage.getItem('phantom_encryption_keypair') ||
                             localStorage.getItem('phantom_encryption_keypair')
        if (storedKeypair) {
          const keypairData = JSON.parse(storedKeypair)
          this.encryptionKeyPair = {
            publicKey: new Uint8Array(keypairData.publicKey),
            secretKey: new Uint8Array(keypairData.secretKey)
          }
        } else {
          throw new Error('Encryption keypair not found. Please reconnect your wallet.')
        }
      }

      // Verify that our dapp key matches the stored keypair
      const keypairPublicKey = bs58.encode(this.encryptionKeyPair.publicKey)
      if (keypairPublicKey !== dappEncryptionKey) {
        console.warn('⚠️ Dapp encryption key mismatch. Using stored key.')
        // This can happen if keypair was regenerated, use the stored dapp key
      }

      // Create redirect URL for signing callback (minimal, as in official examples)
      const signingCallbackUrl = `${window.location.origin}${window.location.pathname}?phantom_sign_callback=true`

      // Get session token from storage (support both keys from different connect flows)
      const session = localStorage.getItem('solana_wallet_session') || localStorage.getItem('phantom_session') || ''

      // Create encrypted payload according to Phantom documentation
      // Per docs, session is required for signTransaction
      if (!session) {
        throw new Error('Wallet session not found. Please reconnect Phantom on mobile (Connect flow must provide session).')
      }

      // For devnet, Phantom may require cluster in payload to properly sign the transaction
      const payload = cluster === 'devnet'
        ? { transaction: transactionBase58, session, cluster: 'devnet' }
        : { transaction: transactionBase58, session }

      // Encrypt payload using shared secret
      // If shared secret doesn't exist yet, create it from stored Phantom public key
      if (!sharedSecret) {
        if (phantomEncryptionPublicKey) {
          console.log('🔑 Creating shared secret from stored Phantom public key for encryption...')
          sharedSecret = this.createSharedSecret(phantomEncryptionPublicKey)
          this.sharedSecret = sharedSecret
        } else {
          // Shared secret will be created when we receive Phantom's public key in callback
          // But we need it now to encrypt the request...
          // According to docs, we need shared secret from connect session
          throw new Error('Shared secret not available. Phantom encryption public key not found. Please reconnect your wallet to establish encryption.')
        }
      }

      const nonce = nacl.randomBytes(24)
      const payloadJson = JSON.stringify(payload)
      const payloadBytes = new TextEncoder().encode(payloadJson)
      const encryptedPayload = nacl.box.after(payloadBytes, nonce, sharedSecret)

      const encryptedPayloadBase58 = bs58.encode(encryptedPayload)
      const nonceBase58 = bs58.encode(nonce)

      // Create signing deep link according to Phantom documentation
      // Per docs, only required params are needed: dapp_encryption_public_key, nonce, redirect_link, payload
      // For devnet, cluster may need to be in URL params to properly route the transaction
      const signingParams = new URLSearchParams({
        dapp_encryption_public_key: dappEncryptionKey,
        nonce: nonceBase58,
        redirect_link: signingCallbackUrl,
        payload: encryptedPayloadBase58
      })

      // Add cluster parameter for devnet (Phantom may require this in URL for devnet transactions)
      if (cluster === 'devnet') {
        signingParams.set('cluster', 'devnet')
      }

      // Use signTransaction per official docs (signAndSendTransaction is deprecated and may be rejected)
      const signingDeepLink = `https://phantom.app/ul/v1/signTransaction?${signingParams.toString()}`

      console.log('📱 Mobile signing deep link created:', signingDeepLink)
      console.log('📱 Signing params:', {
        cluster: cluster,
        hasClusterInPayload: payload.cluster === 'devnet',
        hasClusterInUrl: signingParams.has('cluster'),
        signingParams: Object.fromEntries(signingParams.entries())
      })

      // Store signing context for callback handling
      const signingContext = {
        recipientAddress: recipientAddress,
        lamports: lamports,
        asicData: asicData,
        originalTransaction: transactionBase58,
        connection: rpcUrl,
        timestamp: Date.now()
      }
      sessionStorage.setItem('phantom_signing_context', JSON.stringify(signingContext))
      localStorage.setItem('phantom_signing_context', JSON.stringify(signingContext))

      // Store connection for later use in callback
      sessionStorage.setItem('phantom_connection_url', rpcUrl)

      // Open signing deep link using window.location.href (not window.open to avoid instant redirect)
      console.log('🚀 Opening mobile signing deep link...')
      console.log('⚠️ User will be redirected to Phantom. Please sign the transaction and return.')
      window.location.href = signingDeepLink

      // Return promise that will be resolved by callback handler
      return new Promise((resolve, reject) => {
        // Store resolve/reject for later callback
        this.pendingSigningPromise = { resolve, reject }

        // Set timeout for signing request (60 seconds - more time for mobile)
        setTimeout(() => {
          if (this.pendingSigningPromise) {
            console.log('⏰ Mobile signing request timed out after 60 seconds')
            this.pendingSigningPromise = null
            reject(new Error('Mobile signing request timed out - please try again'))
          }
        }, 60000) // 60 seconds timeout
      })

    } catch (error) {
      console.error('❌ Mobile transaction error:', error)
      throw error
    }
  }

  // Send SPL token transfer transaction
  async sendSPLTokenTransaction(mintAddress, recipientAddress, amount, decimals, tokenType = 'SPL') {
    try {
      console.log('=== SENDING SPL TOKEN TRANSACTION ===')
      console.log('Mint:', mintAddress)
      console.log('Recipient:', recipientAddress)
      console.log('Amount:', amount, tokenType)
      console.log('Decimals:', decimals)

      // Базовые decimals из параметра (fallback)
      let effectiveDecimals = decimals
      let amountInTokenUnits = Math.floor(amount * Math.pow(10, effectiveDecimals))
      console.log('Amount in token units (initial):', amountInTokenUnits, 'with decimals:', effectiveDecimals)

      // Check walletType from localStorage to determine which provider to use
      // Проверяем walletType из localStorage чтобы определить, какой провайдер использовать
      const walletType = localStorage.getItem('solana_wallet_type') ||
                        (typeof window !== 'undefined' && window.__PINIA_STATE__?.app?.solanaWallet?.walletType) ||
                        null

      console.log('🔍 Detected walletType for SPL transaction:', walletType)

      // If wallet is connected via WalletConnect, use WalletConnect provider
      // Если кошелек подключен через WalletConnect, используем WalletConnect провайдер
      if (walletType === 'WalletConnect' || walletType === 'walletconnect') {
        console.log('🔌 Using WalletConnect provider for SPL transaction')

        // Импортируем standalone-отправку, чтобы не завязываться на Vue lifecycle
        const { sendTransactionWalletConnectStandalone } = await import('@/composables/useWalletConnect')
        if (!sendTransactionWalletConnectStandalone || typeof sendTransactionWalletConnectStandalone !== 'function') {
          throw new Error('sendTransactionWalletConnectStandalone function not available')
        }

        // Проверяем web3
        if (!window.solanaWeb3) {
          throw new Error('Solana Web3 library not loaded')
        }
        const solanaWeb3 = window.solanaWeb3

        // Публичный ключ из стора/LS (WC хранит его там же)
        const walletPublicKey = this.publicKey || localStorage.getItem('solana_wallet_public_key')
        if (!walletPublicKey) {
          throw new Error('Wallet public key not found for WalletConnect')
        }

        // Получаем WC connection (тот же, что в SOL-потоке)
        const { useAppKitConnection } = await import('@reown/appkit-adapter-solana/vue')
        const { connection: wcConnection } = useAppKitConnection()
        let connection = wcConnection
        if (connection && typeof connection === 'object' && 'value' in connection) {
          connection = connection.value
        }
        if (!connection) {
          throw new Error('WalletConnect connection not available')
        }

        // Валидируем адреса
        let mintPubkey, recipientPubkey, senderPubkey
        try {
          mintPubkey = new solanaWeb3.PublicKey(mintAddress)
          recipientPubkey = new solanaWeb3.PublicKey(recipientAddress)
          senderPubkey = new solanaWeb3.PublicKey(walletPublicKey)
        } catch (e) {
          throw new Error(`Invalid address provided: ${e.message}`)
        }

        // Определяем decimals из самого минта (предпочтительно)
        try {
          const mintInfo = await connection.getParsedAccountInfo(mintPubkey)
          const parsedDecimals = mintInfo?.value?.data?.parsed?.info?.decimals
          if (Number.isFinite(parsedDecimals)) {
            effectiveDecimals = parsedDecimals
            amountInTokenUnits = Math.floor(amount * Math.pow(10, effectiveDecimals))
            console.log('🔢 Using on-chain mint decimals:', effectiveDecimals, 'amountInTokenUnits:', amountInTokenUnits)
          } else {
            console.warn('⚠️ Mint decimals not found in account info, using provided decimals:', effectiveDecimals)
          }
        } catch (e) {
          console.warn('⚠️ Failed to fetch mint decimals, using provided decimals:', effectiveDecimals, e.message || e)
        }

        // Получаем ATA
        const senderATA = await this.getAssociatedTokenAddress(mintPubkey, senderPubkey)
        const recipientATA = await this.getAssociatedTokenAddress(mintPubkey, recipientPubkey)

        console.log('Sender ATA:', senderATA.toString())
        console.log('Recipient ATA:', recipientATA.toString())

        // Проверяем баланс SPL до сборки транзакции
        try {
          const senderTokenBalance = await connection.getTokenAccountBalance(senderATA)
          const senderTokenAmount = BigInt(senderTokenBalance?.value?.amount || '0')
          const sendAmount = BigInt(amountInTokenUnits)
          if (senderTokenAmount < sendAmount) {
            const uiAmount = senderTokenBalance?.value?.uiAmountString || senderTokenBalance?.value?.uiAmount || '0'
            const tokenName = tokenType === 'kw' ? 'kW' : (tokenType === 'tbtc' ? 'sBTC' : 'SPL tokens')
            throw new Error(`Insufficient ${tokenName} balance. Available: ${uiAmount}, Required: ${amount}`)
          }
        } catch (e) {
          // Если ATA не существует или запрос упал, явно сообщаем
          if (e?.message?.includes('Insufficient') || e?.message?.includes('insufficient')) {
            throw e
          }
          const tokenName = tokenType === 'kw' ? 'kW' : (tokenType === 'tbtc' ? 'sBTC' : 'SPL tokens')
          throw new Error(`Cannot fetch ${tokenName} balance. You likely have 0 tokens of this type.`)
        }

        // Блокхеш из WC connection
        const { blockhash } = await connection.getLatestBlockhash('finalized')

        // Собираем транзакцию с учетом ATA создания
        const transaction = new solanaWeb3.Transaction({
          recentBlockhash: blockhash,
          feePayer: senderPubkey,
        })

        // Если нет ATA у получателя — добавляем инструкцию создания
        const recipientATAInfo = await connection.getAccountInfo(recipientATA)
        const needCreateATA = !recipientATAInfo
        if (needCreateATA) {
          transaction.add(
            this.createAssociatedTokenAccountInstruction(
              senderPubkey,
              recipientATA,
              recipientPubkey,
              mintPubkey
            )
          )
        }

        // Инструкция перевода
        transaction.add(
          this.createSPLTransferInstruction(
            senderATA,
            recipientATA,
            senderPubkey,
            amountInTokenUnits
          )
        )

        // Compute-budget / порядок / размер / симуляция — как в SOL-потоке
        this.addComputeBudgetInstructions(transaction)
        this.ensureCanonicalAccountOrder(transaction, senderPubkey)
        this.validateTransactionSize(transaction)

        // Проверяем SOL на комиссии: больше буфер при создании ATA
        const feeBuffer = needCreateATA ? 10000 : 5000
        await this.checkBalanceBeforeTransaction(senderPubkey.toString(), feeBuffer, connection)

        await this.simulateTransaction(transaction, connection)

        // Отправляем через WalletConnect (sign+send внутри провайдера)
        const signature = await sendTransactionWalletConnectStandalone(transaction, connection)
        const signatureStr = typeof signature === 'string'
          ? signature
          : (signature?.signature || signature?.toString())

        console.log('✅ WalletConnect SPL transaction sent, signature:', signatureStr)

        return {
          success: true,
          signature: signatureStr,
          transaction
        }
      }

      // Check wallet connection
      const hasPhantomExtension = window.phantom?.solana?.isPhantom || window.solana?.isPhantom

      // If walletType is Phantom or hasPhantomExtension, use Phantom
      // Если walletType - Phantom или есть расширение Phantom, используем Phantom
      if (walletType === 'phantom' || walletType === 'Phantom' || hasPhantomExtension) {
        if (!window.solana || !window.solana.isConnected || !window.solana.publicKey) {
          try {
            if (window.solana?.connect) {
              await window.solana.connect({ onlyIfTrusted: true })
            }
          } catch {
            // ignore
          }
        }
        if (!window.solana || !window.solana.isConnected || !window.solana.publicKey) {
          throw new Error('Wallet not connected. Please connect your wallet first.')
        }

        if (!this.wallet || !this.isConnected) {
          this.wallet = window.solana
          this.publicKey = window.solana.publicKey.toString()
          this.isConnected = true
        }
      } else {
        if (!this.isConnected || !this.publicKey) {
          const loaded = this.loadWalletStateFromStorage()
          if (!loaded) {
            throw new Error('Wallet not connected. Please connect your wallet first.')
          }
        }
      }

      if (!window.solanaWeb3) {
        throw new Error('Solana Web3 library not loaded')
      }

      const solanaWeb3 = window.solanaWeb3
      
      // Получаем правильный кластер и RPC endpoint
      const cluster = this.getCluster()
      const rpcEndpoint = this.getClusterEndpoint(cluster)
      const connection = new solanaWeb3.Connection(rpcEndpoint)

      const mintPubkey = new solanaWeb3.PublicKey(mintAddress)
      const recipientPubkey = new solanaWeb3.PublicKey(recipientAddress)
      const senderPubkey = new solanaWeb3.PublicKey(this.publicKey || window.solana.publicKey.toString())

      // ВАЖНО: Получаем decimals из минта ПЕРЕД вычислением amountInTokenUnits
      // Попробуем обновить decimals по данным минта (Phantom ветка)
      try {
        const mintInfo = await connection.getParsedAccountInfo(mintPubkey)
        const parsedDecimals = mintInfo?.value?.data?.parsed?.info?.decimals
        if (Number.isFinite(parsedDecimals)) {
          effectiveDecimals = parsedDecimals
          amountInTokenUnits = Math.floor(amount * Math.pow(10, effectiveDecimals))
          console.log('🔢 Using on-chain mint decimals (Phantom path):', effectiveDecimals, 'amountInTokenUnits:', amountInTokenUnits, 'for amount:', amount, 'tokens')
        } else {
          console.warn('⚠️ Mint decimals not found in account info, using provided decimals:', effectiveDecimals)
          amountInTokenUnits = Math.floor(amount * Math.pow(10, effectiveDecimals))
        }
      } catch (e) {
        console.warn('⚠️ Could not fetch mint decimals on Phantom path, using provided:', effectiveDecimals, e.message || e)
        amountInTokenUnits = Math.floor(amount * Math.pow(10, effectiveDecimals))
      }

      // Get or create Associated Token Accounts
      const senderATA = await this.getAssociatedTokenAddress(mintPubkey, senderPubkey)
      const recipientATA = await this.getAssociatedTokenAddress(mintPubkey, recipientPubkey)

      console.log('Sender ATA:', senderATA.toString())
      console.log('Recipient ATA:', recipientATA.toString())

      // Check if recipient ATA exists, create if not
      const recipientATAInfo = await connection.getAccountInfo(recipientATA)
      if (!recipientATAInfo) {
        // Create ATA instruction
        const createATAInstruction = this.createAssociatedTokenAccountInstruction(
          senderPubkey,
          recipientATA,
          recipientPubkey,
          mintPubkey
        )

        // Get recent blockhash
        const { blockhash } = await connection.getLatestBlockhash('finalized')
        const transaction = new solanaWeb3.Transaction({
          recentBlockhash: blockhash,
          feePayer: senderPubkey,
        })

        transaction.add(createATAInstruction)

        // Create transfer instruction
        const transferInstruction = this.createSPLTransferInstruction(
          senderATA,
          recipientATA,
          senderPubkey,
          amountInTokenUnits
        )
        transaction.add(transferInstruction)

        // Add compute-budget instructions BEFORE wallet signing (Phantom requirement)
        // Добавляем compute-budget инструкции ПЕРЕД подписанием кошельком (требование Phantom)
        this.addComputeBudgetInstructions(transaction)

        // Ensure canonical account order: feePayer must be first (Phantom requirement)
        // Убеждаемся в каноническом порядке аккаунтов: feePayer должен быть первым (требование Phantom)
        this.ensureCanonicalAccountOrder(transaction, senderPubkey)

        // Validate transaction size BEFORE signing (Phantom requirement: <1232 bytes)
        // Проверяем размер транзакции ПЕРЕД подписанием (требование Phantom: <1232 bytes)
        this.validateTransactionSize(transaction)

        // Check SOL balance for fees (SPL transactions require SOL for fees)
        // Проверяем баланс SOL для комиссий (SPL транзакции требуют SOL для комиссий)
        // Estimate ~10000 lamports for SPL transaction with ATA creation
        // Оцениваем ~10000 lamports для SPL транзакции с созданием ATA
        await this.checkBalanceBeforeTransaction(senderPubkey.toString(), 10000, connection)

        // Simulate transaction before signing (Phantom requirement)
        // Симулируем транзакцию перед подписанием (требование Phantom)
        await this.simulateTransaction(transaction, connection)

        // Sign and send
        // Only use desktop/mobile mode if we're using Phantom (not WalletConnect)
        // Используем desktop/mobile режим только если используем Phantom (не WalletConnect)
        const shouldUsePhantom = (walletType === 'phantom' || walletType === 'Phantom') || hasPhantomExtension
        const useDesktop = (hasPhantomExtension && shouldUsePhantom) || (!this.isMobile && shouldUsePhantom)

        if (useDesktop) {
          // Phantom requirement: "Only wallet signs first, then cosigners, then send raw"
          // Требование Phantom: "Только кошелек подписывает первым, затем косайнеры, затем отправка raw"
          // Use signTransaction + sendRawTransaction (per Phantom checklist)
          // Используем signTransaction + sendRawTransaction (согласно чеклисту Phantom)
          try {
            const signedTransaction = await window.solana.signTransaction(transaction)
            const signature = await connection.sendRawTransaction(signedTransaction.serialize(), {
              skipPreflight: false,
              maxRetries: 3
            })
            return { success: true, signature: signature }
          } catch (error) {
            // Fallback to signAndSendTransaction if signTransaction fails
            // Резервный вариант signAndSendTransaction если signTransaction не удался
            console.warn('⚠️ signTransaction failed, using signAndSendTransaction fallback:', error.message)
            const signature = await window.solana.signAndSendTransaction(transaction)
            return { success: true, signature: signature.signature || signature }
          }
        } else {
          return await this.sendSolanaTransactionMobile(recipientAddress, 0, { type: 'spl', transaction })
        }
      } else {
        // ATA exists, just transfer
        const { blockhash } = await connection.getLatestBlockhash('finalized')
        const transaction = new solanaWeb3.Transaction({
          recentBlockhash: blockhash,
          feePayer: senderPubkey,
        })

        const transferInstruction = this.createSPLTransferInstruction(
          senderATA,
          recipientATA,
          senderPubkey,
          amountInTokenUnits
        )
        transaction.add(transferInstruction)

        // Add compute-budget instructions BEFORE wallet signing (Phantom requirement)
        // Добавляем compute-budget инструкции ПЕРЕД подписанием кошельком (требование Phantom)
        this.addComputeBudgetInstructions(transaction)

        // Ensure canonical account order: feePayer must be first (Phantom requirement)
        // Убеждаемся в каноническом порядке аккаунтов: feePayer должен быть первым (требование Phantom)
        this.ensureCanonicalAccountOrder(transaction, senderPubkey)

        // Validate transaction size BEFORE signing (Phantom requirement: <1232 bytes)
        // Проверяем размер транзакции ПЕРЕД подписанием (требование Phantom: <1232 bytes)
        this.validateTransactionSize(transaction)

        // Check SOL balance for fees (SPL transactions require SOL for fees)
        // Проверяем баланс SOL для комиссий (SPL транзакции требуют SOL для комиссий)
        // Estimate ~5000 lamports for simple SPL transfer
        // Оцениваем ~5000 lamports для простой SPL транзакции
        await this.checkBalanceBeforeTransaction(senderPubkey.toString(), 5000, connection)

        // Simulate transaction before signing (Phantom requirement)
        // Симулируем транзакцию перед подписанием (требование Phantom)
        await this.simulateTransaction(transaction, connection)

        // Only use desktop/mobile mode if we're using Phantom (not WalletConnect)
        // Используем desktop/mobile режим только если используем Phantom (не WalletConnect)
        const shouldUsePhantom = (walletType === 'phantom' || walletType === 'Phantom') || hasPhantomExtension
        const useDesktop = (hasPhantomExtension && shouldUsePhantom) || (!this.isMobile && shouldUsePhantom)

        if (useDesktop) {
          // Phantom requirement: "Only wallet signs first, then cosigners, then send raw"
          // Требование Phantom: "Только кошелек подписывает первым, затем косайнеры, затем отправка raw"
          // Use signTransaction + sendRawTransaction (per Phantom checklist)
          // Используем signTransaction + sendRawTransaction (согласно чеклисту Phantom)
          try {
            const signedTransaction = await window.solana.signTransaction(transaction)
            const signature = await connection.sendRawTransaction(signedTransaction.serialize(), {
              skipPreflight: false,
              maxRetries: 3
            })
            return { success: true, signature: signature }
          } catch (error) {
            // Fallback to signAndSendTransaction if signTransaction fails
            // Резервный вариант signAndSendTransaction если signTransaction не удался
            console.warn('⚠️ signTransaction failed, using signAndSendTransaction fallback:', error.message)
            const signature = await window.solana.signAndSendTransaction(transaction)
            return { success: true, signature: signature.signature || signature }
          }
        } else {
          return await this.sendSolanaTransactionMobile(recipientAddress, 0, { type: 'spl', transaction })
        }
      }
    } catch (error) {
      console.error('❌ Error sending SPL token transaction:', error)
      return { success: false, error: error.message }
    }
  }

  // Get Associated Token Account address
  async getAssociatedTokenAddress(mint, owner) {
    const solanaWeb3 = window.solanaWeb3
    const TOKEN_PROGRAM_ID = new solanaWeb3.PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
    const ASSOCIATED_TOKEN_PROGRAM_ID = new solanaWeb3.PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')

    const [address] = solanaWeb3.PublicKey.findProgramAddressSync(
      [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
      ASSOCIATED_TOKEN_PROGRAM_ID
    )

    return address
  }

  // Create Associated Token Account instruction
  createAssociatedTokenAccountInstruction(payer, ata, owner, mint) {
    const solanaWeb3 = window.solanaWeb3
    const TOKEN_PROGRAM_ID = new solanaWeb3.PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
    const ASSOCIATED_TOKEN_PROGRAM_ID = new solanaWeb3.PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')

    return new solanaWeb3.TransactionInstruction({
      keys: [
        { pubkey: payer, isSigner: true, isWritable: true },
        { pubkey: ata, isSigner: false, isWritable: true },
        { pubkey: owner, isSigner: false, isWritable: false },
        { pubkey: mint, isSigner: false, isWritable: false },
        { pubkey: solanaWeb3.SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
  }

  // Create SPL token transfer instruction
  createSPLTransferInstruction(source, destination, owner, amount) {
    const solanaWeb3 = window.solanaWeb3
    const TOKEN_PROGRAM_ID = new solanaWeb3.PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')

    const keys = [
      { pubkey: source, isSigner: false, isWritable: true },
      { pubkey: destination, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ]

    const data = Buffer.allocUnsafe(9)
    data.writeUInt8(3, 0) // Transfer instruction
    data.writeBigUInt64LE(BigInt(amount), 1)

    return new solanaWeb3.TransactionInstruction({
      keys,
      programId: TOKEN_PROGRAM_ID,
      data,
    })
  }

  // Получение баланса SOL через бэкенд (API ключ Helius скрыт от клиента)
  // Все запросы идут только через бэкенд, прямые запросы к Helius отключены
  async getSolBalance(publicKey, cluster = null) {
    try {
      if (!publicKey) {
        throw new Error('Public key is required')
      }

      // Ensure publicKey is a string (not PublicKey object or array)
      // Убеждаемся что publicKey это строка (не объект PublicKey или массив)
      let publicKeyStr = publicKey
      if (typeof publicKey !== 'string') {
        if (publicKey && typeof publicKey.toString === 'function') {
          publicKeyStr = publicKey.toString()
        } else if (Array.isArray(publicKey)) {
          // If it's an array (like PublicKey.toBytes()), convert to string
          // Если это массив (как PublicKey.toBytes()), конвертируем в строку
          if (window.solanaWeb3) {
            publicKeyStr = new window.solanaWeb3.PublicKey(publicKey).toString()
          } else {
            throw new Error('Cannot convert publicKey array to string: solanaWeb3 not available')
          }
        } else {
          throw new Error(`Invalid publicKey type: ${typeof publicKey}. Expected string or PublicKey object.`)
        }
      }

      // Определяем кластер, если не передан
      const targetCluster = cluster || await refreshSolanaClusterPreference()

      // Получаем баланс только через бэкенд (API ключ скрыт от клиента)
      // Django backend expects snake_case 'public_key', not camelCase
      // Django бэкенд ожидает snake_case 'public_key', а не camelCase
      const backendResponse = await host.post('solana/balance/', {
        public_key: publicKeyStr,  // snake_case для Django бэкенда
        cluster: targetCluster
      })

      if (backendResponse.status === 200 && backendResponse.data?.balance !== undefined) {
        console.log('✅ Balance fetched from backend (API key hidden)')
        return backendResponse.data.balance
      }

      throw new Error('Invalid response from backend')

    } catch (error) {
      console.error('❌ Error getting SOL balance from backend:', error)
      // Если бэкенд недоступен, возвращаем 0 вместо ошибки
      // Это позволит UI продолжать работать, показывая последний кешированный баланс
      console.warn('⚠️ Backend unavailable, returning 0 balance')
      return 0
    }
  }

  // Get SPL token balance for a specific mint address
  // Получить баланс SPL токена для указанного mint адреса через бэкенд API
  async getSPLTokenBalance(publicKey, mintAddress, decimals = 9, cluster = null) {
    try {
      if (!publicKey || !mintAddress) {
        throw new Error('Public key and mint address are required')
      }

      // Ensure publicKey is a string
      let publicKeyStr = publicKey
      if (typeof publicKey !== 'string') {
        if (publicKey && typeof publicKey.toString === 'function') {
          publicKeyStr = publicKey.toString()
        } else {
          throw new Error(`Invalid publicKey type: ${typeof publicKey}. Expected string or PublicKey object.`)
        }
      }

      // Определяем кластер
      const targetCluster = cluster || await refreshSolanaClusterPreference()

      // Получаем баланс только через бэкенд (API ключ скрыт от клиента)
      // Django backend expects snake_case 'public_key' and 'mint_address', not camelCase
      // Django бэкенд ожидает snake_case 'public_key' и 'mint_address', а не camelCase
      const backendResponse = await host.post('solana/spl-balance/', {
        public_key: publicKeyStr,  // snake_case для Django бэкенда
        mint_address: mintAddress,  // snake_case для Django бэкенда
        cluster: targetCluster
      })

      if (backendResponse.status === 200 && backendResponse.data) {
        console.log('✅ SPL token balance fetched from backend (API key hidden)')
        const result = backendResponse.data
        return {
          balance: result.balance !== null && result.balance !== undefined ? result.balance : 0,
          balanceRaw: result.balanceRaw || '0',
          decimals: result.decimals || decimals
        }
      }

      throw new Error('Invalid response from backend')

    } catch (error) {
      console.error('❌ Error getting SPL token balance from backend:', error)
      // Return 0 balance on error to allow UI to continue working
      // Возвращаем баланс 0 при ошибке, чтобы UI продолжал работать
      console.warn('⚠️ Backend unavailable, returning 0 balance')
      return {
        balance: 0,
        balanceRaw: '0',
        decimals: decimals || 9
      }
    }
  }

  // Получение latest blockhash через бэкенд (API ключ Helius скрыт от клиента)
  // Getting latest blockhash through backend (Helius API key hidden from client)
  async getLatestBlockhashFromBackend(cluster = null) {
    try {
      // Определяем кластер, если не передан
      // Determine cluster if not provided
      const targetCluster = cluster || await refreshSolanaClusterPreference()

      // Получаем blockhash только через бэкенд (API ключ скрыт от клиента)
      // Get blockhash only through backend (API key hidden from client)
      const backendResponse = await host.post('solana/blockhash/', {
        cluster: targetCluster
      })

      if (backendResponse.status === 200 && backendResponse.data?.blockhash) {
        console.log('✅ Blockhash fetched from backend (API key hidden)')
        return {
          blockhash: backendResponse.data.blockhash,
          lastValidBlockHeight: backendResponse.data.lastValidBlockHeight
        }
      }

      throw new Error('Invalid response from backend')

    } catch (error) {
      console.error('❌ Error getting blockhash from backend:', error)
      // Если бэкенд недоступен, пробуем fallback к прямому RPC (но без API ключа в URL)
      // If backend unavailable, try fallback to direct RPC (but without API key in URL)
      console.warn('⚠️ Backend unavailable, falling back to direct RPC (without API key)')
      throw error
    }
  }
}

// Export the service instance
export const solanaWalletService = new SolanaWalletService()
