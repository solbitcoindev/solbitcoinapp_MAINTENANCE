<script setup>
import { useTabsStore } from '@/stores/tabs'
import { useAppStore } from '@/stores/app'
import { ref, computed, onMounted, watch, defineAsyncComponent } from 'vue'
import { useTelegram } from '@/services/telegram'
import { powerPlantsSheet, asicsSheet, gemsSheet } from '@/services/data'
import CraftStationModal from '@/components/CraftStationModal.vue'
import { host } from '../../axios.config'
import { useI18n } from 'vue-i18n'
import InfoModal from '@/components/InfoModal.vue'
import { getAsicData } from '@/utils/asics'
import { useScreen } from '@/composables/useScreen'
import { useRouter } from 'vue-router'
import _ from 'lodash'
const Success = defineAsyncComponent(() => import('@/assets/success.svg'))

const tab = useTabsStore()
const app = useAppStore()
const { tg } = useTelegram()
const { t } = useI18n()
const { width } = useScreen()
const router = useRouter()

// Tab selection: 'powerPlants', 'asics', 'boosters'
const selectedTab = ref('powerPlants')

// Filter selection: 'default', 'premium'
const selectedFilter = ref('default')

// Module-level cache to persist between component mounts
let moduleUserStations = []
let moduleCachedPowerPlantsAssets = []
let moduleCachedBoostAssets = []
let moduleActiveStationId = null

// Premium stations state (refs for reactivity)
const cachedPowerPlantsAssets = ref([])
const userStations = ref([])
// Initialize cachedAsicNfts with current data (like in MinerView)
const cachedAsicNfts = ref(_.concat(
  app?.nfts?.filter(el =>
    !app?.rentOutNfts?.some(item => item?.nft == el?.address) &&
    (el?.metadata?.name?.toLowerCase()?.includes('asic') || el?.metadata?.name?.toLowerCase()?.includes('sbt'))
  ) || [],
  app?.rentedNfts || []
))
const cachedBoostAssets = ref([])

// Loading flags to prevent duplicate requests (module-level to persist between mounts)
let isLoadingUserStations = false
let isLoadingPowerPlants = false
let isLoadingBoostAssets = false

// Cache timestamps to track when data was last loaded (module-level)
let lastUserStationsLoad = null
let lastPowerPlantsLoad = null
let lastBoostAssetsLoad = null

// Cache data hashes to detect changes (module-level)
let cachedUserStationsHash = null
let cachedPowerPlantsHash = null
let cachedBoostAssetsHash = null

// Helper function to create a simple hash of data
const createDataHash = (data) => {
  if (!data || !Array.isArray(data)) return null
  return JSON.stringify(data.map(item => ({
    id: item.id,
    status: item.status,
    is_active: item.is_active,
    station_type: item.station_type || item.asset_name || item.metadata?.station_type,
    purchase_time: item.purchase_time,
    boost_type: item.boost_type,
    boost_class: item.boost_class,
    is_enabled: item.is_enabled
  })))
}
const openBoostConditionsInfo = ref(false)
const boostConditionsInfoHtml = ref('')
const isProcessing = ref(false)
const processingType = ref('purchase') // 'purchase' | 'activate' | 'disable' | 'boost_activate' | 'boost_disable'
const stationActionSuccess = ref(false)
const stationActionMessage = ref('')
const openSwitchStationConfirm = ref(false)
const openDisableStationConfirm = ref(false)
const openDisconnectConfirm = ref(false)
const pendingStationToActivate = ref(null)
const boostActionSuccess = ref(false)
const boostActionMessage = ref('')

// Modal state
const showCraftModal = ref(false)
const craftModalKind = ref('mint')
const craftModalKw = ref('')
const craftModalTbtc = ref('')
const craftModalTime = ref('')

// Get all stations list
const allStations = computed(() => {
  return [...new Set(app.stations?.storage_configs?.map((el) => el?.station_type) || [])]
})

// Get active premium station item
const activePremiumStationItem = computed(() => {
  if (!app.user?.premium_station_type) return null
  if (!powerPlantsSheet || !Array.isArray(powerPlantsSheet)) return null
  return powerPlantsSheet.find(item => item.type === app.user.premium_station_type)
})

// Get current user station
const currentStation = computed(() => {
  // Если есть активная премиальная станция, возвращаем её название
  if (app.user?.premium_station_type) {
    return app.user.premium_station_type
  }
  return app.user?.station_type || 'Boiler house'
})

// Get station level
const currentStationLevel = computed(() => {
  // Если есть активная премиальная станция, используем маппинг уровня
  if (app.user?.premium_station_type) {
    const premiumMapping = {
      'Hydroelectric Power Plant': 5, // Nuclear power plant level
      'Orbital Power Plant': 6, // Thermonuclear power plant level
      'Singularity Reactor': 7, // Dyson Sphere level
      'Proton Star': 8, // Neutron star level
      'Dark Matter': 9, // Antimatter level
    }
    return premiumMapping[app.user.premium_station_type] || 5
  }

  // Иначе вычисляем уровень обычной станции
  const index = allStations.value.indexOf(app.user?.station_type || 'Boiler house')
  return index >= 0 ? index + 1 : 1
})

// Get station image path
const currentStationImage = computed(() => {
  if (app.user?.premium_station_type) {
    const imageMap = {
      'Hydroelectric Power Plant': 'Hydroelectric power plant.webp',
      'Orbital Power Plant': 'Orbital Power Plant.webp',
      'Singularity Reactor': 'Singularity Reactor.webp',
      'Proton Star': 'Proton Star.webp',
      'Dark Matter': 'Dark Matter.webp',
    }
    const imageName = imageMap[app.user.premium_station_type] || `${app.user.premium_station_type}.webp`
    return new URL(`../assets/${imageName}`, import.meta.url).href
  }
  if (app.user?.has_orbital_station) {
    return new URL(`../assets/Orbital Power Plant.webp`, import.meta.url).href
  }
  if (app.user?.has_hydro_station) {
    return new URL(`../assets/Hydroelectric power plant.webp`, import.meta.url).href
  }
  return new URL(`../assets/${currentStation.value}-${app.user?.storage_level || 3}.webp`, import.meta.url).href
})

// Get station image path for regular stations
const getStationImagePath = (stationType, storageLevel = 3) => {
  const imageMap = {
    'Boiler house': 'Boiler house',
    'Coal power plant': 'Coal power plant',
    'Thermal power plant': 'Thermal power plant',
    'Geothermal power plant': 'Geothermal power plant',
    'Nuclear power plant': 'Nuclear power plant',
    'Thermonuclear power plant': 'Thermonuclear power plant',
    'Dyson Sphere': 'Dyson Sphere',
    'Neutron star': 'Neutron star',
    'Antimatter': 'Antimatter',
    'Galactic core': 'Galactic core',
  }
  const baseName = imageMap[stationType] || stationType
  const imageName = `${baseName}-${storageLevel}.webp`
  return new URL(`../assets/${imageName}`, import.meta.url).href
}

// Get image path for premium stations (from market assets)
const imagePathGems = (path) => {
  if (!path) return null
  const com = computed(() => {
    // Remove @/ prefix if present
    const cleanPath = path.replace(/^@\//, '')
    const fileName = cleanPath.replace(/.*\//, '')
    return new URL(`../assets/market/${fileName}`, import.meta.url).href
  })
  return com
}

// Get image path for ASICs
const imagePathAsics = (asic) => {
  const com = computed(
    () => new URL(`../assets/asics/${asic?.toString().toUpperCase()}.webp`, import.meta.url).href,
  )
  return com
}

// Get rarity color
const getRarityColor = (rarity) => {
  switch ((rarity || '').toLowerCase()) {
    case 'rare':
      return '#009600'
    case 'epic':
      return '#0918E9'
    case 'legendary':
      return '#E98509'
    case 'mythic':
      return '#6B25A1'
    default:
      return '#323232'
  }
}

// Get owned ASIC image key
const getOwnedAsicImageKey = (ownedItem) => {
  const address = ownedItem?.nft || ownedItem?.address
  const nameFromSheet = address
    ? getAsicData(address, all_asics.value, asicsSheet, 'name')
    : null

  const rawName = ownedItem?.metadata?.name || nameFromSheet

  if (rawName) {
    return rawName.toUpperCase()
  }

  return 'ASIC S1'
}

// Get timed NFT data
const getTimedNftData = (item) => {
  return app.timed_nfts?.find(el => el.nft_address == (item.address ?? item.nft))
}

// Get all ASICs list
const all_asics = computed(() => {
  return app.nfts?.filter(el =>
    !app?.rentOutNfts?.some(item => item?.nft == el?.address) &&
    (el?.metadata?.name?.toLowerCase()?.includes('asic') || el?.metadata?.name?.toLowerCase()?.includes('sbt'))
  ) || []
})

// Update ASIC NFTs
const updateAsicNfts = () => {
  const filteredNfts = app?.nfts?.filter(el =>
    !app?.rentOutNfts?.some(item => item?.nft == el?.address) &&
    (el?.metadata?.name?.toLowerCase()?.includes('asic') || el?.metadata?.name?.toLowerCase()?.includes('sbt'))
  ) || []

  const rentedNfts = app?.rentedNfts || []

  const upd_nfts = _.concat(filteredNfts, rentedNfts)

  console.log('🔄 updateAsicNfts called:', {
    totalNfts: app?.nfts?.length || 0,
    filteredNfts: filteredNfts.length,
    rentedNfts: rentedNfts.length,
    totalUpd: upd_nfts.length,
    cached: cachedAsicNfts.value.length
  })

  // Always update, don't check JSON.stringify as it may fail with object references
  cachedAsicNfts.value = upd_nfts
}

// Get owned ASICs display
const ownedAsicsDisplay = computed(() => {
  const source = cachedAsicNfts.value || []
  console.log('📊 ownedAsicsDisplay computed:', {
    sourceLength: source.length,
    cachedLength: cachedAsicNfts.value.length,
    firstItem: source[0] ? {
      address: source[0].address || source[0].nft,
      name: source[0].metadata?.name
    } : null
  })
  return source.map((ownedItem, idx) => {
    const address = ownedItem?.nft || ownedItem?.address
    const nameFromSheet = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'name')
      : null
    const baseName = ownedItem?.metadata?.name || nameFromSheet || ''
    const normalizedName = baseName.replace(/\s+/g, '').toUpperCase()
    const sheetEntry = normalizedName
      ? asicsSheet.find(entry => entry.name.replace(/\s+/g, '').toUpperCase() === normalizedName)
      : null

    const rarityFallback = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'rarity')
      : null
    const hashRateFallback = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'hash_rate')
      : 0
    const speedFallback = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'speed')
      : 0
    const consumptionFallback = address
      ? getAsicData(address, all_asics.value, asicsSheet, 'consumption')
      : 0

    const resolvedName = sheetEntry?.name || baseName || `ASIC #${idx + 1}`
    const rarity = sheetEntry?.rarity || rarityFallback || 'Common'
    const hashRate = sheetEntry?.hash_rate ?? hashRateFallback ?? 0
    const speed = sheetEntry?.speed ?? speedFallback ?? 0
    const consumption = sheetEntry?.consumption ?? consumptionFallback ?? 0

    const imageKey = sheetEntry?.name
      ? sheetEntry.name.toUpperCase()
      : getOwnedAsicImageKey(ownedItem)

    return {
      item: ownedItem,
      idx,
      slot: idx + 1,
      name: resolvedName,
      rarity: rarity || 'Common',
      hashRate,
      speed,
      consumption,
      imageKey
    }
  })
})

// Fetch user stations
const activeStationId = ref(null)

