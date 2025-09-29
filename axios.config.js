import { useTelegram } from '@/services/telegram'
import router from '@/router'
import axios from 'axios'

const { initData } = useTelegram()
const isDev = import.meta.env.DEV
const devToken = atob(import.meta.env.VITE_API_KEY || '') || 'test'
const authToken = (typeof initData === 'string' && initData.length > 0) ? initData : (isDev ? devToken : '')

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

const host = axios.create({
  baseURL: import.meta.env.VITE_APP_API,
  withCredentials: true,
  headers: {
    'X-Custom-Token': authToken,
    'X-CSRFToken': getCookie('csrftoken')
  },
})

host.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status
    if (status === 401 && router?.currentRoute?.value?.path !== '/login') {
      router.push('/login')
    }
    return Promise.reject(error)
  }
)

const tonapi = axios.create({
  baseURL: "https://tonapi.io/v2/",
  headers: {
    'Authorization': 'Bearer AHNKO56KDTDIYGIAAAAKPVWGBLOQ2J4Z6W4ZYIP35GPCI6BSG647XSPXK6YEJHY4MTVHRFA'
  },
})

// AEWHUKRJ7HSUPLYAAAACMXNEUNNESVHFOG34WL5K7V2N26432DQSWNSP3FM2B7G6W4MUHKQ

const toncenter = axios.create({
  baseURL: "https://toncenter.com/api/v3/",
})

export { host, tonapi, toncenter}
