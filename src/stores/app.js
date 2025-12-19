import { defineStore } from 'pinia'
import { host } from '../../axios.config'
import { useTabsStore } from './tabs'
import { getUserProfile, getWallet, getUserTimedNfts } from '@/services/user'
import router from '@/router'

export const useAppStore = defineStore('app', {
  state: () => ({
    loadingProgress: 0,
    wallet_info: {},
    timed_nfts: {},
    score: 0,
    roadmap: {},
    user: {},
    dashboard: {},
    dashboard_info: {},
    referal: {},
    stations: {},
    stationsNft: [],
    availableNftRentals: {},
    rentedNfts: [],
    rentOutNfts: [],
    rental_config: {},
    withdraw_config: {},
    gen_config: {},
    tasks: [],
    task_categ: [],
    wheel_prizes: [],
    boosters: [],
    staking: [],
    special_stake: [],
    staking_config: [],
    nfts: [],
    jettons: [],
    prices: {},
    solBalance: 0,
    isMining: false,
    power: 0,
    storage: 0,
    hashrate: [],
    miningTime: new Date(),
    pauseUpdate: false,
    showTutorial: false,
    blocked: false,
    kwPerTbtc: null,
    pancakeswap_tbtc: null,
    raydium_kw: null,
    raydium_fbtc: null,
    all_fbtc_tokens: null,
    burned_tbtc: [],
    solanaWallet: {
      publicKey: null,
      isConnected: false,
      walletType: null, // 'phantom' | 'walletconnect' | null
    },
    userProfileErrorCount: 0, // Счетчик ошибок при запросе user-profile
  }),
  actions: {
    setBlocked(bool) {
      this.blocked = bool
    },
    setLoadingProgress(progress) {
      if (progress > 100) {
        this.loadingProgress = 100
      } else if (progress < 0) {
        this.loadingProgress = 0
      } else {
        this.loadingProgress = progress
      }
    },
    async init() {
      try {
        console.log('🔄 App store: Getting roadmap items...')
        const roadmapResponse = await host.get('roadmap-items/')
        this.roadmap = roadmapResponse?.data
        console.log('✅ App store: Roadmap items received:', this.roadmap)
        console.log('📊 Roadmap items count:', Object.keys(this.roadmap || {}).length)
      } catch (e) {
        console.error('❌ App store: Error getting roadmap:', e)
        console.error('❌ Roadmap response data:', e?.response?.data)
        console.error('❌ Roadmap response status:', e?.response?.status)
        // Устанавливаем пустой объект при ошибке
        this.roadmap = {}
      }
      try {
        this.wallet_info = await getWallet()
      } catch (e) {
        console.error(e)
      }
      try {
        this.timed_nfts = await getUserTimedNfts()
      } catch (e) {
        console.error(e)
      }
      try {
        const fetched = await getUserProfile()
        const defaultUser = {
          has_orbital_station: false,
          has_hydro_station: false,
          orbital_first_owner: false,
          station_type: null,
          storage_level: 0,
          storage_limit: 0,
          engineer_level: 0,
          is_mining: false,
          energy: 0,
          power: 0,
          overheated_until: null,
          last_withdrawal_date: null,
          // Новые флаги/поля премиальных станций
          has_hydroelectric_power_plant_station: false,
          has_orbital_power_plant_station: false,
          has_singularity_reactor_station: false,
          has_proton_star_station: false,
          has_dark_matter_station: false,
          has_premium_station: false,
          premium_station_type: '',
          premium_station_asset: null,
          prev_station_energy: 0,
          prev_station_power: 0,
          prev_station_type: '',
          prev_station_storage_level: null,
          prev_station_generation_level: null,
          prev_station_engineer_level: null,
        }
        const mergedUser = { ...defaultUser, ...(fetched || {}) }
        // Обратная совместимость со старыми полями
        // has_hydro_station и has_orbital_station устанавливаются ТОЛЬКО когда премиальная станция АКТИВНА
        // (когда premium_station_type установлен), а не на основе флагов владения
        mergedUser.has_premium_station = !!mergedUser.premium_station_type
        // Обрабатываем premium_station_asset - может быть ID или объект
        if (mergedUser.premium_station_asset && typeof mergedUser.premium_station_asset === 'number') {
          mergedUser.premium_station_asset = { id: mergedUser.premium_station_asset }
        }
        if (mergedUser.premium_station_type === 'Hydroelectric Power Plant') {
          mergedUser.has_hydro_station = true
          mergedUser.has_orbital_station = false
        } else if (mergedUser.premium_station_type && ['Orbital Power Plant', 'Singularity Reactor', 'Proton Star', 'Dark Matter'].includes(mergedUser.premium_station_type)) {
          mergedUser.has_hydro_station = false
          mergedUser.has_orbital_station = true
        } else {
          // Если премиальная станция не активна, сбрасываем эти флаги
          // Они не должны влиять на отображение станции
          mergedUser.has_hydro_station = false
          mergedUser.has_orbital_station = false
        }
        this.user = mergedUser
      } catch (e) {
        console.error(e)
      }
      try {
        this.score = this.user?.energy || 0
      } catch (e) {
        console.error(e)
      }
      const hasSeenTutorial = localStorage.getItem('showTutorial')
      const registerDate = this.user?.register_date ? new Date(this.user.register_date).getTime() : null
      const hoursSinceRegistration = registerDate ? Math.abs(registerDate - new Date().getTime()) / 3600000 : null
      if (hoursSinceRegistration !== null && hoursSinceRegistration >= 48) {
        // Якщо пройшло більше 48 годин з моменту реєстрації
        localStorage.setItem('showTutorial', false)
        this.showTutorial = false
      } else if (hasSeenTutorial === null) {
        // Якщо значення в localStorage ще не встановлено
        localStorage.setItem('showTutorial', true)
        this.showTutorial = true
      } else {
        // Якщо значення вже є в localStorage
        if (hoursSinceRegistration < 0.016) {
          localStorage.setItem('showTutorial', true)
          this.showTutorial = true
        } else {
          this.showTutorial = hasSeenTutorial === 'true'
        }
      }
      this.power = this.user?.power || 0
      this.storage = this.user?.storage || 0
      this.isMining = !!this.user?.is_mining
      try {
        this.referal = (await host.get('referral-info/'))?.data
      } catch (e) {
        console.error(e)
      }
      try {
        this.stations = (await host.get('power-station-configs/'))?.data
      } catch (e) {
        console.error(e)
      }
      try {
        this.withdraw_config = this.stations?.withdraw_config
      } catch (e) {
        console.error(e)
      }
      try {
        this.gen_config = this.stations?.gen_configs
      } catch (e) {
        console.error(e)
      }
      try {
        this.rental_config = this.stations?.rental_config
      } catch (e) {
        console.error(e)
      }
      try {
        this.task_categ = (await host.get('tasks/task_categories/'))?.data
      } catch (e) {
        console.error(e)
      }
      try {
        this.boosters = (await host.get('tasks/boosters/'))?.data
      } catch (e) {
        console.error(e)
      }
      try {
        this.staking = (await host.get('user-stakings/'))?.data
      } catch (e) {
        console.error(e)
      }
      try {
        this.hashrate = (await host.get('hashrate-info/'))?.data
      } catch (e) {
        console.error(e)
      }
      // TON price fetching removed
    },
    async initUser() {
      console.log('🚀 App store: initUser() started')

      // Проверяем наличие токена перед инициализацией
      const token = localStorage.getItem('auth_token')
      if (!token) {
        console.log('⚠️ No auth token found, skipping user initialization')
        // Очищаем состояние кошелька, если нет токена
        this.clearSolanaWallet()
        return
      }

      try {
        console.log('🔄 App store: Getting wallet info...')
        this.wallet_info = await getWallet()
        console.log('🔄 App store: Wallet info received:', this.wallet_info)
      } catch (e) {
        console.error('❌ App store: Error getting wallet:', e)
      }
      try {
        this.timed_nfts = await getUserTimedNfts()
      } catch (e) {
        console.error(e)
      }
      try {
        const fetched = await getUserProfile()
        const defaultUser = {
          has_orbital_station: false,
          has_hydro_station: false,
          orbital_first_owner: false,
          station_type: null,
          storage_level: 0,
          storage_limit: 0,
          engineer_level: 0,
          is_mining: false,
          energy: 0,
          power: 0,
          overheated_until: null,
          last_withdrawal_date: null,
          has_hydroelectric_power_plant_station: false,
          has_orbital_power_plant_station: false,
          has_singularity_reactor_station: false,
          has_proton_star_station: false,
          has_dark_matter_station: false,
          has_premium_station: false,
          premium_station_type: '',
          premium_station_asset: null,
          prev_station_energy: 0,
          prev_station_power: 0,
          prev_station_type: '',
          prev_station_storage_level: null,
          prev_station_generation_level: null,
          prev_station_engineer_level: null,
        }
        const mergedUser = { ...defaultUser, ...(fetched || {}) }
        // Обратная совместимость со старыми полями
        // has_hydro_station и has_orbital_station устанавливаются ТОЛЬКО когда премиальная станция АКТИВНА
        // (когда premium_station_type установлен), а не на основе флагов владения
        // Обрабатываем premium_station_asset - может быть ID или объект
        if (mergedUser.premium_station_asset && typeof mergedUser.premium_station_asset === 'number') {
          mergedUser.premium_station_asset = { id: mergedUser.premium_station_asset }
        }
        if (mergedUser.premium_station_type === 'Hydroelectric Power Plant') {
          mergedUser.has_hydro_station = true
          mergedUser.has_orbital_station = false
        } else if (mergedUser.premium_station_type && ['Orbital Power Plant', 'Singularity Reactor', 'Proton Star', 'Dark Matter'].includes(mergedUser.premium_station_type)) {
          mergedUser.has_hydro_station = false
          mergedUser.has_orbital_station = true
        } else {
          // Если премиальная станция не активна, сбрасываем эти флаги
          // Они не должны влиять на отображение станции
          mergedUser.has_hydro_station = false
          mergedUser.has_orbital_station = false
        }
        mergedUser.has_premium_station = !!mergedUser.premium_station_type
        this.user = mergedUser

        // Синхронизируем состояние кошелька сразу после загрузки user profile
        // Бекенд является источником истины
        const backendWallet = this.user?.ton_wallet
        if (backendWallet) {
          // Бекенд имеет кошелек - синхронизируем состояние
          // ВАЖНО: Сохраняем walletType из localStorage, если он есть, чтобы не потерять тип подключения
          // IMPORTANT: Preserve walletType from localStorage if it exists, to not lose connection type
          const existingWalletType = localStorage.getItem('solana_wallet_type') || this.solanaWallet?.walletType || null
          this.setSolanaWallet({
            publicKey: backendWallet,
            isConnected: true,
            walletType: existingWalletType // Сохраняем walletType при синхронизации
          })
          localStorage.setItem('solana_wallet_connected', 'true')
          localStorage.setItem('solana_wallet_public_key', backendWallet)
          // Сохраняем walletType в localStorage, если он еще не сохранен
          if (existingWalletType && !localStorage.getItem('solana_wallet_type')) {
            localStorage.setItem('solana_wallet_type', existingWalletType)
          }
          console.log('✅ Wallet state synced from backend after user profile load:', {
            publicKey: backendWallet,
            walletType: existingWalletType
          })
        } else {
          // Бекенд не имеет кошелька - очищаем состояние
          this.clearSolanaWallet()
          localStorage.removeItem('solana_wallet_connected')
          localStorage.removeItem('solana_wallet_public_key')
          // НЕ удаляем walletType при очистке, так как он может быть нужен для следующего подключения
          // DON'T remove walletType on clear, as it may be needed for next connection
          console.log('✅ Wallet state cleared - backend has no wallet')
        }
      } catch (e) {
        console.error('❌ App store: Error getting user profile:', e)
        // Устанавливаем дефолтные значения пользователя при ошибке
        this.user = {
          has_orbital_station: false,
          has_hydro_station: false,
          orbital_first_owner: false,
          station_type: null,
          storage_level: 0,
          storage_limit: 0,
          engineer_level: 0,
          is_mining: false,
          energy: 0,
          power: 0,
          overheated_until: null,
          last_withdrawal_date: null,
          has_hydroelectric_power_plant_station: false,
          has_orbital_power_plant_station: false,
          has_singularity_reactor_station: false,
          has_proton_star_station: false,
          has_dark_matter_station: false,
          has_premium_station: false,
          premium_station_type: '',
          prev_station_energy: 0,
          prev_station_power: 0,
          prev_station_type: '',
          prev_station_storage_level: null,
          prev_station_generation_level: null,
          prev_station_engineer_level: null,
        }
        // При ошибке загрузки профиля очищаем состояние кошелька
        this.clearSolanaWallet()
        // ВАЖНО: При ошибке запроса НЕ меняем состояние майнинга
        // Майнинг контролируется бэкендом через mining.py, который работает независимо от фронтенда
        // Если запрос не удался, это не значит, что майнинг остановился - он продолжает работать в БД
        console.warn('⚠️ Failed to fetch user profile, keeping current mining state (mining continues on backend)', {
          previousMiningState: this.isMining,
          error: e.message,
          timestamp: new Date().toISOString()
        })
        return
      }

      // Сохраняем предыдущее состояние майнинга ПЕРЕД обновлением
      const previousMiningState = this.isMining

      this.score = this.user?.energy || 0
      this.power = this.user?.power || 0
      this.storage = this.user?.storage || 0

      const backendMiningState = !!this.user?.is_mining

      // ВАЖНО: Майнинг контролируется бэкендом через mining.py (работает каждые 3 секунды)
      // Фронтенд только отображает состояние из БД. Реальный майнинг работает независимо от фронтенда.
      // 
      // Защита от случайной остановки при синхронизации:
      // - Если майнинг был запущен, но бэкенд вернул false - НЕ меняем состояние на фронтенде
      // - Это защита от временных ошибок синхронизации (сеть, таймауты и т.д.)
      // - Если в БД is_mining=True, то mining.py продолжит майнить, даже если фронтенд не получил данные
      if (previousMiningState && !backendMiningState) {
        console.warn('⚠️ Mining was running but backend returned false - keeping mining state (mining continues on backend if DB has is_mining=True)', {
          user_id: this.user?.user_id,
          previousState: previousMiningState,
          backendState: backendMiningState,
          timestamp: new Date().toISOString()
        })
        // НЕ обновляем isMining, оставляем предыдущее состояние
        // Майнинг продолжает работать на бэкенде (mining.py проверяет БД каждые 3 секунды)
        // Это только визуальная защита - реальный майнинг контролируется бэкендом
      } else {
        // В остальных случаях синхронизируем состояние с бэкендом
        // Если бэкенд успешно вернул is_mining=false, значит в БД майнинг действительно остановлен
        if (previousMiningState !== backendMiningState) {
          console.log(`🔄 Mining state changed: ${previousMiningState} -> ${backendMiningState}`, {
            user_id: this.user?.user_id,
            timestamp: new Date().toISOString(),
            note: backendMiningState ? 'Mining started' : 'Mining stopped in DB'
          })
        }
        this.isMining = backendMiningState
      }

      try {
        this.stations = (await host.get('power-station-configs/'))?.data
        this.withdraw_config = this.stations?.withdraw_config || {}
        this.gen_config = this.stations?.gen_configs || []
        this.rental_config = this.stations?.rental_config || {}
      } catch (e) {
        console.error('❌ App store: Error getting station configs:', e)
      }
    },
    initScreen() {
      router.push('/')
      useTabsStore().setTab('home')
      useTabsStore().setCategory('energizer')
    },
    async initFriends() {
      this.user = await getUserProfile()
      if (!this.referal) {
        this.referal = (await host.get('referral-info/'))?.data
      }
    },
    async initTasks(param) {
      this.tasks = (
        await host.get(`tasks/user_tasks/${param ? '?task__categories=' + param : ''}`)
      )?.data
      return this.tasks
    },
    async initTaskCateg() {
      this.task_categ = (await host.get('tasks/task_categories/'))?.data
      return this.task_categ
    },
    async initBoosters() {
      this.hashrate = (await host.get('hashrate-info/'))?.data
      this.boosters = (await host.get('tasks/boosters/'))?.data
      return this.boosters
    },
    async initStaking() {
      this.staking = (await host.get('user-stakings/'))?.data
      this.special_stake = (await host.get('special-asics/'))?.data
      if (!this.staking_config.length) {
        this.staking_config = (await host.get('staking-configs/'))?.data
      }
    },
    async initWheel() {
      this.wheel_prizes = (await host.get('tasks/wheel_slots/'))?.data
    },
    setMining(bool) {
      this.isMining = bool
    },
    setOverheatedUntil(newValue) {
      if (this.user) {
        this.user.overheated_until = newValue
      }
    },
    setReferrals(referral) {
      this.referal = referral
    },
    setShowTutorial(bool) {
      this.showTutorial = bool
    },
    setPower(pow) {
      if (this.power !== pow) {
        this.power = pow
      }
    },
    setStorage(storage) {
      this.storage = storage
    },
    setDashboard(charts) {
      this.dashboard = charts
    },
    setDashboardInfo(info) {
      this.dashboard_info = info
    },
    setMiningTime(time) {
      this.miningTime = time
    },
    setSolBalance(sol) {
      this.solBalance = sol
    },
    // Получить SOL баланс из кеша localStorage
    getSolBalanceFromCache() {
      const publicKey = this.solanaWallet?.publicKey || this.user?.ton_wallet
      if (!publicKey) {
        return 0
      }

      try {
        const cacheKey = `sol_balance_cache_${publicKey}`
        const cached = localStorage.getItem(cacheKey)

        if (cached) {
          const { balance, timestamp } = JSON.parse(cached)
          const cacheAge = Date.now() - timestamp
          const maxCacheAge = 21600000 // 6 часов

          if (cacheAge < maxCacheAge && balance !== null && balance !== undefined) {
            return balance / 10 ** 9 // Возвращаем в SOL, не lamports
          }
        }
      } catch (e) {
        console.warn('⚠️ Failed to get SOL balance from cache:', e)
      }

      return 0
    },
    setStationsNft(station_nft) {
      this.stationsNft = station_nft
    },
    setAvailableRental(nfts) {
      this.availableNftRentals = nfts
    },
    setRentedNft(nfts) {
      this.rentedNfts = nfts
    },
    setRentOutNfts(nfts) {
      this.rentOutNfts = nfts
    },
    setNfts(nft) {
      this.nfts = nft
    },
    getAsicsFromStorage() {
      const asicsFromStorage = localStorage.getItem('all_asics')
      if (asicsFromStorage) {
        return JSON.parse(asicsFromStorage)
      }
      return []
    },
    clearAsicsCache() {
      localStorage.removeItem('all_asics')
    },
    setPrices(prices) {
      this.prices = prices
    },
    setJettons(jet) {
      this.jettons = jet
    },
    clearJettonsCache() {
      this.jettons = []
      localStorage.removeItem('last_jettons_address')
    },
    setPauseUpdate(bool) {
      this.pauseUpdate = bool
    },
    setScore(score) {
      if (this.score !== score) {
        this.score = score
      }
    },
    addScore(score = 0.1) {
      this.score += score
    },
    setRaydiumKw(price) {
      this.raydium_kw = price
    },
    setPancakeSwapTbtc(price) {
      this.pancakeswap_tbtc = price
    },
    setRaydiumFbtc(price) {
      this.raydium_fbtc = price
    },
    setKwPerTbtc(price) {
      this.kwPerTbtc = price
    },
    setAllFbtcTokens(count) {
      this.all_fbtc_tokens = count
    },
    setBurnedTbtc(num) {
      this.burned_tbtc = num
    },
    clearAllCaches() {
      this.jettons = []
      this.nfts = []
      this.rentedNfts = []
      this.rentOutNfts = []
      localStorage.removeItem('all_asics')
      localStorage.removeItem('last_jettons_address')
    },
    setSolanaWallet(walletInfo) {
      this.solanaWallet = {
        publicKey: walletInfo.publicKey,
        isConnected: walletInfo.isConnected,
        walletType: walletInfo.walletType || null,
      }
    },
    clearSolanaWallet() {
      this.solanaWallet = {
        publicKey: null,
        isConnected: false,
        walletType: null,
      }
    },
    incrementUserProfileErrorCount() {
      this.userProfileErrorCount += 1
      console.log(`⚠️ User profile error count: ${this.userProfileErrorCount}/3`)

      // Если достигли 3 ошибок подряд - разлогиниваем пользователя
      if (this.userProfileErrorCount >= 3) {
        console.error('❌ User profile failed 3 times in a row, logging out user')
        this.resetUserProfileErrorCount()
        this.logoutUser()
      }
    },
    resetUserProfileErrorCount() {
      this.userProfileErrorCount = 0
    },
    async logoutUser() {
      try {
        const { logout } = await import('@/services/auth')
        await logout()
        console.log('✅ User logged out due to repeated user-profile errors')
        // Редирект на страницу авторизации
        router.push('/auth')
      } catch (error) {
        console.error('❌ Error during logout:', error)
        // В любом случае очищаем токены и редиректим
        localStorage.removeItem('auth_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('auth_scheme')
        router.push('/auth')
      }
    },
  },
})
