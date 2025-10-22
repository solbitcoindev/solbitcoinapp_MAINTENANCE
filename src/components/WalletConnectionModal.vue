<template>
  <div v-if="isOpen" class="fixed inset-0 bg-black/60 flex items-center justify-center p-6 z-50">
    <div class="w-full max-w-sm bg-gray-800 text-white rounded-xl p-6 space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-semibold">Подключение кошелька</h2>
        <button @click="$emit('close')" class="text-gray-400 hover:text-white">✕</button>
      </div>

      <div class="space-y-4">
        <div class="flex items-center justify-center py-4">
          <div class="loading-spinner"></div>
        </div>

        <div class="text-center space-y-2">
          <h3 class="text-base font-medium text-white">{{ title }}</h3>
          <p class="text-sm text-gray-400">{{ message }}</p>
        </div>

        <div v-if="showInstructions" class="bg-gray-700/50 rounded-lg p-4 space-y-2">
          <h4 class="text-sm font-medium text-white">Инструкции:</h4>
          <ul class="text-xs text-gray-300 space-y-1">
            <li>• Откройте приложение Phantom</li>
            <li>• Подтвердите подключение</li>
            <li>• Вернитесь в браузер</li>
          </ul>
        </div>

        <div v-if="showRetry" class="space-y-2">
          <button
            @click="$emit('retry')"
            class="w-full py-2 rounded bg-blue-600 hover:bg-blue-700 transition-colors"
          >
            Попробовать снова
          </button>
          <button
            @click="$emit('close')"
            class="w-full py-2 rounded bg-gray-600 hover:bg-gray-700 transition-colors"
          >
            Отмена
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
const props = defineProps({
  isOpen: {
    type: Boolean,
    default: false
  },
  title: {
    type: String,
    default: 'Подключение к Phantom'
  },
  message: {
    type: String,
    default: 'Ожидание подтверждения...'
  },
  showInstructions: {
    type: Boolean,
    default: false
  },
  showRetry: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'retry'])
</script>

<style scoped>
.loading-spinner {
  width: 32px;
  height: 32px;
  border: 3px solid rgba(20, 241, 149, 0.3);
  border-top: 3px solid #14F195;
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
</style>
