const asicsSheet = [
  {
    shop: true,
    rarity: 'Common',
    name: 'ASIC S1',
    hash_rate: 100,
    measurement: 1,
    consumption: 1,
    speed: 0.25,
    price: 0.05, // Минимальная цена в SOL
    apr: 150,
  },
  {
    shop: true,
    rarity: 'Common',
    name: 'ASIC S3',
    hash_rate: 200,
    measurement: 1,
    consumption: 2,
    speed: 0.5,
    price: 0.1, // Минимальная цена в SOL
    apr: 150,
  },
  {
    shop: true,
    rarity: 'Rare',
    name: 'ASIC S5+',
    hash_rate: 400,
    measurement: 1,
    consumption: 4,
    speed: 1,
    price: 0.2, // Минимальная цена в SOL
    apr: 150,
  },
  {
    shop: true,
    rarity: 'Rare',
    name: 'ASIC S7+',
    hash_rate: 1000,
    measurement: 1,
    consumption: 10,
    speed: 2.5,
    price: 0.4, // Минимальная цена в SOL
    apr: 187.5,
  },
  {
    shop: true,
    rarity: 'Rare',
    name: 'ASIC S9+',
    hash_rate: 2500,
    measurement: 1,
    consumption: 20,
    speed: 6.25,
    price: 0.8, // Минимальная цена в SOL
    // new_price: 24,
    // perc: 25,
    // sale: true,
    apr: 234.4,
  },
  {
    shop: true,
    rarity: 'Epic',
    name: 'ASIC S11 XP',
    hash_rate: 6000,
    measurement: 1,
    consumption: 52,
    speed: 15,
    price: 1.6, // Минимальная цена в SOL
    apr: 281.3,
  },
  {
    shop: true,
    rarity: 'Epic',
    name: 'ASIC S15 XP',
    hash_rate: 15000,
    measurement: 1,
    consumption: 125,
    speed: 37.5,
    price: 3.2, // Минимальная цена в SOL
    apr: 351.6,
  },
  {
    shop: true,
    rarity: 'Epic',
    name: 'ASIC S17 XP',
    hash_rate: 40000,
    measurement: 1,
    consumption: 320,
    speed: 100,
    price: 6.4, // Минимальная цена в SOL
    apr: 468.8,
  },
  {
    shop: true,
    rarity: 'Legendary',
    name: 'ASIC S19 XP+',
    hash_rate: 100000,
    measurement: 1,
    consumption: 670,
    speed: 250,
    price: 12.8, // Минимальная цена в SOL
    apr: 585.9,
  },
  {
    shop: true,
    rarity: 'Legendary',
    name: 'ASIC S21 XP+',
    hash_rate: 250000,
    measurement: 1,
    consumption: 1460,
    speed: 625,
    price: 25.6, // Минимальная цена в SOL
    apr: 732.4,
  },
  {
    shop: true,
    rarity: 'Mythic',
    name: 'ASIC SX ULTRA PRO',
    hash_rate: 600000,
    measurement: 1,
    consumption: 3000,
    speed: 1500,
    price: 51.2, // Минимальная цена в SOL
    apr: 878.9,
  },
  {
    shop: false,
    rarity: 'Special',
    name: 'ASIC S10 MAXX',
    hash_rate: 1000,
    measurement: 1,
    consumption: 80,
    speed: 5,
    price: 9999,
  },
  {
    shop: false,
    rarity: 'Special',
    name: 'ASIC S30 MAXX',
    hash_rate: 2000,
    measurement: 1,
    consumption: 160,
    speed: 10,
    price: 9999,
  },
  {
    shop: false,
    rarity: 'Special',
    name: 'ASIC S50 MAXX',
    hash_rate: 2800,
    measurement: 1,
    consumption: 224,
    speed: 15,
    price: 9999,
  },
  {
    shop: false,
    rarity: 'Special',
    name: 'ASIC S70 MAXX',
    hash_rate: 5000,
    measurement: 1,
    consumption: 400,
    speed: 25,
    price: 9999,
  },
  {
    shop: false,
    rarity: 'Special',
    name: 'ASIC S90 MAXX',
    hash_rate: 7500,
    measurement: 1,
    consumption: 480,
    speed: 40,
    price: 9999,
  },
]

