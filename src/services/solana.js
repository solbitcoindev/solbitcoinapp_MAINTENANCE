// services/solana.js
import { host } from '../../axios.config'

// Solana Wallet integration
export class SolanaWalletService {
  constructor() {
    this.wallet = null
    this.publicKey = null
    this.isConnected = false
  }

  // Check if wallet is available
  async checkWalletAvailability() {
    if (typeof window !== 'undefined' && window.solana && window.solana.isPhantom) {
      return true
    }
    return false
  }

  // Connect to Solana wallet
  async connectWallet() {
    try {
      if (!window.solana || !window.solana.isPhantom) {
        throw new Error('Phantom wallet not found. Please install Phantom wallet.')
      }

      // Check if wallet is already connected
      if (window.solana.isConnected) {
        this.wallet = window.solana
        this.publicKey = window.solana.publicKey?.toString()
        this.isConnected = true

        return {
          success: true,
          publicKey: this.publicKey,
          wallet: this.wallet
        }
      }

      const response = await window.solana.connect()
      this.wallet = window.solana
      this.publicKey = response.publicKey.toString()
      this.isConnected = true

      return {
        success: true,
        publicKey: this.publicKey,
        wallet: this.wallet
      }
    } catch (error) {
      console.error('Error connecting to wallet:', error)
      return {
        success: false,
        error: error.message
      }
    }
  }

  // Sign message for wallet verification
  async signMessage(message) {
    try {
      if (!this.wallet || !this.isConnected) {
        throw new Error('Wallet not connected')
      }

      // Encode message as Uint8Array
      const encodedMessage = new TextEncoder().encode(message)

      // Sign the message
      const signature = await this.wallet.signMessage(encodedMessage, 'utf8')

      // Convert signature to base64 string
      const signatureString = btoa(String.fromCharCode.apply(null, signature.signature))

      return {
        success: true,
        signature: signatureString,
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

  // Add Solana wallet to user account (requires authentication)
  async addWalletToAccount() {
    try {
      // Check if user is authenticated
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        return {
          success: false,
          error: 'User must be logged in to add Solana wallet'
        }
      }

      // Check if wallet is connected
      if (!this.isConnected || !this.publicKey) {
        return {
          success: false,
          error: 'Wallet not connected'
        }
      }

      // Sign the public key as message
      const signResult = await this.signMessage(this.publicKey)
      if (!signResult.success) {
        return signResult
      }

      // Prepare request data according to API specification
      const requestData = {
        publicKey: this.publicKey,
        signature: signResult.signature
      }

      // Send to server
      const response = await host.post('add-solana-wallet/', requestData, {
        headers: {
          'Content-Type': 'application/json'
        }
      })

      return {
        success: true,
        data: response.data,
        message: 'Solana wallet added successfully'
      }
    } catch (error) {
      console.error('Error adding wallet to account:', error)

      // Handle specific error cases
      if (error.response?.status === 401) {
        return {
          success: false,
          error: 'Invalid signature. Please try again.'
        }
      } else if (error.response?.status === 400) {
        return {
          success: false,
          error: 'Invalid wallet data. Please check your wallet connection.'
        }
      } else if (error.response?.status === 403) {
        return {
          success: false,
          error: 'Authentication required. Please log in first.'
        }
      }

      return {
        success: false,
        error: error.message || 'Failed to add Solana wallet'
      }
    }
  }

  // Complete wallet connection and addition flow
  async connectAndAddWallet() {
    try {
      // Step 1: Connect wallet
      const connectResult = await this.connectWallet()
      if (!connectResult.success) {
        return connectResult
      }

      // Step 2: Add wallet to account
      const addResult = await this.addWalletToAccount()
      if (!addResult.success) {
        return addResult
      }

      return {
        success: true,
        publicKey: this.publicKey,
        message: addResult.message
      }
    } catch (error) {
      console.error('Error in connectAndAddWallet:', error)
      return {
        success: false,
        error: error.message
      }
    }
  }

  // Disconnect wallet
  disconnect() {
    this.wallet = null
    this.publicKey = null
    this.isConnected = false
  }
}

// Create singleton instance
export const solanaWalletService = new SolanaWalletService()