const fetchUserStations = async (force = false) => {
  // Skip if already loading
  if (isLoadingUserStations) {
    console.log('⏳ User stations already loading, skipping...')
    return
  }

  // Check module-level cache first
  if (!force && moduleUserStations.length > 0) {
    const currentHash = createDataHash(moduleUserStations)
    if (currentHash === cachedUserStationsHash && lastUserStationsLoad) {
      console.log('✅ User stations already cached and unchanged, using module cache')
      // Restore from module cache
      userStations.value = [...moduleUserStations]
      activeStationId.value = moduleActiveStationId
      return
    }
  }

  // Also check ref cache
  if (!force && userStations.value && userStations.value.length > 0) {
    const currentHash = createDataHash(userStations.value)
    if (currentHash === cachedUserStationsHash && lastUserStationsLoad) {
      console.log('✅ User stations already cached and unchanged, skipping fetch')
      return
    }
  }

  isLoadingUserStations = true
  try {
    const response = await host.get('user-stations/')
    if (response.data && response.data.stations && Array.isArray(response.data.stations)) {
      const newHash = createDataHash(response.data.stations)

      // Only update if data actually changed
      if (newHash !== cachedUserStationsHash || force) {
        // Update both module cache and ref
        moduleUserStations = [...response.data.stations]
        userStations.value = [...response.data.stations]
        cachedUserStationsHash = newHash
        lastUserStationsLoad = Date.now()

        // Determine active station ID
        const activeStationFromBackend = response.data.active_station
        const currentUserStationType = app.user?.station_type || app.user?.premium_station_type
        
        if (activeStationFromBackend?.id) {
          // Backend provided active station ID
          moduleActiveStationId = activeStationFromBackend.id
          activeStationId.value = activeStationFromBackend.id
        } else if (activeStationFromBackend?.station_type && currentUserStationType) {
          // Backend provided station type - find matching station in list
          const activeStation = userStations.value.find(s => 
            s.station_type === activeStationFromBackend.station_type &&
            s.station_type === currentUserStationType
          )
          if (activeStation) {
            moduleActiveStationId = activeStation.id
            activeStationId.value = activeStation.id
          } else {
            moduleActiveStationId = null
            activeStationId.value = null
          }
        } else {
          // Fallback: find station by is_active flag, but verify it matches current user station type
          const activeStation = userStations.value.find(s => {
            if (s.is_active !== true) return false
            // Only consider it active if station type matches current user station type
            if (currentUserStationType && s.station_type !== currentUserStationType) {
              console.warn('⚠️ Station marked as active but type mismatch:', {
                stationId: s.id,
                stationType: s.station_type,
                userStationType: currentUserStationType
              })
              return false
            }
            return true
          })
          moduleActiveStationId = activeStation?.id || null
          activeStationId.value = activeStation?.id || null
        }

        console.log('📦 Loaded user stations:', userStations.value.map(s => ({
          id: s.id,
          type: s.station_type,
          status: s.status,
          is_active: s.is_active
        })))
        console.log('🔍 Active station ID:', activeStationId.value)
      } else {
        console.log('✅ User stations unchanged, using cached data')
      }
    } else {
      moduleUserStations = []
      userStations.value = []
      moduleActiveStationId = null
      activeStationId.value = null
      cachedUserStationsHash = null
      lastUserStationsLoad = Date.now()
    }
  } catch (error) {
    console.error('Ошибка при получении станций пользователя:', error)
    moduleUserStations = []
    userStations.value = []
    moduleActiveStationId = null
    activeStationId.value = null
  } finally {
    isLoadingUserStations = false
  }
}

// Get regular stations (default filter) - show user stations
const regularStations = computed(() => {
  if (!userStations.value || userStations.value.length === 0) {
    console.log('⚠️ No user stations available')
    return []
  }

  console.log('🔍 Filtering stations. Total:', userStations.value.length, 'Active station ID:', activeStationId.value)
  console.log('📋 All stations:', userStations.value.map(s => ({
    id: s.id,
    type: s.station_type,
    status: s.status,
    is_active: s.is_active
  })))

  // Filter all stations except building and active (active station is shown in the frame above)
  const currentUserStationType = app.user?.station_type || app.user?.premium_station_type
  
  const availableStations = userStations.value.filter((station) => {
    // Exclude building stations
    if (station.status === 'building') {
      console.log('🚫 Excluding station (building):', station.id, station.station_type)
      return false
    }

    // Exclude active station (it's already shown in the station-frame)
    // Check by activeStationId first (most reliable)
    if (activeStationId.value && station.id === activeStationId.value) {
      console.log('🚫 Excluding station (by activeStationId):', station.id, station.station_type)
      return false
    }
    
    // Check by is_active flag, but verify station type matches current user station type
    // This handles cases where is_active might be incorrectly set
    if (station.is_active === true) {
      // Only exclude if station type matches current user station type
      if (currentUserStationType && station.station_type === currentUserStationType) {
        console.log('🚫 Excluding station (by is_active, type matches):', station.id, station.station_type, 'status:', station.status)
        return false
      } else {
        // Station marked as active but type doesn't match - this is a data inconsistency
        // Include it in the list so user can see it
        console.warn('⚠️ Station marked as active but type mismatch, including in list:', {
          stationId: station.id,
          stationType: station.station_type,
          userStationType: currentUserStationType,
          is_active: station.is_active
        })
      }
    }

    console.log('✅ Including station:', station.id, station.station_type, 'status:', station.status, 'is_active:', station.is_active)
    return true
  })

  console.log('📊 Filtered stations count:', availableStations.length)

  return availableStations.map((station) => {
    // Get configs for this station type and level
    const storageConfig = app.stations?.storage_configs?.find(
      (el) => el?.station_type === station.station_type && el?.level === station.storage_level
    )
    const genConfig = app.stations?.gen_configs?.find(
      (el) => el?.station_type === station.station_type && el?.level === station.generation_level
    )

    return {
      id: station.id,
      type: station.station_type,
      storage: storageConfig?.storage_limit || 0,
      generation: genConfig?.generation_rate ? Math.round(genConfig.generation_rate) : 0,
      storage_level: station.storage_level,
      generation_level: station.generation_level,
      status: station.status,
      is_active: station.is_active || false,
      created_at: station.created_at,
    }
  })
})

// Get premium stations (premium filter) - show purchased stations
const premiumStations = computed(() => {
  // When premium filter is selected, show owned stations instead of shop
  if (selectedFilter.value === 'premium') {
    return ownedPowerPlantsDisplay.value
  }
  return []
})

// Fetch purchased premium stations
const fetchPowerPlantsAssets = async (force = false) => {
  // Skip if already loading
  if (isLoadingPowerPlants) {
    console.log('⏳ Power plants already loading, skipping...')
    return
  }

  // Check module-level cache first
  if (!force && moduleCachedPowerPlantsAssets.length > 0) {
    const currentHash = createDataHash(moduleCachedPowerPlantsAssets)
    if (currentHash === cachedPowerPlantsHash && lastPowerPlantsLoad) {
      console.log('✅ Power plants already cached and unchanged, using module cache')
      // Restore from module cache
      cachedPowerPlantsAssets.value = [...moduleCachedPowerPlantsAssets]
      return
    }
  }

  // Also check ref cache
  if (!force && cachedPowerPlantsAssets.value && cachedPowerPlantsAssets.value.length > 0) {
    const currentHash = createDataHash(cachedPowerPlantsAssets.value)
    if (currentHash === cachedPowerPlantsHash && lastPowerPlantsLoad) {
      console.log('✅ Power plants already cached and unchanged, skipping fetch')
      return
    }
  }

  isLoadingPowerPlants = true
  try {
    const response = await host.get('user-premium-stations/')
    if (response.data && Array.isArray(response.data)) {
      const newHash = createDataHash(response.data)

      // Only update if data actually changed
      if (newHash !== cachedPowerPlantsHash || force) {
        // Update both module cache and ref
        moduleCachedPowerPlantsAssets = [...response.data]
        cachedPowerPlantsAssets.value = [...response.data]
        cachedPowerPlantsHash = newHash
        lastPowerPlantsLoad = Date.now()
        console.log('📦 Loaded power plants:', cachedPowerPlantsAssets.value.length)
      } else {
        console.log('✅ Power plants unchanged, using cached data')
      }
    } else {
      moduleCachedPowerPlantsAssets = []
      cachedPowerPlantsAssets.value = []
      cachedPowerPlantsHash = null
      lastPowerPlantsLoad = Date.now()
    }
  } catch (error) {
    console.error('Ошибка при получении купленных премиальных станций:', error)
    moduleCachedPowerPlantsAssets = []
    cachedPowerPlantsAssets.value = []
  } finally {
    isLoadingPowerPlants = false
  }
}

// Computed для отображения купленных премиальных станций
const ownedPowerPlantsDisplay = computed(() => {
  if (!cachedPowerPlantsAssets.value || !Array.isArray(cachedPowerPlantsAssets.value) || cachedPowerPlantsAssets.value.length === 0) {
    return []
  }

  if (!powerPlantsSheet || !Array.isArray(powerPlantsSheet) || powerPlantsSheet.length === 0) {
    return []
  }

  return cachedPowerPlantsAssets.value.map((asset, idx) => {
    // Получаем название станции из asset_name или metadata
    const stationName = asset.asset_name || asset.metadata?.station_type || asset.metadata?.name || ''

    // Находим соответствующий powerPlantItem из powerPlantsSheet
    const powerPlantItem = powerPlantsSheet.find(item => item.type === stationName)

    // Проверяем, активна ли эта конкретная станция (по asset.id)
    // premium_station_asset может быть объектом {id: ...} или просто числом
    const activeAssetId = app.user?.premium_station_asset?.id || app.user?.premium_station_asset
    const isActive = activeAssetId === asset.id

    return {
      asset,
      powerPlantItem: powerPlantItem || null,
      idx,
      slot: idx + 1,
      name: stationName,
      is_active: isActive,
      purchase_time: asset.purchase_time,
    }
  })
})

// Get current station storage
const getCurrentStationStorage = () => {
  // Если есть активная премиальная станция, используем значения из UserProfile
  // (которые могут быть изменены через API или админку)
  if (app.user?.premium_station_type) {
    return Math.round(app.user?.storage_limit || 0)
  }

  // Иначе используем данные обычной станции
  if (!app.stations?.storage_configs) return 0
  const config = app.stations.storage_configs.find(
    (el) => el?.station_type === (app.user?.station_type || 'Boiler house') && el?.level === (app.user?.storage_level || 3)
  )
  return Math.round(config?.storage_limit || 0)
}

// Get current station generation
const getCurrentStationGeneration = () => {
  // Если есть активная премиальная станция, используем значения из UserProfile
  // (которые могут быть изменены через API или админку)
  if (app.user?.premium_station_type) {
    return app.user?.generation_rate ? Math.round(app.user.generation_rate) : 0
  }

  // Иначе используем данные обычной станции
  if (!app.stations?.gen_configs) return 0
  const config = app.stations.gen_configs.find(
    (el) => el?.station_type === (app.user?.station_type || 'Boiler house') && el?.level === (app.user?.generation_level || 3)
  )
  return config?.generation_rate ? Math.round(config.generation_rate) : 0
}

// Get current station fill time (storage / generation in hours)
const getCurrentStationFillTime = () => {
  const storage = getCurrentStationStorage()
  const generation = getCurrentStationGeneration()
  if (!generation || generation === 0) return '2h'
  const hours = storage / generation
  // Если меньше 1 часа, показываем в минутах
  if (hours < 1) {
    const minutes = Math.round(hours * 60)
    return `${minutes}m`
  }
  // Округляем до 1 знака после запятой, если не целое число
  const roundedHours = hours % 1 === 0 ? Math.round(hours) : Math.round(hours * 10) / 10
  return `${roundedHours}h`
}

// Get power plant stats (similar to MarketView)
const getPowerPlantStats = (powerPlantItem) => {
  if (!app.stations?.storage_configs || !app.stations?.gen_configs) {
    return {
      storage: powerPlantItem.storage || 0,
      generation: powerPlantItem.generation || 0,
      building: powerPlantItem.building || 0
    }
  }

  const storageConfig = app.stations.storage_configs.find(
    (el) => el.station_type == powerPlantItem.type && Number(el.level) === 1
  )
  const genConfig = app.stations.gen_configs.find(
    (el) => el.station_type == powerPlantItem.type && Number(el.level) === 1
  )

  const duration = storageConfig?.duration
  const buildingHours = duration ? '2h' : (powerPlantItem.building || '2h')

  return {
    storage: storageConfig?.storage_limit || powerPlantItem.storage || 0,
    generation: genConfig?.generation_rate ? Math.round(genConfig.generation_rate) : (powerPlantItem.generation || 0),
    building: buildingHours
  }
}

// Open disconnect confirmation modal
const openDisconnectModal = () => {
  // Если активна премиальная станция, открываем модальное окно для отключения премиальной станции
  if (app.user?.premium_station_type) {
    openDisableStationConfirm.value = true
  } else {
    openDisconnectConfirm.value = true
  }
}

// Handle disconnect confirmation
const handleDisconnectConfirm = async (event) => {
  const confirmed = event?.check || false
  openDisconnectConfirm.value = false
  if (confirmed) {
    // Directly call rollback-station API without opening CraftStationModal
    try {
      const res = await host.post('rollback-station/')
      if (res.status == 200) {
        // Wait a bit for backend to process
        await new Promise(resolve => setTimeout(resolve, 500))
        // Refresh user data to get updated building_until
        await app.initUser()
        // Refresh user stations data (force reload)
        if (selectedFilter.value === 'default') {
          await fetchUserStations(true)
        }
        // Update active station ID
        activeStationId.value = null
      }
    } catch (err) {
      console.error('Error rolling back station:', err)
    }
  }
}

// Get disconnect confirmation message
const getDisconnectConfirmationMessage = () => {
  const currentStation = app.user?.station_type || ''
  const message = t('modals.craft_station.message_renew', { station: currentStation })
  let formattedMessage = message
  if (currentStation) {
    formattedMessage = formattedMessage.replace(
      currentStation,
      `<span style="color: #ffc300; font-weight: bold;">${currentStation}</span>`
    )
  }
  return formattedMessage
}

// Close craft modal
const closeCraftModal = () => {
  showCraftModal.value = false
}

