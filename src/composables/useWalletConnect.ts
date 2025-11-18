import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useAppKit, useAppKitAccount, useAppKitProvider } from '@reown/appkit/vue'
import bs58 from 'bs58'
import { host } from '../../axios.config'
import { useAppStore } from '@/stores/app'

export function useWalletConnect() {
  const connected = ref(false)
  const publicKey = ref<string | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const app = useAppStore()

  // AppKit composables - MUST be called at setup() level, not inside functions
  // These composables use Vue lifecycle hooks and must be called during setup()
  let appKitModal: any = null
  let appKitAccount: any = null
  let appKitProvider: any = null
  let open: (() => void) | null = null
  let close: (() => void) | null = null
  const isAppKitReady = ref(false)

  // Try to initialize AppKit composables immediately (at setup level)
  try {
    appKitModal = useAppKit()
    appKitAccount = useAppKitAccount()
    appKitProvider = useAppKitProvider('solana')
    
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

  // Connect wallet through WalletConnect
  async function connectWalletConnect() {
    loading.value = true
    error.value = null

    try {
      console.log('🔗 Connecting via WalletConnect...')

      // Wait for AppKit to be ready before connecting
      const appKitReady = await waitForAppKit()
      if (!appKitReady || !open) {
        throw new Error('WalletConnect is not available. Please try again in a moment.')
      }

      console.log('✅ AppKit is ready, opening connection modal...')
      open()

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
              console.log('✅ Wallet connected! Address:', walletAddress)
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
            if (checkCount < maxChecks) {
              setTimeout(checkConnection, 500)
            } else {
              clearTimeout(timeout)
              reject(new Error('Failed to check connection: ' + (err as Error).message))
            }
          }
        }

        // Start checking after a short delay to allow modal to open
        setTimeout(checkConnection, 1000)
      })

      if (!accounts || accounts.length === 0) {
        throw new Error('No accounts received from wallet')
      }

      // Get first account (public key)
      const account = accounts[0]
      const pk = account.address || account.pubkey || (typeof account === 'string' ? account : null)

      if (!pk) {
        throw new Error('No public key found in account')
      }

      publicKey.value = pk
      connected.value = true

      console.log('✅ WalletConnect connected:', pk)

      // Verify with backend
      await verifyWithBackend()

      // Update app store
      app.setSolanaWallet({ 
        publicKey: pk, 
        isConnected: true,
        walletType: 'walletconnect'
      })

      // Save to localStorage
      localStorage.setItem('solana_wallet_connected', 'true')
      localStorage.setItem('solana_wallet_public_key', pk)
      localStorage.setItem('solana_wallet_type', 'walletconnect')

      loading.value = false
      return { publicKey: pk, connected: true }
    } catch (err: any) {
      loading.value = false
      error.value = err?.message || String(err)
      console.error('❌ WalletConnect connection error:', err)
      throw err
    }
  }

  // Verify wallet with backend (same as Phantom)
  async function verifyWithBackend() {
    try {
      if (!publicKey.value) {
        throw new Error('No public key available for verification')
      }

      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        throw new Error('User must be logged in to verify wallet')
      }

      const baseURL = host.defaults.baseURL

      // Step 1: Get challenge from backend
      console.log('🔐 Getting challenge from backend...')
      const challengeRes = await fetch(`${baseURL}solana-challenge/`, {
        headers: { 'Authorization': `Bearer ${authToken}` }
      })

      if (!challengeRes.ok) {
        throw new Error("Failed to get challenge from backend")
      }

      const { nonce } = await challengeRes.json()
      console.log('✅ Got challenge nonce:', nonce)

      // Step 2: Create challenge message (same format as Phantom)
      const timestamp = Date.now()
      const challenge = `Connect to SolBitcoin\nPublicKey: ${publicKey.value}\nNonce: ${nonce}\nTimestamp: ${timestamp}`
      const encoded = new TextEncoder().encode(challenge)

      // Step 3: Sign message using WalletConnect
      console.log('✍️ Signing challenge message with WalletConnect...')
      
      // Ensure AppKit provider is initialized
      if (!appKitProvider) {
        throw new Error('AppKit provider not available')
      }

      // Log provider structure for debugging
      console.log('🔍 AppKit provider structure:', {
        hasValue: !!appKitProvider.value,
        valueKeys: appKitProvider.value ? Object.keys(appKitProvider.value) : [],
        directKeys: Object.keys(appKitProvider),
        providerType: typeof appKitProvider
      })

      // Get wallet provider from AppKit provider
      // Try different ways to access walletProvider
      let walletProvider: any = null
      
      if (appKitProvider.value) {
        walletProvider = appKitProvider.value.walletProvider
      } else if (appKitProvider.walletProvider) {
        walletProvider = appKitProvider.walletProvider
      }

      console.log('🔍 Wallet provider structure:', {
        hasWalletProvider: !!walletProvider,
        walletProviderType: typeof walletProvider,
        hasValue: walletProvider?.value !== undefined,
        walletProviderKeys: walletProvider ? Object.keys(walletProvider) : []
      })

      if (!walletProvider) {
        throw new Error('Wallet provider not found in AppKit provider')
      }

      // Get the actual provider (might be a ref)
      const provider = walletProvider.value || walletProvider
      
      console.log('🔍 Provider structure:', {
        hasProvider: !!provider,
        providerKeys: provider ? Object.keys(provider) : [],
        hasSignMessage: provider?.signMessage !== undefined,
        signMessageType: typeof provider?.signMessage
      })
      
      // Check if provider has signMessage method
      if (!provider || !provider.signMessage) {
        console.error('❌ Provider structure details:', {
          provider,
          keys: provider ? Object.keys(provider) : [],
          hasSignMessage: provider?.signMessage !== undefined,
          providerType: typeof provider
        })
        throw new Error('Provider signMessage method not available')
      }

      // Sign message using wallet provider
      // Solana wallet provider signMessage expects Uint8Array and returns signature
      console.log('✍️ Calling provider.signMessage...')
      const signature = await provider.signMessage(encoded)

      if (!signature) {
        throw new Error('Failed to get signature from wallet')
      }

      // Signature from AppKit is Uint8Array, encode to base58
      const signatureBase58 = bs58.encode(signature)

      // Step 4: Send verification to backend
      const verificationData = {
        publicKey: publicKey.value,
        signatureBase58,
        challenge,
        nonce,
      }

      console.log('📤 Sending WalletConnect verification to backend:', {
        endpoint: `${baseURL}add-solana-wallet/`,
        publicKey: verificationData.publicKey,
        challenge: verificationData.challenge.substring(0, 100) + '...',
        nonce: verificationData.nonce,
        signatureLength: signatureBase58.length
      })

      const verifyRes = await fetch(`${baseURL}add-solana-wallet/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify(verificationData),
      })

      const result = await verifyRes.json()
      console.log('📥 WalletConnect backend verification response:', {
        status: verifyRes.status,
        ok: verifyRes.ok,
        result: result
      })

      if (!verifyRes.ok) {
        throw new Error(result?.error || result?.message || "Verification failed")
      }

      console.log('✅ WalletConnect backend verification successful')
      return result
    } catch (err: any) {
      console.error('❌ WalletConnect verification failed:', err)
      throw err
    }
  }

  // Sign message using WalletConnect
  async function signMessage(message: Uint8Array) {
    try {
      if (!publicKey.value) {
        throw new Error('Wallet not connected')
      }

      // Ensure AppKit provider is initialized
      if (!appKitProvider) {
        throw new Error('AppKit provider not available')
      }

      // Get wallet provider from AppKit provider
      const walletProvider = appKitProvider.value?.walletProvider || appKitProvider.walletProvider
      
      if (!walletProvider || !walletProvider.value) {
        throw new Error('Wallet provider not available')
      }

      const provider = walletProvider.value || walletProvider
      
      if (!provider.signMessage) {
        throw new Error('Provider signMessage method not available')
      }

      // Sign message using wallet provider
      const signature = await provider.signMessage(message)

      if (!signature) {
        throw new Error('Failed to sign message')
      }

      // Return signature as Uint8Array (AppKit returns Uint8Array)
      return signature
    } catch (err: any) {
      console.error('❌ Error signing message with WalletConnect:', err)
      throw err
    }
  }

  // Disconnect wallet
  async function disconnect() {
    try {
      console.log('🔌 Disconnecting WalletConnect wallet...')

      // First, try to disconnect from backend API
      try {
        const authToken = localStorage.getItem('auth_token')
        if (authToken) {
          const baseURL = host.defaults.baseURL
          const response = await fetch(`${baseURL}delete-ton-wallet/`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${authToken}`
            }
          })

          if (response.ok) {
            console.log('✅ Backend disconnect successful')
          } else {
            console.warn('⚠️ Backend disconnect failed:', response.status)
          }
        }
      } catch (backendError) {
        console.warn('⚠️ Backend disconnect failed:', backendError)
      }

      // Disconnect from WalletConnect
      try {
        // Close AppKit modal
        if (close) {
          close()
          // AppKit will handle disconnection automatically when modal closes
          console.log('✅ Disconnected from WalletConnect')
        } else {
          console.warn('⚠️ AppKit close function not available')
        }
      } catch (disconnectError) {
        console.warn('⚠️ WalletConnect disconnect error:', disconnectError)
      }

      // Clear local state
      connected.value = false
      publicKey.value = null

      // Clear localStorage
      localStorage.removeItem('solana_wallet_connected')
      localStorage.removeItem('solana_wallet_public_key')
      localStorage.removeItem('solana_wallet_type')

      // Update app store
      app.clearSolanaWallet()

      console.log('✅ WalletConnect wallet disconnected successfully')
    } catch (e: any) {
      console.error('❌ Error disconnecting WalletConnect wallet:', e)
      error.value = e.message || String(e)
      throw e
    }
  }

  // Check existing connection on mount
  async function checkExistingConnection() {
    try {
      const authToken = localStorage.getItem('auth_token')
      if (!authToken) {
        connected.value = false
        publicKey.value = null
        return
      }

      const isConnected = localStorage.getItem('solana_wallet_connected') === 'true'
      const storedPublicKey = localStorage.getItem('solana_wallet_public_key')
      const walletType = localStorage.getItem('solana_wallet_type')

      // Only restore if it's a WalletConnect wallet
      if (isConnected && storedPublicKey && walletType === 'walletconnect') {
        // Try to initialize AppKit connection first
        const appKitReady = await waitForAppKit(10, 200) // Shorter wait for check
        
        if (appKitReady && appKitAccount) {
          // Use AppKit account composable to get reactive state
          // appKitAccount is a RefImpl, so access .value first
          const accountValue = appKitAccount.value || appKitAccount
          const appKitIsConnected = accountValue?.isConnected
          const walletAddress = accountValue?.address
          
          if (appKitIsConnected && walletAddress) {
            const pk = walletAddress
          
            if (pk === storedPublicKey) {
              publicKey.value = pk
              connected.value = true
              console.log('✅ WalletConnect connection restored:', pk)
            } else {
              // Public key changed, clear state
              localStorage.removeItem('solana_wallet_connected')
              localStorage.removeItem('solana_wallet_public_key')
              localStorage.removeItem('solana_wallet_type')
              connected.value = false
              publicKey.value = null
            }
          } else {
            // AppKit not ready or not connected anymore, clear state
            localStorage.removeItem('solana_wallet_connected')
            localStorage.removeItem('solana_wallet_public_key')
            localStorage.removeItem('solana_wallet_type')
            connected.value = false
            publicKey.value = null
          }
        } else {
          // AppKit not ready, clear state
          localStorage.removeItem('solana_wallet_connected')
          localStorage.removeItem('solana_wallet_public_key')
          localStorage.removeItem('solana_wallet_type')
          connected.value = false
          publicKey.value = null
        }
      }
    } catch (error) {
      console.error('Error checking existing WalletConnect connection:', error)
      // Clear state on error
      localStorage.removeItem('solana_wallet_connected')
      localStorage.removeItem('solana_wallet_public_key')
      localStorage.removeItem('solana_wallet_type')
      connected.value = false
      publicKey.value = null
    }
  }

  onMounted(async () => {
    await checkExistingConnection()
  })

  return {
    connected,
    publicKey,
    loading,
    error,
    isAppKitReady,
    connectWalletConnect,
    signMessage,
    disconnect,
    verifyWithBackend,
  }
}

