import { host } from "../../axios.config";
import { useAppStore } from "@/stores/app";

export async function getUserProfile(retryCount = 0) {
  const maxRetries = 2;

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
    return response.data
  } catch (e) {
    console.error(`=== getUserProfile ERROR (attempt ${retryCount + 1}) ===`)
    console.error('Error in getUserProfile:', e)
    console.error('Response data:', e?.response?.data)
    console.error('Response status:', e?.response?.status)

    if (e?.response?.data?.error == 'User is blocked') {
      useAppStore().setBlocked(true)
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
        return {}
      }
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
        return {}
      }
    }

    console.error('=== getUserProfile ERROR END ===')
    return {}
  }
}

export async function getWallet() {
  try {
    console.log('Making request to user-wallet-info/')
    const response = await host.get('user-wallet-info/')
    console.log('✅ Wallet response:', response.data)
    return response.data
  } catch (e) {
    console.error('❌ Wallet error:', e)
    console.error('❌ Wallet response data:', e?.response?.data)
    console.error('❌ Wallet response status:', e?.response?.status)
    if (e?.response?.data?.error == 'User is blocked') {
      useAppStore().setBlocked(true)
    }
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
