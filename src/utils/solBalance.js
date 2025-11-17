// Утилита для получения SOL баланса из localStorage (кеша)
// Используется вместо парсинга TON баланса

const BALANCE_CACHE_KEY_PREFIX = 'sol_balance_cache_'

/**
 * Получить ключ для кеша баланса
 * @param {string} publicKey - Публичный ключ кошелька
 * @returns {string} Ключ для localStorage
 */
export function getBalanceCacheKey(publicKey) {
  if (!publicKey) return null
  return `${BALANCE_CACHE_KEY_PREFIX}${publicKey}`
}

/**
 * Загрузить баланс SOL из кеша localStorage
 * @param {string} publicKey - Публичный ключ кошелька
 * @returns {number|null} Баланс в lamports или null, если не найден
 */
export function getSolBalanceFromCache(publicKey) {
  if (!publicKey) {
    return null
  }

  try {
    const cacheKey = getBalanceCacheKey(publicKey)
    const cached = localStorage.getItem(cacheKey)
    
    if (cached) {
      const { balance, timestamp } = JSON.parse(cached)
      
      // Используем кеш, если он не старше 6 часов (как интервал обновления)
      const cacheAge = Date.now() - timestamp
      const maxCacheAge = 21600000 // 6 часов
      
      if (cacheAge < maxCacheAge && balance !== null && balance !== undefined) {
        console.log('📦 Loading SOL balance from cache:', { 
          balance, 
          sol: balance / 10 ** 9,
          cacheAge: Math.round(cacheAge / 1000) + 's' 
        })
        return balance
      } else {
        console.log('⚠️ SOL balance cache expired or invalid:', { cacheAge, balance })
      }
    }
  } catch (e) {
    console.warn('⚠️ Failed to load SOL balance from cache:', e)
  }
  
  return null
}

/**
 * Получить SOL баланс в формате SOL (не lamports)
 * @param {string} publicKey - Публичный ключ кошелька
 * @returns {number} Баланс в SOL (0 если не найден)
 */
export function getSolBalanceInSol(publicKey) {
  const balance = getSolBalanceFromCache(publicKey)
  if (balance === null || balance === undefined) {
    return 0
  }
  return balance / 10 ** 9
}