// Activate premium station
const activatePremiumStation = async (stationType, assetId) => {
  if (isProcessing.value) return

  // Проверяем, есть ли уже активная премиальная станция
  const currentActiveStation = app.user?.premium_station_type
  if (currentActiveStation && currentActiveStation !== stationType) {
    // Показываем модальное окно подтверждения
    pendingStationToActivate.value = { stationType, assetId }
    openSwitchStationConfirm.value = true
    return
  }

  // Если нет активной станции или это та же станция, активируем напрямую
  await executeActivatePremiumStation(stationType, assetId)
}

const executeActivatePremiumStation = async (stationType, assetId) => {
  if (isProcessing.value) return
  isProcessing.value = true
  processingType.value = 'activate'
  stationActionSuccess.value = false
  stationActionMessage.value = ''
  try {
    const resp = await host.post('enable-premium-station/', {
      station_type: stationType,
      asset_id: assetId
    })
    if (resp.status === 200) {
      stationActionSuccess.value = true
      const stationName = typeof stationType === 'string' ? stationType : (stationType?.stationType || stationType?.name || 'Premium power plant')
      stationActionMessage.value = t('premium_station.activate_success', { station: stationName }) || `Premium power plant ${stationName} activated`
      await app.initUser()
      await fetchPowerPlantsAssets(true) // Force reload after activation
      // Автоматически закрываем модальное окно через 3 секунды
      setTimeout(() => {
        stationActionSuccess.value = false
        isProcessing.value = false
        processingType.value = 'purchase'
        stationActionMessage.value = ''
      }, 3000)
    } else {
      isProcessing.value = false
      processingType.value = 'purchase'
    }
  } catch (err) {
    console.error('Activate premium station error:', err)
    isProcessing.value = false
    processingType.value = 'purchase'
  }
}

// Disable premium station
const disablePremiumStation = async () => {
  if (isProcessing.value) return
  openDisableStationConfirm.value = true
}

const executeDisablePremiumStation = async () => {
  if (isProcessing.value) return
  isProcessing.value = true
  processingType.value = 'disable'
  stationActionSuccess.value = false
  stationActionMessage.value = ''
  try {
    const resp = await host.post('disable-premium-station/')
    if (resp.status === 200) {
      stationActionSuccess.value = true
      stationActionMessage.value = t('premium_station.disable_success')
      await app.initUser()
      await fetchPowerPlantsAssets(true) // Force reload after disable
      // Автоматически закрываем модальное окно через 3 секунды
      setTimeout(() => {
        stationActionSuccess.value = false
        isProcessing.value = false
        processingType.value = 'purchase'
        stationActionMessage.value = ''
      }, 3000)
    } else {
      isProcessing.value = false
      processingType.value = 'purchase'
    }
  } catch (err) {
    console.error('Disable premium station error:', err)
    isProcessing.value = false
    processingType.value = 'purchase'
  }
}

const handleSwitchStationConfirm = async (event) => {
  const confirmed = event?.check || false
  openSwitchStationConfirm.value = false
  if (!confirmed || !pendingStationToActivate.value) {
    pendingStationToActivate.value = null
    return
  }
  if (!confirmed || !pendingStationToActivate.value) {
    pendingStationToActivate.value = null
    return
  }

  const stationToActivate = pendingStationToActivate.value
  const stationType = typeof stationToActivate === 'object' ? stationToActivate.stationType : stationToActivate
  const assetId = typeof stationToActivate === 'object' ? stationToActivate.assetId : null
  pendingStationToActivate.value = null

  // Сначала отключаем текущую станцию
  if (isProcessing.value) return
  isProcessing.value = true
  processingType.value = 'disable'
  stationActionSuccess.value = false
  stationActionMessage.value = ''

  try {
    // Отключаем текущую станцию
    const disableResp = await host.post('disable-premium-station/')
    if (disableResp.status === 200) {
      await app.initUser()
      await fetchPowerPlantsAssets(true) // Force reload after disable

      // Теперь активируем новую станцию
      processingType.value = 'activate'
      const activateResp = await host.post('enable-premium-station/', {
        station_type: stationType,
        asset_id: assetId
      })
      if (activateResp.status === 200) {
        stationActionSuccess.value = true
        stationActionMessage.value = t('premium_station.activate_success', { station: stationType }) || `Premium power plant ${stationType} activated`
        await app.initUser()
        await fetchPowerPlantsAssets(true) // Force reload after activation
        // Автоматически закрываем модальное окно через 3 секунды
        setTimeout(() => {
          stationActionSuccess.value = false
          isProcessing.value = false
          processingType.value = 'purchase'
          stationActionMessage.value = ''
        }, 3000)
      } else {
        isProcessing.value = false
        processingType.value = 'purchase'
      }
    } else {
      isProcessing.value = false
      processingType.value = 'purchase'
    }
  } catch (err) {
    console.error('Switch premium station error:', err)
    isProcessing.value = false
    processingType.value = 'purchase'
  }
}

const handleDisableStationConfirm = async (event) => {
  const confirmed = event?.check || false
  openDisableStationConfirm.value = false
  if (confirmed) {
    await executeDisablePremiumStation()
  }
}

const getSwitchConfirmationMessage = () => {
  const currentStation = app.user?.premium_station_type || ''
  const newStation = typeof pendingStationToActivate.value === 'object'
    ? pendingStationToActivate.value.stationType
    : pendingStationToActivate.value || ''
  const message = t('premium_station.switch_confirmation_message', {
    current: currentStation,
    new: newStation
  })
  let formattedMessage = message
  if (currentStation) {
    formattedMessage = formattedMessage.replace(
      currentStation,
      `<span style="color: #ffc300; font-weight: bold;">${currentStation}</span>`
    )
  }
  if (newStation) {
    formattedMessage = formattedMessage.replace(
      newStation,
      `<span style="color: #ffc300; font-weight: bold;">${newStation}</span>`
    )
  }
  return formattedMessage
}

const getDisableConfirmationMessage = () => {
  const currentStation = app.user?.premium_station_type || ''
  const message = t('premium_station.disable_confirmation_message', {
    station: currentStation
  })
  let formattedMessage = message
  if (currentStation) {
    formattedMessage = formattedMessage.replace(
      currentStation,
      `<span style="color: #ffc300; font-weight: bold;">${currentStation}</span>`
    )
  }
  return formattedMessage
}

// Convert class to rarity
const convertClassToRarity = (classRarity) => {
  if (!classRarity) return 'common'
  const classMap = {
    'class_1': 'mythic',
    'class_2': 'legendary',
    'class_3': 'epic',
    'class_4': 'rare',
  }
  return classMap[classRarity.toLowerCase()] || 'common'
}

// Get user station level
const userStationLevel = computed(() => {
  if (!app.user?.station_type) return null

  const STATION_LEVELS = [
    "Boiler house",
    "Coal power plant",
    "Thermal power plant",
    "Geothermal power plant",
    "Nuclear power plant",
    "Thermonuclear power plant",
    "Dyson Sphere",
    "Neutron star",
    "Antimatter",
    "Galactic core",
  ]

  let stationTypeToCheck = app.user.station_type
  if (app.user.premium_station_type) {
    const premiumMapping = {
      'Hydroelectric Power Plant': 'Nuclear power plant',
      'Orbital Power Plant': 'Thermonuclear power plant',
    }
    const mappedType = premiumMapping[app.user.premium_station_type]
    if (mappedType) {
      stationTypeToCheck = mappedType
    }
  }

  const stationIndex = STATION_LEVELS.indexOf(stationTypeToCheck)
  if (stationIndex === -1) return null

  return stationIndex + 1
})

// Check if disconnect button should be enabled (level 5+)
const canDisconnect = computed(() => {
  if (userStationLevel.value === null) return false
  return userStationLevel.value >= 5 // Nuclear power plant and higher
})

// Get user hashrate
const userHashrate = computed(() => {
  if (!app.user?.mining_farm_speed && app.user?.mining_farm_speed !== 0) return null
  return app.user.mining_farm_speed
})

// Check power plant level match
const checkPowerPlantLevelMatch = (benefit) => {
  if (!benefit || typeof benefit !== 'string') return false
  if (!benefit.includes('power_plant_lvl:')) return false
  if (userStationLevel.value === null) return false

  const match = benefit.match(/power_plant_lvl:\s*(\d+)-(\d+)/)
  if (!match) return false

  const minLevel = parseInt(match[1])
  const maxLevel = parseInt(match[2])
  return userStationLevel.value >= minLevel && userStationLevel.value <= maxLevel
}

// Check hashrate match
const checkHashrateMatch = (benefit) => {
  if (!benefit || typeof benefit !== 'string') return false
  if (!benefit.includes('gh_s:')) return false
  if (userHashrate.value === null) return false

  const plusMatch = benefit.match(/gh_s:\s*(\d+)\+/)
  if (plusMatch) {
    const minHashrate = parseFloat(plusMatch[1])
    return userHashrate.value >= minHashrate
  }

  const rangeMatch = benefit.match(/gh_s:\s*(\d+)-(\d+)/)
  if (rangeMatch) {
    const minHashrate = parseFloat(rangeMatch[1])
    const maxHashrate = parseFloat(rangeMatch[2])
    return userHashrate.value >= minHashrate && userHashrate.value <= maxHashrate
  }

  return false
}

// Get boost requirements
const getBoostRequirements = (owned) => {
  if (!owned.gemItem || !owned.gemItem.benefits) return { powerPlantLevel: null, hashrate: null }

  let powerPlantLevel = null
  let hashrate = null

  for (const benefit of owned.gemItem.benefits) {
    if (benefit.includes('power_plant_lvl:')) {
      const match = benefit.match(/power_plant_lvl:\s*(\d+)-(\d+)/)
      if (match) {
        powerPlantLevel = { min: parseInt(match[1]), max: parseInt(match[2]) }
      }
    } else if (benefit.includes('gh_s:')) {
      const plusMatch = benefit.match(/gh_s:\s*(\d+)\+/)
      if (plusMatch) {
        hashrate = { min: parseFloat(plusMatch[1]), max: Infinity }
      } else {
        const rangeMatch = benefit.match(/gh_s:\s*(\d+)-(\d+)/)
        if (rangeMatch) {
          hashrate = { min: parseFloat(rangeMatch[1]), max: parseFloat(rangeMatch[2]) }
        }
      }
    }
  }

  return { powerPlantLevel, hashrate }
}

// Get boosters rarity style
const getBoostersRarityStyle = (gemItem) => {
  if (gemItem?.buttonColor === 'gold') {
    return 'background: linear-gradient(270deg, #FEA400 0%, #FCD909 100%), #FFC300; color: #000000;'
  }
  if (gemItem?.buttonColor === 'purple') {
    return 'background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(152, 81, 236, 1) 50%, rgba(94, 124, 234, 1) 100%), #FFC300;'
  }
  if (gemItem?.buttonColor === 'blue') {
    return 'background: linear-gradient(270deg, rgba(49, 207, 255, 1) 0%, rgba(31, 255, 255, 1) 100%), #31CFFF; color: #000000;'
  }

  const rarity = convertClassToRarity(gemItem?.rarity)

  switch (rarity) {
    case 'mythic':
      return 'background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(94, 124, 234, 1) 100%);'
    case 'legendary':
      return 'background-color: #E98509;'
    case 'epic':
      return 'background-color: #0918E9;'
    case 'rare':
      return 'background-color: #009600;'
    case 'common':
    default:
      return 'background-color: #5D625E;'
  }
}

// Get boosters rarity text
const getBoostersRarityText = (gemItem) => {
  if (!gemItem) return ''
  const rarity = convertClassToRarity(gemItem.rarity)
  return t(`boosters_shop.${rarity}`) || t(`power_plants_shop.${rarity}`) || rarity
}

// Fetch boost assets
const fetchBoostAssets = async (force = false) => {
  // Skip if already loading
  if (isLoadingBoostAssets) {
    console.log('⏳ Boost assets already loading, skipping...')
    return
  }

  // Check module-level cache first
  if (!force && moduleCachedBoostAssets.length > 0) {
    const currentHash = createDataHash(moduleCachedBoostAssets)
    if (currentHash === cachedBoostAssetsHash && lastBoostAssetsLoad) {
      console.log('✅ Boost assets already cached and unchanged, using module cache')
      // Restore from module cache
      cachedBoostAssets.value = [...moduleCachedBoostAssets]
      return
    }
  }

  // Also check ref cache
  if (!force && cachedBoostAssets.value && cachedBoostAssets.value.length > 0) {
    const currentHash = createDataHash(cachedBoostAssets.value)
    if (currentHash === cachedBoostAssetsHash && lastBoostAssetsLoad) {
      console.log('✅ Boost assets already cached and unchanged, skipping fetch')
      return
    }
  }

  isLoadingBoostAssets = true
  try {
    const response = await host.get('user-boost-assets/')
    if (response.data && Array.isArray(response.data)) {
      const newHash = createDataHash(response.data)

      // Only update if data actually changed
      if (newHash !== cachedBoostAssetsHash || force) {
        // Update both module cache and ref
        moduleCachedBoostAssets = [...response.data]
        cachedBoostAssets.value = [...response.data]
        cachedBoostAssetsHash = newHash
        lastBoostAssetsLoad = Date.now()
        console.log('📦 Loaded boost assets:', cachedBoostAssets.value.length)
      } else {
        console.log('✅ Boost assets unchanged, using cached data')
      }
    } else {
      moduleCachedBoostAssets = []
      cachedBoostAssets.value = []
      cachedBoostAssetsHash = null
      lastBoostAssetsLoad = Date.now()
    }
  } catch (error) {
    console.error('Ошибка при получении купленных бустов:', error)
    moduleCachedBoostAssets = []
    cachedBoostAssets.value = []
  } finally {
    isLoadingBoostAssets = false
  }
}

