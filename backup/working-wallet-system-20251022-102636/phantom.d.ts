// Types for Phantom Wallet Provider
export interface PhantomProvider {
  isPhantom: boolean
  isConnected: boolean
  publicKey: {
    toString: () => string
  } | null
  connect: (options?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString: () => string } }>
  disconnect: () => Promise<void>
  signMessage: (message: Uint8Array, encoding?: string) => Promise<{ signature: Uint8Array }>
  on: (event: string, callback: (data?: any) => void) => void
  removeAllListeners: (event: string) => void
}

declare global {
  interface Window {
    solana?: PhantomProvider
    phantom?: {
      solana?: PhantomProvider
    }
  }
}
