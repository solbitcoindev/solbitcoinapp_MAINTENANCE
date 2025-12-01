import router from '@/router'
import axios from 'axios'

// const isDev = import.meta.env.DEV

function getCookie(name) {
var cookieValue = null;
if (document.cookie && document.cookie != '') {
    var cookies = document.cookie.split(';');
    for (var i = 0; i < cookies.length; i++) {
        var cookie = cookies[i].trim()
        if (cookie.substring(0, name.length + 1) == (name + '=')) {
            cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
            break;
        }
    }
}
return cookieValue;
}

const resolvedBaseURL = ((import.meta?.env?.VITE_APP_API && import.meta.env.VITE_APP_API.trim().length > 0)
  ? import.meta.env.VITE_APP_API
  : '/api/');

try {
  console.log('API base URL resolved to:', resolvedBaseURL)
  if (typeof window !== 'undefined') {
    window.API_BASE = resolvedBaseURL
  }
} catch (e) {
  console.log('Failed to expose API_BASE:', e?.message)
}

const host = axios.create({
  baseURL: resolvedBaseURL,
  withCredentials: true,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
})

try {
  console.log('Axios host created with baseURL:', host?.defaults?.baseURL)
} catch (e) {
  console.log('Failed to log host baseURL:', e?.message)
}

function getAuthToken() {
  try {
    const token = localStorage.getItem('auth_token')
    console.log('getAuthToken() - Retrieved token:', token)
    return token || null
  } catch (error) {
    console.error('getAuthToken() - Error:', error)
    return null
  }
}

function getAuthScheme() {
  try {
    const scheme = localStorage.getItem('auth_scheme') || 'Bearer'
    console.log('getAuthScheme() - Retrieved scheme:', scheme)
    return scheme
  } catch (error) {
    console.error('getAuthScheme() - Error:', error)
    return 'Bearer'
  }
}

// Refresh CSRF token dynamically per request (after login it may change)
host.interceptors.request.use((config) => {
  const csrf = getCookie('csrftoken')
  if (csrf) {
    config.headers['X-CSRFToken'] = csrf
  }
  const token = getAuthToken()
  const scheme = getAuthScheme()
  console.log('Request interceptor - Token:', token)
  console.log('Request interceptor - Scheme:', scheme)
  if (token) {
    const authHeader = `${scheme} ${token}`
    config.headers['Authorization'] = authHeader
    console.log('Request interceptor - Authorization header:', authHeader)
  } else {
    console.log('Request interceptor - No token found')
  }
  console.log('Request interceptor - Full headers:', config.headers)
  return config
})

// --- Логика автообновления токена ---
let isRefreshing = false
let subscribers = []

function onRefreshed(newToken) {
  subscribers.forEach((cb) => cb(newToken))
  subscribers = []
}

function addSubscriber(callback) {
  subscribers.push(callback)
}

