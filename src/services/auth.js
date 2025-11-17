// services/auth.js
import { host, hostPublic } from '../../axios.config'

// --- Логин ---
export async function loginWithIdentifierPassword(identifier, password) {
  console.log('=== LOGIN START ===')
  console.log('Identifier:', identifier)
  console.log('Password length:', password?.length)

  // Очищаем старые токены перед логином
  localStorage.removeItem('auth_token')
  localStorage.removeItem('refresh_token')
  localStorage.removeItem('auth_scheme')
  
  // Очищаем состояние кошелька при логине, чтобы избежать конфликтов
  // Состояние будет восстановлено из бекенда после загрузки user profile
  console.log('🧹 Clearing wallet state on login (will be restored from backend)')
  localStorage.removeItem('solana_wallet_connected')
  localStorage.removeItem('solana_wallet_public_key')

  const payload = { email: identifier, password }
  console.log('Login payload:', payload)

  try {
    console.log('Making login request to auth/login/')
    const { data } = await hostPublic.post('auth/login/', payload)
    console.log('Login request successful, response:', data)

  if (data?.access) {
    localStorage.setItem('auth_token', data.access)
    localStorage.setItem('auth_scheme', 'Bearer')
    console.log('Access token saved:', data.access)
    // Проверяем, что токен действительно сохранился
    const savedToken = localStorage.getItem('auth_token')
    console.log('Verification - Token after save:', savedToken)
  }
  if (data?.refresh) {
    localStorage.setItem('refresh_token', data.refresh)
    console.log('Refresh token saved:', data.refresh)
    // Проверяем, что refresh токен действительно сохранился
    const savedRefreshToken = localStorage.getItem('refresh_token')
    console.log('Verification - Refresh token after save:', savedRefreshToken)
  }
  if (!data?.access && data?.token) {
    localStorage.setItem('auth_token', data.token)
    localStorage.setItem('auth_scheme', data?.token_type || 'Bearer')
    console.log('Token saved (legacy format):', data.token)
    // Проверяем, что токен действительно сохранился
    const savedToken = localStorage.getItem('auth_token')
    console.log('Verification - Token after save (legacy):', savedToken)
  }

    console.log('Login response data:', data)

    // Анализируем токен и формируем унифицированный ответ вида:
    // { refresh: string, access: string, user_id: number }
    let derivedUserId = null
    if (data?.access) {
      try {
        const tokenParts = data.access.split('.')
        if (tokenParts.length === 3) {
          const payloadObj = JSON.parse(atob(tokenParts[1]))
          derivedUserId = payloadObj.user_id || payloadObj.sub || payloadObj.id || null
          console.log('🔍 Анализ полученного токена:')
          console.log('- User ID в токене:', derivedUserId)
          console.log('- Username в токене:', payloadObj.username)
          console.log('- Email в токене:', payloadObj.email)
          if (payloadObj.exp) {
            console.log('- Токен истекает:', new Date(payloadObj.exp * 1000).toLocaleString())
          }
        }
      } catch (error) {
        console.log('Ошибка при анализе токена:', error)
      }
    }

    // Обеспечиваем обязательные поля в возвращаемых данных
    const normalized = {
      access: data?.access || data?.token || null,
      refresh: data?.refresh || null,
      user_id: data?.user_id ?? derivedUserId ?? null,
    }

    // Финальная проверка localStorage
    console.log('Final localStorage check:')
    console.log('- auth_token:', localStorage.getItem('auth_token'))
    console.log('- refresh_token:', localStorage.getItem('refresh_token'))
    console.log('- auth_scheme:', localStorage.getItem('auth_scheme'))

    console.log('=== LOGIN END ===')
    return normalized
  } catch (error) {
    console.error('=== LOGIN ERROR ===')
    console.error('Error details:', error)
    console.error('Response data:', error?.response?.data)
    console.error('Response status:', error?.response?.status)
    console.error('=== LOGIN ERROR END ===')
    throw error
  }
}

