// services/solana-wallet-adapter.js
import { host } from '../../axios.config'
import bs58 from 'bs58'
import {
  WalletAdapterNetwork,
  WalletNotConnectedError,
  WalletSignTransactionError
} from '@solana/wallet-adapter-base'
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom'

// Enhanced Solana Wallet Service using wallet-adapter
export class SolanaWalletAdapterService {
  constructor() {
    this.wallet = null
    this.publicKey = null
    this.isConnected = false
    this.isMobile = this.detectMobile()
    this.adapter = new PhantomWalletAdapter()
    this.pendingOperations = new Map()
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

  // Mobile connection - wallet-adapter handles deeplinks better
  async connectMobile() {
    try {
      console.log('📱 Connecting mobile wallet via adapter...')

      // Wallet-adapter automatically handles mobile deeplinks
      if (!this.adapter.connected) {
        await this.adapter.connect()
      }

      // For mobile, the connection might be asynchronous
      return {
        success: true,
        message: 'Opening Phantom app...',
        wallet: 'Phantom',
        isMobile: true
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

  // Universal verify function using wallet-adapter
  async verifySolanaWallet() {
    try {
      console.log('=== VERIFYING SOLANA WALLET (WALLET-ADAPTER) ===')

      // Check authentication
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        throw new Error('User must be logged in to verify Solana wallet')
      }

      // Wait for connection if needed (especially for mobile)
      if (!this.adapter.connected) {
        console.log('⏳ Waiting for wallet connection...')

        // Wait up to 30 seconds for mobile connection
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

      if (!this.adapter.connected || !this.adapter.publicKey) {
        throw new Error('Wallet not connected')
      }

      this.publicKey = this.adapter.publicKey.toString()
      this.isConnected = true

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
      const challenge = `Login to tbtc\nPublicKey: ${this.publicKey}\nNonce: ${nonce}\nTimestamp: ${timestamp}`
      console.log('Challenge message:', challenge)

      // Step 3: Sign the challenge message using wallet-adapter
      console.log('Step 3: Signing challenge message via adapter...')

      let signatureBase58
      try {
        const signature = await this.signMessage(challenge)
        signatureBase58 = bs58.encode(signature)
        console.log('✅ Signature Base58:', signatureBase58?.substring(0, 20) + '...')
      } catch (signError) {
        console.error('❌ Signing failed:', signError)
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
    // For wallet-adapter, this is handled automatically
    // Return a no-callback result to let normal flow continue
    return { success: false, noCallback: true }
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
