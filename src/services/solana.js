// services/solana.js
import { host } from '../../axios.config'
import bs58 from 'bs58'
import * as solanaWeb3 from '@solana/web3.js'
import nacl from 'tweetnacl'

// Make Solana Web3 available globally for Phantom wallet
if (typeof window !== 'undefined') {
  window.solanaWeb3 = solanaWeb3
}

// Utility function to get user_id from auth token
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
  }

  // Generate x25519 keypair for encryption
  generateEncryptionKeyPair() {
    try {
      console.log('Generating x25519 keypair for Phantom encryption...')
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
      console.log('🔑 Phantom public key length:', phantomPublicKey.length)
      console.log('🔑 Our secret key length:', this.encryptionKeyPair?.secretKey?.length)
      console.log('🔑 Encryption keypair exists:', !!this.encryptionKeyPair)

      if (!this.encryptionKeyPair) {
        throw new Error('No encryption keypair available')
      }

      // Convert base58 phantom public key to Uint8Array
      const phantomPublicKeyBytes = bs58.decode(phantomPublicKey)
      console.log('🔑 Phantom public key bytes length:', phantomPublicKeyBytes.length)

      // Create shared secret using Diffie-Hellman
      this.sharedSecret = nacl.box.before(phantomPublicKeyBytes, this.encryptionKeyPair.secretKey)
      console.log('✅ Shared secret created, length:', this.sharedSecret.length)
      return this.sharedSecret
    } catch (error) {
      console.error('❌ Error creating shared secret:', error)
      console.error('❌ Error details:', {
        message: error.message,
        stack: error.stack,
        phantomPublicKey: phantomPublicKey,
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

      // Convert base58 encoded data to Uint8Array
      const encryptedBytes = bs58.decode(encryptedData)
      const nonceBytes = bs58.decode(nonce)

      console.log('Encrypted bytes length:', encryptedBytes.length)
      console.log('Nonce bytes length:', nonceBytes.length)

      // Decrypt using nacl.box.open.after
      const decryptedBytes = nacl.box.open.after(encryptedBytes, nonceBytes, this.sharedSecret)

      if (!decryptedBytes) {
        throw new Error('Failed to decrypt data - invalid key or corrupted data')
      }

      console.log('✅ Data decrypted successfully, length:', decryptedBytes.length)

      // Convert decrypted bytes to JSON string
      const jsonString = new TextDecoder().decode(decryptedBytes)
      console.log('Decrypted JSON string:', jsonString)

      const decryptedData = JSON.parse(jsonString)
      console.log('✅ Decrypted data parsed:', decryptedData)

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

    // Check if Phantom provider is available (even on mobile)
    const hasPhantomProvider = window.phantom?.solana?.isPhantom || window.solana?.isPhantom

    console.log('Mobile detection:', {
      userAgent: navigator.userAgent,
      hasPhantomProvider: hasPhantomProvider,
      windowPhantom: !!window.phantom,
      windowSolana: !!window.solana,
      screenWidth: window.screen?.width,
      screenHeight: window.screen?.height,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight
    })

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
      hasPhantomProvider
    })

    // If it's a mobile device, always use mobile connection method
    // even if Phantom provider is available (it might be from browser extension)
    if (isMobile) {
      console.log('Mobile device detected, using mobile connection method')
      return true
    }

    // If Phantom provider is available on desktop, use desktop method
    if (hasPhantomProvider) {
      console.log('Desktop with Phantom provider detected, using desktop connection method')
      return false
    }

    // Default to mobile if uncertain (better to show wallet selection modal)
    console.log('Uncertain device type, defaulting to mobile connection method')
    return true
  }

  // Wait for Phantom wallet to be available
  async waitForPhantom() {
    return new Promise((resolve) => {
      // Check both window.solana and window.phantom
      const phantomProvider = window.phantom?.solana || window.solana

      if (phantomProvider && phantomProvider.isPhantom) {
        console.log('Phantom provider already available')
        resolve(true)
        return
      }

      console.log('Waiting for Phantom provider...')

      const checkPhantom = () => {
        const provider = window.phantom?.solana || window.solana
        if (provider && provider.isPhantom) {
          console.log('Phantom provider detected!')
          resolve(true)
        } else {
          setTimeout(checkPhantom, 100)
        }
      }

      checkPhantom()
    })
  }

  // Check if wallet is available
  async checkWalletAvailability() {
    if (typeof window === 'undefined') {
      return false
    }

    // On mobile, we can always try to connect via deep links
    if (this.isMobile) {
      return true
    }

    try {
      await this.waitForPhantom()
      return true
    } catch (error) {
      console.warn('Phantom wallet not available:', error)
      return false
    }
  }

  // Get available mobile wallets
  getMobileWallets() {
    return [
      {
        name: 'Phantom',
        icon: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzYiIGhlaWdodD0iMzYiIHZpZXdCb3g9IjAgMCAzNiAzNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjM2IiBoZWlnaHQ9IjM2IiByeD0iOCIgZmlsbD0iIzU0NDJGRiIvPgo8cGF0aCBkPSJNMjIgMTBIMTRMMTggMTZMMjIgMTBaIiBmaWxsPSJ3aGl0ZSIvPgo8cGF0aCBkPSJNMTQgMjZIMjJMMTggMjBMMTQgMjZaIiBmaWxsPSJ3aGl0ZSIvPgo8L3N2Zz4K',
        deepLink: 'https://phantom.app/ul/v1/connect',
        appStore: 'https://apps.apple.com/app/phantom-solana-wallet/id1598432977',
        playStore: 'https://play.google.com/store/apps/details?id=app.phantom'
      },
      {
        name: 'Solflare',
        icon: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzYiIGhlaWdodD0iMzYiIHZpZXdCb3g9IjAgMCAzNiAzNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjM2IiBoZWlnaHQ9IjM2IiByeD0iOCIgZmlsbD0iIzAwMDAwMCIvPgo8cGF0aCBkPSJNMTggNkwxMiAxMkgxOFY2WiIgZmlsbD0iIzE0RjE5NSIvPgo8cGF0aCBkPSJNMjQgMTJIMThWMThIMjRWMTJaIiBmaWxsPSIjRkZEMDAwIi8+CjxwYXRoIGQ9Ik0xOCAxOEgxMlYyNEgxOFYxOFoiIGZpbGw9IiMxNEYxOTUiLz4KPC9zdmc+Cg==',
        deepLink: 'solflare://',
        appStore: 'https://apps.apple.com/app/solflare/id1580902717',
        playStore: 'https://play.google.com/store/apps/details?id=com.solflare.mobile'
      },
      {
        name: 'Trust Wallet',
        icon: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzYiIGhlaWdodD0iMzYiIHZpZXdCb3g9IjAgMCAzNiAzNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjM2IiBoZWlnaHQ9IjM2IiByeD0iOCIgZmlsbD0iIzMzNzVGRiIvPgo8cGF0aCBkPSJNMTggMTBMMjIgMTRIMThWMThIMjJMMTggMjJMMTQgMThIMThWMTRIMTRMMTggMTBaIiBmaWxsPSJ3aGl0ZSIvPgo8L3N2Zz4K',
        deepLink: 'trust://',
        appStore: 'https://apps.apple.com/app/trust-crypto-bitcoin-wallet/id1288339409',
        playStore: 'https://play.google.com/store/apps/details?id=com.wallet.crypto.trustapp'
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
      const currentUrl = encodeURIComponent(window.location.href)
      let deepLinkUrl

      if (walletName.toLowerCase() === 'phantom') {
        // Generate encryption keypair for this session
        console.log('🔑 Generating encryption keypair for Phantom...')
        this.generateEncryptionKeyPair()
        console.log('🔑 Keypair generated:', {
          publicKeyLength: this.encryptionKeyPair?.publicKey?.length,
          secretKeyLength: this.encryptionKeyPair?.secretKey?.length
        })

        // Convert public key to base58 for Phantom
        const dappEncryptionKey = bs58.encode(this.encryptionKeyPair.publicKey)

        // Create redirect URL with callback parameter
        const redirectUrl = `${window.location.origin}${window.location.pathname}?phantom_callback=true`

        // Use correct Phantom deep link format according to official documentation
        // Format: https://phantom.app/ul/v1/connect
        // Required parameters: app_url, dapp_encryption_public_key, redirect_link
        const params = new URLSearchParams({
          app_url: window.location.origin,
          dapp_encryption_public_key: dappEncryptionKey,
          redirect_link: redirectUrl,
          cluster: 'mainnet-beta'
        })
        deepLinkUrl = `https://phantom.app/ul/v1/connect?${params.toString()}`

        console.log('Using Phantom deep link with proper encryption:', deepLinkUrl)
        console.log('Deep link parameters:', {
          app_url: window.location.origin,
          dapp_encryption_public_key: dappEncryptionKey.substring(0, 20) + '...',
          redirect_link: redirectUrl,
          cluster: 'mainnet-beta'
        })

        // Store encryption keypair in sessionStorage for callback handling
        const keypairData = {
          publicKey: Array.from(this.encryptionKeyPair.publicKey),
          secretKey: Array.from(this.encryptionKeyPair.secretKey)
        }
        sessionStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))

        console.log('🔑 Storing keypair in sessionStorage:', {
          publicKeyLength: keypairData.publicKey.length,
          secretKeyLength: keypairData.secretKey.length,
          stored: !!sessionStorage.getItem('phantom_encryption_keypair')
        })

      } else if (walletName.toLowerCase() === 'solflare') {
        // Use solflare:// protocol with dApp connection format
        deepLinkUrl = `solflare://v1/connect?dapp_encryption_public_key=${encodeURIComponent('')}&redirect_link=${currentUrl}`
      } else if (walletName.toLowerCase() === 'trust wallet') {
        // Use trust:// protocol with dApp connection format
        deepLinkUrl = `trust://open_url?coin_id=501&url=${currentUrl}`
      } else {
        // Fallback to simple protocol
        deepLinkUrl = `${wallet.deepLink}${currentUrl}`
      }

      console.log('Deep link URL:', deepLinkUrl)
      console.log('App URL:', window.location.origin)
      console.log('Current URL:', window.location.href)

      // Try to open the wallet app
      try {
        console.log('=== ATTEMPTING TO OPEN PHANTOM APP ===')
        console.log('Deep link URL:', deepLinkUrl)
        console.log('Current location before redirect:', window.location.href)

        if (walletName.toLowerCase() === 'phantom') {
          // For Phantom, try universal link first
          console.log('Trying universal link first:', deepLinkUrl)
          console.log('About to redirect to:', deepLinkUrl)

          // Add a small delay to ensure console logs are visible
          setTimeout(() => {
            window.location.href = deepLinkUrl
          }, 100)

          // If universal link doesn't work, try custom protocol after a delay
          setTimeout(() => {
            console.log('Trying custom protocol as fallback...')
            const customProtocolUrl = 'phantom://v1/connect'
            console.log('Fallback URL:', customProtocolUrl)
            window.location.href = customProtocolUrl
          }, 2000)
        } else {
          // For other wallets, use direct deep link
          window.location.href = deepLinkUrl
        }

        console.log('Deep link opened successfully')
      } catch (error) {
        console.warn('Direct deep link failed, trying alternative method:', error)
        // Alternative method: try to open in new window/tab
        const newWindow = window.open(deepLinkUrl, '_blank')
        if (!newWindow) {
          // If popup blocked, fallback to current window
          window.location.href = deepLinkUrl
        }
      }

      // Show instructions to user
      return {
        success: true,
        isMobile: true,
        wallet: wallet,
        message: `Opening ${wallet.name} app... Please approve the connection in your wallet app.`,
        deepLinkUrl: deepLinkUrl
      }

    } catch (error) {
      console.error('Error connecting to mobile wallet:', error)
      return { success: false, error: error.message }
    }
  }


  // Handle unencrypted Phantom callback (fallback for older versions)
  async handleUnencryptedCallback(publicKey, session, signature) {
    try {
      console.log('Handling unencrypted Phantom callback:', { publicKey, session: !!session, signature: !!signature })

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
          localStorage.setItem('solana_wallet_public_key', publicKey)
          if (session) {
            localStorage.setItem('solana_wallet_session', session)
          }

          // Clean up URL parameters
          const url = new URL(window.location)
          url.searchParams.delete('phantom_callback')
          url.searchParams.delete('publicKey')
          url.searchParams.delete('signature')
          url.searchParams.delete('session')
          url.searchParams.delete('error')
          window.history.replaceState({}, document.title, url.toString())

          return {
            success: true,
            publicKey: publicKey,
            wallet: 'Phantom',
            signature: signature,
            session: session,
            message: 'Phantom wallet connected and verified successfully!'
          }
        } else {
          console.error('❌ Mobile wallet verification failed:', verifyResult.error)
          // Clear state if verification failed
          this.publicKey = null
          this.isConnected = false

          // Handle specific error cases for mobile
          if (verifyResult.error.includes('User must be logged in')) {
            return { success: false, error: 'You must be logged in to connect wallet. Please log in first.' }
          }

          return { success: false, error: verifyResult.error }
        }
      } catch (verifyError) {
        console.error('❌ Error during mobile wallet verification:', verifyError)
        // Clear state if verification failed
        this.publicKey = null
        this.isConnected = false

        // Handle specific error cases for mobile
        if (verifyError.message.includes('User must be logged in')) {
          return { success: false, error: 'You must be logged in to connect wallet. Please log in first.' }
        }

        return { success: false, error: verifyError.message }
      }
    } catch (error) {
      console.error('❌ Error handling unencrypted callback:', error)
      return { success: false, error: error.message }
    }
  }

  // Decode Phantom session to extract public key
  decodePhantomSession(session) {
    try {
      console.log('Decoding Phantom session:', session)

      // Session is base58 encoded
      const decoded = bs58.decode(session)
      console.log('Decoded session bytes:', Array.from(decoded))

      // First 64 bytes are signature, rest is JSON data
      const signature = decoded.slice(0, 64)
      const jsonData = decoded.slice(64)

      console.log('Signature bytes:', Array.from(signature))
      console.log('JSON data bytes:', Array.from(jsonData))

      // Parse JSON data
      const jsonString = new TextDecoder().decode(jsonData)
      console.log('JSON string:', jsonString)

      const sessionData = JSON.parse(jsonString)
      console.log('Session data:', sessionData)

      // Extract public key from session data
      // According to Phantom docs, session should contain app_url, timestamp, chain, cluster
      // But we need to get the public key from somewhere
      // For now, we'll return the session data and let the verification process handle it
      return {
        sessionData: sessionData,
        signature: signature,
        // We'll need to get public key from the verification process
        publicKey: null
      }
    } catch (error) {
      console.error('Error decoding Phantom session:', error)
      return null
    }
  }

  // Handle mobile wallet connection callback
  async handleMobileWalletCallback() {
    try {
      console.log('=== HANDLING MOBILE WALLET CALLBACK ===')
      console.log('Current URL:', window.location.href)
      console.log('Search params:', window.location.search)

      // Check if this is a Phantom callback
      const urlParams = new URLSearchParams(window.location.search)
      const isPhantomCallback = urlParams.get('phantom_callback') === 'true'

      console.log('Is Phantom callback:', isPhantomCallback)

      // If no callback parameters, return early
      if (!isPhantomCallback && Object.keys(Object.fromEntries(urlParams.entries())).length === 0) {
        console.log('No callback parameters found')
        return { success: false, error: 'No wallet connection data found' }
      }

      if (isPhantomCallback) {
        console.log('Phantom callback detected')
        console.log('All URL parameters:', Object.fromEntries(urlParams.entries()))

        // Check if keypair exists in sessionStorage
        const storedKeypair = sessionStorage.getItem('phantom_encryption_keypair')
        console.log('🔑 Checking for stored keypair:', {
          exists: !!storedKeypair,
          length: storedKeypair?.length
        })

        // Check for Phantom-specific parameters
        const publicKey = urlParams.get('publicKey')
        const signature = urlParams.get('signature')
        const session = urlParams.get('session')
        const error = urlParams.get('error')
        const errorCode = urlParams.get('errorCode')
        const errorMessage = urlParams.get('errorMessage')

        console.log('Phantom parameters found:', {
          publicKey: publicKey ? 'Present' : 'Not found',
          signature: signature ? 'Present' : 'Not found',
          session: session ? 'Present' : 'Not found',
          error: error || 'None',
          errorCode: errorCode || 'None',
          errorMessage: errorMessage || 'None'
        })

        // Check for Phantom encryption parameters (according to documentation)
        const phantomEncryptionKey = urlParams.get('phantom_encryption_public_key')
        const nonce = urlParams.get('nonce')
        const data = urlParams.get('data')

        console.log('Phantom encryption parameters:', {
          phantom_encryption_public_key: phantomEncryptionKey ? 'Present' : 'Not found',
          nonce: nonce ? 'Present' : 'Not found',
          data: data ? 'Present' : 'Not found'
        })

        // If we have encrypted data, we need to decrypt it
        if (data && nonce && phantomEncryptionKey) {
          console.log('Phantom returned encrypted data - decrypting with proper encryption')
          console.log('Encrypted data length:', data.length)
          console.log('Nonce length:', nonce.length)
          console.log('Phantom encryption key length:', phantomEncryptionKey.length)
          console.log('🔑 About to enter decryption try block...')

          try {
            // Restore encryption keypair from sessionStorage
            const storedKeypair = sessionStorage.getItem('phantom_encryption_keypair')
            if (!storedKeypair) {
              throw new Error('No encryption keypair found in sessionStorage')
            }

            const keypairData = JSON.parse(storedKeypair)
            console.log('🔑 Restoring keypair from sessionStorage:', {
              keypairDataExists: !!keypairData,
              publicKeyLength: keypairData?.publicKey?.length,
              secretKeyLength: keypairData?.secretKey?.length
            })

            this.encryptionKeyPair = {
              publicKey: new Uint8Array(keypairData.publicKey),
              secretKey: new Uint8Array(keypairData.secretKey)
            }

            console.log('✅ Encryption keypair restored from sessionStorage')
            console.log('✅ Restored keypair details:', {
              publicKeyLength: this.encryptionKeyPair.publicKey.length,
              secretKeyLength: this.encryptionKeyPair.secretKey.length
            })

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

              // Try to verify wallet with backend
              console.log('Attempting to verify mobile wallet with backend...')
              try {
                const verifyResult = await this.addWalletToAccount()
                if (verifyResult.success) {
                  console.log('✅ Mobile wallet verified successfully')

                  // Save to localStorage only after successful verification
                  localStorage.setItem('solana_wallet_connected', 'true')
                  localStorage.setItem('solana_wallet_public_key', decryptedData.public_key)
                  if (decryptedData.session) {
                    localStorage.setItem('solana_wallet_session', decryptedData.session)
                  }

                  // Clean up URL parameters and sessionStorage
                  const url = new URL(window.location)
                  url.searchParams.delete('phantom_callback')
                  url.searchParams.delete('phantom_encryption_public_key')
                  url.searchParams.delete('nonce')
                  url.searchParams.delete('data')
                  url.searchParams.delete('errorCode')
                  url.searchParams.delete('errorMessage')
                  window.history.replaceState({}, document.title, url.toString())

                  // Clear encryption keypair from sessionStorage
                  sessionStorage.removeItem('phantom_encryption_keypair')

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
                  return { success: false, error: verifyResult.error }
                }
              } catch (verifyError) {
                console.error('❌ Error during mobile wallet verification:', verifyError)
                // Clear state if verification failed
                this.publicKey = null
                this.isConnected = false
                sessionStorage.removeItem('phantom_encryption_keypair')
                return { success: false, error: verifyError.message }
              }
            } else {
              console.error('❌ No public_key found in decrypted data')
              sessionStorage.removeItem('phantom_encryption_keypair')
              return { success: false, error: 'No public key found in Phantom response' }
            }
          } catch (decryptError) {
            console.error('❌ Error decrypting Phantom data:', decryptError)
            console.error('❌ Decrypt error details:', {
              message: decryptError.message,
              stack: decryptError.stack,
              name: decryptError.name
            })
            console.log('This might indicate:')
            console.log('1. Phantom app version does not support encryption')
            console.log('2. Encryption keypair was lost or corrupted')
            console.log('3. Phantom returned data in unexpected format')

            // Clear encryption keypair on error
            sessionStorage.removeItem('phantom_encryption_keypair')

            // Try fallback method - check if we have unencrypted data
            if (publicKey) {
              console.log('⚠️ Trying fallback with unencrypted public key:', publicKey)
              return await this.handleUnencryptedCallback(publicKey, session, signature)
            }

            return { success: false, error: 'Failed to decrypt Phantom data: ' + decryptError.message }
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

        } else {
          console.log('⚠️ No encrypted data or unencrypted publicKey found in Phantom callback')
          console.log('This might indicate that Phantom is not returning the expected data')
          console.log('Check if the deep link format is correct and Phantom version supports this')

          // Maybe Phantom is using a different callback format
          // Let's check if there are any other parameters we might have missed
          const allParams = Object.fromEntries(urlParams.entries())
          console.log('All available parameters:', allParams)

          // Check if Phantom returned any error
          if (Object.keys(allParams).length === 0) {
            console.log('⚠️ No parameters at all - Phantom might not be handling the deep link correctly')
            console.log('This could mean:')
            console.log('1. Phantom app is not installed')
            console.log('2. Deep link format is incorrect')
            console.log('3. Phantom version does not support this deep link')
            return { success: false, error: 'Phantom did not return any data. Please check if Phantom app is installed and try again.' }
          }

          // Check for common alternative parameter names
          const altPublicKey = urlParams.get('pubkey') || urlParams.get('wallet') || urlParams.get('address')
          if (altPublicKey) {
            console.log('Found alternative public key parameter:', altPublicKey)
            // Try to use this as public key
            this.publicKey = altPublicKey
            this.isConnected = true

            // Try verification
            try {
              const verifyResult = await this.addWalletToAccount()
              if (verifyResult.success) {
                localStorage.setItem('solana_wallet_connected', 'true')
                localStorage.setItem('solana_wallet_public_key', altPublicKey)

                // Clean up URL
                const url = new URL(window.location)
                url.searchParams.delete('phantom_callback')
                Object.keys(allParams).forEach(key => url.searchParams.delete(key))
                window.history.replaceState({}, document.title, url.toString())

                return {
                  success: true,
                  publicKey: altPublicKey,
                  wallet: 'Phantom',
                  message: 'Phantom wallet connected successfully via alternative parameter!'
                }
              }
            } catch (verifyError) {
              console.error('❌ Verification failed with alternative parameter:', verifyError)
            }
          }
        }

      return { success: false, error: 'No wallet connection data found' }

    } catch (error) {
      console.error('Error handling mobile wallet callback:', error)
      return { success: false, error: error.message }
    }
  }

  // Connect to Solana wallet
  async connectWallet() {
    try {
      console.log('Starting wallet connection...')
      console.log('Is mobile device:', this.isMobile)

      // On mobile devices, use mobile wallet connection
      if (this.isMobile) {
        console.log('Mobile device detected, using mobile wallet connection...')
        return await this.connectMobileWallet('Phantom')
      }

      // On desktop, use Phantom extension
      console.log('Desktop device detected, using Phantom extension...')

      // Wait for Phantom to be available
      await this.waitForPhantom()

      // Get the correct Phantom provider
      const phantomProvider = window.phantom?.solana || window.solana

      if (!phantomProvider || !phantomProvider.isPhantom) {
        throw new Error('Phantom wallet not found. Please install Phantom wallet extension.')
      }

      console.log('Phantom wallet detected')

      // Check if already connected
      if (phantomProvider.isConnected && phantomProvider.publicKey) {
        this.wallet = phantomProvider
        this.publicKey = phantomProvider.publicKey.toString()
        this.isConnected = true
        console.log('Wallet already connected:', this.publicKey)
        return { success: true, publicKey: this.publicKey, wallet: this.wallet }
      }

      // Connect to wallet
      console.log('Requesting wallet connection...')
      const response = await phantomProvider.connect()

      // Don't save state yet - only save after successful verification
      console.log('Wallet connection response received:', response.publicKey.toString())
      return {
        success: true,
        publicKey: response.publicKey.toString(),
        wallet: phantomProvider,
        response: response
      }

    } catch (error) {
      console.error('Error connecting to wallet:', error)

      let errorMessage = error.message
      if (error.code === 4001) {
        errorMessage = 'User rejected the connection request'
      } else if (error.code === -32002) {
        errorMessage = 'Connection request already pending'
      }

      return { success: false, error: errorMessage }
    }
  }

  // Sign message with wallet private key
  // According to API spec: message = str(user_id) converted to UTF-8 bytes
  // signature = message encrypted with private key
  async signMessage(userId) {
    try {
      if (!this.wallet || !this.isConnected) {
        throw new Error('Wallet not connected')
      }

      console.log('=== SIGNING PROCESS ===')
      console.log('User ID:', userId)
      console.log('User ID type:', typeof userId)

      // Step 1: Convert user_id to string (as required by API spec)
      const userIdString = String(userId)
      console.log('User ID as string:', userIdString)

      // Step 2: Convert string to UTF-8 bytes (as required by API spec)
      const messageBytes = new TextEncoder().encode(userIdString)
      console.log('Message as UTF-8 bytes:', Array.from(messageBytes))
      console.log('Message bytes length:', messageBytes.length)
      console.log('Message bytes as hex:', Array.from(messageBytes).map(b => b.toString(16).padStart(2, '0')).join(''))

      // Step 3: Sign the UTF-8 bytes with wallet private key
      console.log('Requesting signature from wallet...')
      console.log('Wallet object:', this.wallet)
      console.log('Wallet publicKey:', this.wallet.publicKey)
      console.log('Wallet isConnected:', this.wallet.isConnected)

      const signature = await this.wallet.signMessage(messageBytes)
      console.log('Raw signature object:', signature)
      console.log('Signature array length:', signature.signature.length)
      console.log('Signature array:', Array.from(signature.signature))
      console.log('Signature array as hex:', Array.from(signature.signature).map(b => b.toString(16).padStart(2, '0')).join(''))

      // Additional signature info
      console.log('Signature publicKey:', signature.publicKey)
      console.log('Signature publicKey toString:', signature.publicKey?.toString())

      // Step 4: Convert signature to Base64 format (most common for Solana)
      const signatureBase64 = btoa(String.fromCharCode.apply(null, signature.signature))
      console.log('Base64 signature length:', signatureBase64.length)
      console.log('Base64 signature preview:', signatureBase64.substring(0, 20) + '...')
      console.log('Full Base64 signature:', signatureBase64)
      console.log('=== SIGNING COMPLETE ===')

      return {
        success: true,
        signature: signatureBase64,
        publicKey: this.publicKey
      }
    } catch (error) {
      console.error('Error signing message:', error)
      return {
        success: false,
        error: error.message
      }
    }
  }

  // Connect wallet without verification (for switching between wallets)
  async connectWalletOnly() {
    try {
      console.log('=== CONNECTING WALLET ONLY (NO VERIFICATION) ===')

      // Check wallet connection
      if (!this.isConnected || !this.publicKey) {
        return { success: false, error: 'Wallet not connected' }
      }

      console.log('Wallet connected:', this.publicKey)

      // Just save the wallet connection locally, don't verify with backend
      localStorage.setItem('solana_wallet_connected', 'true')
      localStorage.setItem('solana_wallet_public_key', this.publicKey)

      return {
        success: true,
        data: { publicKey: this.publicKey },
        message: 'Solana wallet connected successfully'
      }
    } catch (error) {
      console.error('=== CONNECT WALLET ONLY ERROR ===')
      console.error('Error connecting wallet:', error)
      return { success: false, error: error.message || 'Failed to connect wallet' }
    }
  }

  /**
   * Check if wallet is already linked to user account
   * @returns {Promise<Object|null>} Wallet info or null if not linked
   */
  async checkExistingWallet() {
    try {
      console.log('Checking if wallet is already linked to account...')
      const response = await host.get('user-wallet-info/')
      console.log('✅ Existing wallet found:', response.data)
      return response.data
    } catch (error) {
      console.log('❌ No existing wallet found:', error?.response?.status)
      if (error?.response?.status === 404) {
        console.log('Wallet not found - user may not have linked wallet yet')
        return null
      }
      throw error
    }
  }

  // Add Solana wallet to user account using new challenge-response mechanism
  async addWalletToAccount() {
    try {
      console.log('=== ADDING WALLET TO ACCOUNT (NEW METHOD) ===')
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

      console.log('Wallet connected:', this.publicKey)

      // Step 1: Get nonce from backend
      console.log('Step 1: Getting nonce from backend...')
      const challengeResponse = await host.get('solana-challenge/')
      const { nonce } = challengeResponse.data
      console.log('Received nonce:', nonce)

      // Step 2: Create challenge message
      const timestamp = Date.now()
      const challenge = `Login to tbtc\nPublicKey: ${this.publicKey}\nNonce: ${nonce}\nTimestamp: ${timestamp}`
      console.log('Challenge message:', challenge)

      // Step 3: Sign the challenge message
      console.log('Step 3: Signing challenge message...')
      const encoded = new TextEncoder().encode(challenge)
      console.log('Encoded message bytes:', Array.from(encoded))

      // Use current wallet for signing (it might have changed during the process)
      const signingWallet = window.solana
      if (!signingWallet || !signingWallet.publicKey) {
        console.log('❌ No wallet available for signing')
        return { success: false, error: 'No wallet available for signing' }
      }

      const currentPublicKey = signingWallet.publicKey.toString()
      console.log('Signing with wallet:', currentPublicKey)

      // Update our internal state to match the current wallet
      if (currentPublicKey !== this.publicKey) {
        console.log('🔄 Wallet changed during verification, updating to current wallet')
        console.log('Previous:', this.publicKey)
        console.log('Current:', currentPublicKey)
        this.publicKey = currentPublicKey
      }

      const signed = await signingWallet.signMessage(encoded, 'utf8')
      console.log('Raw signature:', signed.signature)
      console.log('Signature length:', signed.signature.length)

      // Step 4: Encode signature to Base58
      const signatureBase58 = bs58.encode(signed.signature)
      console.log('Signature Base58:', signatureBase58)

      // Step 5: Send verification request to backend
      console.log('Step 5: Sending verification request...')
      const verifyData = {
        publicKey: currentPublicKey, // Use the current wallet's public key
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

      const response = await host.post('add-solana-wallet/', verifyData, {
        headers: {
          'Content-Type': 'application/json'
        }
      })

      console.log('=== VERIFICATION RESPONSE ===')
      console.log('Response status:', response.status)
      console.log('Response data:', response.data)

      return {
        success: true,
        data: response.data,
        message: 'Solana wallet verified and added successfully'
      }
    } catch (error) {
      console.error('=== VERIFICATION ERROR ===')
      console.error('Error verifying wallet:', error)
      console.error('Response status:', error.response?.status)
      console.error('Response data:', error.response?.data)

      // Handle specific error cases
      if (error.response?.status === 401) {
        const errorData = error.response?.data
        console.log('401 error details:', errorData)
        console.log('Request URL:', error.config?.url)
        console.log('Request method:', error.config?.method)
        console.log('Request data:', error.config?.data)
        if (errorData?.error === 'Invalid signature' || errorData?.detail === 'Invalid signature') {
          return { success: false, error: 'Невірний підпис' }
        } else {
          // For wallet operations, 401 might not be an auth failure
          console.log('401 error for wallet operation - not treating as auth failure')
          return { success: false, error: 'Wallet verification failed. Please try again.' }
        }
      } else if (error.response?.status === 400) {
        const errorData = error.response?.data
        console.log('400 error details:', errorData)
        console.log('Request URL:', error.config?.url)
        console.log('Request method:', error.config?.method)
        console.log('Request data:', error.config?.data)
        if (errorData?.error?.includes('already') || errorData?.detail?.includes('already')) {
          return { success: false, error: 'Wallet already connected to this account' }
        }
        return { success: false, error: 'Неправильні дані' }
      } else if (error.response?.status === 403) {
        console.log('403 error details:', error.response?.data)
        return { success: false, error: 'Access denied. Please log in first.' }
      } else if (error.response?.status === 409) {
        console.log('409 error details:', error.response?.data)
        return { success: false, error: 'Wallet already exists. Please disconnect current wallet first.' }
      }

      return { success: false, error: error.message || 'Failed to verify Solana wallet' }
    } finally {
      // Clear state if verification failed
      if (!this.isConnected || !this.publicKey) {
        console.log('🧹 Clearing wallet state after verification failure')
        this.wallet = null
        this.publicKey = null
        this.isConnected = false
      }
    }
  }

  // Alternative signing method - try signing string directly
  async signMessageAsString(userId) {
    try {
      if (!this.wallet || !this.isConnected) {
        throw new Error('Wallet not connected')
      }

      console.log('=== ALTERNATIVE SIGNING PROCESS (STRING) ===')
      console.log('User ID:', userId)
      console.log('User ID type:', typeof userId)

      // Step 1: Convert user_id to string
      const userIdString = String(userId)
      console.log('User ID as string:', userIdString)

      // Step 2: Try signing the string directly (some wallets might expect this)
      console.log('Requesting signature from wallet (string method)...')
      const signature = await this.wallet.signMessage(userIdString)
      console.log('Raw signature object:', signature)
      console.log('Signature array length:', signature.signature.length)

      // Step 3: Convert signature to Base64 format
      const signatureBase64 = btoa(String.fromCharCode.apply(null, signature.signature))
      console.log('Base64 signature length:', signatureBase64.length)
      console.log('Base64 signature preview:', signatureBase64.substring(0, 20) + '...')
      console.log('=== ALTERNATIVE SIGNING COMPLETE ===')

      return {
        success: true,
        signature: signatureBase64,
        publicKey: this.publicKey
      }
    } catch (error) {
      console.error('Error signing message as string:', error)
      return {
        success: false,
        error: error.message
      }
    }
  }

  // Base58 encoding function
  base58Encode(buffer) {
    const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
    let encoded = ''
    let num = BigInt('0x' + Array.from(buffer).map(b => b.toString(16).padStart(2, '0')).join(''))

    while (num > 0n) {
      encoded = alphabet[Number(num % 58n)] + encoded
      num = num / 58n
    }

    // Add leading '1's for leading zeros
    for (let i = 0; i < buffer.length && buffer[i] === 0; i++) {
      encoded = '1' + encoded
    }

    return encoded
  }

  // Test signing with hex message
  async signMessageAsHex(userId) {
    try {
      if (!this.wallet || !this.isConnected) {
        throw new Error('Wallet not connected')
      }

      console.log('=== HEX SIGNING PROCESS ===')
      console.log('User ID:', userId)

      // Step 1: Convert user_id to string
      const userIdString = String(userId)
      console.log('User ID as string:', userIdString)

      // Step 2: Convert to hex
      const messageBytes = new TextEncoder().encode(userIdString)
      const hexMessage = Array.from(messageBytes).map(b => b.toString(16).padStart(2, '0')).join('')
      console.log('Message as hex:', hexMessage)

      // Step 3: Try signing the hex string
      console.log('Requesting signature from wallet (hex method)...')
      const signature = await this.wallet.signMessage(hexMessage)
      console.log('Raw signature object:', signature)
      console.log('Signature array length:', signature.signature.length)

      // Step 4: Convert signature to Base64 format
      const signatureBase64 = btoa(String.fromCharCode.apply(null, signature.signature))
      console.log('Base64 signature length:', signatureBase64.length)
      console.log('Base64 signature preview:', signatureBase64.substring(0, 20) + '...')
      console.log('=== HEX SIGNING COMPLETE ===')

      return {
        success: true,
        signature: signatureBase64,
        publicKey: this.publicKey
      }
    } catch (error) {
      console.error('Error signing message as hex:', error)
      return {
        success: false,
        error: error.message
      }
    }
  }

  // Test different signature formats to find the correct one
  async testSignatureFormats() {
    try {
      console.log('=== TESTING DIFFERENT SIGNATURE FORMATS ===')

      // Check authentication
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        return { success: false, error: 'User must be logged in to test signature formats' }
      }

      // Check wallet connection
      if (!this.isConnected || !this.publicKey) {
        return { success: false, error: 'Wallet not connected' }
      }

      // Get user_id from token
      let userId
      try {
        userId = getUserIdFromToken()
      console.log('Testing with user_id:', userId)
      console.log('Auth token present:', !!authToken)
      console.log('Wallet public key:', this.publicKey)
      console.log('Wallet public key length:', this.publicKey.length)
      console.log('Wallet public key type:', typeof this.publicKey)
      console.log('Wallet connected:', this.isConnected)

      // Check if public key is in expected format
      console.log('Public key starts with:', this.publicKey.substring(0, 10))
      console.log('Public key ends with:', this.publicKey.substring(this.publicKey.length - 10))
      console.log('Public key contains only base58 chars:', /^[1-9A-HJ-NP-Za-km-z]+$/.test(this.publicKey))
      } catch {
        return { success: false, error: 'Failed to get user ID from authentication token' }
      }

        // Test different message formats - focus on most important ones
        const messageFormats = [
          authToken,                 // Full JWT token - try this first
          userId,                    // "46" - simple user_id
          String(userId),           // "46" as string
          userId.padStart(8, '0'),  // "00000046"
          parseInt(userId).toString(16), // "2e" (hex)
          '0x' + parseInt(userId).toString(16), // "0x2e"
          JSON.stringify({ user_id: userId }), // '{"user_id":"46"}'
          `user_id:${userId}`,      // "user_id:46"
          `solana:${userId}`,       // "solana:46"
          `wallet:${userId}`,       // "wallet:46"
          `auth:${userId}`,        // "auth:46"
          `sign:${userId}`,        // "sign:46"
        ]

      // Test each message format with both signing methods
      for (let i = 0; i < messageFormats.length; i++) {
        const message = messageFormats[i]
        console.log(`\n--- Testing message format ${i + 1} ---`)
        if (message === authToken) {
          console.log('Message: Full JWT token (length:', message.length, ')')
          console.log('JWT preview:', message.substring(0, 50) + '...')
        } else {
          console.log('Message:', `"${message}"`)
        }

        // Test method 1: Sign as UTF-8 bytes
        try {
          console.log(`Testing bytes method for: "${message}"`)
          const messageBytes = new TextEncoder().encode(message)
          const signature = await this.wallet.signMessage(messageBytes)
          const signatureBase64 = btoa(String.fromCharCode.apply(null, signature.signature))

          console.log('Message bytes:', Array.from(messageBytes))
          console.log('Message hex:', Array.from(messageBytes).map(b => b.toString(16).padStart(2, '0')).join(''))
          console.log('Bytes signature result:', signature)
          console.log('Bytes signature type:', typeof signature)
          console.log('Bytes signature has signature property:', Object.prototype.hasOwnProperty.call(signature, 'signature'))

          if (!signature || !signature.signature) {
            console.log('❌ Bytes method failed - no signature returned')
            throw new Error('No signature returned from wallet')
          }

          console.log('Signature length:', signatureBase64.length)

          // Use hex format for signature
          const signatureHex = Array.from(signature.signature).map(b => b.toString(16).padStart(2, '0')).join('')

          console.log('Signature formats:', {
            base64: signatureBase64.substring(0, 20) + '...',
            hex: signatureHex.substring(0, 20) + '...',
            base58: this.base58Encode(signature.signature).substring(0, 20) + '...'
          })
          // Test different signature formats - try all formats
          const signatureFormats = {
            base64: signatureBase64,
            hex: signatureHex,
            base58: this.base58Encode(signature.signature)
          }

          console.log('Signature formats:', {
            base64: signatureFormats.base64.substring(0, 20) + '...',
            hex: signatureFormats.hex.substring(0, 20) + '...',
            base58: signatureFormats.base58.substring(0, 20) + '...'
          })

          // Try each signature format
          for (const [formatName, signatureValue] of Object.entries(signatureFormats)) {
            // Test different public key formats - try various formats
            const publicKeyFormats = {
              original: this.publicKey,
              lowercase: this.publicKey.toLowerCase(),
              uppercase: this.publicKey.toUpperCase(),
              // Try without any prefix
              noPrefix: this.publicKey.replace(/^[A-Za-z0-9]{4}/, ''),
              // Try with different prefixes
              withPrefix: `sol:${this.publicKey}`,
              withPrefix2: `wallet:${this.publicKey}`
            }

            for (const [pkFormatName, pkValue] of Object.entries(publicKeyFormats)) {
              try {
                console.log(`\n--- Testing ${formatName} signature + ${pkFormatName} public key ---`)
                const requestData = {
                  publicKey: pkValue,
                  signature: signatureValue
                }

                console.log('Request data:', requestData)
                console.log(`Sending request with ${formatName} signature + ${pkFormatName} public key...`)
                const response = await host.post('add-solana-wallet/', requestData, {
                  headers: { 'Content-Type': 'application/json' }
                })

                console.log(`✅ SUCCESS with ${formatName} signature + ${pkFormatName} public key!`)
                console.log('Response:', response.data)
                return {
                  success: true,
                  format: `${formatName} signature + ${pkFormatName} public key`,
                  data: response.data,
                  message: `Solana wallet added successfully using ${formatName} signature + ${pkFormatName} public key`
                }
              } catch (error) {
                console.log(`❌ Failed with ${formatName} signature + ${pkFormatName} public key`)
                console.log('Error:', error.response?.status, error.response?.data)
              }
            }
          }

        } catch (error) {
          console.log(`❌ Failed with bytes method for: "${message}"`)
          console.log('Error status:', error.response?.status)
          console.log('Error data:', error.response?.data)
          console.log('Error message:', error.message)
          console.log('Full error:', error)
        }

        // Skip string method - we know it doesn't work with Phantom
        // Test method 2: Sign as string
        // try {
        //   console.log(`Testing string method for: "${message}"`)
        //   console.log('Message type:', typeof message)
        //   console.log('Message length:', message.length)
        //
        //   const signature = await this.wallet.signMessage(message)
        //   console.log('String signature result:', signature)
        //   console.log('String signature type:', typeof signature)
        //   console.log('String signature has signature property:', signature.hasOwnProperty('signature'))
        //
        //   if (!signature || !signature.signature) {
        //     console.log('❌ String method failed - no signature returned')
        //     throw new Error('No signature returned from wallet')
        //   }
        //
        //   const signatureBase64 = btoa(String.fromCharCode.apply(null, signature.signature))
        //   console.log('Signature length:', signatureBase64.length)

        //   // Try to add wallet with this signature
        //   const requestData = {
        //     publicKey: this.publicKey,
        //     signature: signatureBase64
        //   }
        //
        //   console.log('Request data for string method:', requestData)
        //   console.log('Sending request with string method...')
        //   const response = await host.post('add-solana-wallet/', requestData, {
        //     headers: { 'Content-Type': 'application/json' }
        //   })
        //
        //   console.log(`✅ SUCCESS with string method, message format ${i + 1}: "${message}"`)
        //   console.log('Response:', response.data)
        //   return {
        //     success: true,
        //     format: `String method, message format ${i + 1}: "${message}"`,
        //     data: response.data,
        //     message: `Solana wallet added successfully using string method: "${message}"`
        //   }
        // } catch (error) {
        //   console.log(`❌ Failed with string method for: "${message}"`)
        //   console.log('Error status:', error.response?.status)
        //   console.log('Error data:', error.response?.data)
        //   console.log('Error message:', error.message)
        //   console.log('Full error:', error)
        // }

        // Test method 3: Sign as hex (only for simple user_id)
        if (message === userId || message === String(userId)) {
          try {
            console.log(`Testing hex method for: "${message}"`)
            const messageBytes = new TextEncoder().encode(message)
            const hexMessage = Array.from(messageBytes).map(b => b.toString(16).padStart(2, '0')).join('')
            const signature = await this.wallet.signMessage(hexMessage)
            const signatureBase64 = btoa(String.fromCharCode.apply(null, signature.signature))

            console.log('Hex message:', hexMessage)
            console.log('Signature length:', signatureBase64.length)

            // Try to add wallet with this signature
        const requestData = {
              publicKey: this.publicKey,
              signature: signatureBase64
        }

            console.log('Request data for hex method:', requestData)
            console.log('Sending request with hex method...')
          const response = await host.post('add-solana-wallet/', requestData, {
            headers: { 'Content-Type': 'application/json' }
          })

            console.log(`✅ SUCCESS with hex method, message format ${i + 1}: "${message}"`)
            console.log('Response:', response.data)
          return {
            success: true,
              format: `Hex method, message format ${i + 1}: "${message}"`,
            data: response.data,
              message: `Solana wallet added successfully using hex method: "${message}"`
            }
          } catch (error) {
            console.log(`❌ Failed with hex method for: "${message}"`)
            console.log('Error status:', error.response?.status)
            console.log('Error data:', error.response?.data)
            console.log('Error message:', error.message)
            console.log('Full error:', error)
          }
        }
      }

      return { success: false, error: 'All signature formats failed' }
    } catch (error) {
      console.error('Error testing signature formats:', error)
      return { success: false, error: error.message }
    }
  }

  // Complete wallet connection and addition flow using new challenge-response method
  async connectAndAddWallet() {
    try {
      console.log('=== STARTING COMPLETE WALLET FLOW (NEW METHOD) ===')
      console.log('Is mobile device:', this.isMobile)

      // Step 1: Connect wallet (don't save state yet)
      const connectResult = await this.connectWallet()
      if (!connectResult.success) {
        console.log('Wallet connection failed:', connectResult.error)
        return connectResult
      }

      // For mobile wallets, we can't verify immediately as the user needs to approve in the app
      if (connectResult.isMobile) {
        console.log('Mobile wallet connection initiated, waiting for user approval...')
        return {
          success: true,
          isMobile: true,
          message: connectResult.message,
          wallet: connectResult.wallet,
          deepLinkUrl: connectResult.deepLinkUrl
        }
      }

      console.log('Wallet connected successfully, proceeding to verify wallet...')

      // Store the original wallet info for verification
      const originalWallet = connectResult.wallet
      const originalPublicKey = connectResult.publicKey

      // Temporarily set wallet state for verification
      this.wallet = originalWallet
      this.publicKey = originalPublicKey
      this.isConnected = true

      // Step 2: Verify wallet using new challenge-response method
      const verifyResult = await this.addWalletToAccount()
      if (!verifyResult.success) {
        console.log('Wallet verification failed:', verifyResult.error)

        // Only check for wallet change if verification failed due to signature issues
        if (verifyResult.error.includes('invalid signature') ||
            verifyResult.error.includes('Invalid signature')) {

          // Check if wallet was changed during verification
          if (window.solana && window.solana.publicKey &&
              window.solana.publicKey.toString() !== originalPublicKey) {
            console.log('⚠️ Wallet was changed during verification process')
            console.log('Original:', originalPublicKey)
            console.log('Current:', window.solana.publicKey.toString())

            // Clear state if verification failed
            this.wallet = null
            this.publicKey = null
            this.isConnected = false

            return {
              success: false,
              error: 'Wallet was changed during verification. Please try connecting again.'
            }
          }
        }

        // Always clear state if verification failed
        console.log('🧹 Clearing wallet state - verification failed')
        this.wallet = null
        this.publicKey = null
        this.isConnected = false
        return verifyResult
      }

      // Step 3: Update wallet state to current wallet (in case it changed during verification)
      if (window.solana && window.solana.publicKey) {
        const currentPublicKey = window.solana.publicKey.toString()
        if (currentPublicKey !== originalPublicKey) {
          console.log('🔄 Wallet changed during verification, updating to current wallet')
          console.log('Original:', originalPublicKey)
          console.log('Current:', currentPublicKey)
          this.publicKey = currentPublicKey
        }
      }

      // Step 4: Save state only after successful verification
      console.log('✅ Wallet verified successfully, saving state...')
      localStorage.setItem('solana_wallet_connected', 'true')
      localStorage.setItem('solana_wallet_public_key', this.publicKey)

      console.log('=== WALLET FLOW COMPLETED SUCCESSFULLY ===')
      return {
        success: true,
        publicKey: this.publicKey,
        message: verifyResult.message || 'Solana wallet connected and verified successfully!'
      }
    } catch (error) {
      console.error('Error in connectAndAddWallet:', error)
      // Clear state on error
      this.wallet = null
      this.publicKey = null
      this.isConnected = false

      // Also disconnect from Phantom if connected
      if (window.solana && window.solana.isConnected) {
        try {
          await window.solana.disconnect()
          console.log('🔌 Disconnected from Phantom due to error')
        } catch (disconnectError) {
          console.log('⚠️ Failed to disconnect from Phantom:', disconnectError)
        }
      }

      return { success: false, error: error.message }
    }
  }

  // Test wallet connection flow
  async testWalletFlow() {
    try {
      console.log('🧪 === TESTING WALLET CONNECTION FLOW ===')

      // Step 1: Connect wallet
      console.log('Step 1: Connecting wallet...')
      const connectResult = await this.connectWallet()
      if (!connectResult.success) {
        console.log('❌ Step 1 failed:', connectResult.error)
        return { success: false, error: connectResult.error }
      }
      console.log('✅ Step 1 success:', connectResult.publicKey)

      // Step 2: Add wallet to account
      console.log('Step 2: Adding wallet to account...')
      const addResult = await this.addWalletToAccount()
      if (!addResult.success) {
        console.log('❌ Step 2 failed:', addResult.error)
        return { success: false, error: addResult.error }
      }
      console.log('✅ Step 2 success:', addResult.message)

      console.log('🎉 === WALLET FLOW TEST COMPLETED SUCCESSFULLY ===')
      return { success: true, message: 'Wallet flow test completed successfully' }

    } catch (error) {
      console.error('❌ Wallet flow test failed:', error)
      return { success: false, error: error.message }
    }
  }

  // Disconnect wallet from backend API
  async disconnectFromBackend() {
    try {
      console.log('=== DISCONNECTING WALLET FROM BACKEND ===')

      // Check authentication - user must be logged in
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        return { success: false, error: 'User must be logged in to disconnect wallet' }
      }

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
      return { success: true, data: response.data }
    } catch (error) {
      console.error('❌ Error disconnecting wallet from backend:', error)
      console.error('Response status:', error.response?.status)
      console.error('Response data:', error.response?.data)

      // Handle specific error cases
      if (error.response?.status === 404) {
        return { success: false, error: 'Wallet not found on backend' }
      } else if (error.response?.status === 401) {
        return { success: false, error: 'Authentication failed. Please log in again.' }
      } else if (error.response?.status === 403) {
        return { success: false, error: 'Access denied. Please log in first.' }
      } else if (error.response?.status === 405) {
        return { success: false, error: 'Delete method not supported by this endpoint' }
      }

      return { success: false, error: error.message || 'Failed to disconnect wallet from backend' }
    }
  }

  // Send Solana transaction for ASIC purchase
  async sendSolanaTransaction(recipientAddress, amountInSol, asicData) {
    try {
      console.log('=== SENDING SOLANA TRANSACTION ===')
      console.log('Recipient:', recipientAddress)
      console.log('Amount:', amountInSol, 'SOL')
      console.log('ASIC Data:', asicData)

      // Проверяем подключение кошелька через реальное состояние Phantom
      if (!window.solana || !window.solana.isConnected || !window.solana.publicKey) {
        throw new Error('Wallet not connected')
      }

      // Обновляем внутреннее состояние если нужно
      if (!this.wallet || !this.isConnected) {
        this.wallet = window.solana
        this.publicKey = window.solana.publicKey.toString()
        this.isConnected = true
        console.log('Updated internal wallet state from Phantom')
      }

      // Convert SOL to lamports (1 SOL = 1,000,000,000 lamports)
      const lamports = Math.floor(amountInSol * 1_000_000_000)
      console.log('Amount in lamports:', lamports)

      // Check if Solana Web3 is available
      if (!window.solanaWeb3) {
        throw new Error('Solana Web3 library not loaded')
      }

      // Create connection to devnet
      const connection = new solanaWeb3.Connection('https://api.devnet.solana.com')

      // Get recent blockhash
      const { blockhash } = await connection.getRecentBlockhash()

      // Create transaction
      const transaction = new solanaWeb3.Transaction({
        recentBlockhash: blockhash,
        feePayer: window.solana.publicKey,
      })

      // Add transfer instruction
      const transferInstruction = solanaWeb3.SystemProgram.transfer({
        fromPubkey: window.solana.publicKey,
        toPubkey: new solanaWeb3.PublicKey(recipientAddress),
        lamports: lamports,
      })

      transaction.add(transferInstruction)

      console.log('Transaction created, requesting signature...')

      let signature

      // Try different methods to send transaction
      try {
        // Method 1: signAndSendTransaction (newer Phantom versions)
        signature = await window.solana.signAndSendTransaction(transaction)
        console.log('Used signAndSendTransaction method')
      } catch (method1Error) {
        console.log('Method 1 failed, trying method 2:', method1Error.message)

        try {
          // Method 2: signTransaction + sendRawTransaction (older Phantom versions)
          const signedTransaction = await window.solana.signTransaction(transaction)
          signature = await connection.sendRawTransaction(signedTransaction.serialize())
          console.log('Used signTransaction + sendRawTransaction method')
        } catch (method2Error) {
          console.log('Method 2 failed, trying method 3:', method2Error.message)

          // Method 3: request method (some Phantom versions)
          signature = await window.solana.request({
            method: 'sol_signAndSendTransaction',
            params: {
              message: transaction.serialize().toString('base64'),
            },
          })
          console.log('Used request method')
        }
      }

      console.log('Transaction signature:', signature)
      console.log('=== TRANSACTION SENT SUCCESSFULLY ===')

      return {
        success: true,
        signature: signature,
        transaction: transaction
      }
    } catch (error) {
      console.error('❌ Error sending Solana transaction:', error)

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

  // Disconnect wallet
  async disconnect() {
    try {
      console.log('=== DISCONNECTING WALLET ===')

      // First, try to disconnect from backend
      const backendResult = await this.disconnectFromBackend()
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

      if (this.wallet && this.isConnected) {
        // Call Phantom's disconnect method
        await this.wallet.disconnect()
        console.log('✅ Wallet disconnected from Phantom')
      }

      // Clear local state
      this.wallet = null
      this.publicKey = null
      this.isConnected = false

      console.log('✅ Wallet state cleared')
      return { success: true, message: 'Wallet disconnected successfully' }
    } catch (error) {
      console.error('❌ Error disconnecting wallet:', error)

      // Even if Phantom disconnect fails, clear local state
      this.wallet = null
      this.publicKey = null
      this.isConnected = false

      return { success: false, error: error.message }
    }
  }
}

// Create singleton instance
export const solanaWalletService = new SolanaWalletService()