// --- Логаут ---
export async function logout() {
  try {
    await host.post('auth/logout/')
  } catch (error) {
    console.warn('Logout request failed:', error)
  }
  localStorage.removeItem('auth_token')
  localStorage.removeItem('refresh_token')
  localStorage.removeItem('auth_scheme')
  
  // Очищаем состояние кошелька при выходе из аккаунта
  // чтобы предотвратить восстановление старого состояния при входе в новый аккаунт
  console.log('🧹 Clearing wallet state on logout')
  localStorage.removeItem('solana_wallet_connected')
  localStorage.removeItem('solana_wallet_public_key')
  localStorage.removeItem('solana_wallet_session')
  localStorage.removeItem('solana_wallet_type')
  localStorage.removeItem('phantom_session')
  localStorage.removeItem('phantom_shared_secret')
  localStorage.removeItem('phantom_encryption_keypair')
  localStorage.removeItem('dapp_encryption_public_key')
  localStorage.removeItem('phantom_encryption_public_key')
  
  // Очищаем sessionStorage
  sessionStorage.removeItem('phantom_encryption_keypair')
  sessionStorage.removeItem('phantom_callback_processed')
  
  return true
}

// --- Обновление токена ---
export async function refreshToken() {
  const refreshToken = localStorage.getItem('refresh_token')
  if (!refreshToken) {
    throw new Error('No refresh token available')
  }

  const payload = { refresh: refreshToken }
  const { data } = await hostPublic.post('auth/token/refresh/', payload)

  if (data?.access) {
    localStorage.setItem('auth_token', data.access)
    localStorage.setItem('auth_scheme', 'Bearer')
  }

  return data
}

// --- Периодическое обновление access токена каждые 5 минут ---
let refreshIntervalId = null

export function startTokenAutoRefresh() {
  // Уже запущено
  if (refreshIntervalId) return

  const REFRESH_EVERY_MS = 5 * 60 * 1000 // 5 минут

  const safeRefresh = async () => {
    try {
      const hasRefresh = !!localStorage.getItem('refresh_token')
      if (!hasRefresh) return
      await refreshToken()
    } catch (e) {
      // Если refresh упал, ничего не делаем здесь: перехватчик обработает редирект/очистку
      console.warn('Periodic refresh failed:', e?.response?.data || e?.message)
    }
  }

  // Немедленная попытка после старта приложения, чтобы продлить сессию
  safeRefresh()
  refreshIntervalId = setInterval(safeRefresh, REFRESH_EVERY_MS)
}

export function stopTokenAutoRefresh() {
  if (refreshIntervalId) {
    clearInterval(refreshIntervalId)
    refreshIntervalId = null
  }
}

// --- Регистрация ---
export async function register({ username, email, password, password2, referral_code }) {
  const payload = { username, email, password, password2 }
  if (referral_code) {
    payload.referral_code = referral_code
  }
  console.log('🔍 Register function called with:', { username, email, password: '***', password2: '***', referral_code: referral_code ? '***' : undefined })
  console.log('🔍 Sending to URL: auth/register/')
  try {
    const { data } = await hostPublic.post('auth/register/', payload)
    console.log('✅ Register success:', data)
    return data
  } catch (error) {
    console.error('❌ Register error:', error)
    console.error('❌ Error response:', error?.response?.data)
    throw error
  }
}


// --- Подтверждение email / запрос кода подтверждения ---
// Если передан только email → сервер отправит код на почту
// Если передан только code → сервер подтвердит email
let confirmEmailInProgress = false

export async function confirmEmail({ email, code }) {
  if (confirmEmailInProgress) {
    console.log('⚠️ ConfirmEmail already in progress, ignoring duplicate request')
    throw new Error('Email confirmation already in progress')
  }

  confirmEmailInProgress = true

  const payload = {}
  if (email) payload.email = email
  if (code) payload.code = code
  console.log('🔍 ConfirmEmail payload:', payload)
  console.log('🔍 Sending to URL: auth/confirm-email/')
  try {
    const { data } = await hostPublic.post('auth/confirm-email/', payload)
    console.log('✅ ConfirmEmail success:', data)
    return data
  } catch (error) {
    console.error('❌ ConfirmEmail error:', error)
    console.error('❌ Error response:', error?.response?.data)
    throw error
  } finally {
    confirmEmailInProgress = false
  }
}

// --- Запросить отправку кода на email ---
// Некоторые бэкенды используют тот же endpoint, но требуют только email.
// Если сервер вернёт 400 с ошибкой "Code is required", это значит, что отправка писем не настроена.
export async function requestEmailCode(email) {
  try {
    const { data } = await hostPublic.post('auth/confirm-email/', { email })
    return data
  } catch (error) {
    // Пробрасываем как есть для обработки в UI
    throw error
  }
}