host.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config
    const status = error?.response?.status

    // ПРИОРИТЕТНАЯ ПРОВЕРКА: Блокировка пользователя
    // Если пользователь заблокирован, НЕ очищаем токены и сразу редиректим на /preload
    const isUserBlocked = error?.response?.data?.error === 'User is blocked'
    
    if (isUserBlocked) {
      console.log('🚫 User is blocked - setting blocked state and redirecting to preload')
      // Импортируем store для установки блокировки
      const { useAppStore } = await import('@/stores/app')
      const app = useAppStore()
      app.setBlocked(true)
      
      // НЕ очищаем токены - пользователь должен оставаться "залогиненным" чтобы видеть Security Agent
      // DO NOT clear tokens - user should remain "logged in" to see Security Agent
      
      // Сразу редиректим на /preload где показывается Security Agent
      const currentPath = router?.currentRoute?.value?.path
      if (currentPath !== '/preload') {
        console.log('🔄 Redirecting blocked user to preload with Security Agent')
        router.push('/preload')
      }
      
      // Возвращаем ошибку, чтобы компоненты могли обработать её
      return Promise.reject(error)
    }

    // Если это не 401 или уже пробовали рефрешить → выбрасываем
    // Исключение: 403 с ошибкой невалидного токена тоже считаем критичной и обрабатываем ниже
    const isInvalid403 = status === 403 && (
      error?.response?.data?.code === 'token_not_valid' ||
      error?.response?.data?.detail?.includes('token') ||
      error?.response?.data?.detail?.includes('authentication')
    )

    if ((status !== 401 && !isInvalid403) || originalRequest._retry) {
      // Проверяем специфические ошибки
      const isUserNotFound = error?.response?.data?.code === 'user_not_found' ||
                            error?.response?.data?.detail === 'User not found'
      const isInvalidToken = error?.response?.data?.code === 'token_not_valid' ||
                            error?.response?.data?.detail?.includes('token') ||
                            error?.response?.data?.detail?.includes('authentication')

      // Обрабатываем только критические ошибки аутентификации
      const isCriticalAuthError = status === 401 || (status === 403 && isInvalidToken)

      // Проверяем, является ли это ошибкой Solana кошелька
      const isSolanaWalletError = (originalRequest?.url?.includes('add-solana-wallet') ||
                                   originalRequest?.url?.includes('solana-challenge') ||
                                   originalRequest?.url?.includes('delete-ton-wallet')) &&
                                 (status === 401 || status === 400 || status === 409) &&
                                 (error?.response?.data?.error === 'Invalid signature' ||
                                  error?.response?.data?.detail === 'Invalid signature' ||
                                  error?.response?.data?.error === 'invalid signature' ||
                                  error?.response?.data?.detail === 'invalid signature' ||
                                  error?.response?.data?.error?.includes('already') ||
                                  error?.response?.data?.detail?.includes('already') ||
                                  error?.response?.data?.error?.includes('wallet') ||
                                  error?.response?.data?.detail?.includes('wallet'))

      if (isUserNotFound) {
        // user_not_found НЕ является критической ошибкой - не очищаем токены
        console.log('User not found - this may be a server-side issue, not clearing tokens:', error?.response?.data)
      } else if (isSolanaWalletError) {
        // Ошибки Solana кошелька НЕ являются критическими ошибками аутентификации
        console.log('Solana wallet error - not clearing tokens, this is a wallet operation issue:', status, error?.response?.data)
        console.log('Request URL:', originalRequest?.url)
        console.log('Error details:', error?.response?.data)
        console.log('This is NOT an authentication failure - keeping user logged in')
      } else if (isCriticalAuthError) {
        const currentPath = router?.currentRoute?.value?.path
        console.log('Critical auth error, clearing tokens:', status, error?.response?.data)
        localStorage.removeItem('auth_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('auth_scheme')

        // Редирект на авторизацию только если мы не на странице авторизации
        if (currentPath !== '/auth') {
          console.log('🔄 Redirecting to auth due to critical auth error')
          router.push('/auth')
        } else {
          console.log('ℹ️ Already on auth page, skipping redirect')
        }
      } else {
        // Для остальных ошибок просто логируем
        console.log('Non-critical error:', status, error?.response?.data)
      }
      return Promise.reject(error)
    }

    originalRequest._retry = true

    if (isRefreshing) {
      // Ждём пока токен обновится
      return new Promise((resolve) => {
        addSubscriber((newToken) => {
          originalRequest.headers.Authorization = `Bearer ${newToken}`
          resolve(host(originalRequest))
        })
      })
    }

    isRefreshing = true

    try {
      const refreshToken = localStorage.getItem('refresh_token')
      if (!refreshToken) throw new Error('No refresh token')

      const { data } = await hostPublic.post('auth/token/refresh/', {
        refresh: refreshToken,
      })

      const newToken = data.access
      localStorage.setItem('auth_token', newToken)
      localStorage.setItem('auth_scheme', 'Bearer')

      // Обновляем заголовки глобально
      host.defaults.headers.common['Authorization'] = `Bearer ${newToken}`

      // Будим всех, кто ждал
      onRefreshed(newToken)

      // Обновляем заголовок оригинального запроса
      originalRequest.headers.Authorization = `Bearer ${newToken}`

      // Повторяем оригинальный запрос
      return host(originalRequest)
    } catch (err) {
      // Проверяем, не заблокирован ли пользователь при refresh
      const isUserBlocked = err?.response?.data?.error === 'User is blocked'
      
      if (isUserBlocked) {
        console.log('🚫 User is blocked during token refresh - setting blocked state')
        const { useAppStore } = await import('@/stores/app')
        const app = useAppStore()
        app.setBlocked(true)
        
        // НЕ очищаем токены при блокировке
        // DO NOT clear tokens on block
        
        // Редирект на /preload
        const currentPath = router?.currentRoute?.value?.path
        if (currentPath !== '/preload') {
          console.log('🔄 Redirecting blocked user to preload')
          router.push('/preload')
        }
        return Promise.reject(err)
      }
      
      // refresh не сработал → чистим
      console.log('Token refresh failed, clearing tokens:', err)
      // Очищаем токены при неудачном обновлении
      localStorage.removeItem('auth_token')
      localStorage.removeItem('refresh_token')
      localStorage.removeItem('auth_scheme')

      // Редирект на авторизацию только если мы не на странице авторизации
      const currentPath = router?.currentRoute?.value?.path
      if (currentPath !== '/auth') {
        console.log('🔄 Redirecting to auth due to token refresh failure')
        router.push('/auth')
      } else {
        console.log('ℹ️ Already on auth page, skipping redirect')
      }
      return Promise.reject(err)
    } finally {
      isRefreshing = false
    }
  }
)

// Conditionally attach Telegram token only if present and not a dev placeholder
// No Telegram token usage anymore

// TON and external services removed

// Public host without custom/CSRF headers for auth endpoints
const hostPublic = axios.create({
  baseURL: resolvedBaseURL,
  withCredentials: true,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
})

// Также пробрасываем CSRF для публичных (auth) запросов, если кука уже есть
hostPublic.interceptors.request.use((config) => {
  const csrf = getCookie('csrftoken')
  if (csrf) {
    config.headers['X-CSRFToken'] = csrf
  }
  // НЕ добавляем токен авторизации для публичных запросов (login, register)
  // Это может мешать логину с недействительным токеном
  return config
})

// Minimal TON API client (used in legacy code paths). Safe to keep even if unused.
const tonapi = axios.create({
  baseURL: 'https://tonapi.io/v2/',
  timeout: 15000,
})

export { host, hostPublic, tonapi }
