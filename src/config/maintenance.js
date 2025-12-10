export const TECH_MAINTENANCE = false
export const SOLANA_DEVNET = false
export const PHANTOM_VERIFICATION_NOTICE = false
export const WALLET_DISCONNECT_AFTER_UPDATE_ENABLED = true
export const MARKET_ENABLED = true
export const POWER_PLANT_ENABLED = true

// Контроль выводов на блокчейн и в приложение
export const BLOCKCHAIN_WITHDRAWAL_ENABLED = true  // Когда true - вывод на блокчейн работает
export const INAPP_WITHDRAWAL_ENABLED = true  // Когда true - перевод в In-App работает

// Настройка домена для реферальных ссылок
// false - использовать тестовый домен https://testapp-gray-beta.vercel.app/
// true - использовать продакшн домен https://www.app.sbtc.mn/
export const USE_PRODUCTION_REFERRAL_DOMAIN = true

// Базовые URL для реферальных ссылок
export const REFERRAL_DOMAIN_TEST = 'https://testapp-gray-beta.vercel.app'
export const REFERRAL_DOMAIN_PROD = 'https://app.sbtc.mn'

// Функция для получения базового URL реферальных ссылок
export const getReferralBaseUrl = () => {
  return USE_PRODUCTION_REFERRAL_DOMAIN ? REFERRAL_DOMAIN_PROD : REFERRAL_DOMAIN_TEST
}

