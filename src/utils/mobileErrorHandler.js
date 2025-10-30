// utils/mobileErrorHandler.js
// Утилита для обработки ошибок на мобильных устройствах

export function isMobileDevice() {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
}

export function handleMobileError(error, context = '') {
  console.error(`📱 Mobile Error [${context}]:`, error)

  // Специальная обработка для мобильных устройств
  if (isMobileDevice()) {
    // Проверяем, является ли это ошибкой сети
    if (error.code === 'NETWORK_ERROR' || error.message?.includes('network')) {
      console.log('📱 Network error on mobile device')
      return {
        type: 'network',
        message: 'Проблема с подключением к интернету',
        action: 'retry'
      }
    }

    // Проверяем, является ли это ошибкой токена
    if (error.response?.status === 401 || error.response?.status === 403) {
      console.log('📱 Auth error on mobile device')
      return {
        type: 'auth',
        message: 'Сессия истекла, требуется повторная авторизация',
        action: 'redirect_to_login'
      }
    }

    // Проверяем, является ли это ошибкой 404
    if (error.response?.status === 404) {
      console.log('📱 404 error on mobile device')
      return {
        type: 'not_found',
        message: 'Страница не найдена',
        action: 'redirect_to_home'
      }
    }
  }

  return {
    type: 'unknown',
    message: 'Произошла неизвестная ошибка',
    action: 'none'
  }
}

export function retryOnMobileError(error, retryFunction, maxRetries = 3) {
  if (!isMobileDevice()) {
    return Promise.reject(error)
  }

  const errorInfo = handleMobileError(error)

  if (errorInfo.action === 'retry' && maxRetries > 0) {
    console.log(`📱 Retrying on mobile device, attempts left: ${maxRetries}`)
    return new Promise((resolve) => {
      setTimeout(() => {
        retryFunction()
          .then(resolve)
          .catch((retryError) => {
            retryOnMobileError(retryError, retryFunction, maxRetries - 1)
              .then(resolve)
              .catch(() => resolve(null))
          })
      }, 2000) // Задержка 2 секунды перед повтором
    })
  }

  return Promise.reject(error)
}

export function setupMobileErrorHandling() {
  if (!isMobileDevice()) return

  // Обработка глобальных ошибок на мобильных устройствах
  window.addEventListener('error', (event) => {
    try {
      // Игнорируем пустые ошибки (часто от webkit после deeplink редиректа)
      if (!event || event.error == null) return
      // Игнорируем сетевые ошибки Safari вида TypeError: Load failed
      if (event.error && event.error.name === 'TypeError') return
      // Игнорируем служебные редиректы Phantom
      const href = (window && window.location && window.location.href) || ''
      if (href.includes('phantom_sign_callback') || href.includes('phantom_callback')) return
      console.error('📱 Global error on mobile:', event.error)
    } catch {}
  })

  // Обработка необработанных промисов на мобильных устройствах
  window.addEventListener('unhandledrejection', (event) => {
    try {
      // Игнорируем пустые причины
      if (!event || event.reason == null) return
      // Игнорируем сетевые ошибки Safari вида TypeError: Load failed
      if (event.reason && event.reason.name === 'TypeError') return
      const href = (window && window.location && window.location.href) || ''
      if (href.includes('phantom_sign_callback') || href.includes('phantom_callback')) return
      console.error('📱 Unhandled promise rejection on mobile:', event.reason)
    } catch {}
  })

  console.log('📱 Mobile error handling setup complete')
}
