<template>
  <div>
    <button
      class="phantom-connect-btn"
      :disabled="loading || connected"
      @click="handleConnect"
    >
      <span v-if="loading" class="loading-spinner"></span>
      <span class="button-text">
        {{ connected ? formatAddress(publicKey) : 'Connect Phantom' }}
      </span>
      <span v-if="connected && !loading" class="disconnect-icon" @click.stop="handleDisconnect" title="Disconnect">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </span>
    </button>

    <div v-if="error" class="error-message">
      {{ error }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { usePhantomWallet } from '@/composables/usePhantomWallet'

const { connected, publicKey, loading, error, connectPhantom, disconnect } = usePhantomWallet()

const formatAddress = (address: string | null) => {
  if (!address) return 'Connect Phantom'
  if (address.length <= 8) return address
  return `${address.slice(0, 4)}...${address.slice(-4)}`
}

const handleConnect = async () => {
  try {
    await connectPhantom()
  } catch (err: any) {
    console.error('Connection failed:', err)
  }
}

const handleDisconnect = async () => {
  try {
    await disconnect()
  } catch (err: any) {
    console.error('Disconnect failed:', err)
  }
}
</script>

<style lang="scss" scoped>
.phantom-connect-btn {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #0000004D;
  border-radius: 50px;
  border: solid 1px #14F195;
  font-family: 'Inter', sans-serif;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  text-align: center;
  height: 40px;
  padding: 0 1rem;
  min-width: 110px;
  max-width: fit-content;
  cursor: pointer;
  transition: all 0.3s ease;
  margin: 0;
  box-sizing: border-box;

  &:hover:not(:disabled) {
    background-color: #00000080;
    border-color: #14F195;
    transform: translateY(-1px);
  }

  &:active:not(:disabled) {
    transform: translateY(0);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .button-text {
    font-weight: 600;
    color: #fff;
    font-size: 12px;
    white-space: nowrap;
    text-align: center;
    margin: 0;
    padding: 0;
    line-height: 1;
    display: block;
    z-index: 1;
    max-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .loading-spinner {
    position: absolute;
    right: 8px;
    top: 50%;
    transform: translateY(-50%);
    width: 16px;
    height: 16px;
    border: 2px solid transparent;
    border-top: 2px solid #14F195;
    border-radius: 50%;
    animation: spin 1s linear infinite;
    z-index: 2;
  }

  .disconnect-icon {
    position: absolute;
    right: 8px;
    top: 50%;
    transform: translateY(-50%);
    width: 16px;
    height: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 2;
    cursor: pointer;
    opacity: 0.7;
    transition: opacity 0.3s ease;
    color: #14F195;

    &:hover {
      opacity: 1;
    }

    svg {
      width: 12px;
      height: 12px;
    }
  }
}

@keyframes spin {
  0% { transform: translateY(-50%) rotate(0deg); }
  100% { transform: translateY(-50%) rotate(360deg); }
}

.error-message {
  color: #ff4444;
  font-size: 11px;
  margin-top: 8px;
  text-align: center;
}

// Responsive adjustments
@media (max-width: 768px) {
  .phantom-connect-btn {
    padding: 0 0.75rem;

    .button-text {
      font-size: 11px;
    }
  }
}
</style>
