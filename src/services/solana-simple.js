// services/solana-simple.js
import { host } from '../../axios.config'
import bs58 from 'bs58'
import * as solanaWeb3 from '@solana/web3.js'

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
  }

  // Detect if user is on mobile device
  detectMobile() {
    if (typeof window === 'undefined') return false

    console.log('Mobile detection:', {
      userAgent: navigator.userAgent,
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
      isMobile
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

      if (walletName.toLowerCase() === 'phantom') {
        // Use simple Phantom deep link format
        console.log('🔑 Using simple Phantom deep link (no encryption)')
        deepLinkUrl = `https://phantom.app/ul/browse/${encodeURIComponent(window.location.origin)}`
        console.log('Using simple Phantom deep link:', deepLinkUrl)
      } else if (walletName.toLowerCase() === 'solflare') {
        // Use solflare:// protocol with dApp connection format
        deepLinkUrl = `solflare://v1/connect?redirect_link=${encodeURIComponent(window.location.href)}`
      } else {
        throw new Error(`Unsupported wallet: ${walletName}`)
      }

      // Try to open the deep link
      console.log('Opening deep link:', deepLinkUrl)
      window.location.href = deepLinkUrl

      return {
        success: true,
        message: `Opening ${walletName} app...`,
        wallet: walletName,
        isMobile: true
      }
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

        // Handle simple callback without encryption
        if (publicKey) {
          console.log('📱 Simple Phantom callback detected with public key:', publicKey)
          return await this.handleUnencryptedCallback(publicKey, session, signature)
        }

        // If no public key found, return error
        if (error || errorCode) {
          console.error('Phantom connection error:', { error, errorCode, errorMessage })
          return { success: false, error: `Phantom connection failed: ${errorMessage || error}` }
        }

        console.log('❌ No public key found in Phantom callback')
        return { success: false, error: 'No public key found in Phantom response' }
      }

      // If not a Phantom callback, check for other wallet types
      console.log('❌ No wallet connection data found')
      return { success: false, error: 'No wallet connection data found' }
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
            localStorage.setItem('solana_wallet_session', session)
          }

          // Clean up URL parameters
          const url = new URL(window.location)
          url.searchParams.delete('phantom_callback')
          url.searchParams.delete('publicKey')
          url.searchParams.delete('signature')
          url.searchParams.delete('session')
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

  // Add wallet to user account
  async addWalletToAccount() {
    try {
      console.log('Adding wallet to account...')

      if (!this.publicKey) {
        return { success: false, error: 'No public key available' }
      }

      const userId = getUserIdFromToken()
      console.log('User ID:', userId)

      const response = await fetch(`${host}/api/add-solana-wallet/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('auth_token')}`
        },
        body: JSON.stringify({
          public_key: this.publicKey,
          wallet_type: 'Phantom'
        })
      })

      if (!response.ok) {
        const errorData = await response.json()
        console.error('Failed to add wallet:', errorData)
        return { success: false, error: errorData.error || 'Failed to add wallet' }
      }

      const data = await response.json()
      console.log('Wallet added successfully:', data)
      return { success: true, data }
    } catch (error) {
      console.error('Error adding wallet to account:', error)
      return { success: false, error: error.message }
    }
  }

  // Connect and add wallet (desktop)
  async connectAndAddWallet() {
    try {
      console.log('Connecting to wallet...')

      // On mobile, use mobile connection method
      if (this.isMobile) {
        console.log('Mobile device detected, using mobile connection method')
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
      console.log('Connection response:', response)

      if (response.publicKey) {
        this.wallet = phantomProvider
        this.publicKey = response.publicKey.toString()
        this.isConnected = true

        console.log('Wallet connected successfully:', this.publicKey)

        // Add wallet to user account
        const addResult = await this.addWalletToAccount()
        if (addResult.success) {
          console.log('Wallet added to account successfully')
          return { success: true, publicKey: this.publicKey, wallet: this.wallet }
        } else {
          console.error('Failed to add wallet to account:', addResult.error)
          return { success: false, error: addResult.error }
        }
      } else {
        throw new Error('Failed to connect to wallet')
      }
    } catch (error) {
      console.error('Error connecting to wallet:', error)
      return { success: false, error: error.message }
    }
  }

  // Wait for Phantom to be available
  async waitForPhantom() {
    return new Promise((resolve) => {
      if (window.phantom?.solana || window.solana) {
        resolve()
        return
      }

      const checkPhantom = () => {
        if (window.phantom?.solana || window.solana) {
          resolve()
        } else {
          setTimeout(checkPhantom, 100)
        }
      }

      checkPhantom()
    })
  }

  // Disconnect wallet
  async disconnect() {
    try {
      console.log('Disconnecting wallet...')

      // Try to disconnect from backend first
      if (this.publicKey) {
        try {
          const response = await fetch(`${host}/api/delete-ton-wallet/`, {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${localStorage.getItem('auth_token')}`
            }
          })

          if (response.ok) {
            console.log('Wallet disconnected from backend')
          }
        } catch (error) {
          console.error('Error disconnecting from backend:', error)
        }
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

      console.log('Wallet disconnected successfully')
      return { success: true }
    } catch (error) {
      console.error('Error disconnecting wallet:', error)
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
}

// Export the service instance
export const solanaWalletService = new SolanaWalletService()