// Get owned boosters display
const ownedBoostersDisplay = computed(() => {
  if (!cachedBoostAssets.value || !Array.isArray(cachedBoostAssets.value) || cachedBoostAssets.value.length === 0) {
    return []
  }

  if (!gemsSheet || !Array.isArray(gemsSheet) || gemsSheet.length === 0) {
    return []
  }

  const activeBoostKeys = new Set()

  const sortedAssets = [...cachedBoostAssets.value].sort((a, b) => {
    const timeA = new Date(a.purchase_time || 0).getTime()
    const timeB = new Date(b.purchase_time || 0).getTime()
    return timeB - timeA
  })

  const mapped = sortedAssets.map((boostAsset, idx) => {
    const rarityMap = {
      1: 'class_1',
      2: 'class_2',
      3: 'class_3',
      4: 'class_4',
    }
    const rarity = rarityMap[boostAsset.boost_class] || 'class_4'

    const gemItem = gemsSheet.find(item => {
      if (boostAsset.boost_type === 'jarvis' && item.type === 'Jarvis Bot') {
        return item.rarity === rarity
      } else if (boostAsset.boost_type === 'cryo' && item.type === 'Cryochamber') {
        return item.rarity === rarity
      } else if (boostAsset.boost_type === 'asic_manager' && item.type === 'ASIC Manager') {
        return item.rarity === rarity
      } else if (boostAsset.boost_type === 'magnit' && item.type === 'Magnetic ring') {
        return item.rarity === rarity
      } else if (boostAsset.boost_type === 'electrics' && item.type === 'Electrics') {
        return true
      }
      return false
    })

    let cleanName = boostAsset.name || ''
    cleanName = cleanName.replace(/\s*Class\s+\d+\s*/gi, '').trim()

    const conditionsMet = boostAsset.conditions_met || false
    const isEnabled = boostAsset.is_enabled !== undefined ? boostAsset.is_enabled : true
    const boostKey = `${boostAsset.boost_type}_${boostAsset.boost_class}`
    const isFirstOfTypeClass = !activeBoostKeys.has(boostKey)
    const isActive = (boostAsset.is_active !== undefined ? boostAsset.is_active : false) && isFirstOfTypeClass

    if (isActive) {
      activeBoostKeys.add(boostKey)
    }

    return {
      boostAsset,
      gemItem: gemItem || null,
      idx,
      slot: idx + 1,
      name: cleanName,
      boost_type: boostAsset.boost_type,
      boost_class: boostAsset.boost_class,
      is_active: isActive,
      is_enabled: isEnabled,
      conditions_met: conditionsMet,
      purchase_time: boostAsset.purchase_time,
    }
  })

  return mapped
})

// Get required level range
const getRequiredLevelRange = (currentLevel) => {
  const levelRanges = [
    { min: 1, max: 3 },
    { min: 4, max: 5 },
    { min: 6, max: 7 },
    { min: 8, max: 9 },
  ]

  for (const range of levelRanges) {
    if (currentLevel >= range.min && currentLevel <= range.max) {
      return range
    }
  }

  return null
}

// Get required hashrate range
const getRequiredHashrateRange = (currentHashrate, boostType) => {
  if (boostType === 'asic_manager') {
    if (currentHashrate >= 1 && currentHashrate < 300) {
      return { min: 1, max: 299 }
    } else if (currentHashrate >= 300 && currentHashrate < 1200) {
      return { min: 300, max: 1199 }
    } else if (currentHashrate >= 1200) {
      return { min: 1200, max: Infinity }
    }
  } else if (boostType === 'magnit') {
    if (currentHashrate >= 1 && currentHashrate < 250) {
      return { min: 1, max: 249 }
    } else if (currentHashrate >= 250 && currentHashrate < 600) {
      return { min: 250, max: 599 }
    } else if (currentHashrate >= 600) {
      return null
    }
  }

  return null
}

// Show boost conditions modal
const showBoostConditionsModal = (owned) => {
  const requirements = getBoostRequirements(owned)

  let message = ''

  if (requirements.powerPlantLevel) {
    const levelMatch = checkPowerPlantLevelMatch(`power_plant_lvl:${requirements.powerPlantLevel.min}-${requirements.powerPlantLevel.max}`)
    if (!levelMatch && userStationLevel.value !== null) {
      const requiredRange = getRequiredLevelRange(userStationLevel.value)
      const requiredLevelText = requiredRange ? `${requiredRange.min}-${requiredRange.max}` : 'N/A'

      message = `This booster is not designed for your current Power Plant level (Level ${userStationLevel.value}).\n\nThis booster requires Power Plant level <span style="background: #FCD909; color: #000; padding: 2px 6px; border-radius: 4px; font-weight: 500;">${requirements.powerPlantLevel.min}-${requirements.powerPlantLevel.max}</span>.\n\nYou need a booster designed for Power Plant level <span style="background: #FCD909; color: #000; padding: 2px 6px; border-radius: 4px; font-weight: 500;">${requiredLevelText}</span>.`
    }
  }

  if (requirements.hashrate) {
    const hashrateMatch = checkHashrateMatch(`gh_s:${requirements.hashrate.min}-${requirements.hashrate.max}`)
    if (!hashrateMatch && userHashrate.value !== null) {
      const requiredRange = getRequiredHashrateRange(userHashrate.value, owned.boost_type)

      if (message) message += '\n\n'

      if (owned.boost_type === 'magnit' && userHashrate.value >= 600) {
        message += `This booster is not designed for your current ASICs hashrate (${userHashrate.value.toFixed(1)} Gh/s).\n\nThis booster requires ASICs hashrate <span style="background: #FCD909; color: #000; padding: 2px 6px; border-radius: 4px; font-weight: 500;">${requirements.hashrate.min}-${requirements.hashrate.max} Gh/s</span>.\n\nA booster for your ASICs hashrate does not exist.`
      } else {
        const requiredHashrateText = requiredRange
          ? (requiredRange.max === Infinity
              ? `${requiredRange.min}+ Gh/s`
              : `${requiredRange.min}-${requiredRange.max} Gh/s`)
          : 'N/A'
        message += `This booster is not designed for your current ASICs hashrate (${userHashrate.value.toFixed(1)} Gh/s).\n\nThis booster requires ASICs hashrate <span style="background: #FCD909; color: #000; padding: 2px 6px; border-radius: 4px; font-weight: 500;">${requirements.hashrate.min}-${requirements.hashrate.max} Gh/s</span>.\n\nYou need a booster designed for ASICs hashrate <span style="background: #FCD909; color: #000; padding: 2px 6px; border-radius: 4px; font-weight: 500;">${requiredHashrateText}</span>.`
      }
    }
  }

  boostConditionsInfoHtml.value = message.replace(/\n/g, '<br>')
  openBoostConditionsInfo.value = true
}

// Handle boost conditions modal close
const handleBoostConditionsModalClose = (payload) => {
  openBoostConditionsInfo.value = false
  if (payload?.check) {
    // Переходим в boosters shop через router с query параметром
    router.push({ path: '/market', query: { openBoosters: 'true' } })
  }
}

// Toggle boost
const toggleBoost = async (boostAssetId) => {
  if (isProcessing.value) return

  // Определяем, активируем или деактивируем буст
  const boost = ownedBoostersDisplay.value.find(b => b.boostAsset.id === boostAssetId)
  const isActivating = !boost?.is_active || !boost?.is_enabled

  isProcessing.value = true
  processingType.value = isActivating ? 'boost_activate' : 'boost_disable'
  boostActionSuccess.value = false
  boostActionMessage.value = ''

  try {
    const response = await host.post('toggle-boost-asset/', {
      boost_asset_id: boostAssetId
    })

    if (response.status === 200) {
      boostActionSuccess.value = true
      const isEnabled = response.data.is_enabled
      boostActionMessage.value = isEnabled
        ? (t('boosters_shop.boost_activated') || 'Boost activated')
        : (t('boosters_shop.boost_deactivated') || 'Boost deactivated')

      await app.initUser()
      await fetchBoostAssets(true) // Force reload after toggle

      // Автоматически закрываем модальное окно через 3 секунды
      setTimeout(() => {
        boostActionSuccess.value = false
        isProcessing.value = false
        processingType.value = 'purchase'
        boostActionMessage.value = ''
      }, 3000)
    } else {
      isProcessing.value = false
      processingType.value = 'purchase'
    }
  } catch (error) {
    console.error('Error toggling boost:', error)
    isProcessing.value = false
    processingType.value = 'purchase'
  }
}

// Watch for filter changes to fetch assets
watch(selectedFilter, (newFilter) => {
  // Fetch only if data is not already cached (functions now check cache internally)
  if (newFilter === 'premium') {
    fetchPowerPlantsAssets() // Function will skip if already cached
  } else if (newFilter === 'default') {
    fetchUserStations() // Function will skip if already cached
  }
})

onMounted(() => {
  tab.setBackground('#0a1a2a')
  document.body.style.background = tab.background
  tg?.setHeaderColor(tab.background)
  console.log('🚀 AssetsView mounted, checking cache:', {
    nfts: app?.nfts?.length || 0,
    rentedNfts: app?.rentedNfts?.length || 0,
    userStationsCached: userStations.value?.length > 0,
    powerPlantsCached: cachedPowerPlantsAssets.value?.length > 0,
    boostAssetsCached: cachedBoostAssets.value?.length > 0
  })

  // Immediately update ASICs from current data (if available)
  updateAsicNfts()

  // Restore from module-level cache if available
  if (moduleUserStations.length > 0) {
    userStations.value = [...moduleUserStations]
    activeStationId.value = moduleActiveStationId
    if (!cachedUserStationsHash) {
      cachedUserStationsHash = createDataHash(moduleUserStations)
      lastUserStationsLoad = Date.now()
    }
    console.log('✅ Restored user stations from module cache:', moduleUserStations.length)
  }
  if (moduleCachedPowerPlantsAssets.length > 0) {
    cachedPowerPlantsAssets.value = [...moduleCachedPowerPlantsAssets]
    if (!cachedPowerPlantsHash) {
      cachedPowerPlantsHash = createDataHash(moduleCachedPowerPlantsAssets)
      lastPowerPlantsLoad = Date.now()
    }
    console.log('✅ Restored power plants from module cache:', moduleCachedPowerPlantsAssets.length)
  }
  if (moduleCachedBoostAssets.length > 0) {
    cachedBoostAssets.value = [...moduleCachedBoostAssets]
    if (!cachedBoostAssetsHash) {
      cachedBoostAssetsHash = createDataHash(moduleCachedBoostAssets)
      lastBoostAssetsLoad = Date.now()
    }
    console.log('✅ Restored boost assets from module cache:', moduleCachedBoostAssets.length)
  }

  // Load data in parallel for better performance
  const loadPromises = []

  // Load stations immediately if Power Plants tab is selected
  // Functions will skip if data is already cached and unchanged
  if (selectedTab.value === 'powerPlants') {
    if (selectedFilter.value === 'premium') {
      fetchPowerPlantsAssets() // Will skip if cached and unchanged
    } else if (selectedFilter.value === 'default') {
      fetchUserStations() // Will skip if cached and unchanged
    }
  }

  // Always initialize user data (needed for other data)
  const userDataPromise = app.initUser().then(() => {
    console.log('✅ User data initialized in onMounted')
    updateAsicNfts()
  })
  loadPromises.push(userDataPromise)

  // Load boost assets in parallel (doesn't depend on user data)
  // Will skip if cached and unchanged
  fetchBoostAssets()

  // Wait for all initial loads to complete
  Promise.all(loadPromises).catch(err => {
    console.error('Error loading initial data:', err)
  })
})

