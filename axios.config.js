import router from '@/router'
import axios from 'axios'

const isDev = import.meta.env.DEV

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

const resolvedBaseURL = isDev
  ? '/api/' // use Vite proxy in dev to keep cookies same-site
  : ((import.meta?.env?.VITE_APP_API && import.meta.env.VITE_APP_API.trim().length > 0)
    ? import.meta.env.VITE_APP_API
    : 'http://100.80.213.34:8000/api/');

const host = axios.create({
  baseURL: resolvedBaseURL,
  withCredentials: true,
  xsrfCookieName: 'csrftoken',
  xsrfHeaderName: 'X-CSRFToken',
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
})

// Refresh CSRF token dynamically per request (after login it may change)
host.interceptors.request.use((config) => {
  const csrf = getCookie('csrftoken')
  if (csrf) {
    config.headers['X-CSRFToken'] = csrf
  }
  return config
})

host.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status
    if ((status === 401 || status === 403) && router?.currentRoute?.value?.path !== '/login') {
      router.push('/login')
    }
    return Promise.reject(error)
  }
)

// Conditionally attach Telegram token only if present and not a dev placeholder
// No Telegram token usage anymore

// TON and external services removed

// Public host without custom/CSRF headers for auth endpoints
const hostPublic = axios.create({
  baseURL: resolvedBaseURL,
  withCredentials: true,
})

export { host, hostPublic }