// Активность акции для GEMS (можно включать/выключать)
const gemsSaleActive = false // Изменить на true для активации скидки
const gemsSalePercent = 50 // Процент скидки (например 50 = -50%)
const gemsSaleEndDate = new Date('2024-12-31T23:59:59') // Дата окончания акции

// Активность акции для ASICs (можно включать/выключать)
const asicsSaleActive = true // Изменить на true для активации скидки
const asicsSalePercent = 50 // Процент скидки (например 50 = -50%)
const asicsSaleEndDate = new Date('2024-12-31T23:59:59') // Дата окончания акции

// Активность акции для Boosters (можно включать/выключать)
const boostersSaleActive = false // Изменить на true для активации скидки
const boostersSalePercent = 50 // Процент скидки (например 50 = -50%)
const boostersSaleEndDate = new Date('2024-12-31T23:59:59') // Дата окончания акции

// Активность акции для Starter Pack (можно включать/выключать)
const starterPackSaleActive = true // Изменить на true для активации скидки
const starterPackSalePercent = 50 // Процент скидки (например 50 = -50%)
const starterPackSaleEndDate = new Date('2024-12-31T23:59:59') // Дата окончания акции

// Активность акции для Boost компонента (можно включать/выключать)
const boostSaleActive = false // Изменить на true для активации скидки
const boostSalePercent = 50 // Процент скидки (например 50 = -50%)
const boostSaleEndDate = new Date('2024-12-31T23:59:59') // Дата окончания акции

