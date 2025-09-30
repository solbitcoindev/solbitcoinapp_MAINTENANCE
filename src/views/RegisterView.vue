<template>
  <div class="flex items-center justify-center min-h-screen w-full px-6">
    <div class="relative w-full max-w-md">
      <div class="absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-blue-500/40 via-cyan-400/40 to-emerald-400/40 blur-xl opacity-50"></div>
      <form
        class="relative w-full rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-6 text-white shadow-2xl space-y-4"
        @submit.prevent="onSubmit"
      >
        <div class="flex items-center justify-between">
          <div class="space-y-1">
            <h1 class="text-2xl font-semibold tracking-tight">{{ isLogin ? 'Sign in' : 'Create account' }}</h1>
            <p class="text-sm text-white/60">{{ isLogin ? 'Continue your progress' : 'Start your journey' }}</p>
          </div>
          <button type="button" class="text-xs text-yellow-500 hover:text-yellow-300" @click="isLogin = !isLogin">
            {{ isLogin ? 'Need an account?' : 'I already have an account' }}
          </button>
        </div>

        <template v-if="!isLogin">
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Username</label>
            <input v-model="username" required autocomplete="username" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="your_username" />
          </div>
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Email</label>
            <input v-model="email" type="email" required autocomplete="email" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="you@example.com" />
          </div>
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Password</label>
            <div class="relative">
              <input :type="showPassword ? 'text' : 'password'" v-model="password" required autocomplete="new-password" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Enter a strong password" />
              <button type="button" @click="showPassword = !showPassword" class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10" :aria-label="showPassword ? 'Hide password' : 'Show password'">{{ showPassword ? 'Hide' : 'Show' }}</button>
            </div>
          </div>
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Confirm password</label>
            <div class="relative">
              <input :type="showPassword2 ? 'text' : 'password'" v-model="password2" required autocomplete="new-password" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Repeat your password" />
              <button type="button" @click="showPassword2 = !showPassword2" class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10" :aria-label="showPassword2 ? 'Hide password' : 'Show password'">{{ showPassword2 ? 'Hide' : 'Show' }}</button>
            </div>
          </div>
          <button :disabled="loading" class="w-full py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-yellow-600 shadow-lg shadow-orange-500/30 text-black disabled:opacity-60 disabled:cursor-not-allowed font-medium">Create account</button>
        </template>

        <template v-else>
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Email or username</label>
            <input v-model="identifier" required autocomplete="username" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="you@example.com or username" />
          </div>
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Password</label>
            <div class="relative">
              <input :type="showPassword ? 'text' : 'password'" v-model="password" required autocomplete="current-password" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Enter your password" />
              <button type="button" @click="showPassword = !showPassword" class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10" :aria-label="showPassword ? 'Hide password' : 'Show password'">{{ showPassword ? 'Hide' : 'Show' }}</button>
            </div>
          </div>
          <button :disabled="loading" class="w-full py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-yellow-600 shadow-lg shadow-orange-500/30 text-black disabled:opacity-60 disabled:cursor-not-allowed font-medium">Sign in</button>
        </template>

        <LoginModal v-if="showLoginModal" @close="showLoginModal=false" />
        <div v-if="errors.length" class="text-red-400 text-sm space-y-1">
          <div v-for="(e, i) in errors" :key="i">{{ e }}</div>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { register, loginWithIdentifierPassword } from '@/services/auth'
import LoginModal from '@/components/LoginModal.vue'

const router = useRouter()

const username = ref('')
const email = ref('')
const password = ref('')
const password2 = ref('')
const loading = ref(false)
const errors = ref([])
const showLoginModal = ref(false)
const isLogin = ref(false)
const identifier = ref('')
const showPassword = ref(false)
const showPassword2 = ref(false)

const onSubmit = async () => {
  errors.value = []
  loading.value = true
  try {
    errors.value = []
    if (!isLogin.value) {
      await register({ username: username.value, email: email.value, password: password.value, password2: password2.value })
      showLoginModal.value = true
    } else {
      await loginWithIdentifierPassword(identifier.value, password.value)
      router.push('/preload')
    }
  } catch (e) {
    const data = e?.response?.data
    if (data && typeof data === 'object') {
      errors.value = Object.entries(data).flatMap(([k, v]) => Array.isArray(v) ? v : [String(v)])
    } else {
      errors.value = [e?.message || 'Request error']
    }
  } finally {
    loading.value = false
  }
}

// Reset state when switching between Sign in and Create account
watch(isLogin, (now) => {
  errors.value = []
  loading.value = false
  showLoginModal.value = false
  showPassword.value = false
  showPassword2.value = false

  if (now) {
    // Switched to Sign in
    identifier.value = ''
    password.value = ''
  } else {
    // Switched to Create account
    username.value = ''
    email.value = ''
    password.value = ''
    password2.value = ''
  }
})
</script>

<style scoped>
</style>