// Watch for tab changes to update ASICs and Boosters
watch(selectedTab, async (newTab) => {
  console.log('📑 Tab changed to:', newTab)
  if (newTab === 'powerPlants') {
    // Load stations immediately when switching to Power Plants tab
    // Functions will skip if data is already cached
    if (selectedFilter.value === 'premium') {
      fetchPowerPlantsAssets() // Uses cache if available
    } else if (selectedFilter.value === 'default') {
      fetchUserStations() // Uses cache if available
    }
  } else if (newTab === 'asics') {
    console.log('🔍 Switching to ASICs tab, current data:', {
      nfts: app?.nfts?.length || 0,
      rentedNfts: app?.rentedNfts?.length || 0,
      cached: cachedAsicNfts.value.length
    })
    // Immediately update ASICs from current data (show cached data first)
    updateAsicNfts()

    // Load data in parallel for better performance
    const loadPromises = []

    // Refresh user data (needed for nft_string)
    const userDataPromise = app.initUser().then(() => {
      console.log('✅ User data refreshed, loading ASICs from API')
    }).catch(err => {
      console.error('❌ Error refreshing user data:', err)
    })
    loadPromises.push(userDataPromise)

    // Load rented NFTs in parallel (if not already loaded)
    if (!app?.rentedNfts.length) {
      const rentedPromise = host.get("user-rented-nfts/").then((res) => {
        if (res.status == 200) {
          app.setRentedNft(res.data)
          updateAsicNfts()
        }
      }).catch(e => {
        console.error('Error loading rented NFTs:', e)
      })
      loadPromises.push(rentedPromise)
    }

    // After user data is loaded, load Solana assets
    userDataPromise.then(() => {
      if (app.user?.nft_string) {
        const assetsPromise = host.post("user-assets/",
          { nft_string: app.user.nft_string }
        ).then((response) => {
          console.log('user-assets response:', response.data)
          if (response.status === 200 && response.data) {
            app.setNfts(response.data)
            updateAsicNfts()
          } else {
            app.setNfts([])
            updateAsicNfts()
          }
        }).catch(e => {
          console.error('Error loading Solana assets:', e)
          console.error('Error details:', e.response?.data)
          app.setNfts([])
          updateAsicNfts()
        })
        loadPromises.push(assetsPromise)
      } else {
        app.setNfts([])
        updateAsicNfts()
      }
    })

    // Wait for all loads to complete
    Promise.all(loadPromises).then(() => {
      updateAsicNfts()
    }).catch(err => {
      console.error('Error loading ASICs data:', err)
      updateAsicNfts()
    })
  } else if (newTab === 'boosters') {
    // Load boost assets (function will skip if already cached)
    fetchBoostAssets() // Uses cache if available
    // Refresh user data in background
    app.initUser().catch(err => {
      console.error('Error refreshing user data:', err)
    })
  }
})

// Watch for nfts and rentedNfts changes to update ASICs
watch([() => app.nfts, () => app.rentedNfts], (newVals, oldVals) => {
  console.log('👀 NFTs or rentedNfts changed:', {
    newNfts: newVals[0]?.length || 0,
    newRented: newVals[1]?.length || 0,
    oldNfts: oldVals?.[0]?.length || 0,
    oldRented: oldVals?.[1]?.length || 0,
    selectedTab: selectedTab.value
  })
  if (selectedTab.value === 'asics') {
    // Immediately update ASICs from current data
    updateAsicNfts()
  }
}, { deep: true, immediate: true })
</script>

