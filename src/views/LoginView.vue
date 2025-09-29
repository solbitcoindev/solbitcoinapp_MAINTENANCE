<template>
  <div class="flex items-center justify-center min-h-screen bg-gray-900 text-white p-6">
    <form class="w-full max-w-sm bg-gray-800 p-6 rounded-xl space-y-4" @submit.prevent="onSubmit">
      <h1 class="text-xl font-semibold">Вход</h1>
      <div class="space-y-2">
        <label class="block text-sm">Email</label>
        <input v-model="email" type="email" required class="w-full px-3 py-2 rounded bg-gray-700 focus:outline-none" />
      </div>
      <div class="space-y-2">
        <label class="block text-sm">Пароль</label>
        <input v-model="password" type="password" required class="w-full px-3 py-2 rounded bg-gray-700 focus:outline-none" />
      </div>
      <button :disabled="loading" class="w-full py-2 rounded bg-blue-600 disabled:opacity-60">Войти</button>
      <p v-if="error" class="text-red-400 text-sm">{{ error }}</p>
    </form>
  </div>

</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { loginWithEmailPassword } from '@/services/auth'
import { useAppStore } from '@/stores/app'

const router = useRouter()
const app = useAppStore()

const email = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')

const onSubmit = async () => {
  error.value = ''
  loading.value = true
  try {
    await loginWithEmailPassword(email.value, password.value)
    await app.initUser()
    router.push('/')
  } catch (e) {
    error.value = 'Неверный email или пароль'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
</style>


