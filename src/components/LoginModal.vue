<template>
  <div class="fixed inset-0 bg-black/60 flex items-center justify-center p-6 z-50">
    <div class="w-full max-w-sm bg-gray-800 text-white rounded-xl p-6 space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-semibold">Войти</h2>
        <button @click="$emit('close')" class="text-gray-400 hover:text-white">✕</button>
      </div>
      <div class="space-y-2">
        <label class="block text-sm">Email или юзернейм</label>
        <input v-model="identifier" class="w-full px-3 py-2 rounded bg-gray-700 focus:outline-none" />
      </div>
      <div class="space-y-2">
        <label class="block text-sm">Пароль</label>
        <input v-model="password" type="password" class="w-full px-3 py-2 rounded bg-gray-700 focus:outline-none" />
      </div>
      <button :disabled="loading" @click="onLogin" class="w-full py-2 rounded bg-blue-600 disabled:opacity-60">Войти</button>
      <p v-if="error" class="text-red-400 text-sm">{{ error }}</p>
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

const onLogin = async () => {
  error.value = ''
  loading.value = true
  try {
    await loginWithIdentifierPassword(identifier.value, password.value)
    await app.initUser()
    router.push('/')
  } catch (e) {
    error.value = 'Неверные данные для входа'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
</style>


