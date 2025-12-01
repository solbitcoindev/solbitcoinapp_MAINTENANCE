import { host } from "../../axios.config";
import { useAppStore } from "@/stores/app";

export async function getUserProfile(retryCount = 0) {
  const maxRetries = 2;
  const appStore = useAppStore();

  try {
    const token = localStorage.getItem('auth_token')
    const scheme = localStorage.getItem('auth_scheme') || 'Bearer'
    console.log(`=== getUserProfile START (attempt ${retryCount + 1}) ===`)
    console.log('Making request to user-profile/ with token:', token ? token.substring(0, 20) + '...' : 'NOT FOUND')
    console.log('Auth scheme:', scheme)

    // Проверяем наличие токена перед запросом
    if (!token) {
      console.log('⚠️ No auth token found, returning empty user object')
      return {}
    }

    const response = await host.get('user-profile/')
    console.log('✅ User profile response:', response.data)
    console.log('✅ Response status:', response.status)
    console.log('=== getUserProfile SUCCESS ===')
    
    // Сбрасываем счетчик ошибок при успешном запросе
    appStore.resetUserProfileErrorCount()
    
    return response.data
  } catch (e) {
    console.error(`=== getUserProfile ERROR (attempt ${retryCount + 1}) ===`)
    console.error('Error in getUserProfile:', e)
    console.error('Response data:', e?.response?.data)
    console.error('Response status:', e?.response?.status)

    if (e?.response?.data?.error == 'User is blocked') {
      appStore.setBlocked(true)
      // НЕ очищаем токены при блокировке - пользователь должен оставаться "залогиненным"
      // DO NOT clear tokens on block - user should remain "logged in" to see Security Agent
      // Блокировка обрабатывается в axios interceptor, который редиректит на /preload
      return {}
    }

    // Специальная обработка для user_not_found с retry
    if (e?.response?.data?.code === 'user_not_found' || e?.response?.data?.detail === 'User not found') {
      console.log(`⚠️ User not found (attempt ${retryCount + 1}) - this may be a server-side synchronization issue`)

      if (retryCount < maxRetries) {
        console.log(`🔄 Retrying in 2 seconds... (${retryCount + 1}/${maxRetries})`)
        await new Promise(resolve => setTimeout(resolve, 2000))
        return getUserProfile(retryCount + 1)
      } else {
        console.log('⚠️ Max retries reached, returning empty user object instead of clearing tokens')
        console.error('=== getUserProfile ERROR END (user_not_found, max retries) ===')
        // user_not_found после всех retry считается как ошибка для счетчика
        appStore.incrementUserProfileErrorCount()
        return {}
      }
    }

    // Обработка ошибок токена - не считаем их как ошибки для счетчика, так как они обрабатываются отдельно
    if (e?.response?.status === 401 || e?.response?.status === 403) {
      const isTokenError = e?.response?.data?.code === 'token_not_valid' ||
                          e?.response?.data?.detail?.includes('token') ||
                          e?.response?.data?.detail?.includes('authentication')

      if (isTokenError) {
        console.log('⚠️ Token validation error, clearing tokens')
        localStorage.removeItem('auth_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('auth_scheme')
        // Ошибки токена не считаем для счетчика, так как они обрабатываются отдельно
        return {}
      }
    }

    // Для всех остальных ошибок увеличиваем счетчик
    // Это включает сетевые ошибки, 500, и другие ошибки бекенда
    appStore.incrementUserProfileErrorCount()
    
    console.error('=== getUserProfile ERROR END ===')
    return {}
  }
}

export async function getWallet() {
  try {
    const token = localStorage.getItem('auth_token')
    const scheme = localStorage.getItem('auth_scheme') || 'Bearer'

    console.log('=== getWallet START ===')
    console.log('Making request to user-wallet-info/ with token:', token ? token.substring(0, 20) + '...' : 'NOT FOUND')
    console.log('Auth scheme:', scheme)

    // Проверяем наличие токена перед запросом
    if (!token) {
      console.log('⚠️ No auth token found, cannot get wallet info')
      return null
    }

    const response = await host.get('user-wallet-info/')
    console.log('✅ Wallet response:', response.data)
    console.log('✅ Response status:', response.status)
    console.log('=== getWallet SUCCESS ===')
    return response.data
  } catch (e) {
    console.error('=== getWallet ERROR ===')
    console.error('Error in getWallet:', e)
    console.error('Response data:', e?.response?.data)
    console.error('Response status:', e?.response?.status)
    console.error('Response headers:', e?.response?.headers)

    if (e?.response?.data?.error == 'User is blocked') {
      useAppStore().setBlocked(true)
      // НЕ очищаем токены при блокировке - пользователь должен оставаться "залогиненным"
      // DO NOT clear tokens on block - user should remain "logged in" to see Security Agent
      // Блокировка обрабатывается в axios interceptor, который редиректит на /preload
      return null
    }

    // Специальная обработка для 404 - кошелек не найден
    if (e?.response?.status === 404) {
      console.log('⚠️ Wallet not found (404) - user may not have a wallet yet')
      console.log('This is normal for new users who haven\'t connected a wallet')
      console.log('User needs to connect Solana wallet through the wallet button')

      // Проверяем, подключен ли кошелек на фронтенде
      const solanaWallet = localStorage.getItem('solana_wallet_connected')
      const solanaPublicKey = localStorage.getItem('solana_wallet_public_key')

      if (solanaWallet === 'true' && solanaPublicKey) {
        console.log('⚠️ Solana wallet is connected on frontend but not linked to user account')
        console.log('User needs to complete wallet linking process')
      } else {
        console.log('ℹ️ No Solana wallet connected on frontend')
      }

      return null
    }

    // Обработка ошибок токена
    if (e?.response?.status === 401 || e?.response?.status === 403) {
      const isTokenError = e?.response?.data?.code === 'token_not_valid' ||
                          e?.response?.data?.detail?.includes('token') ||
                          e?.response?.data?.detail?.includes('authentication')

      if (isTokenError) {
        console.log('⚠️ Token validation error, clearing tokens')
        localStorage.removeItem('auth_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('auth_scheme')
        return null
      }
    }

    console.error('=== getWallet ERROR END ===')
    return null
  }
}

// Функция для получения адреса кошелька через API
export async function getWalletAddress() {
  try {
    const walletInfo = await getWallet()
    if (walletInfo && walletInfo.publicKey) {
      return walletInfo.publicKey
    }
    return null
  } catch (e) {
    console.error('Error getting wallet address:', e)
    return null
  }
}

export async function getUserTimedNfts() {
  try {
    console.log('Making request to user-timed-nfts/')
    const response = await host.get('user-timed-nfts/')
    console.log('✅ Timed NFTs response:', response.data)
    return response.data
  } catch (e) {
    console.error('❌ Timed NFTs error:', e)
    console.error('❌ Timed NFTs response data:', e?.response?.data)
    console.error('❌ Timed NFTs response status:', e?.response?.status)
    return null
  }
}