<template>
  <div class="assets-view">
    <!-- Toggle buttons: Power Plants / ASICs / Boosters -->
    <div class="assets-toggle-panel">
      <div class="assets-toggle-container">
        <button
          class="assets-toggle-btn"
          :class="{ active: selectedTab === 'powerPlants' }"
          @click="selectedTab = 'powerPlants'"
        >
          Power Plants
        </button>
        <button
          class="assets-toggle-btn"
          :class="{ active: selectedTab === 'asics' }"
          @click="selectedTab = 'asics'"
        >
          ASICs
        </button>
        <button
          class="assets-toggle-btn"
          :class="{ active: selectedTab === 'boosters' }"
          @click="selectedTab = 'boosters'"
        >
          Boosters
        </button>
      </div>
    </div>

    <!-- Power Plants Content -->
    <div v-if="selectedTab === 'powerPlants'" class="power-plants-content">
      <!-- Station Frame -->
      <div class="station-frame">
        <div class="station-frame-top">
          <div class="station-image-container">
            <div class="station-level-badge">LVL {{ currentStationLevel }}</div>
            <img :src="currentStationImage" :alt="currentStation" class="station-image" />
          </div>
          <div class="station-info">
            <h3 class="station-name">{{ currentStation }}</h3>
            <div class="station-details">
              <div class="station-detail-item">
                <img src="@/assets/storage.webp" width="12px" />
                <span class="station-detail-text">{{ getCurrentStationStorage() }} kW</span>
              </div>
              <div class="station-detail-item">
                <img src="@/assets/generation-upg_new.webp" width="12px" />
                <span class="station-detail-text">{{ getCurrentStationGeneration() }} kW/h</span>
              </div>
              <div class="station-detail-item">
                <img src="@/assets/time.webp" width="12px" />
                <span class="station-detail-text">{{ getCurrentStationFillTime() }}</span>
              </div>
            </div>
          </div>
        </div>
        <button
          class="disconnect-btn"
          :disabled="app.user?.premium_station_type ? false : !canDisconnect"
          @click="openDisconnectModal"
        >
          {{ app.user?.premium_station_type ? (t('premium_station.disable') || 'Disable') : 'Disconnect' }}
        </button>
      </div>

      <!-- Default/Premium Filter -->
      <div class="filter-toggle-panel">
        <div class="filter-toggle-panel-spacer"></div>
        <div class="filter-toggle-container">
          <button
            class="filter-toggle-btn"
            :class="{ active: selectedFilter === 'default' }"
            @click="selectedFilter = 'default'"
          >
            Default
          </button>
          <button
            class="filter-toggle-btn"
            :class="{ 'premium-active': selectedFilter === 'premium' }"
            @click="selectedFilter = 'premium'"
          >
            Premium
          </button>
        </div>
        <div class="filter-toggle-panel-right"></div>
      </div>

      <!-- Available Title -->
      <!-- <div class="available-title">
        <span>Available</span>
        <div class="info-icon">i</div>
      </div> -->

      <!-- Stations List -->
      <div class="stations-list">
        <!-- Default Stations -->
        <template v-if="selectedFilter === 'default'">
          <div class="boosters-shop-owned-boosters">
            <div
              v-for="station in regularStations"
              :key="station.id || station.type"
              class="boosters-shop-item"
            >
              <div class="boosters-shop-picture">
                <img :src="getStationImagePath(station.type, station.storage_level || 3)" :alt="station.type" class="boosters-shop-image" />
              </div>
              <div class="boosters-shop-info">
                <span class="boosters-shop-type">{{ station.type }}</span>
                <span class="boosters-shop-description" v-if="station.storage">
                  <img src="@/assets/storage.webp" width="12px" />
                  {{ station.storage || 0 }} kW
                </span>
                <span class="boosters-shop-description" v-if="station.generation">
                  <img src="@/assets/generation-upg_new.webp" width="12px" />
                  {{ station.generation || 0 }} kW/h
                </span>
                <span class="boosters-shop-description">
                  <img src="@/assets/time.webp" width="12px" />
                  2h
                </span>
              </div>
            </div>
            <div v-if="regularStations.length === 0" class="boosters-shop-empty-state">
              <p>{{ t('power_plants_shop.no_power_plants') || 'No stations yet' }}</p>
            </div>
          </div>
        </template>

        <!-- Premium Stations (Owned) -->
        <template v-if="selectedFilter === 'premium'">
          <div class="boosters-shop-owned-boosters">
            <template v-if="premiumStations && premiumStations.length > 0">
              <div class="boosters-shop-item"
                :class="{
                  'has-gold-stroke': owned.powerPlantItem?.hasGoldStroke,
                  'has-purple-stroke': owned.powerPlantItem?.hasPurpleStroke,
                  'has-blue-stroke': owned.powerPlantItem?.hasBlueStroke,
                  'power-plant-tall': ['Hydroelectric Power Plant', 'Orbital Power Plant', 'Singularity Reactor', 'Proton Star', 'Dark Matter'].includes(owned.powerPlantItem?.type)
                }"
                v-for="owned in premiumStations"
                :key="owned.asset.id">
                <div class="boosters-shop-picture">
                  <img v-if="owned.powerPlantItem?.imagePath" :src="imagePathGems(owned.powerPlantItem.imagePath)?.value" class="boosters-shop-image"
                    alt="Power Plant" />
                  <div v-else class="boosters-shop-icon">⚡</div>
                </div>
                <div class="boosters-shop-info">
                  <span class="boosters-shop-type">{{ owned.name }}</span>
                  <span v-if="owned.is_active" class="boosters-shop-active-label">
                    {{ t('premium_station.active') || 'Active' }}
                  </span>
                  <span v-else class="boosters-shop-inactive-label">
                    {{ t('premium_station.inactive') || 'Inactive' }}
                  </span>
                  <template v-if="owned.powerPlantItem">
                    <span class="boosters-shop-description" v-if="owned.powerPlantItem.engineers">
                      {{ t('power_plants_shop.engineers', { value: owned.powerPlantItem.engineers }) }}
                    </span>
                    <!-- Для премиум станций используем значения из metadata (которые могут быть изменены) -->
                    <span class="boosters-shop-description" v-if="owned.asset.metadata?.storage || getPowerPlantStats(owned.powerPlantItem).storage">
                      {{ t('power_plants_shop.storage', { value: owned.asset.metadata?.storage || getPowerPlantStats(owned.powerPlantItem).storage }) }}
                    </span>
                    <span class="boosters-shop-description" v-if="owned.asset.metadata?.generation || getPowerPlantStats(owned.powerPlantItem).generation">
                      {{ t('power_plants_shop.generation', { value: owned.asset.metadata?.generation || getPowerPlantStats(owned.powerPlantItem).generation }) }}
                    </span>
                  </template>
                  <template v-else>
                    <span class="boosters-shop-description" v-if="owned.asset.metadata?.engineers">
                      {{ t('power_plants_shop.engineers', { value: owned.asset.metadata.engineers }) }}
                    </span>
                    <span class="boosters-shop-description" v-if="owned.asset.metadata?.storage">
                      {{ t('power_plants_shop.storage', { value: owned.asset.metadata.storage }) }}
                    </span>
                    <span class="boosters-shop-description" v-if="owned.asset.metadata?.generation">
                      {{ t('power_plants_shop.generation', { value: owned.asset.metadata.generation }) }}
                    </span>
                  </template>
                </div>
                <button
                  v-if="owned.is_active"
                  class="boosters-shop-toggle-btn boost-active"
                  @click="disablePremiumStation()"
                  :disabled="isProcessing">
                  {{ t('premium_station.disable') || 'Disable' }}
                </button>
                <button
                  v-else
                  class="boosters-shop-toggle-btn boost-inactive-btn"
                  @click="activatePremiumStation(owned.name, owned.asset.id)"
                  :disabled="isProcessing">
                  {{ t('premium_station.activate') || 'Activate' }}
                </button>
                <span v-if="owned.powerPlantItem" class="boosters-shop-tag"
                  :style="owned.powerPlantItem?.rarity === 'special'
                    ? 'background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(152, 81, 236, 1) 50%, rgba(94, 124, 234, 1) 100%);'
                    : owned.powerPlantItem?.rarity === 'common' && owned.powerPlantItem?.rarityColor === 'gray'
                      ? 'background-color: #5D625E;'
                      : owned.powerPlantItem?.rarity === 'rare' && owned.powerPlantItem?.rarityColor === 'green'
                        ? 'background-color: #009600;'
                        : owned.powerPlantItem?.rarity === 'epic' && owned.powerPlantItem?.rarityColor === 'blue'
                          ? 'background-color: #0918E9;'
                          : owned.powerPlantItem?.rarity === 'legendary' && owned.powerPlantItem?.rarityColor === 'purple'
                            ? 'background-color: #E98509;'
                            : owned.powerPlantItem?.rarity === 'mythic' && owned.powerPlantItem?.rarityColor === 'gradient'
                              ? 'background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(94, 124, 234, 1) 100%);'
                              : 'background-color: #5D625E;'
                    ">{{ owned.powerPlantItem?.rarity === 'special' ? t('gems.special') : t(`power_plants_shop.${owned.powerPlantItem?.rarity || 'common'}`) }}</span>
              </div>
            </template>
            <div v-else class="boosters-shop-empty-state">
              <p>{{ t('power_plants_shop.no_power_plants') || 'No power plants yet' }}</p>
            </div>
          </div>
        </template>
      </div>
    </div>

    <!-- ASICs Content -->
    <div v-if="selectedTab === 'asics'" class="asics-content">
      <div class="asics-shop-owned-asics">
        <div v-if="ownedAsicsDisplay && ownedAsicsDisplay.length > 0" class="asics-shop-owned-list">
          <div
            class="asics-shop-item asics-shop-owned-item"
            v-for="owned in ownedAsicsDisplay"
            :key="owned.item?.address || owned.item?.nft || owned.idx"
          >
            <div class="asics-shop-picture">
              <img
                :src="imagePathAsics(owned.imageKey).value"
                :style="owned.rarity == 'Epic' || owned.rarity == 'Legendary'
                  ? 'min-width: 125px; margin: -30px 0 -10px'
                  : owned.rarity == 'Mythic'
                    ? 'min-width: 140px; margin: -30px 0 -10px'
                    : 'min-width: 115px'"
              />
            </div>
            <div class="asics-shop-info">
              <span class="asics-shop-name">{{ owned.name }}</span>
              <span>{{ width > 345 ? t('asic_shop.speed') : t('asic_shop.speed').slice(0, 1) +
                t('asic_shop.speed').slice(-2, -1) }}
                {{
                  owned.hashRate >= 1000
                    ? (owned.hashRate / 1000) + ` ${t('common.per_s', { value: 'Gh' })}`
                    : owned.hashRate + ` ${t('common.per_s', { value: 'Mh' })}`
                }}</span>
              <span>{{ width > 345 ? t('asic_shop.mining') : t('asic_shop.mining').slice(0, 1) +
                t('asic_shop.mining').slice(-2, -1) }} {{ owned.speed }} {{ t('common.per_d', { value: 'sBTC' }) }}</span>
              <span>{{ width > 345 ? t('asic_shop.consumption') : t('asic_shop.consumption').slice(0, 1) +
                t('asic_shop.consumption').slice(-2, -1) }} {{ owned.consumption }} {{ t('common.per_h', { value: 'kW' }) }}</span>
              <div class="asics-shop-status-row" v-if="owned.item?.nft || getTimedNftData(owned.item)">
                <span v-if="owned.item?.nft" class="asics-shop-status-badge asics-shop-rented">{{ t('asic_shop.rented') }}</span>
                <span v-if="getTimedNftData(owned.item)" class="asics-shop-status-badge asics-shop-connecting">{{ t('asic_shop.connecting') }}</span>
              </div>
            </div>
            <button disabled>
              <span>{{ t('asic_shop.sell') }}</span>
            </button>
            <span class="asics-shop-tag" :style="`background-color: ${getRarityColor(owned.rarity)}`">
              {{ t(`asic_shop.${(owned.rarity || 'Common').toLowerCase()}`) }}
            </span>
          </div>
        </div>
        <div v-else class="asics-shop-empty-state">
          <p>{{ t('asic_shop.no_asics') }}</p>
        </div>
      </div>
    </div>

    <!-- Boosters Content -->
    <div v-if="selectedTab === 'boosters'" class="boosters-content">
      <!-- User information -->
      <div class="boosters-shop-user-info">
        <div class="boosters-shop-user-info-item">
          <span class="boosters-shop-user-info-label">{{ t('boosters_shop.your_power_plant_lvl') || 'Your Power Plant Level' }}</span>
          <span class="boosters-shop-user-info-value">{{ userStationLevel !== null ? userStationLevel : '—' }}</span>
        </div>
        <div class="boosters-shop-user-info-item">
          <span class="boosters-shop-user-info-label">{{ t('boosters_shop.your_asics_hashrate') || 'Your ASICs Hash Rate' }}</span>
          <span class="boosters-shop-user-info-value">{{ userHashrate !== null ? `${userHashrate.toFixed(1)} Gh/s` : '—' }}</span>
        </div>
      </div>

      <div class="boosters-shop-owned-boosters">
        <template v-if="ownedBoostersDisplay && ownedBoostersDisplay.length > 0">
          <div class="boosters-shop-item"
            :class="{
              'has-gold-stroke': owned.gemItem?.hasGoldStroke,
              'has-purple-stroke': owned.gemItem?.hasPurpleStroke,
              'has-blue-stroke': owned.gemItem?.hasBlueStroke
            }"
            v-for="owned in ownedBoostersDisplay"
            :key="owned.boostAsset.id">
            <div class="boosters-shop-picture">
              <img v-if="owned.gemItem?.imagePath" :src="imagePathGems(owned.gemItem.imagePath)?.value" class="boosters-shop-image"
                :class="{ 'hide-under-tag': owned.gemItem?.buttonColor !== 'gold' && owned.gemItem?.buttonColor !== 'purple' && owned.gemItem?.buttonColor !== 'blue' && owned.gemItem?.type !== 'Cryochamber' }"
                alt="NFT" />
              <div v-else class="boosters-shop-icon">💎</div>
            </div>
            <div class="boosters-shop-info">
              <span class="boosters-shop-type">{{ owned.name }}</span>
              <span v-if="!owned.is_active" class="boosters-shop-inactive-label">
                {{ t('boosters_shop.inactive') || 'Inactive (conditions not met)' }}
              </span>
              <span v-else class="boosters-shop-active-label">
                {{ t('boosters_shop.active') || 'Active' }}
              </span>
              <template v-if="owned.gemItem">
                <span
                  class="boosters-shop-description"
                  v-for="(benefit, idx) in owned.gemItem.benefits"
                  :key="idx"
                  :class="{
                    'boosters-shop-benefit-match': checkPowerPlantLevelMatch(benefit) || checkHashrateMatch(benefit),
                    'boosters-shop-benefit-mismatch': !owned.conditions_met && (benefit.includes('power_plant_lvl:') || benefit.includes('gh_s:')) && !checkPowerPlantLevelMatch(benefit) && !checkHashrateMatch(benefit)
                  }"
                >
                  <span v-if="checkPowerPlantLevelMatch(benefit) || checkHashrateMatch(benefit)" class="boosters-shop-check-icon">✓</span>
                  <span v-else-if="!owned.conditions_met && (benefit.includes('power_plant_lvl:') || benefit.includes('gh_s:')) && !checkPowerPlantLevelMatch(benefit) && !checkHashrateMatch(benefit)" class="boosters-shop-cross-icon">✗</span>
                  {{ t(`gems.${benefit}`) || benefit.replace(/_/g, ' ') }}
                </span>
              </template>
            </div>
            <button
              class="boosters-shop-toggle-btn"
              :class="{
                'boost-active': owned.is_active && owned.is_enabled,
                'boost-inactive-btn': !owned.is_active && (owned.conditions_met || !owned.conditions_met),
                'boost-disabled-yellow': !owned.is_active && owned.conditions_met && ownedBoostersDisplay.some(other =>
                  other.boost_type === owned.boost_type &&
                  other.boost_class === owned.boost_class &&
                  other.is_active &&
                  other.boostAsset.id !== owned.boostAsset.id
                )
              }"
              :disabled="!owned.is_active && owned.conditions_met && ownedBoostersDisplay.some(other =>
                other.boost_type === owned.boost_type &&
                other.boost_class === owned.boost_class &&
                other.is_active &&
                other.boostAsset.id !== owned.boostAsset.id
              )"
              @click="!owned.conditions_met ? showBoostConditionsModal(owned) : toggleBoost(owned.boostAsset.id)">
              <span v-if="owned.is_active && owned.is_enabled">
                {{ t('boosters_shop.disable') || 'Disable' }}
              </span>
              <span v-else-if="!owned.is_active && owned.conditions_met && ownedBoostersDisplay.some(other =>
                other.boost_type === owned.boost_type &&
                other.boost_class === owned.boost_class &&
                other.is_active &&
                other.boostAsset.id !== owned.boostAsset.id
              )">
                {{ t('boosters_shop.activated') || 'Activated' }}
              </span>
              <span v-else>
                {{ t('boosters_shop.activate') || 'Activate' }}
              </span>
            </button>
            <span v-if="owned.gemItem" class="boosters-shop-tag"
              :style="getBoostersRarityStyle(owned.gemItem)"
            >{{ owned.gemItem ? getBoostersRarityText(owned.gemItem) : `Class ${owned.boost_class}` }}</span>
          </div>
        </template>
        <div v-else class="boosters-shop-empty-state">
          <p>{{ t('boosters_shop.no_boosters') || 'No boosters yet' }}</p>
        </div>
      </div>
    </div>

    <!-- Craft Station Modal -->
            <CraftStationModal
              v-if="showCraftModal"
              :kind="craftModalKind"
              :kw="craftModalKw"
              :tbtc="craftModalTbtc"
              :time="craftModalTime"
              :skip-warning="craftModalKind === 'renew'"
              @close="closeCraftModal"
            />

    <!-- Switch Station Confirmation Modal -->
    <InfoModal
      v-if="openSwitchStationConfirm"
      :confirm-label="t('premium_station.switch_confirm')"
      :cancel-label="t('premium_station.switch_cancel')"
      @close="handleSwitchStationConfirm"
    >
      <template #header>{{ t('premium_station.switch_confirmation_title') }}</template>
      <template #modal-body>
        <div v-html="getSwitchConfirmationMessage()"></div>
      </template>
    </InfoModal>

    <!-- Disable Station Confirmation Modal -->
    <InfoModal
      v-if="openDisableStationConfirm"
      :confirm-label="t('premium_station.disable_confirm')"
      :cancel-label="t('premium_station.disable_cancel')"
      @close="handleDisableStationConfirm"
    >
      <template #header>{{ t('premium_station.disable_confirmation_title') }}</template>
      <template #modal-body>
        <div v-html="getDisableConfirmationMessage()"></div>
      </template>
    </InfoModal>

    <!-- Disconnect Station Confirmation Modal -->
    <InfoModal
      v-if="openDisconnectConfirm"
      :confirm-label="t('modals.craft_station.confirm')"
      :cancel-label="t('modals.craft_station.cancel')"
      @close="handleDisconnectConfirm"
    >
      <template #header>{{ t('modals.craft_station.title_warning') }}</template>
      <template #modal-body>
        <div v-html="getDisconnectConfirmationMessage()"></div>
      </template>
    </InfoModal>

            <!-- Boost Conditions Info Modal -->
            <InfoModal
              v-if="openBoostConditionsInfo"
              :confirm-label="t('boosters_shop.go_to_boosters') || 'Go to Boosters'"
              :cancel-label="t('common.cancel') || 'Cancel'"
              @close="handleBoostConditionsModalClose"
            >
              <template #header>{{ t('boosters_shop.conditions_not_met') || 'Conditions Not Met' }}</template>
              <template #modal-body>
                <div v-html="boostConditionsInfoHtml"></div>
              </template>
            </InfoModal>

    <!-- Processing Modal for Station Activation/Deactivation and Boost Toggle -->
    <Transition name="fade">
      <div v-if="isProcessing" class="processing-modal-mask" @click.self="false">
        <div class="processing-modal-container" :class="{ 'success-state': stationActionSuccess || boostActionSuccess }">
          <!-- Processing state -->
          <template v-if="!stationActionSuccess && !boostActionSuccess">
            <div class="processing-spinner-wrapper">
              <div class="processing-spinner"></div>
              <div class="processing-spinner-ring"></div>
            </div>
            <div class="processing-content">
              <h3 class="processing-title">
                <template v-if="processingType === 'activate'">{{ t('premium_station.processing_activate') }}</template>
                <template v-else-if="processingType === 'disable'">{{ t('premium_station.processing_disable') }}</template>
                <template v-else-if="processingType === 'boost_activate'">{{ t('boosters_shop.processing_activate') || 'Activating boost...' }}</template>
                <template v-else-if="processingType === 'boost_disable'">{{ t('boosters_shop.processing_disable') || 'Deactivating boost...' }}</template>
              </h3>
              <p class="processing-description">
                <template v-if="processingType === 'activate'">{{ t('premium_station.processing_activate_description') }}</template>
                <template v-else-if="processingType === 'disable'">{{ t('premium_station.processing_disable_description') }}</template>
                <template v-else-if="processingType === 'boost_activate'">{{ t('boosters_shop.processing_activate_description') || 'Please wait while we activate your boost...' }}</template>
                <template v-else-if="processingType === 'boost_disable'">{{ t('boosters_shop.processing_disable_description') || 'Please wait while we deactivate your boost...' }}</template>
              </p>
            </div>
            <div class="processing-pulse"></div>
          </template>

          <!-- Success state for station activation/deactivation -->
          <template v-else-if="stationActionSuccess">
            <div class="success-animation-wrapper">
              <div class="success-checkmark">
                <Success :width="80" :height="80" style="color: #31ff80" />
              </div>
              <div class="success-rings">
                <div class="success-ring success-ring-1"></div>
                <div class="success-ring success-ring-2"></div>
                <div class="success-ring success-ring-3"></div>
              </div>
            </div>
            <div class="success-content">
              <h3 class="success-title">{{ stationActionMessage }}</h3>
            </div>
          </template>

          <!-- Success state for boost activation/deactivation -->
          <template v-else-if="boostActionSuccess">
            <div class="success-animation-wrapper">
              <div class="success-checkmark">
                <Success :width="80" :height="80" style="color: #31ff80" />
              </div>
              <div class="success-rings">
                <div class="success-ring success-ring-1"></div>
                <div class="success-ring success-ring-2"></div>
                <div class="success-ring success-ring-3"></div>
              </div>
            </div>
            <div class="success-content">
              <h3 class="success-title">{{ boostActionMessage }}</h3>
            </div>
          </template>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style lang="scss" scoped>
.assets-view {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 1rem;
  padding-bottom: 1rem;
  background:
    url('@/assets/asics-shop-bg.webp') no-repeat top center,
    radial-gradient(ellipse 45% 50% at top center, rgba(49, 207, 255, 0.5), transparent),
    #0a1a2a;
  background-attachment: fixed, scroll, scroll;
  overflow-y: auto;
  -ms-overflow-style: none;
  scrollbar-width: none;
  color: #fff;

  &::-webkit-scrollbar {
    display: none;
  }
}

// Toggle Panel
.assets-toggle-panel {
  width: 90%;
  display: flex;
  justify-content: center;
  margin-bottom: 1.5rem;
  margin-top: 1rem;
}

