import { host, hostPublic } from '../../axios.config'

export async function loginWithIdentifierPassword(identifier, password) {
  const payload = { username: identifier, email: identifier, password }
  const { data } = await hostPublic.post('auth/login/', payload)
  // Ожидаем токен/схему от бэка, сохраняем для Authorization
  try {
    // DRF SimpleJWT: access/refresh
    if (data?.access) {
      localStorage.setItem('auth_token', data.access)
      localStorage.setItem('auth_scheme', 'Bearer')
    }
    if (data?.refresh) {
      localStorage.setItem('refresh_token', data.refresh)
    }
    // Фоллбек: token/token_type
    if (!data?.access && data?.token) {
      localStorage.setItem('auth_token', data.token)
      localStorage.setItem('auth_scheme', data?.token_type || 'Bearer')
    }
  } catch (_) {}
  return data
}

export async function logout() {
  try {
    await host.post('auth/logout/')
  } catch {}
  try {
    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_scheme')
  } catch {}
  return true
}

export async function register({ username, email, password, password2 }) {
  const payload = { username, email, password, password2 }
  const { data } = await hostPublic.post('auth/register/', payload)
  return data
}


