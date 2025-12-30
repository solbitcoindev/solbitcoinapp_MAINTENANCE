<script setup>
import { useI18n } from 'vue-i18n'
import { useTabsStore } from '@/stores/tabs'

const { t } = useI18n()
const tab = useTabsStore()

// Set background when component mounts
import { onMounted } from 'vue'
import { useTelegram } from '@/services/telegram'

const { tg } = useTelegram()

onMounted(() => {
  tab.setBackground('#000000')
  document.body.style.background = tab.background
  tg?.setHeaderColor(tab.background)
})
</script>

<template>
  <div class="assets-view">
    <h1>{{ t('general.bottom_nav.assets') }}</h1>
    <!-- Content will be added later -->
  </div>
</template>

<style lang="scss" scoped>
.assets-view {
  padding: 20px;
  color: #fff;
}
</style>

