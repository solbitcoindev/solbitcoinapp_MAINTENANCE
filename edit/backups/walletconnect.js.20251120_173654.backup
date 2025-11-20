export const walletConnectConfig = {
  projectId: '5c8684adcf84ce48e65b598c82beca5a',
  metadata: {
    name: 'SolBitcoin',
    description: 'SolBitcoin Mining Game',
    url: typeof window !== 'undefined' ? window.location.origin : 'https://solbitcoin.app',
    icons: typeof window !== 'undefined' ? [`${window.location.origin}/favicon.png`] : [],
    // Redirect configuration for mobile wallets
    // Конфигурация редиректа для мобильных кошельков
    // When wallet opens browser, it will redirect to our site
    // Когда кошелек открывает браузер, он будет редиректить на наш сайт
    redirect: {
      native: typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.host}` : 'https://solbitcoin.app',
      universal: typeof window !== 'undefined' ? window.location.origin : 'https://solbitcoin.app'
    }
  }
}

