<template>
  <div class="callback-handler">
    <div v-if="loading" class="loading-container">
      <div class="loading-spinner"></div>
      <p>Processing wallet connection...</p>
    </div>

    <div v-else-if="error" class="error-container">
      <p class="error-message">{{ error }}</p>
      <button @click="goHome" class="retry-btn">Return to Home</button>
    </div>

    <div v-else-if="success" class="success-container">
      <p class="success-message">Wallet connected successfully!</p>
      <p class="redirect-message">Redirecting to home page...</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { usePhantomWallet } from '@/composables/usePhantomWallet'

const router = useRouter()
const { handleReturnFromPhantom } = usePhantomWallet()

const loading = ref(true)
const error = ref<string | null>(null)
const success = ref(false)

const goHome = () => {
  router.push('/')
}

onMounted(async () => {
  try {
    console.log('CallbackHandler: Handling return from Phantom...')

    // Check if we have callback parameters
    const urlParams = new URLSearchParams(window.location.search);
    const hasCallbackParams = urlParams.has('data') || urlParams.has('public_key') || urlParams.has('publicKey') ||
                             urlParams.has('phantom_encryption_public_key') || urlParams.has('nonce');

    console.log('CallbackHandler: URL params:', Object.fromEntries(urlParams.entries()));
    console.log('CallbackHandler: Has callback params:', hasCallbackParams);

    if (!hasCallbackParams) {
      console.log('No callback parameters found, redirecting to home');
      router.push('/');
      return;
    }

    console.log('CallbackHandler: Calling handleReturnFromPhantom...');
    await handleReturnFromPhantom()
    console.log('CallbackHandler: handleReturnFromPhantom completed');
    success.value = true
    loading.value = false

    // Clean up URL parameters after successful processing
    const url = new URL(window.location.href);
    url.searchParams.delete('data');
    url.searchParams.delete('phantom_encryption_public_key');
    url.searchParams.delete('nonce');
    url.searchParams.delete('public_key');
    url.searchParams.delete('publicKey');
    window.history.replaceState({}, document.title, url.pathname);

    // Auto redirect after a short delay
    setTimeout(() => {
      router.push('/')
    }, 2000)
  } catch (err: any) {
    console.error('CallbackHandler error:', err)
    error.value = err.message || 'Failed to process wallet connection'
    loading.value = false

    // Redirect to home even on error after a delay
    setTimeout(() => {
      router.push('/')
    }, 3000)
  }
})
</script>

<style lang="scss" scoped>
.callback-handler {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 2rem;
  background: linear-gradient(135deg, #0a0a0a 0%, #1a1a1a 100%);
  color: #fff;
  font-family: 'Inter', sans-serif;
}

.loading-container,
.error-container,
.success-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  max-width: 400px;
}

.loading-spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(20, 241, 149, 0.2);
  border-top: 3px solid #14F195;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 1rem;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.error-message {
  color: #ff6b6b;
  font-size: 16px;
  margin-bottom: 1.5rem;
  line-height: 1.5;
}

.success-message {
  color: #14F195;
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 1rem;
}

.redirect-message {
  color: #888;
  font-size: 14px;
}

.retry-btn {
  background: #14F195;
  color: #000;
  border: none;
  border-radius: 25px;
  padding: 0.75rem 2rem;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  font-family: 'Inter', sans-serif;

  &:hover {
    background: #12d885;
    transform: translateY(-2px);
  }
}

p {
  margin: 0 0 1rem 0;
}
</style>