.assets-toggle-container {
  display: flex;
  background: rgba(0, 0, 0, 0.5);
  border-radius: 20px;
  padding: 2px;
  border: 1px solid rgba(255, 255, 255, 0.1);

  .assets-toggle-btn {
    padding: 8px 20px;
    border-radius: 20px;
    border: none;
    background: transparent;
    color: #fff;
    font-family: 'Inter' !important;
    font-weight: 600;
    font-size: 14px;
    cursor: pointer;
    transition: all 0.3s ease;

    &.active {
      background: linear-gradient(180deg, #e2f974 0%, #009600 100%);
      color: #000;
    }

    &:hover:not(.active) {
      background: rgba(255, 255, 255, 0.1);
    }
  }
}

// Power Plants Content
.power-plants-content {
  width: 90%;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

// Station Frame
.station-frame {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 100%;
  background: #08150a50;
  backdrop-filter: blur(5px);
  box-shadow: inset 0 0 0 1px #ffffff25;
  border-radius: 1rem;
  padding: 1rem 1.25rem;
  gap: 1rem;
  margin-bottom: 15px;
  overflow: hidden;
  box-sizing: border-box;
  transition: all 0.3s ease;

  @media (max-width: 480px) {
    padding: 0.85rem 1rem;
    gap: 1rem;
    border-radius: 1rem;
  }

  @media (max-width: 400px) {
    padding: 0.75rem 0.85rem;
    gap: 0.75rem;
    border-radius: 0.9rem;
  }
}

.station-frame-top {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  width: 100%;
  min-width: 0;
  overflow: visible;
}

.station-image-container {
  position: relative;
  width: 220px;
  height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: transparent;
  border-radius: 1rem;
  padding: 0.5rem;
  transition: transform 0.3s ease;

  &:hover {
    transform: scale(1.02);
  }

  @media (max-width: 480px) {
    width: 150px;
    height: 150px;
    padding: 0.4rem;
  }

  @media (max-width: 400px) {
    width: 120px;
    height: 120px;
    padding: 0.3rem;
  }
}

.station-level-badge {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  background: linear-gradient(180deg, #7c7c7c6c 0%, #14141465 100%);
  color: #ffffff;
  padding: 0.35rem 0.75rem;
  border-radius: 0.75rem;
  font-size: 11px;
  font-weight: 700;
  z-index: 10;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.3);
  letter-spacing: 0.5px;
  text-transform: uppercase;
  border: 1px solid rgba(0, 0, 0, 0.2);
  backdrop-filter: blur(5px);

  @media (max-width: 480px) {
    bottom: 6px;
    padding: 0.3rem 0.65rem;
    font-size: 10px;
    border-radius: 0.65rem;
  }

  @media (max-width: 400px) {
    bottom: 5px;
    padding: 0.25rem 0.55rem;
    font-size: 9px;
    border-radius: 0.55rem;
  }
}

.station-image {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 0.5rem;
  transition: filter 0.3s ease;
}

.station-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
  overflow: visible;
  justify-content: center;
  width: 100%;
}

.station-name {
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 20px;
  color: #fff;
  margin: 0 0 0.5rem 0;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  letter-spacing: -0.3px;
  line-height: 1.3;
  word-wrap: break-word;
  word-break: break-word;
  hyphens: auto;
  width: 100%;
  max-width: 100%;
  text-align: center;

  @media (max-width: 480px) {
    font-size: 18px;
    margin-bottom: 0.4rem;
  }

  @media (max-width: 400px) {
    font-size: 16px;
    margin-bottom: 0.35rem;
  }
}

.station-details {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.station-detail-item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.85);
  padding: 0.35rem 0.5rem;
  background: rgba(0, 0, 0, 0.2);
  border-radius: 0.5rem;
  border: 1px solid rgba(255, 255, 255, 0.05);
  backdrop-filter: blur(5px);
  transition: all 0.2s ease;
  flex-shrink: 0;
  min-width: fit-content;
  white-space: nowrap;

  &:hover {
    background: rgba(0, 0, 0, 0.3);
    border-color: rgba(49, 207, 255, 0.2);
    transform: translateX(2px);
  }

  @media (max-width: 480px) {
    font-size: 12px;
    gap: 0.55rem;
    padding: 0.3rem 0.45rem;
  }

  @media (max-width: 400px) {
    font-size: 11px;
    gap: 0.45rem;
    padding: 0.25rem 0.4rem;
  }

  img {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    filter: drop-shadow(0 1px 3px rgba(49, 207, 255, 0.3));
  }

  .station-detail-text {
    font-weight: 500;
    letter-spacing: 0.2px;
  }
}

.disconnect-btn {
  width: 100%;
  padding: 0.75rem 1.25rem;
  background: linear-gradient(180deg, rgba(249, 116, 118, 1) 0%, rgba(150, 0, 3, 1) 100%);
  border: 1px solid rgba(249, 116, 118, 0.4);
  border-radius: 0.75rem;
  color: #fff;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.3s ease;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow:
    0 2px 8px rgba(249, 116, 118, 0.3),
    inset 0 1px 0 rgba(255, 255, 255, 0.2);
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  letter-spacing: 0.3px;
  margin-top: 0.5rem;

  @media (max-width: 480px) {
    padding: 0.65rem 1rem;
    font-size: 12px;
    border-radius: 0.65rem;
    margin-top: 0.4rem;
  }

  @media (max-width: 400px) {
    padding: 0.55rem 0.85rem;
    font-size: 11px;
    border-radius: 0.55rem;
    margin-top: 0.35rem;
  }

  &:hover:not(:disabled) {
    background: linear-gradient(180deg, rgba(255, 130, 132, 1) 0%, rgba(170, 20, 23, 1) 100%);
    border-color: rgba(249, 116, 118, 0.6);
    box-shadow:
      0 4px 12px rgba(249, 116, 118, 0.4),
      inset 0 1px 0 rgba(255, 255, 255, 0.25);
    transform: translateY(-2px);
  }

  &:active:not(:disabled) {
    background: linear-gradient(180deg, rgba(249, 116, 118, 1) 0%, rgba(150, 0, 3, 1) 100%);
    transform: translateY(0);
    box-shadow:
      0 1px 4px rgba(249, 116, 118, 0.3),
      inset 0 1px 0 rgba(255, 255, 255, 0.15);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    box-shadow: none;
    border-color: rgba(255, 255, 255, 0.1);
  }
}

// Filter Toggle
.filter-toggle-panel {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  width: 100%;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
  position: relative;

  @media (max-width: 480px) {
    margin-bottom: 1rem;
  }

  @media (max-width: 400px) {
    margin-bottom: 0.75rem;
  }
}

.filter-toggle-panel-spacer {
  min-width: 48px;
}

.filter-toggle-container {
  display: flex;
  background: rgba(0, 0, 0, 0.5);
  border-radius: 20px;
  padding: 2px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  grid-column: 2;
  justify-self: center;
}

.filter-toggle-btn {
  padding: 8px 20px;
  border-radius: 20px;
  border: none;
  background: transparent;
  color: #fff;
  font-family: 'Inter' !important;
  font-weight: 600;
  font-size: 16px;
  cursor: pointer;
  transition: all 0.3s ease;

  &.active {
    background: linear-gradient(180deg, #e2f974 0%, #009600 100%);
    color: #000;
  }

  &.premium-active {
    background: linear-gradient(180deg, #fcd909 0%, #fea400 100%);
    color: #000;
  }

  &:hover:not(.active):not(.premium-active) {
    background: rgba(255, 255, 255, 0.1);
  }
}

.filter-toggle-panel-right {
  grid-column: 3;
  display: flex;
  justify-content: flex-end;
  align-items: center;
}

// Available Title
.available-title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  margin-bottom: 1rem;
  margin-top: 0;
  width: 100%;

  @media (max-width: 480px) {
    margin-top: 0;
    margin-bottom: 1rem;
  }

  @media (max-width: 400px) {
    margin-top: 0;
    margin-bottom: 0.75rem;
  }

  span {
    color: #fff;
    font-family: 'Inter' !important;
    font-weight: 700;
    font-size: 26px;
  }

  .info-icon {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #FCD909;
    color: #000;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: 'Inter' !important;
    font-weight: 700;
    font-size: 12px;
    flex-shrink: 0;
  }
}

// Stations List
.stations-list {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding-bottom: 2rem;
  width: 100%;
}

// Use boosters-shop-item styles from MarketView
.boosters-shop-item {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  background: #08150a50;
  backdrop-filter: blur(5px);
  box-shadow: inset 0 0 0 1px #ffffff25;
  border-radius: 1rem;
  padding: 0.7rem 1rem;
  gap: 1rem;
  overflow: visible;

  @media (max-width: 480px) {
    padding: 0.6rem 0.8rem;
    gap: 0.75rem;
  }

  @media (max-width: 400px) {
    padding: 0.5rem 0.6rem;
    gap: 0.5rem;
  }

  &.has-gold-stroke {
    padding: calc(0.7rem - 2px) calc(1rem - 2px);
    position: relative;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 1rem;
      padding: 2px;
      background: linear-gradient(180deg, #FEA400 0%, #FCD909 100%);
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      mask-composite: exclude;
      pointer-events: none;
      z-index: -20;
    }
  }

  &.has-purple-stroke {
    padding: calc(0.7rem - 2px) calc(1rem - 2px);
    position: relative;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 1rem;
      padding: 2px;
      background: linear-gradient(270deg, rgba(231, 87, 236, 1) 0%, rgba(152, 81, 236, 1) 50%, rgba(94, 124, 234, 1) 100%);
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      mask-composite: exclude;
      pointer-events: none;
      z-index: -20;
    }
  }

  &.has-blue-stroke {
    padding: calc(0.7rem - 2px) calc(1rem - 2px);
    position: relative;

    &::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 1rem;
      padding: 2px;
      background: linear-gradient(270deg, rgba(49, 207, 255, 1) 0%, rgba(31, 255, 255, 1) 100%);
      -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      -webkit-mask-composite: xor;
      mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
      mask-composite: exclude;
      pointer-events: none;
      z-index: -20;
    }
  }

  &.power-plant-tall {
    // Фиксированная высота для премиальных станций (можно изменить)
    height: 120px;
    padding: 1rem 1rem;
  }

  .boosters-shop-picture {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    max-width: 95px;
    gap: 0;

    .boosters-shop-icon {
      font-size: 40px;
    }

    .boosters-shop-image {
      min-width: 115px;
      margin: -25px 0 -10px;
      height: auto;
      position: relative;
      z-index: 1;

      &.hide-under-tag {
        z-index: -15;
      }
    }
  }

  .boosters-shop-info {
    display: flex;
    flex-direction: column;
    align-items: start;
    justify-content: center;
    width: 100%;
    min-width: 110px;
    line-height: 95%;
    margin-bottom: 10px;

    .boosters-shop-type {
      color: #fff;
      font-family: 'Inter' !important;
      font-weight: 700;
      font-size: 1rem;
      margin-bottom: 3px;
      white-space: pre-line;
    }

    .boosters-shop-description {
      color: #ffffff70;
      font-family: 'Inter' !important;
      font-weight: 400;
      font-size: 10px;
      text-wrap: nowrap;
      display: flex;
      align-items: center;
      gap: 0.25rem;

      img {
        flex-shrink: 0;
        width: 12px;
        height: 12px;
      }

      &.boosters-shop-benefit-match {
        color: #51cf66;
        font-weight: 600;
      }

      &.boosters-shop-benefit-mismatch {
        color: #ff6b6b;
        font-weight: 600;
      }

      .boosters-shop-check-icon {
        color: #51cf66;
        font-weight: bold;
        font-size: 12px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        background: rgba(81, 207, 102, 0.2);
        border-radius: 50%;
        flex-shrink: 0;
      }

      .boosters-shop-cross-icon {
        color: #ff6b6b;
        font-weight: bold;
        font-size: 12px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        background: rgba(255, 107, 107, 0.2);
        border-radius: 50%;
        flex-shrink: 0;
      }
    }
  }
}

