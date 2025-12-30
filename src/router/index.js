import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'
import PreLoader from '@/views/PreLoader.vue'
import LoginView from '@/views/LoginView.vue'
import { useAppStore } from '@/stores/app'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/auth',
      name: 'auth',
      component: LoginView,
    },
    {
      path: '/login',
      redirect: '/auth',
    },
    {
      path: '/register',
      redirect: '/auth',
    },
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/preload',
      name: 'preload',
      component: PreLoader,
    },
    {
      path: '/tasks',
      name: 'tasks',
      component: () => import('@/views/TasksView.vue'),
    },
    {
      path: '/market',
      name: 'market',
      component: () => import('@/views/MarketView.vue'),
    },
    {
      path: '/wallet',
      name: 'wallet',
      component: () => import('@/views/WalletView.vue'),
    },
    {
      path: '/friends',
      name: 'friends',
      component: () => import('@/views/FriendsView.vue'),
    },
    {
      path: '/earn',
      name: 'earn',
      redirect: '/friends',
    },
    {
      path: '/assets',
      name: 'assets',
      component: () => import('@/views/AssetsView.vue'),
    },
    {
      path: '/wheel',
      name: 'wheel',
      component: () => import('@/views/WheelView.vue'),
    },
    {
      path: '/callback',
      name: 'callback',
      component: () => import('@/components/CallbackHandler.vue'),
    },
    {
      path: '/phantom-connect',
      name: 'phantom-connect',
      component: () => import('@/components/CallbackHandler.vue'),
    },
  ],
})

// Проверяем аутентификацию перед доступом к защищенным маршрутам
router.beforeEach((to, from, next) => {
  const isAuthenticated = (() => {
    try {
      const token = localStorage.getItem('auth_token')
      const refreshToken = localStorage.getItem('refresh_token')
      // Проверяем наличие обоих токенов для более надежной проверки
      return !!(token && refreshToken)
    } catch (_) {
      return false
    }
  })()

  console.log('🔍 Router guard - Path:', to.path, 'Authenticated:', isAuthenticated)

  // Если пользователь не аутентифицирован и пытается попасть на защищенный маршрут
  if (!isAuthenticated && to.path !== '/auth' && to.path !== '/callback' && to.path !== '/phantom-connect') {
    console.log('🚫 Unauthenticated access to protected route, redirecting to auth')
    return next({ path: '/auth' })
  }

  // Если пользователь аутентифицирован, проверяем блокировку
  if (isAuthenticated) {
    const app = useAppStore()
    
    // Если пользователь заблокирован, разрешаем доступ только к /preload (где показывается Security Agent)
    if (app.blocked) {
      if (to.path === '/auth') {
        // Заблокированные пользователи НЕ могут попасть на страницу авторизации
        console.log('🚫 Blocked user trying to access auth page, redirecting to preload')
        return next({ path: '/preload' })
      } else if (to.path !== '/preload') {
        console.log('🚫 Blocked user trying to access protected route, redirecting to preload')
        return next({ path: '/preload' })
      }
      // Разрешаем доступ к /preload для заблокированных пользователей
      return next()
    }
    
    // Если пользователь аутентифицирован и находится на странице авторизации
    if (to.path === '/auth') {
      console.log('✅ Authenticated user on auth page, redirecting to preload')
      // Всегда переходим на прелоадер после логина
      return next({ path: '/preload' })
    }
  }

  console.log('✅ Route access allowed')
  return next()
})

export default router
