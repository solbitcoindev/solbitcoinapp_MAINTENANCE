export const TECH_MAINTENANCE = false
export const SOLANA_DEVNET = false
export const PHANTOM_VERIFICATION_NOTICE = false
export const WALLET_DISCONNECT_AFTER_UPDATE_ENABLED = true
export const MARKET_ENABLED = true
export const POWER_PLANT_ENABLED = true
export const TOPUP_ENABLED = true  // Когда true - кнопка TopUp в Wallet работает
export const TRADE_ENABLED_KW = false   // Когда true - кнопка Trade (kW) открывает Raydium
export const TRADE_ENABLED_SBTC = true // Когда true - кнопка Trade (sBTC) открывает Raydium
export const WHEEL_ENABLED = true // Когда true - кнопка Колеса фортуны доступна
export const ANNOUNCEMENT_BANNER_ENABLED = true  // Когда true - показывается AnnouncementBanner
export const DASHBOARD_ENABLED = false  // Когда true - клик на дашборд работает

// Контроль выводов на блокчейн и в приложение
// Флаги для kW токенов
export const BLOCKCHAIN_WITHDRAWAL_ENABLED_KW = false  // Когда true - вывод kW на блокчейн работает
export const INAPP_WITHDRAWAL_ENABLED_KW = true  // Когда true - перевод kW в In-App работает

// Флаги для sBTC токенов
export const BLOCKCHAIN_WITHDRAWAL_ENABLED_SBTC = true  // Когда true - вывод sBTC на блокчейн работает
export const INAPP_WITHDRAWAL_ENABLED_SBTC = true  // Когда true - перевод sBTC в In-App работает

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