const gemsSheet = [
  {
    shop: true,
    name: 'Buy DAO',
    type: 'DAO Owner',
    price: 9.6, // В SOL (было 960 TON)
    rarity: 'special',
    description: 'You buy 1% project',
    buttonColor: 'gold',
    hasGoldStroke: true,
    enableSale: true,
    salePercent: 10,
    imagePath: '@/assets/market/DAO_Owner.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Rarity%22%3A%5B%22DAO%22%5D%7D%7D',
    info: 'gems.dao_owner_info',
    benefits: [
      'dao_owner_benefit_1',
      'dao_owner_benefit_2',
      'dao_owner_benefit_3'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Starter Pack',
    price: 0.99, // В SOL (было 99 TON)
    rarity: 'special',
    description: 'Nuclear power plant',
    buttonColor: 'purple',
    hasPurpleStroke: true,
    enableSale: true,
    salePercent: 10,
    imagePath: '@/assets/market/Starter_pack.webp',
    link: '',
    info: 'starter_pack_modal',
    benefits: [
      'starter_pack_benefit_1',
      'starter_pack_benefit_2',
      'starter_pack_benefit_3',
      'starter_pack_benefit_4'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Hydroelectric Power Plant',
    price: 0.99, // В SOL (было 99 TON)
    rarity: 'special',
    description: 'Storage: 1000 kW',
    buttonColor: 'blue',
    hasGoldStroke: false,
    hasBlueStroke: true,
    enableSale: false,
    salePercent: 10,
    imagePath: '@/assets/market/Hydroelectric_power_plant.webp',
    link: 'https://getgems.io/collection/EQB-pBhnWEYPbIu25uM1Yp5MqGFjQ-8Jes5CT2Dr-OVd705u?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQASp_CpNEoFI-HvTurh74NTxdV_vuXGGd1PzsJsinnJjUkp%22%7D%2C%22attributes%22%3A%7B%22Level%22%3A%5B%22Special%22%5D%7D%7D',
    info: 'hydroelectric_power_plant_modal',
    benefits: [
      'hydroelectric_benefit_1',
      'hydroelectric_benefit_2',
      'hydroelectric_benefit_3'
    ]
  },
  {
    shop: true,
    name: 'Craft',
    type: 'Orbital Power Plant',
    price: 'NFT',
    rarity: 'special',
    description: 'Storage: 2320 kW',
    buttonColor: 'gold',
    hasGoldStroke: true,
    hasBlueStroke: false,
    enableSale: false,
    salePercent: 10,
    imagePath: '@/assets/market/Orbital_power_plant.webp',
    link: 'https://getgems.io/collection/EQB-pBhnWEYPbIu25uM1Yp5MqGFjQ-8Jes5CT2Dr-OVd705u?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQASp_CpNEoFI-HvTurh74NTxdV_vuXGGd1PzsJsinnJjUkp%22%7D%2C%22attributes%22%3A%7B%22Level%22%3A%5B%22Special%22%5D%7D%7D',
    info: 'orbital_power_plant_modal',
    benefits: [
      'orbital_benefit_1',
      'orbital_benefit_2',
      'orbital_benefit_3'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Jarvis Bot',
    price: 1.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_4',
    enableSale: true,
    salePercent: 50,
    description: 'For Energizers',
    imagePath: '@/assets/market/Jarvis_NFT_4.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Station+levels%22%3A%5B%221-2-3%22%5D%7D%7D',
    info: 'gems.jarvis_bot_info',
    benefits: [
      'for_energizers',
      'power_plant_lvl: 1-3',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Jarvis Bot',
    price: 2.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_3',
    enableSale: true,
    salePercent: 50,
    description: 'For Energizers',
    imagePath: '@/assets/market/Jarvis_NFT_3.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Station+levels%22%3A%5B%224-5%22%5D%7D%7D',
    info: 'gems.jarvis_bot_info',
    benefits: [
      'for_energizers',
      'power_plant_lvl: 4-5',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Jarvis Bot',
    price: 4.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_2',
    enableSale: true,
    salePercent: 50,
    description: 'For Energizers',
    imagePath: '@/assets/market/Jarvis_NFT_2.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Station+levels%22%3A%5B%226-7%22%5D%7D%7D',
    info: 'gems.jarvis_bot_info',
    benefits: [
      'for_energizers',
      'power_plant_lvl: 6-7',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Jarvis Bot',
    price: 7.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_1',
    enableSale: true,
    salePercent: 50,
    description: 'For Energizers',
    imagePath: '@/assets/market/Jarvis_NFT_1.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Station+levels%22%3A%5B%228-9%22%5D%7D%7D',
    info: 'gems.jarvis_bot_info',
    benefits: [
      'for_energizers',
      'power_plant_lvl: 8-9',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Cryochamber',
    price: 1.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_3',
    enableSale: true,
    salePercent: 50,
    description: 'For Energizers',
    imagePath: '@/assets/market/Cryo_NFT.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Station+levels%22%3A%5B%22All+stations%22%5D%7D%7D',
    info: 'gems.cryochamber_info',
    benefits: [
      'for_energizers',
      'power_plant_lvl: 3-5',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Cryochamber',
    price: 2.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_2',
    enableSale: true,
    salePercent: 50,
    description: 'For Energizers',
    imagePath: '@/assets/market/Cryo_NFT_2.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Station+levels%22%3A%5B%22All+stations%22%5D%7D%7D',
    info: 'gems.cryochamber_info',
    benefits: [
      'for_energizers',
      'power_plant_lvl: 6-7',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Cryochamber',
    price: 4.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_1',
    enableSale: true,
    salePercent: 50,
    description: 'For Energizers',
    imagePath: '@/assets/market/Cryo_NFT_3.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Station+levels%22%3A%5B%22All+stations%22%5D%7D%7D',
    info: 'gems.cryochamber_info',
    benefits: [
      'for_energizers',
      'power_plant_lvl: 8-9',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'ASIC Manager',
    price: 0.5, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_3',
    enableSale: true,
    salePercent: 50,
    description: 'For Miners',
    imagePath: '@/assets/market/ASIC_M_3.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Mining+power%22%3A%5B%221-299+Gh%2Fs%22%5D%7D%7D',
    info: 'gems.asic_manager_info',
    benefits: [
      'for_miners',
      'gh_s: 1-299',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'ASIC Manager',
    price: 1.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_2',
    enableSale: true,
    salePercent: 50,
    description: 'For Miners',
    imagePath: '@/assets/market/ASIC_M_2.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Mining+power%22%3A%5B%22300-1199+Gh%2Fs%22%5D%7D%7D',
    info: 'gems.asic_manager_info',
    benefits: [
      'for_miners',
      'gh_s: 300-1199',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'ASIC Manager',
    price: 2.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_1',
    enableSale: true,
    salePercent: 50,
    description: 'For Miners',
    imagePath: '@/assets/market/ASIC_M_1.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Mining+power%22%3A%5B%221200%2B+Gh%2Fs%22%5D%7D%7D',
    info: 'gems.asic_manager_info',
    benefits: [
      'for_miners',
      'gh_s: 1200+',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Magnetic ring',
    price: 1.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_2',
    enableSale: true,
    salePercent: 50,
    description: 'For Miners',
    imagePath: '@/assets/market/Magnetic_2.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Mining+power%22%3A%5B%221-249+Gh%2Fs%22%5D%7D%7D',
    info: 'gems.magnetic_ring_info',
    benefits: [
      'for_miners',
      'gh_s: 1-249',
      'duration_eternal'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Magnetic ring',
    price: 2.0, // В SOL (обновлено для соответствия бекенду)
    rarity: 'class_1',
    enableSale: true,
    salePercent: 50,
    description: 'For Miners',
    imagePath: '@/assets/market/Magnetic_1.webp',
    link: 'https://getgems.io/tbtc?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQDJMlSoT5-5CdCQROyN4SK_j0kMxpexF0Q3-boppeO7kZdl%22%7D%2C%22attributes%22%3A%7B%22Mining+power%22%3A%5B%22250-599+Gh%2Fs%22%5D%7D%7D',
    info: 'gems.magnetic_ring_info',
    benefits: [
      'for_miners',
      'gh_s: 250-599',
      'duration_eternal'
    ]
  }
]

// Функция расчета цены со скидкой
const getGemPrice = (gem) => {
  if (!gemsSaleActive) return gem.price
  if (gem.enableSale === false) return gem.price

  // Используем кастомный процент скидки для этого GEMS или глобальный
  const salePercent = gem.salePercent || gemsSalePercent
  const discountedPrice = gem.price * (1 - salePercent / 100)

  // Округляем до десятых (1 знак после запятой)
  return Math.round(discountedPrice * 10) / 10
}

// Функция для сортировки GEMS (элементы с акцией вверх, без акции вниз)
const sortGemsBySale = (gems) => {
  return [...gems].sort((a, b) => {
    // Если акция активна
    if (gemsSaleActive) {
      const aInSale = a.enableSale !== false
      const bInSale = b.enableSale !== false

      // Элементы с акцией идут первыми
      if (aInSale && !bInSale) return -1
      if (!aInSale && bInSale) return 1
    }

    return 0
  })
}

// Функция расчета цены ASIC со скидкой
const getAsicPrice = (asic) => {
  if (!asicsSaleActive) return asic.price
  if (asic.sold_out) return asic.price
  // Исключаем ASIC S1 и SX ULTRA PRO из акции
  if (asic.name === 'ASIC S1' || asic.name === 'ASIC SX ULTRA PRO') return asic.price

  const discountedPrice = asic.price * (1 - asicsSalePercent / 100)
  // Округляем до целого числа
  return Math.round(discountedPrice)
}

// Функция проверки, участвует ли ASIC в акции
const isAsicInSale = (asic) => {
  if (!asicsSaleActive) return false
  if (asic.sold_out) return false
  // Исключаем ASIC S1 и SX ULTRA PRO из акции
  if (asic.name === 'ASIC S1' || asic.name === 'ASIC SX ULTRA PRO') return false
  return true
}

// Функция расчета цены Booster со скидкой
const getBoosterPrice = (booster) => {
  if (!boostersSaleActive) return booster.price
  if (booster.enableSale === false) return booster.price

  // Используем кастомный процент скидки для этого бустера или глобальный
  const salePercent = booster.salePercent || boostersSalePercent
  const discountedPrice = booster.price * (1 - salePercent / 100)

  // Округляем до десятых (1 знак после запятой)
  return Math.round(discountedPrice * 10) / 10
}

const powerPlantsSheet = [
  {
    shop: true,
    name: 'Buy',
    type: 'Starter Pack',
    price: 4.3, // В SOL (цена со скидкой -50%)
    originalPrice: 8.6, // В SOL (изначальная цена до скидки)
    rarity: 'special',
    rarityColor: 'purple',
    buttonColor: 'purple',
    hasPurpleStroke: true,
    enableSale: true,
    salePercent: 50,
    description: 'For Energizers',
    imagePath: '@/assets/market/Starter_pack.webp',
    link: '',
    info: 'starter_pack_modal',
    benefits: [
      'starter_pack_benefit_1',
      'starter_pack_benefit_2',
      'starter_pack_benefit_3',
      'starter_pack_benefit_4'
    ]
  },
  {
    shop: false,
    name: 'Buy',
    type: 'Nuclear power plant',
    price: 99, // В SOL
    rarity: 'premium',
    rarityColor: 'gray',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/nuclear_market.webp',
    link: 'https://getgems.io',
    info: 'gems.power_plant_info',
    storage: 1000,
    generation: 250,
    building: 24
  },
  {
    shop: false,
    name: 'Buy',
    type: 'Thermonuclear power plant',
    price: 99, // В SOL
    rarity: 'premium',
    rarityColor: 'green',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/thermonuclear_market.webp',
    link: 'https://getgems.io',
    info: 'gems.power_plant_info',
    storage: 1000,
    generation: 250,
    building: 24
  },
  {
    shop: false,
    name: 'Buy',
    type: 'Dyson Sphere',
    price: 99, // В SOL
    rarity: 'premium',
    rarityColor: 'blue',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/dyson_market.webp',
    link: 'https://getgems.io',
    info: 'gems.power_plant_info',
    storage: 1000,
    generation: 250,
    building: 24
  },
  {
    shop: false,
    name: 'Buy',
    type: 'Neutron star',
    price: 99, // В SOL
    rarity: 'premium',
    rarityColor: 'purple',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/neutron_market.webp',
    link: 'https://getgems.io',
    info: 'gems.power_plant_info',
    storage: 1000,
    generation: 250,
    building: 24
  },
  {
    shop: false,
    name: 'Buy',
    type: 'Antimatter',
    price: 99, // В SOL
    rarity: 'premium',
    rarityColor: 'gradient',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/antimatter_market.webp',
    link: 'https://getgems.io',
    info: 'gems.power_plant_info',
    storage: 1000,
    generation: 250,
    building: 24
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Hydroelectric Power Plant',
    price: 1, // В SOL
    rarity: 'common',
    rarityColor: 'gray',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/Hydroelectric_power_plant.webp',
    link: 'https://getgems.io/collection/EQB-pBhnWEYPbIu25uM1Yp5MqGFjQ-8Jes5CT2Dr-OVd705u?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQASp_CpNEoFI-HvTurh74NTxdV_vuXGGd1PzsJsinnJjUkp%22%7D%2C%22attributes%22%3A%7B%22Level%22%3A%5B%22Special%22%5D%7D%7D',
    info: 'hydroelectric_power_plant_modal',
    storage: 1000,
    generation: 250,
    building: 'now!',
    engineers: 25,
    benefits: [
      'hydroelectric_benefit_1',
      'hydroelectric_benefit_2',
      'hydroelectric_benefit_3'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Orbital Power Plant',
    price: 2, // В SOL
    rarity: 'rare',
    rarityColor: 'green',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/Orbital_power_plant.webp',
    link: 'https://getgems.io/collection/EQB-pBhnWEYPbIu25uM1Yp5MqGFjQ-8Jes5CT2Dr-OVd705u?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQASp_CpNEoFI-HvTurh74NTxdV_vuXGGd1PzsJsinnJjUkp%22%7D%2C%22attributes%22%3A%7B%22Level%22%3A%5B%22Special%22%5D%7D%7D',
    info: 'orbital_power_plant_modal',
    storage: 2320,
    generation: 580,
    building: 'now!',
    engineers: 35,
    benefits: [
      'orbital_benefit_1',
      'orbital_benefit_2',
      'orbital_benefit_3'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Singularity Reactor',
    price: 4, // В SOL
    rarity: 'epic',
    rarityColor: 'blue',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/singularity_market.webp',
    link: 'https://getgems.io/collection/EQB-pBhnWEYPbIu25uM1Yp5MqGFjQ-8Jes5CT2Dr-OVd705u?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQASp_CpNEoFI-HvTurh74NTxdV_vuXGGd1PzsJsinnJjUkp%22%7D%2C%22attributes%22%3A%7B%22Level%22%3A%5B%22Special%22%5D%7D%7D',
    info: 'orbital_power_plant_modal',
    storage: 2690,
    generation: 800,
    building: 'now!',
    engineers: 45,
    benefits: [
      'singularity_benefit_1',
      'singularity_benefit_2',
      'singularity_benefit_3'
    ]
  },
  {
    shop: true,
    name: 'Buy',
    type: 'Proton Star',
    price: 8, // В SOL
    rarity: 'legendary',
    rarityColor: 'purple',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/proton_market.webp',
    link: 'https://getgems.io/collection/EQB-pBhnWEYPbIu25uM1Yp5MqGFjQ-8Jes5CT2Dr-OVd705u?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQASp_CpNEoFI-HvTurh74NTxdV_vuXGGd1PzsJsinnJjUkp%22%7D%2C%22attributes%22%3A%7B%22Level%22%3A%5B%22Special%22%5D%7D%7D',
    info: 'orbital_power_plant_modal',
    storage: 5350,
    generation: 1400,
    building: 'now!',
    engineers: 55,
    benefits: [
      'proton_benefit_1',
      'proton_benefit_2',
      'proton_benefit_3'
    ]
  },{
    shop: true,
    name: 'Buy',
    type: 'Dark Matter',
    price: 16, // В SOL
    rarity: 'mythic',
    rarityColor: 'gradient',
    enableSale: false,
    salePercent: 0,
    description: 'For Energizers',
    imagePath: '@/assets/market/dark_matter_market.webp',
    link: 'https://getgems.io/collection/EQB-pBhnWEYPbIu25uM1Yp5MqGFjQ-8Jes5CT2Dr-OVd705u?filter=%7B%22ownership%22%3A%7B%22owner%22%3A%22UQASp_CpNEoFI-HvTurh74NTxdV_vuXGGd1PzsJsinnJjUkp%22%7D%2C%22attributes%22%3A%7B%22Level%22%3A%5B%22Special%22%5D%7D%7D',
    info: 'orbital_power_plant_modal',
    storage: 9450,
    generation: 2430,
    building: 'now!',
    engineers: 64,
    benefits: [
      'orbital_benefit_1',
      'orbital_benefit_2',
      'orbital_benefit_3'
    ]
  }
]

// Функция расчета цены Starter Pack со скидкой
const getStarterPackPrice = (starterPack) => {
  if (!starterPackSaleActive) return starterPack.price
  if (starterPack.enableSale === false) return starterPack.price

  // Используем кастомный процент скидки для Starter Pack или глобальный
  const salePercent = starterPack.salePercent || starterPackSalePercent
  const basePrice = starterPack.originalPrice || starterPack.price
  const discountedPrice = basePrice * (1 - salePercent / 100)

  // Округляем до десятых (1 знак после запятой)
  return Math.round(discountedPrice * 10) / 10
}

export { asicsSheet, gemsSheet, powerPlantsSheet, gemsSaleActive, gemsSalePercent, gemsSaleEndDate, getGemPrice, sortGemsBySale, asicsSaleActive, asicsSalePercent, asicsSaleEndDate, getAsicPrice, isAsicInSale, boostersSaleActive, boostersSalePercent, boostersSaleEndDate, getBoosterPrice, starterPackSaleActive, starterPackSalePercent, starterPackSaleEndDate, getStarterPackPrice, boostSaleActive, boostSalePercent, boostSaleEndDate }
export default asicsSheet
