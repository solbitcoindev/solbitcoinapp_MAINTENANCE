import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'
import PreLoader from '@/views/PreLoader.vue'
import LoginView from '@/views/LoginView.vue'
import RegisterView from '@/views/RegisterView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: LoginView,
    },
    {
      path: '/register',
      name: 'register',
      component: RegisterView,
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
      path: '/wheel',
      name: 'wheel',
      component: () => import('@/views/WheelView.vue'),
    },
  ],
})

// Проверяем аутентификацию перед доступом к защищенным маршрутам
router.beforeEach((to, from, next) => {
  const isAuthenticated = (() => {
    try { return !!localStorage.getItem('auth_token') } catch (_) { return false }
  })()

  // Если пользователь не аутентифицирован и пытается попасть на защищенный маршрут
  if (!isAuthenticated && to.path !== '/login' && to.path !== '/register') {
    return next({ path: '/login' })
  }

  // Если пользователь аутентифицирован и находится на странице логина/регистрации
  if (isAuthenticated && (to.path === '/login' || to.path === '/register')) {
    // Всегда переходим на прелоадер после логина
    return next({ path: '/preload' })
  }

  return next()
})

export default router