.boosters-shop-owned-boosters {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1rem;
  padding-bottom: 120px;

  .boosters-shop-item {
    &.boost-inactive {
      opacity: 0.6;
      filter: grayscale(0.3);
    }

    .boosters-shop-inactive-label {
      display: block;
      color: #ff6b6b;
      font-family: 'Inter' !important;
      font-weight: 500;
      font-size: 11px;
      margin-top: 4px;
      margin-bottom: 4px;
    }

    .boosters-shop-active-label {
      display: block;
      color: #51cf66;
      font-family: 'Inter' !important;
      font-weight: 500;
      font-size: 11px;
      margin-top: 4px;
      margin-bottom: 4px;
    }

    .boosters-shop-toggle-btn {
      position: absolute;
      top: 50%;
      right: 5px;
      transform: translateY(-50%);
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 75px;
      width: 75px;
      padding: 0.2rem 0.7rem;
      margin-right: 0.2rem;
      margin-left: auto;
      border: none;
      border-radius: 0.7rem;
      cursor: pointer;
      transition: all 0.3s ease;
      color: #fff;
      font-family: 'Inter' !important;
      font-weight: 600;
      font-size: 11px;
      z-index: 100;
      // Базовый фон - зеленый для кнопки Activate (если не применены другие классы)
      background: linear-gradient(to bottom, #51cf66, #37b24d);

      &.boost-inactive-btn {
        background: linear-gradient(to bottom, #51cf66, #37b24d);
        animation: pulse-green 2s ease-in-out infinite;

        &:hover {
          background: linear-gradient(to bottom, #69db7c, #51cf66);
          transform: translateY(-50%) scale(1.05);
          animation: none; // Останавливаем пульсацию при hover
        }

        &:active {
          animation: none; // Останавливаем пульсацию при клике
        }
      }

      &.boost-conditions-not-met {
        background: linear-gradient(to bottom, #ff6b6b, #e03131);
        cursor: not-allowed;
        opacity: 0.8;

        &:hover {
          background: linear-gradient(to bottom, #ff6b6b, #e03131);
          transform: translateY(-50%);
        }

        &:disabled {
          opacity: 0.8;
          cursor: not-allowed;
          pointer-events: none; // Полностью блокируем клики
        }
      }

      &:disabled {
        opacity: 0.8;
        cursor: not-allowed;
        pointer-events: none; // Полностью блокируем клики для всех disabled кнопок
      }

      &.boost-active {
        background: linear-gradient(180deg, rgba(249, 116, 118, 1) 0%, rgba(150, 0, 3, 1) 100%);
        border: 1px solid rgba(249, 116, 118, 0.4);
        box-shadow:
          0 2px 8px rgba(249, 116, 118, 0.3),
          inset 0 1px 0 rgba(255, 255, 255, 0.2);
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);

        &:hover:not(:disabled) {
          background: linear-gradient(180deg, rgba(255, 130, 132, 1) 0%, rgba(170, 20, 23, 1) 100%);
          border-color: rgba(249, 116, 118, 0.6);
          box-shadow:
            0 4px 12px rgba(249, 116, 118, 0.4),
            inset 0 1px 0 rgba(255, 255, 255, 0.25);
          transform: translateY(-50%) scale(1.05);
        }

        &:active:not(:disabled) {
          background: linear-gradient(180deg, rgba(249, 116, 118, 1) 0%, rgba(150, 0, 3, 1) 100%);
          transform: translateY(-50%);
          box-shadow:
            0 1px 4px rgba(249, 116, 118, 0.3),
            inset 0 1px 0 rgba(255, 255, 255, 0.15);
        }

        &:disabled {
          opacity: 0.5;
          cursor: not-allowed;
          background: linear-gradient(180deg, rgba(249, 116, 118, 1) 0%, rgba(150, 0, 3, 1) 100%);
          box-shadow: none;
          border-color: rgba(255, 255, 255, 0.1);
        }
      }

      &.boost-disabled-yellow {
        background: linear-gradient(to bottom, #ffd43b, #fcc419);
        cursor: not-allowed;
        opacity: 0.9;
        animation: none; // Убираем анимацию пульсации
        color: #ffffff; // Черный цвет текста

        &:hover {
          background: linear-gradient(to bottom, #ffd43b, #fcc419);
          transform: translateY(-50%);
          animation: none; // Убираем анимацию при hover
          color: #ffffff; // Черный цвет текста при hover
        }

        &:disabled {
          opacity: 0.9;
          cursor: not-allowed;
          pointer-events: none;
          animation: none; // Убираем анимацию для disabled
          color: #ffffff; // Черный цвет текста для disabled
        }
      }

        &:active:not(:disabled) {
        transform: translateY(-50%) scale(0.95);
      }
    }

    .boosters-shop-tag {
      position: absolute;
      bottom: -1px;
      left: -1px;
      right: -1px;
      text-align: center;
      color: #fff;
      font-family: 'Inter' !important;
      text-transform: uppercase;
      font-weight: 600;
      font-size: 0.55rem;
      padding: 0.2rem 0;
      z-index: -10;
      border-radius: 0 0 1rem 1rem;
    }
  }

  .boosters-shop-empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem 1rem;
    text-align: center;

    p {
      color: rgba(255, 255, 255, 0.7);
      font-family: 'Inter' !important;
      font-size: 16px;
      margin-bottom: 1.5rem;
    }
  }
}

.boosters-shop-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem 1rem;
  text-align: center;
  width: 100%;

  p {
    color: rgba(255, 255, 255, 0.5);
    font-family: 'Inter' !important;
    font-size: 14px;
    margin-bottom: 1rem;
  }
}

@keyframes pulse-green {
  0%, 100% {
    box-shadow: 0 0 0 0 rgba(81, 207, 102, 0.7);
  }
  50% {
    box-shadow: 0 0 0 8px rgba(81, 207, 102, 0);
  }
}

// ASICs content
.asics-content {
  width: 90%;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.asics-shop-owned-asics {
  display: flex;
  width: 100%;
  flex-direction: column;
  align-items: center;

  .asics-shop-owned-list {
    display: flex;
    width: 100%;
    flex-direction: column;
    gap: 1.5rem;
    padding-bottom: 100px;

    .asics-shop-owned-item {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
      background: #08150a50;
      backdrop-filter: blur(5px);
      box-shadow: inset 0 0 0 1px #ffffff25;
      border-radius: 1rem;
      padding: 0.7rem 1rem;
      gap: 1rem;
      overflow: visible;

      .asics-shop-picture {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        max-width: 95px;

        img {
          min-width: 115px;
          margin: -25px 0 -10px;
          height: auto;
        }
      }

      .asics-shop-info {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        justify-content: center;
        width: 100%;
        min-width: 110px;
        line-height: 95%;
        margin-bottom: 10px;

        .asics-shop-name {
          color: #fff;
          font-family: 'Inter' !important;
          font-weight: 700;
          font-size: 1rem;
          margin-bottom: 3px;
        }

        span:not(.asics-shop-name) {
          color: #ffffff70;
          font-family: 'Inter' !important;
          font-weight: 400;
          font-size: 10px;
          text-wrap: nowrap;
        }

        .asics-shop-status-row {
          display: flex;
          align-items: center;
          gap: 0.4rem;
          margin-top: 0.35rem;

          .asics-shop-status-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 0.2rem 0.45rem;
            border-radius: 0.5rem;
            font-size: 9px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.02em;

            &.asics-shop-rented {
              background: linear-gradient(to bottom, #ff9f1c, #ff6f00);
              color: #1b0b00;
            }

            &.asics-shop-connecting {
              background: linear-gradient(to bottom, #31cfff, #1b43ff);
              color: #fff;
            }
          }
        }
      }

      button {
        position: absolute;
        top: 50%;
        right: 5px;
        transform: translateY(-50%);
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: 75px;
        width: 75px;
        padding: 0.2rem 0.7rem;
        margin-right: 0.2rem;
        margin-left: auto;
        border: none;
        border-radius: 0.7rem;
        cursor: pointer;
        transition: all 0.3s ease;
        color: #fff;
        font-family: 'Inter' !important;
        font-weight: 600;
        font-size: 11px;
        z-index: 100;
        background: linear-gradient(to bottom, #868e96, #495057);

        &:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        span {
          color: #fff;
        }
      }

      .asics-shop-tag {
        position: absolute;
        bottom: -1px;
        left: -1px;
        right: -1px;
        text-align: center;
        color: #fff;
        font-family: 'Inter' !important;
        text-transform: uppercase;
        font-weight: 600;
        font-size: 0.55rem;
        padding: 0.2rem 0;
        z-index: -10;
        border-radius: 0 0 1rem 1rem;
      }
    }
  }

  .asics-shop-empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 3rem 1rem;
    text-align: center;
    width: 100%;

    p {
      color: rgba(255, 255, 255, 0.5);
      font-family: 'Inter' !important;
      font-size: 14px;
      margin-bottom: 1rem;
    }
  }
}

// Boosters content placeholder
.boosters-content {
  width: 90%;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.boosters-shop-user-info {
  display: flex;
  width: 100%;
  gap: 0.75rem;
  margin-bottom: 1rem;
  justify-content: center;

  .boosters-shop-user-info-item {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
    padding: 0.5rem 0.75rem;
    background: rgba(0, 0, 0, 0.4);
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    backdrop-filter: blur(10px);

    .boosters-shop-user-info-label {
      font-family: 'Inter' !important;
      font-size: 11px;
      color: rgba(255, 255, 255, 0.7);
      text-align: center;
      line-height: 1.2;
    }

    .boosters-shop-user-info-value {
      font-family: 'Inter' !important;
      font-size: 16px;
      font-weight: 600;
      color: #31CFFF;
      text-align: center;
    }
  }
}

// Processing Modal Styles
.processing-modal-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 100000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.75);
  backdrop-filter: blur(8px);
  animation: fadeIn 0.3s ease-out;
}

.processing-modal-container {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 90%;
  max-width: 400px;
  padding: 2.5rem 2rem;
  background: radial-gradient(ellipse 80% 40% at top center, rgba(49, 255, 128, 0.15), transparent),
              linear-gradient(135deg, #10151b 0%, #0a0f14 100%);
  border: 1px solid rgba(49, 255, 128, 0.3);
  border-radius: 1.5rem;
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 40px rgba(49, 255, 128, 0.1);
  overflow: hidden;
}

.processing-spinner-wrapper {
  position: relative;
  width: 80px;
  height: 80px;
  margin-bottom: 1.5rem;
}

.processing-spinner {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 64px;
  height: 64px;
  border: 4px solid rgba(49, 255, 128, 0.2);
  border-top: 4px solid #31ff80;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.processing-spinner-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 80px;
  height: 80px;
  border: 2px solid rgba(49, 255, 128, 0.1);
  border-top: 2px solid rgba(49, 255, 128, 0.4);
  border-radius: 50%;
  animation: spin 1.5s linear infinite reverse;
}

.processing-content {
  text-align: center;
  z-index: 2;
}

.processing-title {
  color: #31ff80;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 20px;
  margin: 0 0 0.75rem 0;
  text-shadow: 0 0 10px rgba(49, 255, 128, 0.5);
  letter-spacing: 0.02em;
}

.processing-description {
  color: rgba(255, 255, 255, 0.7);
  font-family: 'Inter' !important;
  font-weight: 400;
  font-size: 14px;
  line-height: 1.5;
  margin: 0;
}

.processing-pulse {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 120px;
  height: 120px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(49, 255, 128, 0.2) 0%, transparent 70%);
  animation: pulse 2s ease-in-out infinite;
  z-index: 0;
}

@keyframes spin {
  0% {
    transform: translate(-50%, -50%) rotate(0deg);
  }
  100% {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

@keyframes pulse {
  0%, 100% {
    opacity: 0.4;
    transform: translate(-50%, -50%) scale(1);
  }
  50% {
    opacity: 0.8;
    transform: translate(-50%, -50%) scale(1.2);
  }
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

// Стили для состояния успеха
.processing-modal-container.success-state {
  border-color: rgba(49, 255, 128, 0.5);
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.4),
    inset 0 1px 0 rgba(255, 255, 255, 0.1),
    0 0 60px rgba(49, 255, 128, 0.3);
  background: radial-gradient(ellipse 80% 40% at top center, rgba(49, 255, 128, 0.25), transparent),
              linear-gradient(135deg, #10151b 0%, #0a0f14 100%);
}

.success-animation-wrapper {
  position: relative;
  width: 120px;
  height: 120px;
  margin-bottom: 1.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.success-checkmark {
  position: relative;
  z-index: 3;
  animation: checkmarkScale 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
  filter: drop-shadow(0 0 20px rgba(49, 255, 128, 0.8));
}

.success-rings {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 120px;
  height: 120px;
}

.success-ring {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  border: 2px solid rgba(49, 255, 128, 0.4);
  border-radius: 50%;
  animation: ringExpand 1.5s ease-out infinite;
}

.success-ring-1 {
  width: 80px;
  height: 80px;
  animation-delay: 0s;
}

.success-ring-2 {
  width: 100px;
  height: 100px;
  animation-delay: 0.3s;
}

.success-ring-3 {
  width: 120px;
  height: 120px;
  animation-delay: 0.6s;
}

.success-content {
  text-align: center;
  z-index: 2;
  width: 100%;
}

.success-title {
  color: #31ff80;
  font-family: 'Inter' !important;
  font-weight: 700;
  font-size: 24px;
  margin: 0 0 1.25rem 0;
  text-shadow: 0 0 15px rgba(49, 255, 128, 0.6);
  letter-spacing: 0.02em;
  animation: titleFadeIn 0.5s ease-out 0.3s both;
}

@keyframes checkmarkScale {
  0% {
    transform: scale(0);
    opacity: 0;
  }
  50% {
    transform: scale(1.2);
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

@keyframes ringExpand {
  0% {
    width: 0;
    height: 0;
    opacity: 1;
  }
  100% {
    width: var(--ring-size, 120px);
    height: var(--ring-size, 120px);
    opacity: 0;
  }
}

@keyframes titleFadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>

