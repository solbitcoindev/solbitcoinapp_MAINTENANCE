import { host, hostPublic } from '../../axios.config'

export async function loginWithIdentifierPassword(identifier, password) {
  const payload = { username: identifier, email: identifier, password }
  const { data } = await hostPublic.post('auth/login/', payload)
  return data
}

export async function logout() {
  await host.post('auth/logout/')
}

export async function register({ username, email, password, password2 }) {
  const payload = { username, email, password, password2 }
  const { data } = await hostPublic.post('auth/register/', payload)
  return data
}


