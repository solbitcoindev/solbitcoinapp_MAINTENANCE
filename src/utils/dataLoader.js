// utils/dataLoader.js
// Утилита для надежной загрузки данных приложения

import { host } from '../../axios.config'

export class DataLoader {
  constructor() {
    this.isLoading = false
    this.loadingPromise = null
  }

  async loadRoadmapData() {
    try {
      console.log('🔄 DataLoader: Loading roadmap data...')
      const response = await host.get('roadmap-items/')

      if (response.status === 200 && response.data) {
        console.log('✅ DataLoader: Roadmap data loaded successfully')
        console.log('📊 Roadmap items count:', Object.keys(response.data).length)
        return response.data
      } else {
        console.warn('⚠️ DataLoader: Invalid roadmap response')
        return {}
      }
    } catch (error) {
      console.error('❌ DataLoader: Error loading roadmap:', error)
      console.error('❌ Response status:', error?.response?.status)
      console.error('❌ Response data:', error?.response?.data)
      return {}
    }
  }

  async loadDashboardData() {
    try {
      console.log('🔄 DataLoader: Loading dashboard data...')
      const [dashboardInfoResponse, chartsResponse] = await Promise.allSettled([
        host.get('dashboard-info/'),
        host.get('all-charts-dashboard/?filter_type=all_time')
      ])

      const dashboardInfo = dashboardInfoResponse.status === 'fulfilled'
        ? dashboardInfoResponse.value?.data
        : {}

      const charts = chartsResponse.status === 'fulfilled'
        ? chartsResponse.value?.data
        : {}

      console.log('✅ DataLoader: Dashboard data loaded')
      return { dashboardInfo, charts }
    } catch (error) {
      console.error('❌ DataLoader: Error loading dashboard:', error)
      return { dashboardInfo: {}, charts: {} }
    }
  }

  async loadAllData() {
    // Предотвращаем множественные одновременные загрузки
    if (this.isLoading && this.loadingPromise) {
      console.log('🔄 DataLoader: Loading already in progress, waiting...')
      return this.loadingPromise
    }

    this.isLoading = true
    this.loadingPromise = this._performLoad()

    try {
      const result = await this.loadingPromise
      return result
    } finally {
      this.isLoading = false
      this.loadingPromise = null
    }
  }

  async _performLoad() {
    try {
      console.log('🚀 DataLoader: Starting comprehensive data load...')

      const [roadmapData, dashboardData] = await Promise.allSettled([
        this.loadRoadmapData(),
        this.loadDashboardData()
      ])

      const result = {
        roadmap: roadmapData.status === 'fulfilled' ? roadmapData.value : {},
        dashboardInfo: dashboardData.status === 'fulfilled' ? dashboardData.value.dashboardInfo : {},
        charts: dashboardData.status === 'fulfilled' ? dashboardData.value.charts : {},
        success: roadmapData.status === 'fulfilled' && dashboardData.status === 'fulfilled'
      }

      console.log('✅ DataLoader: Comprehensive data load completed')
      console.log('📊 Loaded data summary:', {
        roadmapItems: Object.keys(result.roadmap).length,
        hasDashboardInfo: Object.keys(result.dashboardInfo).length > 0,
        hasCharts: Object.keys(result.charts).length > 0
      })

      return result
    } catch (error) {
      console.error('❌ DataLoader: Critical error during data load:', error)
      return {
        roadmap: {},
        dashboardInfo: {},
        charts: {},
        success: false,
        error: error
      }
    }
  }

  // Метод для проверки, есть ли уже загруженные данные
  hasData(data) {
    return data && Object.keys(data).length > 0
  }

  // Метод для принудительной перезагрузки данных
  async forceReload() {
    console.log('🔄 DataLoader: Force reload requested')
    this.isLoading = false
    this.loadingPromise = null
    return this.loadAllData()
  }
}

// Создаем единственный экземпляр
export const dataLoader = new DataLoader()
