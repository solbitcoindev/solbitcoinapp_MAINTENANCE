// services/solana-wallet-adapter.js
import { host } from '../../axios.config'
import bs58 from 'bs58'
import * as solanaWeb3 from '@solana/web3.js'
import nacl from 'tweetnacl'
import {
  WalletAdapterNetwork,
  WalletNotConnectedError,
  WalletSignTransactionError
} from '@solana/wallet-adapter-base'
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom'

// Make Solana Web3 available globally for Phantom wallet
if (typeof window !== 'undefined') {
  window.solanaWeb3 = solanaWeb3
}

// Enhanced Solana Wallet Service using wallet-adapter
export class SolanaWalletAdapterService {
  constructor() {
    this.wallet = null
    this.publicKey = null
    this.isConnected = false
    this.isMobile = this.detectMobile()
    this.adapter = new PhantomWalletAdapter()
    this.pendingOperations = new Map()
    this.encryptionKeyPair = null
    this.sharedSecret = null
    this.pendingSigningPromise = null
  }

  // Detect mobile device
  detectMobile() {
    if (typeof window === 'undefined') return false

    const userAgent = navigator.userAgent || navigator.vendor || window.opera
    const isMobileUserAgent = /android|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(userAgent.toLowerCase())
    const isMobileScreen = window.screen && (window.screen.width <= 768 || window.screen.height <= 768)
    const isMobileViewport = window.innerWidth <= 768 || window.innerHeight <= 768

    return isMobileUserAgent || isMobileScreen || isMobileViewport
  }

  // Generate x25519 keypair for encryption
  generateEncryptionKeyPair() {
    try {
      console.log('Generating x25519 keypair for Phantom encryption...')
      this.encryptionKeyPair = nacl.box.keyPair()
      console.log('✅ Encryption keypair generated')
      return this.encryptionKeyPair
    } catch (error) {
      console.error('❌ Error generating encryption keypair:', error)
      throw error
    }
  }

