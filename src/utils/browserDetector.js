/**
 * Утилита для определения типа браузера на мобильных устройствах
 * Различает обычный мобильный браузер и крипто-браузер (например, Phantom)
 */

/**
 * Проверяет, является ли устройство мобильным
 * @returns {boolean}
 */
export function isMobileDevice() {
  if (typeof window === 'undefined') return false

  const userAgent = navigator.userAgent || navigator.vendor || window.opera
  const isMobileUserAgent = /android|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(userAgent.toLowerCase())

  // Проверяем размер экрана
  const isMobileScreen = window.screen && (window.screen.width <= 768 || window.screen.height <= 768)
  const isMobileViewport = window.innerWidth <= 768 || window.innerHeight <= 768

  return isMobileUserAgent || isMobileScreen || isMobileViewport
}

/**
 * Проверяет, является ли устройство десктопом
 * @returns {boolean}
 */
export function isDesktopDevice() {
  return !isMobileDevice()
}

/**
 * Проверяет, является ли браузер крипто-браузером (например, Phantom Mobile)
 * @returns {boolean}
 */
export function isCryptoBrowser() {
  if (typeof window === 'undefined') return false

  // Phantom Mobile Browser имеет window.phantom?.solana?.isPhantom или window.solana?.isPhantom
  const hasPhantomProvider = window.phantom?.solana?.isPhantom || window.solana?.isPhantom

  // Другие крипто-браузеры могут иметь специфичные признаки
  // Например, Trust Wallet, Coinbase Wallet и т.д.
  const userAgent = navigator.userAgent || ''
  const isTrustWallet = /trust/i.test(userAgent)
  const isCoinbaseWallet = /coinbase/i.test(userAgent)
  const isMetaMaskMobile = /metamask/i.test(userAgent)

  return hasPhantomProvider || isTrustWallet || isCoinbaseWallet || isMetaMaskMobile
}

/**
 * Проверяет, является ли браузер обычным мобильным браузером (не крипто-браузером)
 * @returns {boolean}
 */
export function isRegularMobileBrowser() {
  return isMobileDevice() && !isCryptoBrowser()
}

/**
 * Проверяет, нужно ли показывать уведомление о переходе в крипто-браузер
 * Показываем только если:
 * 1. Это мобильное устройство
 * 2. Это обычный браузер (не крипто-браузер)
 * 3. Пользователь не закрыл уведомление ранее (флаг в localStorage)
 * @param {boolean} forceShow - принудительно показать (игнорировать флаг в localStorage)
 * @returns {boolean}
 */
export function shouldShowCryptoBrowserNotification(forceShow = false) {
  // На десктопе не показываем
  if (isDesktopDevice()) {
    return false
  }

  // Если это крипто-браузер, не показываем
  if (isCryptoBrowser()) {
    return false
  }

  // Если это обычный мобильный браузер
  if (isRegularMobileBrowser()) {
    // Если принудительно показываем (например, при попытке покупки/пополнения), показываем всегда
    if (forceShow) {
      return true
    }

    // Проверяем флаг в localStorage
    try {
      const dismissed = localStorage.getItem('crypto_browser_notification_dismissed')
      return dismissed !== 'true'
    } catch (e) {
      console.warn('⚠️ Failed to check crypto browser notification flag:', e)
      return true // В случае ошибки показываем
    }
  }

  return false
}

/**
 * Сохраняет флаг о том, что пользователь закрыл уведомление
 */
export function dismissCryptoBrowserNotification() {
  try {
    localStorage.setItem('crypto_browser_notification_dismissed', 'true')
    console.log('✅ Crypto browser notification dismissed')
  } catch (e) {
    console.warn('⚠️ Failed to save crypto browser notification dismissal:', e)
  }
}

/**
 * Сбрасывает флаг уведомления (для тестирования)
 */
export function resetCryptoBrowserNotification() {
  try {
    localStorage.removeItem('crypto_browser_notification_dismissed')
    console.log('✅ Crypto browser notification flag reset')
  } catch (e) {
    console.warn('⚠️ Failed to reset crypto browser notification flag:', e)
  }
}
