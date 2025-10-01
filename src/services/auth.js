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

    // Анализируем токен если он есть
    if (data?.access) {
      try {
        const tokenParts = data.access.split('.');
        if (tokenParts.length === 3) {
          const payload = JSON.parse(atob(tokenParts[1]));
          console.log('🔍 Анализ полученного токена:')
          console.log('- User ID в токене:', payload.user_id || payload.sub || payload.id);
          console.log('- Username в токене:', payload.username);
          console.log('- Email в токене:', payload.email);
          console.log('- Токен истекает:', new Date(payload.exp * 1000).toLocaleString());
        }
      } catch (error) {
        console.log('Ошибка при анализе токена:', error);
      }
    }

    // Финальная проверка localStorage
    console.log('Final localStorage check:')
    console.log('- auth_token:', localStorage.getItem('auth_token'))
    console.log('- refresh_token:', localStorage.getItem('refresh_token'))
    console.log('- auth_scheme:', localStorage.getItem('auth_scheme'))

    console.log('=== LOGIN END ===')
    return data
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

// --- Регистрация ---
export async function register({ username, email, password, password2 }) {
  const payload = { username, email, password, password2 }
  const { data } = await hostPublic.post('auth/register/', payload)
  return data
}