  // Create Phantom deeplink for mobile connection
  createPhantomDeepLink() {
    try {
      console.log('🔗 Creating Phantom deeplink for mobile connection...')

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
      const params = new URLSearchParams({
        app_url: window.location.origin,
        dapp_encryption_public_key: dappEncryptionKey,
        redirect_link: redirectUrl,
        cluster: 'mainnet-beta'
      })

      const deepLinkUrl = `https://phantom.app/ul/v1/connect?${params.toString()}`

      console.log('🔗 Deep link components:')
      console.log('  - app_url:', window.location.origin)
      console.log('  - dapp_encryption_public_key:', dappEncryptionKey.substring(0, 20) + '...')
      console.log('  - redirect_link:', redirectUrl)
      console.log('  - cluster:', 'mainnet-beta')

      // Store encryption keypair in both sessionStorage and localStorage for callback handling
      sessionStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))
      localStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData))

      console.log('🔑 Storing keypair for callback handling')
      console.log('✅ Phantom deeplink created:', deepLinkUrl)

      return deepLinkUrl
    } catch (error) {
      console.error('❌ Error creating Phantom deeplink:', error)
      throw error
    }
  }

  // Create shared secret using Diffie-Hellman
  createSharedSecret(phantomPublicKey) {
    try {
      console.log('🔑 Creating shared secret with Phantom public key...')

      if (!this.encryptionKeyPair) {
        throw new Error('No encryption keypair available')
      }

      // Convert base58 phantom public key to Uint8Array
      const phantomPublicKeyBytes = bs58.decode(phantomPublicKey)

      // Create shared secret using nacl.box.before for X25519 key exchange
      this.sharedSecret = nacl.box.before(phantomPublicKeyBytes, this.encryptionKeyPair.secretKey)
      console.log('✅ Shared secret created, length:', this.sharedSecret.length)
      return this.sharedSecret
    } catch (error) {
      console.error('❌ Error creating shared secret:', error)
      throw error
    }
  }

  // Decrypt data using shared secret
  decryptData(encryptedData, nonce) {
    try {
      console.log('🔓 Decrypting Phantom data...')

      if (!this.sharedSecret) {
        throw new Error('No shared secret available for decryption')
      }

      // Convert base58 strings to Uint8Array
      const encryptedBytes = bs58.decode(encryptedData)
      const nonceBytes = bs58.decode(nonce)

      // Decrypt using nacl.box.open.after for X25519 encryption
      const decryptedBytes = nacl.box.open.after(encryptedBytes, nonceBytes, this.sharedSecret)

      if (!decryptedBytes) {
        throw new Error('Failed to decrypt data - invalid key or corrupted data')
      }

      console.log('✅ Data decrypted successfully, length:', decryptedBytes.length)

      // Convert decrypted bytes to JSON string
      const jsonString = new TextDecoder().decode(decryptedBytes)
      const decryptedData = JSON.parse(jsonString)

      console.log('✅ Decrypted data parsed successfully:', decryptedData)
      return decryptedData
    } catch (error) {
      console.error('❌ Error decrypting data:', error)
      throw error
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
      url.searchParams.delete('keypair_fallback')
      window.history.replaceState({}, document.title, url.toString())
      console.log('✅ URL cleaned after Phantom callback')
    } catch (error) {
      console.error('❌ Error cleaning URL:', error)
    }
  }

  // Initialize wallet adapter
  async initialize() {
    try {
      console.log('🔧 Initializing wallet adapter...')

      // Set up event listeners
      this.adapter.on('connect', () => {
        console.log('✅ Wallet connected via adapter')
        this.isConnected = true
        this.publicKey = this.adapter.publicKey?.toString() || null
        this.wallet = this.adapter
      })

      this.adapter.on('disconnect', () => {
        console.log('🔌 Wallet disconnected via adapter')
        this.isConnected = false
        this.publicKey = null
        this.wallet = null
      })

      this.adapter.on('error', (error) => {
        console.error('❌ Wallet adapter error:', error)
      })

      return true
    } catch (error) {
      console.error('❌ Failed to initialize wallet adapter:', error)
      return false
    }
  }

  // Universal connect function using wallet-adapter
  async connectPhantomWallet() {
    try {
      console.log('=== CONNECTING PHANTOM WALLET (WALLET-ADAPTER) ===')

      if (!this.isMobile) {
        return await this.connectDesktop()
      } else {
        return await this.connectMobile()
      }
    } catch (error) {
      console.error('❌ Error in connectPhantomWallet:', error)
      return { success: false, error: error.message }
    }
  }

  // Desktop connection using wallet-adapter
  async connectDesktop() {
    try {
      console.log('🖥️ Connecting desktop wallet via adapter...')

      if (!this.adapter.connected) {
        await this.adapter.connect()
      }

      if (this.adapter.publicKey) {
        this.publicKey = this.adapter.publicKey.toString()
        this.isConnected = true
        this.wallet = this.adapter

        console.log('✅ Desktop wallet connected:', this.publicKey)

        return {
          success: true,
          publicKey: this.publicKey,
          wallet: this.wallet,
          isMobile: false
        }
      } else {
        throw new Error('No public key received from wallet connection')
      }
    } catch (error) {
      console.error('❌ Desktop connection failed:', error)

      if (error instanceof WalletNotConnectedError) {
        throw new Error('User rejected the connection request')
      }

      throw error
    }
  }

  // Mobile connection - manually handle deeplinks for Phantom
  async connectMobile() {
    try {
      console.log('📱 Connecting mobile wallet via deeplink...')

      // For mobile devices, always use deeplink approach for better compatibility
      // This ensures we get proper connection flow even if window.solana exists

      // Create manual deeplink for mobile Phantom app
      const deepLinkUrl = this.createPhantomDeepLink()
      console.log('🔗 Opening Phantom deeplink:', deepLinkUrl)

      // Try to open the deeplink
      try {
        const phantomWindow = window.open(deepLinkUrl, '_blank')
        if (phantomWindow && !phantomWindow.closed) {
          console.log('✅ Phantom opened in new window/tab')
          setTimeout(() => {
            phantomWindow.close()
          }, 1000)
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
        deepLinkUrl: deepLinkUrl
      }
    } catch (error) {
      console.error('❌ Mobile connection failed:', error)
      return { success: false, error: error.message }
    }
  }

  // Sign message using wallet-adapter (handles both desktop and mobile better)
  async signMessage(message, encoding = 'utf8') {
    try {
      console.log('✍️ Signing message via wallet adapter...')

      if (!this.adapter.connected || !this.adapter.signMessage) {
        throw new Error('Wallet not connected or does not support message signing')
      }

      const encodedMessage = new TextEncoder().encode(message)
      const signature = await this.adapter.signMessage(encodedMessage)

      console.log('✅ Message signed successfully')
      return signature
    } catch (error) {
      console.error('❌ Signing failed:', error)

      if (error instanceof WalletSignTransactionError) {
        throw new Error('User rejected the message signing request')
      }

      throw error
    }
  }

  // Sign message using mobile deep link
  async signMessageMobile(challenge, encoded) {
    try {
      console.log('📱 Signing message via mobile deep link')
      console.log('Challenge:', challenge)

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

      // Create redirect URL for signing callback
      const signingCallbackUrl = `${window.location.origin}${window.location.pathname}?phantom_sign_callback=true&keypair_fallback=${encodeURIComponent(btoa(JSON.stringify({
        publicKey: Array.from(this.encryptionKeyPair.publicKey),
        secretKey: Array.from(this.encryptionKeyPair.secretKey),
        timestamp: Date.now()
      })))}`

      // Create signing deep link according to Phantom documentation
      const signingParams = new URLSearchParams({
        app_url: window.location.origin,
        dapp_encryption_public_key: dappEncryptionKey,
        redirect_link: signingCallbackUrl,
        message: challenge,
        cluster: 'mainnet-beta'
      })

      const signingDeepLink = `https://phantom.app/ul/v1/signMessage?${signingParams.toString()}`

      console.log('📱 Signing deep link:', signingDeepLink)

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
        const signingWindow = window.open(signingDeepLink, '_blank')
        if (signingWindow && !signingWindow.closed) {
          console.log('✅ Signing window opened')
          setTimeout(() => {
            signingWindow.close()
          }, 1000)
        } else {
          console.log('🔄 Fallback to direct redirect for signing...')
          window.location.href = signingDeepLink
        }
      } catch (error) {
        console.error('❌ Error opening signing deep link:', error)
        window.location.href = signingDeepLink
      }

      // Wait for signing callback
      return new Promise((resolve, reject) => {
        this.pendingSigningPromise = { resolve, reject }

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

  // Handle signing callback from mobile wallet
  async handleSigningCallback(urlParams) {
    try {
      console.log('📱 Handling signing callback...')

      const signature = urlParams.get('signature')
      const error = urlParams.get('error')
      const errorCode = urlParams.get('errorCode')
      const errorMessage = urlParams.get('errorMessage')
      const phantomEncryptionKey = urlParams.get('phantom_encryption_public_key')
      const nonce = urlParams.get('nonce')
      const data = urlParams.get('data')

      // Check if we have both error and signature/data - sometimes Phantom returns both
      const hasSignatureData = signature || (data && nonce && phantomEncryptionKey)

      if ((error || errorCode) && !hasSignatureData) {
        console.error('❌ Signing error without signature data:', { error, errorCode, errorMessage })
        this.cleanupSigningCallback()
        if (this.pendingSigningPromise) {
          this.pendingSigningPromise.reject(new Error(errorMessage || error || 'Signing failed'))
          this.pendingSigningPromise = null
        }
        return { success: false, error: errorMessage || error || 'Signing failed' }
      }

      // If we have error but also signature data, log the error but continue processing
      if (error || errorCode) {
        console.warn('⚠️ Signing error detected but also found signature data, continuing:', {
          error, errorCode, errorMessage, hasSignatureData
        })
      }

      let signatureBase58

      // Handle encrypted signature data
      if (data && nonce && phantomEncryptionKey) {
        try {
          // Restore encryption keypair
          this.restoreEncryptionKeypair(urlParams.get('keypair_fallback'))

          // Create shared secret and decrypt data
          const sharedSecret = this.createSharedSecret(phantomEncryptionKey)
          const decryptedData = this.decryptData(data, nonce)

          console.log('📱 Decrypted signing data:', decryptedData)

          if (decryptedData.signature) {
            signatureBase58 = bs58.encode(new Uint8Array(decryptedData.signature))
            console.log('📱 Signature converted to Base58:', signatureBase58)
          } else {
            throw new Error('No signature in decrypted data')
          }
        } catch (decryptError) {
          console.error('❌ Error decrypting signing data:', decryptError)
          throw new Error('Failed to decrypt signature data')
        }
      } else if (signature) {
        // Handle unencrypted signature (fallback)
        console.log('📱 Using unencrypted signature')
        signatureBase58 = signature
      } else {
        throw new Error('No signature data received')
      }

      // Clean up and resolve pending promise
      this.cleanupSigningCallback()

      if (this.pendingSigningPromise) {
        this.pendingSigningPromise.resolve(signatureBase58)
        this.pendingSigningPromise = null
      }

      return {
        success: true,
        signatureBase58: signatureBase58,
        message: 'Message signed successfully'
      }

    } catch (error) {
      console.error('❌ Error handling signing callback:', error)
      this.cleanupSigningCallback()

      if (this.pendingSigningPromise) {
        this.pendingSigningPromise.reject(error)
        this.pendingSigningPromise = null
      }

      return { success: false, error: error.message }
    }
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

      sessionStorage.removeItem('phantom_signing_context')
      localStorage.removeItem('phantom_signing_context')

      console.log('✅ Signing callback cleaned up')
    } catch (error) {
      console.error('❌ Error cleaning up signing callback:', error)
    }
  }

  // Universal verify function using wallet-adapter
  async verifySolanaWallet() {
    try {
      console.log('=== VERIFYING SOLANA WALLET (WALLET-ADAPTER) ===')

      // Check authentication
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        throw new Error('User must be logged in to verify Solana wallet')
      }

      // Check if wallet is connected (either through adapter or mobile callback)
      if (!this.publicKey && !this.isConnected) {
        // For mobile devices, check if we have a connected wallet from callback
        if (this.isMobile && !this.adapter.connected) {
          console.log('⏳ Waiting for mobile wallet connection...')

          // Wait up to 30 seconds for mobile connection
          await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
              reject(new Error('Connection timeout'))
            }, 30000)

            const checkConnection = () => {
              if (this.isConnected && this.publicKey) {
                clearTimeout(timeout)
                resolve()
              } else {
                setTimeout(checkConnection, 100)
              }
            }
            checkConnection()
          })
        } else {
          // For desktop or if adapter should be connected
          if (!this.adapter.connected) {
            console.log('⏳ Waiting for wallet connection...')

            // Wait up to 30 seconds for desktop connection
            await new Promise((resolve, reject) => {
              const timeout = setTimeout(() => {
                reject(new Error('Connection timeout'))
              }, 30000)

              const checkConnection = () => {
                if (this.adapter.connected && this.adapter.publicKey) {
                  clearTimeout(timeout)
                  resolve()
                } else {
                  setTimeout(checkConnection, 100)
                }
              }
              checkConnection()
            })
          }

          if (this.adapter.publicKey) {
            this.publicKey = this.adapter.publicKey.toString()
            this.isConnected = true
          }
        }
      }

      // Final check - we need either adapter connection or mobile callback connection
      if (!this.isConnected || !this.publicKey) {
        throw new Error('Wallet not connected')
      }

      console.log('✅ Wallet is connected:', this.publicKey)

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

      // Step 2: Create challenge message
      const timestamp = Date.now()
      const challenge = `Connect to SolBitcoin\nPublicKey: ${this.publicKey}\nNonce: ${nonce}\nTimestamp: ${timestamp}`
      console.log('Challenge message:', challenge)

      // Step 3: Sign the challenge message
      console.log('Step 3: Signing challenge message...')

      let signatureBase58
      try {
        // Check if we can use wallet-adapter for signing (desktop or when available)
        if (this.adapter.connected && this.adapter.signMessage) {
          console.log('🖥️ Using wallet-adapter for signing...')
          const signature = await this.signMessage(challenge)
          signatureBase58 = bs58.encode(signature)
        } else if (this.isMobile && this.isConnected && this.publicKey) {
          // For mobile devices connected via callback, we need to handle signing via deeplink
          console.log('📱 Mobile wallet - signing via deeplink...')
          const encoded = new TextEncoder().encode(challenge)
          signatureBase58 = await this.signMessageMobile(challenge, encoded)
        } else {
          throw new Error('No signing method available')
        }

        console.log('✅ Signature Base58:', signatureBase58?.substring(0, 20) + '...')
      } catch (signError) {
        console.error('❌ Signing failed:', signError)

        // For mobile devices, provide a more helpful error message
        if (this.isMobile) {
          throw new Error('Mobile wallet signing is not yet fully implemented. Please ensure the wallet is properly connected.')
        }

        throw new Error(`Failed to sign message: ${signError.message}`)
      }

      // Step 4: Send verification request to backend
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

  // Disconnect using wallet-adapter
  async disconnect() {
    try {
      console.log('=== DISCONNECTING WALLET (WALLET-ADAPTER) ===')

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

          // Handle specific error cases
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

      // Always continue with wallet-adapter disconnect regardless of backend result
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

      // Disconnect from wallet-adapter
      if (this.adapter && this.adapter.connected) {
        await this.adapter.disconnect()
        console.log('✅ Wallet disconnected from adapter')
      }

      // Clear local state
      this.wallet = null
      this.publicKey = null
      this.isConnected = false

      // Clear localStorage
      localStorage.removeItem('solana_wallet_connected')
      localStorage.removeItem('solana_wallet_public_key')
      localStorage.removeItem('solana_wallet_type')
      localStorage.removeItem('solana_wallet_session')

      console.log('✅ Wallet disconnected successfully')

      // Return success with backend message if available
      const result = { success: true, message: 'Wallet disconnected successfully' }
      if (backendResponseMessage) {
        result.message = backendResponseMessage
      }
      return result
    } catch (error) {
      console.error('❌ Error disconnecting wallet:', error)

      // Clear state even if disconnect fails
      this.wallet = null
      this.publicKey = null
      this.isConnected = false

      return { success: false, error: error.message }
    }
  }

  // Check wallet availability
  async checkWalletAvailability() {
    try {
      // Initialize if not already done
      if (!this.adapter) {
        await this.initialize()
      }

      return {
        available: this.adapter.available,
        adapter: this.adapter
      }
    } catch (error) {
      console.error('Error checking wallet availability:', error)
      return { available: false, error: error.message }
    }
  }

  // Legacy methods for compatibility with existing code
  async addWalletToAccount() {
    // This method is used by the component but not in wallet-adapter approach
    // We'll redirect it to verifySolanaWallet
    return await this.verifySolanaWallet()
  }

  async handleMobileWalletCallback() {
    try {
      console.log('=== HANDLING MOBILE WALLET CALLBACK (WALLET-ADAPTER) ===')
      console.log('Current URL:', window.location.href)
      console.log('Search params:', window.location.search)

      const urlParams = new URLSearchParams(window.location.search)
      const isSigningCallback = urlParams.get('phantom_sign_callback') === 'true'
      const isPhantomCallback = urlParams.get('phantom_callback') === 'true'

      // Handle signing callback first
      if (isSigningCallback) {
        console.log('📱 Handling Phantom signing callback...')
        return await this.handleSigningCallback(urlParams)
      }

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
            const sharedSecret = this.createSharedSecret(phantomEncryptionKey)
            const decryptedData = this.decryptData(data, nonce)

            if (decryptedData.public_key) {
              this.publicKey = decryptedData.public_key
              this.isConnected = true

              console.log('✅ Mobile wallet connected via encrypted callback:', this.publicKey)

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

      this.publicKey = publicKey
      this.isConnected = true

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

  async connectAndAddWallet() {
    // Legacy method - redirect to new approach
    const connectResult = await this.connectPhantomWallet()

    if (!connectResult.success) {
      return connectResult
    }

    if (connectResult.isMobile) {
      return connectResult
    }

    // For desktop, proceed with verification
    try {
      const verifyResult = await this.verifySolanaWallet()
      if (verifyResult.success) {
        return {
          success: true,
          publicKey: this.publicKey,
          wallet: this.wallet,
          message: verifyResult.message
        }
      } else {
        // Disconnect if verification failed
        await this.disconnect()
        return { success: false, error: verifyResult.error }
      }
    } catch (error) {
      await this.disconnect()
      return { success: false, error: error.message }
    }
  }
}

// Export the service instance
export const solanaWalletAdapterService = new SolanaWalletAdapterService()
