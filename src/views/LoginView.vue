<template>
  <div class="flex items-center justify-center min-h-screen w-full px-6">
    <div class="relative w-full max-w-md">
      <div class="absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-blue-500/40 via-cyan-400/40 to-emerald-400/40 blur-xl opacity-50"></div>
      <form
        class="relative w-full rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-6 text-white shadow-2xl space-y-4"
        @submit.prevent="onSubmit"
      >
        <div class="space-y-1">
          <h1 class="text-2xl font-semibold tracking-tight">Sign in</h1>
          <p class="text-sm text-white/60">Continue your progress</p>
        </div>

        <div class="space-y-2">
          <label class="block text-xs text-white/70">Email</label>
          <div class="relative">
            <input
              v-model="identifier"
              required
              autocomplete="username"
              class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40"
              placeholder="you@example.com"
            />
          </div>
        </div>

        <div class="space-y-2">
          <label class="block text-xs text-white/70">Password</label>
          <div class="relative">
            <input
              :type="showPassword ? 'text' : 'password'"
              v-model="password"
              required
              autocomplete="current-password"
              class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40"
              placeholder="Enter your password"
            />
            <button
              type="button"
              @click="showPassword = !showPassword"
              class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10"
              :aria-label="showPassword ? 'Hide password' : 'Show password'"
            >
              {{ showPassword ? 'Hide' : 'Show' }}
            </button>
          </div>
        </div>

        <div class="pt-2 space-y-3">
          <button
            :disabled="loading"
            class="w-full py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-yellow-600 shadow-lg shadow-orange-500/30 text-black disabled:opacity-60 disabled:cursor-not-allowed font-medium"
          >
            <span v-if="!loading">Sign in</span>
            <span v-else>Signing in…</span>
          </button>
          <p v-if="error" class="text-red-400 text-sm text-center">{{ error }}</p>
          <p class="text-xs text-white/60 text-center">
            Don't have an account?
            <router-link to="/register" class="text-yellow-500 hover:text-yellow-300">Create account</router-link>
          </p>
        </div>
      </form>
    </div>
  </div>

</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { loginWithIdentifierPassword } from '@/services/auth'
import { useAppStore } from '@/stores/app'

const router = useRouter()
const app = useAppStore()

const identifier = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')
const showPassword = ref(false)

const onSubmit = async () => {
  error.value = ''
  loading.value = true
  try {
    await loginWithIdentifierPassword(identifier.value, password.value)
    await app.initUser()

    // Всегда переходим на прелоадер после логина
    router.push('/preload')
  } catch (e) {
    error.value = 'Invalid email/username or password'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
</style>


