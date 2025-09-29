import { host } from '../../axios.config'

export async function loginWithEmailPassword(email, password) {
  const payload = { email, password }
  const { data } = await host.post('auth/login/', payload)
  return data
}

export async function logout() {
  await host.post('auth/logout/')
}


