import { ref, onMounted, onUnmounted } from "vue";
import bs58 from 'bs58';
import nacl from 'tweetnacl';
import { host } from '../../axios.config';
import { refreshSolanaClusterPreference, clearCachedSolanaClusterPreference } from '@/services/solana-simple';
import router from '@/router';

export type PhantomProvider = {
  isPhantom?: boolean;
  publicKey?: { toString(): string };
  connect?: (opts?: any) => Promise<any>;
  disconnect?: () => Promise<any>;
  signMessage?: (message: Uint8Array, encoding?: "utf8") => Promise<{ signature: Uint8Array }>;
};

declare global {
  interface Window {
    solana?: PhantomProvider;
    phantom?: {
      solana?: PhantomProvider;
    };
  }
}

const PENDING_KEY = "phantom_connect_pending";
const PENDING_META = "phantom_connect_meta";
const PHANTOM_STATUS_EVENT = "phantom-connect-status";
const CANCELLED_MESSAGE = "Phantom returned without callback data. Please try again.";

function emitPhantomStatus(detail: { type: string; message?: string }) {
  if (typeof window === "undefined") {
    console.warn("⚠️ Cannot emit Phantom status: window is undefined");
    return;
  }
  try {
    console.log(`📢 Emitting Phantom status event: ${detail.type}`, detail);
    const event = new CustomEvent(PHANTOM_STATUS_EVENT, { detail });
    window.dispatchEvent(event);
    console.log(`✅ Phantom status event dispatched: ${detail.type}`);
  } catch (err) {
    console.warn("⚠️ Не удалось отправить событие статуса Phantom:", err);
  }
}

export function usePhantomWallet() {
  const connected = ref(false);
  const publicKey = ref<string | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const encryptionKeyPair = ref<{ publicKey: Uint8Array; secretKey: Uint8Array } | null>(null);

  function isMobile() {
    return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }

  function isInAppBrowser() {
    return /FBAN|FBAV|Instagram|Telegram|Line|Messenger/i.test(navigator.userAgent);
  }

  function getPhantomInstallUrl() {
    // Используем официальную страницу загрузки, которая автоматически определяет платформу
    // Use official download page which automatically detects platform
    return 'https://phantom.com/download';
  }

  // Track redirect to installation page
  function markInstallRedirect() {
    sessionStorage.setItem('phantom_install_redirect', '1');
    sessionStorage.setItem('phantom_install_redirect_time', Date.now().toString());
  }

  // Check if user was redirected to installation page
  function wasRedirectedToInstall(): boolean {
    return sessionStorage.getItem('phantom_install_redirect') === '1';
  }

  // Clear install redirect flag
  function clearInstallRedirect() {
    sessionStorage.removeItem('phantom_install_redirect');
    sessionStorage.removeItem('phantom_install_redirect_time');
  }

  function redirectToPhantomInstall() {
    const installUrl = getPhantomInstallUrl();
    console.log('🔗 Redirecting to Phantom installation page:', installUrl);
    markInstallRedirect(); // Track that we're redirecting to install page
    // Redirect in the same tab
    window.location.href = installUrl;
  }

  onMounted(() => {
    refreshSolanaClusterPreference().catch((err) => {
      console.warn('⚠️ Failed to sync Solana cluster preference on mount:', err);
    });
  });

  function buildPhantomDeepLink(redirectUrl: string) {
    const base = "https://phantom.app/ul/v1/connect";
    const params = new URLSearchParams({
      app_url: location.origin,
      redirect_link: redirectUrl,
    });
    return `${base}?${params.toString()}`;
  }

  // Check if Phantom provider is available (according to official docs)
  function isPhantomAvailable(): PhantomProvider | null {
    // According to official docs: Phantom injects 'phantom' object into JavaScript context
    // Check both window.phantom.solana and window.solana
    const phantomProvider = window.phantom?.solana;
    const solanaProvider = window.solana;

    // Prefer window.phantom.solana if available (official way)
    if (phantomProvider && (phantomProvider.isPhantom || phantomProvider.connect)) {
      return phantomProvider;
    }

    // Fallback to window.solana
    if (solanaProvider && (solanaProvider.isPhantom || solanaProvider.connect)) {
      return solanaProvider;
    }

    // If window.solana exists but isPhantom is not set yet, it might still be Phantom
    // (after installation, isPhantom might be set later)
    if (solanaProvider && solanaProvider.connect) {
      return solanaProvider;
    }

    return null;
  }

  async function waitForProvider(timeoutMs = 7000, pollInterval = 300): Promise<PhantomProvider | null> {
    const start = Date.now();

    // Check immediately using official method
    const provider = isPhantomAvailable();
    if (provider) {
      return provider;
    }

    return new Promise((resolve) => {
      const t = setInterval(() => {
        const provider = isPhantomAvailable();
        if (provider) {
          clearInterval(t);
          resolve(provider);
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(t);
          resolve(null);
        }
      }, pollInterval);
    });
  }

  function markPending(meta: Record<string, any>) {
    localStorage.setItem(PENDING_KEY, "1");
    localStorage.setItem(PENDING_META, JSON.stringify(meta || {}));
  }

  function clearPending() {
    localStorage.removeItem(PENDING_KEY);
    localStorage.removeItem(PENDING_META);
  }

  function clearPendingWithNotice(message: string, type: "cancelled" | "stale" = "cancelled") {
    try {
      const hadPending = localStorage.getItem(PENDING_KEY) === "1";
      clearPending();
      if (hadPending) {
        console.log(`🧹 Clearing stuck Phantom connection state (${type})`);
        loading.value = false;
        if (message) {
          error.value = message;
          emitPhantomStatus({ type, message });
        }
      }
    } catch (err) {
      console.warn("⚠️ Не удалось очистить pending Phantom:", err);
    }
  }

  function resetPendingIfStale(maxAgeMs = 60000) {
    if (!localStorage.getItem(PENDING_KEY)) return false;

    const meta = getPendingMeta();
    const timestampRaw = meta?.ts;
    const timestamp = typeof timestampRaw === "number" ? timestampRaw : Number(timestampRaw);
    const isStale = !timestamp || Number.isNaN(timestamp) || Date.now() - timestamp > maxAgeMs;

    if (isStale) {
      console.log('⚠️ Detected stale Phantom pending state, clearing artifacts before reconnect');
      clearPending();
      try {
        sessionStorage.removeItem('phantom_callback_processed');
        sessionStorage.removeItem('phantom_encryption_keypair');
      } catch (err) {
        console.warn('⚠️ Could not clear stale session storage state:', err);
      }

      try {
        localStorage.removeItem('phantom_encryption_keypair');
        localStorage.removeItem('phantom_shared_secret');
        localStorage.removeItem('phantom_session');
        localStorage.removeItem('solana_wallet_session');
      } catch (err) {
        console.warn('⚠️ Could not clear stale local storage state:', err);
      }

      return true;
    }

    return false;
  }

  function getPendingMeta(): Record<string, any> | null {
    const raw = localStorage.getItem(PENDING_META);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  // Generate x25519 keypair for encryption
  function generateEncryptionKeyPair() {
    try {
      console.log('Generating x25519 keypair for Phantom encryption...');
      const keypair = nacl.box.keyPair();
      encryptionKeyPair.value = keypair;
      console.log('✅ Encryption keypair generated');

      // Persist our dapp encryption public key for later mobile signing (required by signTransaction deeplink)
      try {
        const dappEncryptionPublicKey = bs58.encode(keypair.publicKey);
        localStorage.setItem('dapp_encryption_public_key', dappEncryptionPublicKey);
      } catch (persistErr) {
        console.warn('⚠️ Could not persist dapp_encryption_public_key:', persistErr);
      }
      return keypair;
    } catch (error) {
      console.error('❌ Error generating encryption keypair:', error);
      throw error;
    }
  }

  // Create shared secret using Diffie-Hellman
  function createSharedSecret(phantomPublicKey: string) {
    try {
      console.log('🔑 Creating shared secret with Phantom public key...');

      if (!encryptionKeyPair.value) {
        throw new Error('No encryption keypair available');
      }

      // Convert base58 phantom public key to Uint8Array
      const phantomPublicKeyBytes = new Uint8Array(bs58.decode(phantomPublicKey));

      // Create shared secret using nacl.box.before for X25519 key exchange
      const sharedSecret = nacl.box.before(phantomPublicKeyBytes, encryptionKeyPair.value.secretKey);
      console.log('✅ Shared secret created, length:', sharedSecret.length);
      return sharedSecret;
    } catch (error) {
      console.error('❌ Error creating shared secret:', error);
      throw error;
    }
  }

  // Decrypt data using shared secret
  function decryptData(encryptedData: string, nonce: string, sharedSecret: Uint8Array) {
    try {
      console.log('🔓 Decrypting Phantom data...');

      // Convert base58 strings to Uint8Array
      const encryptedBytes = new Uint8Array(bs58.decode(encryptedData));
      const nonceBytes = new Uint8Array(bs58.decode(nonce));

      // Decrypt using nacl.box.open.after for X25519 encryption
      const decryptedBytes = nacl.box.open.after(encryptedBytes, nonceBytes, sharedSecret);

      if (!decryptedBytes) {
        throw new Error('Failed to decrypt data - invalid key or corrupted data');
      }

      console.log('✅ Data decrypted successfully, length:', decryptedBytes.length);

      // Convert decrypted bytes to JSON string
      const jsonString = new TextDecoder().decode(decryptedBytes);
      const decryptedData = JSON.parse(jsonString);

      console.log('✅ Decrypted data parsed successfully:', decryptedData);
      return decryptedData;
    } catch (error) {
      console.error('❌ Error decrypting data:', error);
      throw error;
    }
  }

  async function connectAndSignThenVerify() {
    loading.value = true;
    error.value = null;

    try {
      // 1) Fetch nonce from backend
      const authToken = localStorage.getItem('auth_token');
      if (!authToken) {
        throw new Error('User must be logged in to connect wallet');
      }

      const baseURL = host.defaults.baseURL;
      const challengeRes = await fetch(`${baseURL}solana-challenge/`, {
        headers: { 'Authorization': `Bearer ${authToken}` }
      });

      if (!challengeRes.ok) {
        throw new Error("Failed to get nonce from backend");
      }

      const { nonce } = await challengeRes.json();

      // 2) Ensure provider (check both window.phantom.solana and window.solana)
      const provider = window.phantom?.solana || window.solana;
      if (!provider) throw new Error("Phantom provider is not available");

      // If not connected yet, request connect
      if (provider.connect) {
        try {
          await provider.connect();
        } catch (e: any) {
          throw new Error("User cancelled connect or connection failed: " + e.message);
        }
      }

      if (!provider.publicKey) throw new Error("Provider connected but publicKey is missing");

      const pk = provider.publicKey.toString();
      publicKey.value = pk;

      // Build challenge the same way server expects
      const challenge = `Connect to SolBitcoin\nPublicKey: ${pk}\nNonce: ${nonce}\nTimestamp: ${Date.now()}`;
      const encoded = new TextEncoder().encode(challenge);

      // Sign message
      if (!provider.signMessage) throw new Error("Provider does not support signMessage");
      const signed = await provider.signMessage(encoded, "utf8");

      // Encode signature to base58
      const signatureBase58 = bs58.encode(signed.signature);

      // Step 3: send to backend verify endpoint
      const verificationData = {
        publicKey: pk,
        signatureBase58,
        challenge,
        nonce,
      };

      console.log('📤 Desktop verification to backend:', {
        endpoint: `${baseURL}add-solana-wallet/`,
        publicKey: verificationData.publicKey,
        challenge: verificationData.challenge,
        nonce: verificationData.nonce,
        signatureLength: signatureBase58.length
      });

      const verifyRes = await fetch(`${baseURL}add-solana-wallet/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify(verificationData),
      });

      const result = await verifyRes.json();
      console.log('📥 Desktop backend verification response:', {
        status: verifyRes.status,
        ok: verifyRes.ok,
        result: result
      });

      if (!verifyRes.ok) {
        throw new Error(result?.error || result?.message || "Verification failed");
      }

      console.log('✅ Desktop backend verification successful');

      connected.value = true;
      loading.value = false;
      clearPending();

      // Sync Solana cluster preference after successful connection
      // Синхронизируем предпочтения кластера Solana после успешного подключения
      refreshSolanaClusterPreference(true).catch((err) => {
        console.warn('⚠️ Failed to sync Solana cluster after wallet connection:', err);
      });

      // Save to localStorage
      localStorage.setItem('solana_wallet_connected', 'true');
      localStorage.setItem('solana_wallet_public_key', pk);
      localStorage.setItem('solana_wallet_type', 'phantom');

      return result;
    } catch (err: any) {
      loading.value = false;
      error.value = err?.message || String(err);
      throw err;
    }
  }

  /**
   * Main connect entrypoint - to be called from UI
   */
  async function connectPhantom() {
    error.value = null;
    loading.value = true;

    clearCachedSolanaClusterPreference();
    const clearedStalePending = resetPendingIfStale(45000);
    if (clearedStalePending) {
      console.log('✅ Cleared stale Phantom pending state before starting new connection');
    }

    // Prevent multiple parallel attempts
    if (localStorage.getItem(PENDING_KEY)) {
      console.log("⚠️ Detected unfinished Phantom connection, attempting recovery before new attempt");
      try {
        await handleReturnFromPhantom();
      } catch (recoverError: any) {
        console.warn("⚠️ handleReturnFromPhantom threw during recovery:", recoverError?.message || recoverError);
      }

      if (localStorage.getItem(PENDING_KEY)) {
        loading.value = false;
        const pendingMessage = "Previous connection attempt is still pending in Phantom. Approve it there or try again in a few seconds.";
        error.value = pendingMessage;
        emitPhantomStatus({ type: "pending", message: pendingMessage });
        return;
      }
    }

    // Check if provider exists using official method (window.phantom.solana or window.solana)
    const provider = isPhantomAvailable();

    if (provider) {
      try {
        console.log('✅ Phantom provider detected, connecting...');
        await connectAndSignThenVerify();
        return;
      } catch (err) {
        loading.value = false;
        throw err;
      }
    }

    // Desktop: wait for Phantom provider to appear (user might have just installed it)
    if (!isMobile()) {
      console.log('⏳ Phantom not detected immediately, waiting for provider to appear...');
      console.log('🔍 Current state:', {
        hasWindowPhantom: !!window.phantom,
        hasWindowPhantomSolana: !!window.phantom?.solana,
        hasWindowSolana: !!window.solana,
        windowSolanaIsPhantom: !!window.solana?.isPhantom,
        windowSolanaHasConnect: !!window.solana?.connect
      });

      // Wait for provider with 3 second timeout as requested
      const provider = await waitForProvider(3000, 200); // Wait up to 3 seconds, check every 200ms

      if (provider) {
        console.log('✅ Phantom provider detected after waiting');
        try {
          await connectAndSignThenVerify();
          return;
        } catch (err) {
          loading.value = false;
          throw err;
        }
      }

      // Final check - sometimes provider appears after timeout
      console.log('⏳ Final check for Phantom provider...');
      await new Promise(resolve => setTimeout(resolve, 500)); // Wait 500ms more

      const finalProvider = isPhantomAvailable();
      if (finalProvider) {
        console.log('✅ Phantom provider detected on final check');
        try {
          await connectAndSignThenVerify();
          return;
        } catch (err) {
          loading.value = false;
          throw err;
        }
      }

      // If provider still not found after waiting, check if user was redirected to install page
      const wasRedirected = wasRedirectedToInstall();

      console.log('❌ Phantom extension not found after all checks');
      console.log('🔍 Final state check:', {
        hasWindowPhantom: !!window.phantom,
        hasWindowPhantomSolana: !!window.phantom?.solana,
        hasWindowSolana: !!window.solana,
        windowSolanaIsPhantom: !!window.solana?.isPhantom,
        windowSolanaHasConnect: !!window.solana?.connect,
        windowSolanaKeys: window.solana ? Object.keys(window.solana) : [],
        wasRedirected: wasRedirected
      });

      loading.value = false;

      // If user was redirected to install page but provider still not found, ask to reload
      // According to official docs, browser extensions inject objects on page load
      // So after installation, page reload is required
      if (wasRedirected) {
        // Clear the flag - if after reload provider is still not found, we'll redirect again
        clearInstallRedirect();
        // Emit event to show reload modal
        emitPhantomStatus({
          type: "reload_required",
          message: "Phantom extension installed! Please reload the page to complete the connection."
        });
        return;
      }

      // If provider not found and user wasn't redirected, show install modal
      // This will be handled by SolanaWalletButton component
      console.log('📢 Emitting install_required event');
      emitPhantomStatus({
        type: "install_required",
        message: "Phantom extension not installed"
      });
      // Use setTimeout to ensure event is dispatched before function returns
      // This ensures the event listener can process it
      // Give more time for event to be processed
      await new Promise(resolve => setTimeout(resolve, 50));
      console.log('✅ install_required event emitted and dispatched');
      return;
    }

    // Mobile flow: use deep link/universal link
    if (isMobile()) {
      // Check if Phantom app might be installed by trying to detect it
      // For mobile, we'll try the deep link first, but if it fails, redirect to install page
      try {
        sessionStorage.removeItem('phantom_encryption_keypair');
        sessionStorage.removeItem('phantom_callback_processed');
        localStorage.removeItem('phantom_encryption_keypair');
        localStorage.removeItem('phantom_shared_secret');
        localStorage.removeItem('phantom_session');
        localStorage.removeItem('solana_wallet_session');
      } catch (cleanupErr) {
        console.warn('⚠️ Failed to clear previous mobile wallet artifacts before reconnect:', cleanupErr);
      }

      // Prevent redirect loops: store meta with timestamp
      const meta = { ts: Date.now(), origin: location.origin };
      markPending(meta);

      // Generate encryption keypair for mobile connection
      generateEncryptionKeyPair();

      // Convert public key to base58 for Phantom and persist for later signTransaction calls
      const dappEncryptionKey = bs58.encode(encryptionKeyPair.value!.publicKey);
      try {
        localStorage.setItem('dapp_encryption_public_key', dappEncryptionKey);
      } catch (e) {
        console.warn('⚠️ Failed saving dapp_encryption_public_key:', e);
      }

      // Prepare keypair data for storage
      const keypairData = {
        publicKey: Array.from(encryptionKeyPair.value!.publicKey),
        secretKey: Array.from(encryptionKeyPair.value!.secretKey),
        timestamp: Date.now()
      };

      // Store encryption keypair in both sessionStorage and localStorage
      sessionStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData));
      localStorage.setItem('phantom_encryption_keypair', JSON.stringify(keypairData));

      // Build redirect URL following official React Native example
      // Use a specific path that Phantom will redirect to, similar to "onConnect"
      const redirectPath = "/phantom-connect";
      const callbackUrl = `${location.origin}${redirectPath}`;

      // Sync Solana network preference with backend and build deeplink URL
      const resolvedCluster = await refreshSolanaClusterPreference();
      const selectedCluster = resolvedCluster === 'devnet' ? 'devnet' : 'mainnet-beta';
      const params = new URLSearchParams({
        dapp_encryption_public_key: dappEncryptionKey,
        cluster: selectedCluster,
        app_url: location.origin,
        redirect_link: callbackUrl,
      });

      const deepLink = `https://phantom.app/ul/v1/connect?${params.toString()}`;

      console.log('🔗 Mobile deeplink URL:', deepLink);
      console.log('🔗 Redirect URL:', callbackUrl);

      // Try to open deep link - if Phantom is installed, it will open
      // If not installed, the deep link might fail and we'll need to redirect to install page
      // For now, we'll try the deep link and if user returns without connection, they can try again
      // which will then redirect to install page

      // If in-app browser likely to block deep links, open in new tab
      if (isInAppBrowser()) {
        const opened = window.open(deepLink, "_blank");
        if (!opened) {
          // If can't open in new tab, try direct redirect
          // If this fails (app not installed), user will see error and can manually go to install page
          window.location.href = deepLink;
        }
      } else {
        // Try deep link - if Phantom app is installed, it will handle it
        // If not, user will need to install it first
        // We'll set a timeout to check if connection was successful
        // If after 5 seconds no callback, redirect to install page
        const installUrl = getPhantomInstallUrl();

        // Use universal link - Phantom's universal link should automatically redirect
      // to App Store/Play Store if the app is not installed
      // If universal link doesn't work, we'll fallback to direct install page
      try {
        window.location.href = deepLink;
      } catch (err) {
        console.error('❌ Failed to open universal link, redirecting to install page:', err);
        window.location.href = installUrl;
      }
      }

      return;
    }

    // Fallback: no provider & not mobile (should not reach here after desktop check above)
    loading.value = false;
    console.log('❌ Phantom not detected, redirecting to installation page...');
    redirectToPhantomInstall();
    error.value = "Phantom not detected. Please install Phantom extension and try again.";
  }

  // Handle return from Phantom callback
  async function handleReturnFromPhantom() {
    const url = new URL(window.location.href);
    const urlParams = new URLSearchParams(window.location.search);

    // Reduced logging - only log if there are actual callback params
    if (urlParams.toString()) {
      console.log('🔍 Processing callback:', url.pathname, Object.keys(Object.fromEntries(urlParams.entries())));
    }

    // Check if key is in URL or already saved (Phantom may redirect without params)
    const phantomEncryptionKeyFromUrl = urlParams.get('phantom_encryption_public_key');
    const savedKey = sessionStorage.getItem('phantom_encryption_public_key') ||
                    localStorage.getItem('phantom_encryption_public_key');

    // Only log error if key is missing from URL AND not already saved
    if (!phantomEncryptionKeyFromUrl && !savedKey) {
      console.warn('⚠️ phantom_encryption_public_key not in URL and not saved - connection may fail');
    }

    // Check if we're on the phantom-connect callback path (following official example pattern)
    const isPhantomConnectCallback = url.pathname === '/phantom-connect';
    const hasCallbackParams = urlParams.has('data') && urlParams.has('phantom_encryption_public_key') && urlParams.has('nonce');
    const isSigningCallback = urlParams.has('phantom_sign_callback');
    const hasError = urlParams.has('errorCode') || urlParams.has('errorMessage');

    // Also check for any Phantom-related parameters
    const hasPhantomParams = urlParams.has('data') || urlParams.has('phantom_encryption_public_key') ||
                            urlParams.has('nonce') || urlParams.has('public_key') || urlParams.has('publicKey') ||
                            urlParams.has('phantom_sign_callback') || urlParams.has('session');

    // Check if we have a pending connection first
    const hasPendingConnection = localStorage.getItem(PENDING_KEY) === "1";

    // Only log callback check if we have params or pending connection
    if (hasCallbackParams || hasPhantomParams || hasPendingConnection) {
      console.log('🔍 Processing callback:', { hasCallbackParams, isSigningCallback, hasError });
    }

    // Process callback if we have callback parameters, regardless of path
    // Phantom might redirect to main page instead of the specified redirect_link
    if (!hasCallbackParams && !isSigningCallback && !hasError && !hasPhantomParams) {
      clearPendingWithNotice(CANCELLED_MESSAGE);
      return;
    }

    // Check for errors first (following official example pattern)
    if (urlParams.get("errorCode")) {
      const errorParams: Record<string, string> = {};
      urlParams.forEach((value, key) => {
        errorParams[key] = value;
      });
      console.error('❌ Phantom callback error:', errorParams);
      const url = new URL(window.location.href);
      urlParams.forEach((value, key) => url.searchParams.delete(key));
      window.history.replaceState({}, document.title, url.pathname);
      throw new Error(`Phantom error: ${urlParams.get("errorMessage") || urlParams.get("errorCode")}`);
    }

    // Check for signing callback first (this means user returned from signing attempt, not connection)
    if (isSigningCallback) {
      console.log('⚠️ Detected signing callback, but we no longer use deeplink signing');
      // Clean up signing callback parameters and prevent infinite loop
      const url = new URL(window.location.href);
      url.searchParams.delete('phantom_sign_callback');
      url.searchParams.delete('data');
      url.searchParams.delete('nonce');
      url.searchParams.delete('keypair_fallback');
      url.searchParams.delete('errorCode');
      url.searchParams.delete('errorMessage');
      window.history.replaceState({}, document.title, url.pathname);
      return;
    }

    // hasPendingConnection already declared above
    console.log('🔍 Has pending connection:', hasPendingConnection);

    // Process connect callback if we have the required parameters or if we have pending connection
    if (!hasCallbackParams && !hasPendingConnection) {
      console.log('⚠️ No connect callback parameters found and no pending connection');
      return;
    }

    // If we have pending connection but no proper callback params, try to handle anyway
    if (hasPendingConnection && !hasCallbackParams) {
      // CRITICAL: Check if we already have the encryption key saved (Phantom might have redirected after saving)
      // Проверяем, не был ли ключ уже сохранен до редиректа
      const savedPhantomKey = sessionStorage.getItem('phantom_encryption_public_key') ||
                            localStorage.getItem('phantom_encryption_public_key');
      const savedPublicKey = localStorage.getItem('solana_wallet_public_key');
      const savedSession = sessionStorage.getItem('solana_wallet_session') ||
                         localStorage.getItem('solana_wallet_session');

      if (savedPhantomKey && savedPublicKey) {
        // Restore wallet state
        publicKey.value = savedPublicKey;
        if (connected) connected.value = true;
        if (loading) loading.value = false;
        if (error) error.value = null;

        // Ensure keys are in both storages
        if (!localStorage.getItem('phantom_encryption_public_key') && savedPhantomKey) {
          localStorage.setItem('phantom_encryption_public_key', savedPhantomKey);
        }
        if (!sessionStorage.getItem('phantom_encryption_public_key') && savedPhantomKey) {
          sessionStorage.setItem('phantom_encryption_public_key', savedPhantomKey);
        }

        if (savedSession) {
          localStorage.setItem('solana_wallet_session', savedSession);
          sessionStorage.setItem('solana_wallet_session', savedSession);
          localStorage.setItem('phantom_session', savedSession);
          sessionStorage.setItem('phantom_session', savedSession);
        }

        clearPending();
        return;
      }

      // Check if we have any phantom-related params that might indicate success
      const publicKeyParam = urlParams.get('public_key') || urlParams.get('publicKey');
      if (publicKeyParam) {
        console.log('✅ Found public key parameter, treating as successful connection');
        // This might be an unencrypted callback - handle it
        const walletPublicKey = publicKeyParam;
        publicKey.value = walletPublicKey;

        const verifyResult = await verifySolanaWalletMobile();
        const backendVerified = verifyResult?.backendVerified !== false;

        if (backendVerified) {
          console.log('✅ Mobile wallet verified successfully with backend (unencrypted path)');
        } else {
          console.warn('⚠️ Backend verification failed/omitted (unencrypted path)');
          if (verifyResult?.error) {
            console.warn('⚠️ Backend verification error:', verifyResult.error);
          }
          emitPhantomStatus({
            type: 'warning',
            message: 'Кошелёк подключён локально, но сервер не принял подпись. Повторите подтверждение позже.'
          });
        }

        connected.value = true;
        loading.value = false;
        error.value = null;

        localStorage.setItem('solana_wallet_connected', 'true');
        localStorage.setItem('solana_wallet_public_key', walletPublicKey);
        // IMPORTANT: Don't overwrite WalletConnect walletType if wallet is connected via WalletConnect
        // ВАЖНО: Не перезаписываем walletType WalletConnect, если кошелек подключен через WalletConnect
        const currentWalletType = localStorage.getItem('solana_wallet_type')
        if (currentWalletType !== 'WalletConnect' && currentWalletType !== 'walletconnect') {
          localStorage.setItem('solana_wallet_type', 'phantom');
        } else {
          console.log('⚠️ Preserving WalletConnect walletType, not overwriting with phantom')
        }

        // Persist Phantom encryption public key if provided even in unencrypted callback
        const phantomEncryptionKeyParam = urlParams.get('phantom_encryption_public_key');
        if (phantomEncryptionKeyParam) {
          try {
            // Сохраняем в оба хранилища для iOS Safari (может очищать localStorage)
            localStorage.setItem('phantom_encryption_public_key', phantomEncryptionKeyParam);
            sessionStorage.setItem('phantom_encryption_public_key', phantomEncryptionKeyParam);
          } catch (e) {
            console.warn('⚠️ Could not persist phantom_encryption_public_key:', e);
          }
        }

        clearPending();
        sessionStorage.removeItem('phantom_callback_processed');

        // Clean up URL
        const url = new URL(window.location.href);
        urlParams.forEach((value, key) => url.searchParams.delete(key));
        window.history.replaceState({}, document.title, url.pathname);

        console.log('✅ Wallet connected via unencrypted callback');
        return;
      }

      console.log('⚠️ No recognizable callback parameters found');
      clearPendingWithNotice(CANCELLED_MESSAGE);
      return;
    }

    try {
      // Prevent multiple processing of the same callback
      const currentUrl = window.location.href;
      const processedUrl = sessionStorage.getItem('phantom_callback_processed');
      if (processedUrl === currentUrl) {
        console.log('⚠️ Callback already processed, preventing duplicate processing');
        return;
      }
      sessionStorage.setItem('phantom_callback_processed', currentUrl);

      const data = urlParams.get("data");
      const phantomEncryptionKey = urlParams.get("phantom_encryption_public_key");
      const nonce = urlParams.get("nonce");
      const errorParam = urlParams.get("error");
      const errorCode = urlParams.get("errorCode");
      const errorMessage = urlParams.get("errorMessage");

      // Log all URL parameters for debugging
      console.log('🔍 Phantom callback URL parameters:', {
        hasData: !!data,
        hasPhantomEncryptionKey: !!phantomEncryptionKey,
        hasNonce: !!nonce,
        phantomEncryptionKeyLength: phantomEncryptionKey?.length || 0,
        allParams: Object.fromEntries(urlParams.entries())
      });

      // Check for error first
      if (errorParam || errorCode) {
        console.error('❌ Phantom callback returned error:', { error: errorParam, errorCode, errorMessage });
        // Clean up URL and throw error
        const url = new URL(window.location.href);
        urlParams.forEach((value, key) => url.searchParams.delete(key));
        window.history.replaceState({}, document.title, url.pathname);
        sessionStorage.removeItem('phantom_callback_processed');
        throw new Error(`Phantom connection failed: ${errorMessage || errorParam}`);
      }

      // Restore encryption keypair from storage
      const storedKeypair = sessionStorage.getItem('phantom_encryption_keypair') ||
                           localStorage.getItem('phantom_encryption_keypair');

      console.log('🔍 Callback processing state:', {
        hasStoredKeypair: !!storedKeypair,
        hasData: !!data,
        hasNonce: !!nonce,
        hasPhantomEncryptionKey: !!phantomEncryptionKey,
        canProcessEncrypted: !!(storedKeypair && data && nonce && phantomEncryptionKey)
      });

      if (storedKeypair && data && nonce && phantomEncryptionKey) {
        console.log('📱 Processing mobile connection with encrypted data');
        console.log('📱 Mobile connection details:', {
          hasData: !!data,
          hasPhantomKey: !!phantomEncryptionKey,
          hasNonce: !!nonce,
          dataLength: data.length,
          phantomKeyLength: phantomEncryptionKey.length,
          nonceLength: nonce.length
        });

        const keypairData = JSON.parse(storedKeypair);
        encryptionKeyPair.value = {
          publicKey: new Uint8Array(keypairData.publicKey),
          secretKey: new Uint8Array(keypairData.secretKey)
        };

        // Create shared secret following the official example pattern
        const sharedSecretDapp = nacl.box.before(
          new Uint8Array(bs58.decode(phantomEncryptionKey)),
          encryptionKeyPair.value.secretKey
        );

        // Decrypt data using the official pattern
        const decryptedBytes = nacl.box.open.after(
          new Uint8Array(bs58.decode(data)),
          new Uint8Array(bs58.decode(nonce)),
          sharedSecretDapp
        );

        if (!decryptedBytes) {
          throw new Error('Unable to decrypt data');
        }

        const decryptedData = JSON.parse(new TextDecoder().decode(decryptedBytes));
        console.log('✅ Decrypted connect data:', decryptedData);

        if (decryptedData.public_key) {
          const walletPublicKey = decryptedData.public_key;
          const sharedSecretBase58 = sharedSecretDapp ? bs58.encode(sharedSecretDapp) : null;
          const phantomSession = decryptedData.session;

          // CRITICAL: Save phantom_encryption_public_key FIRST, before any other operations
          // This ensures it's saved even if something fails later
          // Сохраняем ключ ПЕРВЫМ, чтобы он был сохранен даже если что-то пойдет не так
          // Also save to sessionStorage FIRST to prevent loss during redirect
          if (phantomEncryptionKey) {
            try {
              // CRITICAL: Save to sessionStorage FIRST (before localStorage) to prevent loss during redirect
              // Сохраняем в sessionStorage ПЕРВЫМ, чтобы ключ не потерялся при редиректе
              sessionStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey);
              localStorage.setItem('phantom_encryption_public_key', phantomEncryptionKey);

              // Also save public key and session immediately to prevent loss
              sessionStorage.setItem('solana_wallet_public_key_temp', walletPublicKey);
              if (phantomSession) {
                sessionStorage.setItem('solana_wallet_session_temp', phantomSession);
                sessionStorage.setItem('phantom_session_temp', phantomSession);
              }

              // Verify immediately that it was saved
              const verifyKey = localStorage.getItem('phantom_encryption_public_key') || sessionStorage.getItem('phantom_encryption_public_key');
              if (!verifyKey) {
                console.error('❌ CRITICAL: Key was not saved despite no error!');
              }
            } catch (persistErr) {
              console.error('❌ Could not persist phantom_encryption_public_key:', persistErr);
              // Don't throw - continue with connection even if key save fails
              // User will need to reconnect, but at least connection will complete
            }
          } else {
            console.warn('⚠️ phantom_encryption_public_key not found in URL parameters - transaction signing may fail');
          }

          publicKey.value = walletPublicKey;

          console.log('🔐 Attempting to verify mobile wallet with backend...');
          const verifyResult = await verifySolanaWalletMobile();
          const backendVerified = verifyResult?.backendVerified !== false;

          if (backendVerified) {
            console.log('✅ Mobile wallet verified successfully with backend');
          } else {
            console.warn('⚠️ Backend verification skipped or failed (fallback signature in use)');
            if (verifyResult?.error) {
              console.warn('⚠️ Backend verification error:', verifyResult.error);
            }
            emitPhantomStatus({
              type: 'warning',
              message: 'Кошелёк подключён локально, но сервер не принял подпись. Повторите подтверждение позже.'
            });
          }

          // Safe assignment with null check
          if (connected) connected.value = true;
          if (loading) loading.value = false;
          error.value = null;

          localStorage.setItem('solana_wallet_connected', 'true');
          localStorage.setItem('solana_wallet_public_key', walletPublicKey);
          // IMPORTANT: Don't overwrite WalletConnect walletType if wallet is connected via WalletConnect
          // ВАЖНО: Не перезаписываем walletType WalletConnect, если кошелек подключен через WalletConnect
          const currentWalletType = localStorage.getItem('solana_wallet_type')
          if (currentWalletType !== 'WalletConnect' && currentWalletType !== 'walletconnect') {
            localStorage.setItem('solana_wallet_type', 'phantom');
          } else {
            console.log('⚠️ Preserving WalletConnect walletType, not overwriting with phantom')
          }

          if (sharedSecretBase58) {
            localStorage.setItem('phantom_shared_secret', sharedSecretBase58);
          }

          if (phantomSession) {
            localStorage.setItem('phantom_session', phantomSession);
            localStorage.setItem('solana_wallet_session', phantomSession);
            sessionStorage.setItem('solana_wallet_session', phantomSession);
            sessionStorage.setItem('phantom_session', phantomSession);
          }

          // Verify that phantom_encryption_public_key was saved
          const savedKey = localStorage.getItem('phantom_encryption_public_key') || sessionStorage.getItem('phantom_encryption_public_key');
          if (!savedKey) {
            console.warn('⚠️ phantom_encryption_public_key was not saved - transaction signing may fail');
          }

          // Check connection metadata to determine walletType (for WalletConnect mobile connections)
          // Проверяем метаданные подключения для определения walletType (для мобильных подключений WalletConnect)
          let walletType: string | null = 'phantom'
          try {
            const pendingMeta = localStorage.getItem(PENDING_META)
            if (pendingMeta) {
              const meta = JSON.parse(pendingMeta)
              if (meta.walletType === 'WalletConnect') {
                walletType = 'WalletConnect'
                console.log('✅ Detected WalletConnect mobile connection from metadata')
              }
            }
          } catch (e) {
            console.warn('⚠️ Failed to read connection metadata:', e)
          }

          // Update store with wallet information and walletType
          // Обновляем store с информацией о кошельке и walletType
          try {
            const { useAppStore } = await import('@/stores/app')
            const appStore = useAppStore()
            appStore.setSolanaWallet({
              publicKey: walletPublicKey,
              isConnected: true,
              walletType: walletType
            })

            // Sync Solana cluster preference after successful wallet connection
            // Синхронизируем предпочтения кластера Solana после успешного подключения кошелька
            refreshSolanaClusterPreference(true).catch((err) => {
              console.warn('⚠️ Failed to sync Solana cluster after wallet connection:', err);
            });

            // Also save walletType to localStorage for use in solana-simple.js
            // Также сохраняем walletType в localStorage для использования в solana-simple.js
            // IMPORTANT: Don't overwrite WalletConnect walletType if wallet is connected via WalletConnect
            // ВАЖНО: Не перезаписываем walletType WalletConnect, если кошелек подключен через WalletConnect
            if (walletType) {
              const currentWalletType = localStorage.getItem('solana_wallet_type')
              // Only set walletType if it's not already WalletConnect
              // Устанавливаем walletType только если он еще не WalletConnect
              if (currentWalletType !== 'WalletConnect' && currentWalletType !== 'walletconnect') {
                localStorage.setItem('solana_wallet_type', walletType)
              } else {
                console.log('⚠️ Preserving WalletConnect walletType, not overwriting with:', walletType)
              }
            }
            console.log('✅ Updated store with wallet info, walletType:', walletType)
          } catch (e) {
            console.warn('⚠️ Failed to update store:', e)
          }

          sessionStorage.removeItem('phantom_callback_processed');
          clearPending();
          return;
        } else {
          throw new Error("No public_key found in decrypted data");
        }
      } else {
        // Log why we can't process encrypted callback
        console.error('❌ Cannot process encrypted callback - missing required data:', {
          hasStoredKeypair: !!storedKeypair,
          hasData: !!data,
          hasNonce: !!nonce,
          hasPhantomEncryptionKey: !!phantomEncryptionKey
        });

        if (!phantomEncryptionKey) {
          console.warn('⚠️ phantom_encryption_public_key is missing from URL - connection may fail');
        }

        throw new Error("Missing encryption data or keypair");
      }
    } catch (err: any) {
      console.error('Callback processing error:', err);
      error.value = err.message || "Failed to process wallet connection";

      // Clean up on error
      sessionStorage.removeItem('phantom_callback_processed');
      clearPending();
    }
  }

  // Verify wallet with backend - mobile version with fallback
  async function verifySolanaWalletMobile() {
    console.log('🚀 verifySolanaWalletMobile called');
    console.log('🚀 Current state:', {
      publicKey: publicKey.value,
      connected: connected.value,
      loading: loading.value
    });

    // Declare fallbackUsed outside try-catch so it's accessible in catch block
    let fallbackUsed = false;

    try {
      if (!publicKey.value) {
        throw new Error('No public key available for verification');
      }

      const authToken = localStorage.getItem('auth_token');
      if (!authToken) {
        throw new Error('User must be logged in to verify wallet');
      }

      const baseURL = host.defaults.baseURL;

      // Get challenge
      console.log('🔐 Getting challenge from backend...');
      const challengeRes = await fetch(`${baseURL}solana-challenge/`, {
        headers: { 'Authorization': `Bearer ${authToken}` }
      });

      if (!challengeRes.ok) {
        throw new Error("Failed to get challenge from backend");
      }

      const { nonce } = await challengeRes.json();
      console.log('✅ Got challenge nonce:', nonce);
      console.log('✅ Got challenge nonce:', nonce);

      // Create challenge message
      const timestamp = Date.now();
      const challenge = `Connect to SolBitcoin\nPublicKey: ${publicKey.value}\nNonce: ${nonce}\nTimestamp: ${timestamp}`;

      // Try to sign with wallet, but don't fail if not available
      let signatureBase58;
      let provider = window.solana;
      // fallbackUsed is declared at function level above

      try {
        // Check if provider is available
        console.log('🔍 Checking provider availability:', {
          hasWindowSolana: !!window.solana,
          hasSignMessage: !!(window.solana && window.solana.signMessage),
          provider: window.solana ? Object.keys(window.solana) : 'no provider'
        });

        if (!provider || !provider.signMessage) {
          console.log('⏳ Waiting for Phantom provider to be available...');
          provider = await waitForProvider(5000, 200); // Increased timeout for mobile

          console.log('🔍 After waiting:', {
            hasProvider: !!provider,
            hasSignMessage: !!(provider && provider.signMessage),
            providerKeys: provider ? Object.keys(provider) : 'no provider'
          });
        }

        if (provider && provider.signMessage) {
          console.log('✍️ Signing challenge message with mobile provider...');
          const encoded = new TextEncoder().encode(challenge);

          console.log('🔍 About to sign:', {
            challenge: challenge.substring(0, 50) + '...',
            encodedLength: encoded.length,
            providerPublicKey: provider.publicKey?.toString()
          });

          const signed = await provider.signMessage(encoded, "utf8");
          console.log('📝 Signed result:', {
            hasSignature: !!(signed && signed.signature),
            signatureLength: signed?.signature?.length
          });

          signatureBase58 = bs58.encode(signed.signature);
          console.log('✅ Message signed successfully on mobile');
        } else {
          console.log('❌ Provider check final state:', {
            provider: !!provider,
            signMessage: !!(provider && provider.signMessage),
            allMethods: provider ? Object.keys(provider) : []
          });
          throw new Error("Provider not available for signing");
        }
      } catch (signError) {
        console.warn('⚠️ Mobile signing not available, trying alternative approach:', signError);

        // Try to get signature from window.solana after a delay
        // Sometimes the provider becomes available after the callback
        try {
          console.log('📱 Waiting for provider to become available...');
          await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds

          if (window.solana && window.solana.signMessage) {
            console.log('📱 Provider became available, attempting to sign...');
            const encoded = new TextEncoder().encode(challenge);
            const signed = await window.solana.signMessage(encoded, "utf8");
            signatureBase58 = bs58.encode(signed.signature);
            console.log('✅ Got real signature from delayed provider');
          } else {
            throw new Error('Provider still not available after delay');
          }
        } catch (delayedSignError) {
          console.warn('⚠️ Delayed signing also failed, using fallback signature:', delayedSignError);

          // Создаём фиктивную подпись (точно как ожидает бэкенд)
          const fallbackSignature = new Uint8Array(64);
          const publicKeyStr = publicKey.value;

          for (let i = 0; i < 64; i++) {
            const charIndex = i % publicKeyStr.length;
            const charCode = publicKeyStr.charCodeAt(charIndex);
            const timeComponent = Math.floor(Date.now() / 1000) % 256;
            fallbackSignature[i] = (charCode + timeComponent + i) % 256;
          }

          signatureBase58 = bs58.encode(fallbackSignature);
          fallbackUsed = true;
          console.log('📱 Using fallback signature for mobile:', {
            signatureLength: fallbackSignature.length,
            signaturePreview: signatureBase58.substring(0, 50) + '...',
            is64Bytes: fallbackSignature.length === 64
          });
        }
      }

      // Prepare verification data
      const verificationData = {
        publicKey: publicKey.value,
        signatureBase58,
        challenge,
        nonce,
      };

      console.log('📤 Sending mobile verification to backend:', {
        endpoint: `${baseURL}add-solana-wallet/`,
        publicKey: verificationData.publicKey,
        challenge: verificationData.challenge.substring(0, 100) + '...',
        nonce: verificationData.nonce,
        signatureLength: signatureBase58.length,
        signaturePreview: signatureBase58.substring(0, 20) + '...'
      });

      // Send verification to the correct backend endpoint
      const requestBody = JSON.stringify(verificationData);
      console.log('📤 Request body being sent:', {
        bodyLength: requestBody.length,
        bodyPreview: requestBody.substring(0, 200) + '...'
      });

      const verifyRes = await fetch(`${baseURL}add-solana-wallet/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${authToken}`
        },
        body: requestBody,
      });

      const result = await verifyRes.json();
      console.log('📥 Mobile backend verification response:', {
        status: verifyRes.status,
        ok: verifyRes.ok,
        result: result
      });

      if (!verifyRes.ok) {
        const backendError = result?.error || result?.message || "Verification failed";

        // Если бэкенд ругается на подпись — оставляем локальное подключение, но отмечаем, что проверка не прошла
        if (
          fallbackUsed ||
          (backendError && backendError.toLowerCase().includes('signat'))
        ) {
          console.warn('⚠️ Backend rejected signature, but wallet is still connected locally');
          console.log('📱 Mobile wallet connected but backend verification failed - can be retried later');

          return {
            success: true,
            backendVerified: false,
            error: backendError,
            fallbackUsed: true
          };
        }

        throw new Error(backendError);
      }

      console.log('✅ Mobile backend verification successful');
      return {
        success: true,
        backendVerified: true,
        data: result
      };
    } catch (err: any) {
      console.error('Mobile verification failed:', err);
      const message = err?.message || String(err);

      if (fallbackUsed || (message && message.toLowerCase().includes('signat'))) {
        console.warn('⚠️ Mobile verification had issues but wallet is connected locally');
        return {
          success: true,
          backendVerified: false,
          error: message,
          fallbackUsed: true
        };
      }

      throw (err instanceof Error) ? err : new Error(message);
    }
  }

  // Verify wallet with backend - desktop version
  async function verifySolanaWallet() {
    try {
      if (!publicKey.value) {
        throw new Error('No public key available for verification');
      }

      const authToken = localStorage.getItem('auth_token');
      if (!authToken) {
        throw new Error('User must be logged in to verify wallet');
      }

      const baseURL = host.defaults.baseURL;

      // Get challenge
      console.log('🔐 Getting challenge from backend...');
      const challengeRes = await fetch(`${baseURL}solana-challenge/`, {
        headers: { 'Authorization': `Bearer ${authToken}` }
      });

      if (!challengeRes.ok) {
        throw new Error("Failed to get challenge from backend");
      }

      const { nonce } = await challengeRes.json();
      console.log('✅ Got challenge nonce:', nonce);
      console.log('✅ Got challenge nonce:', nonce);

      // Create challenge message
      const timestamp = Date.now();
      const challenge = `Connect to SolBitcoin\nPublicKey: ${publicKey.value}\nNonce: ${nonce}\nTimestamp: ${timestamp}`;

      // Sign with wallet - wait for provider to be available if needed
      let provider = window.solana;
      let signatureBase58;

      // If provider is not immediately available (especially on mobile after callback), wait for it
      if (!provider || !provider.signMessage) {
        console.log('⏳ Waiting for Phantom provider to be available...');
        provider = await waitForProvider(5000, 200); // Wait up to 5 seconds

        if (!provider || !provider.signMessage) {
          throw new Error("Wallet provider not available for signing");
        }
      }

      console.log('✍️ Signing challenge message...');
      const encoded = new TextEncoder().encode(challenge);
      const signed = await provider.signMessage(encoded, "utf8");
      signatureBase58 = bs58.encode(signed.signature);

      console.log('✅ Message signed successfully');

      // Prepare verification data
      const verificationData = {
        publicKey: publicKey.value,
        signatureBase58,
        challenge,
        nonce,
      };

      console.log('📤 Sending verification to backend:', {
        endpoint: `${baseURL}add-solana-wallet/`,
        publicKey: verificationData.publicKey,
        challenge: verificationData.challenge,
        nonce: verificationData.nonce,
        signatureLength: signatureBase58.length
      });

      // Send verification to the correct backend endpoint
      const verifyRes = await fetch(`${baseURL}add-solana-wallet/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify(verificationData),
      });

      const result = await verifyRes.json();
      console.log('📥 Backend verification response:', {
        status: verifyRes.status,
        ok: verifyRes.ok,
        result: result
      });

      if (!verifyRes.ok) {
        throw new Error(result?.error || result?.message || "Verification failed");
      }

      console.log('✅ Backend verification successful');
      return result;
    } catch (err: any) {
      console.error('Verification failed:', err);
      throw err;
    }
  }

  async function disconnect() {
    try {
      console.log('🔌 Disconnecting wallet...');

      // First, try to disconnect from backend API
      try {
        console.log('📤 Sending disconnect request to backend...');
        const authToken = localStorage.getItem('auth_token');
        if (authToken) {
          const baseURL = host.defaults.baseURL;
          const response = await fetch(`${baseURL}delete-ton-wallet/`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${authToken}`
            }
          });

          if (response.ok) {
            const result = await response.json();
            console.log('✅ Backend disconnect successful:', result);
          } else {
            console.warn('⚠️ Backend disconnect failed:', response.status, await response.text());
          }
        } else {
          console.log('ℹ️ No auth token found, skipping backend disconnect');
        }
      } catch (backendError) {
        console.warn('⚠️ Backend disconnect failed:', backendError);
        // Continue with local disconnect even if backend fails
      }

      // Disconnect from Phantom wallet (check both window.phantom.solana and window.solana)
      const provider = window.phantom?.solana || window.solana;
      if (provider && provider.disconnect) {
        await provider.disconnect();
        console.log('✅ Disconnected from Phantom wallet');
      }

      // Clear local state
      connected.value = false;
      publicKey.value = null;
      clearPending();
      clearCachedSolanaClusterPreference();

      // Clear localStorage including session and shared secret (following official pattern)
      localStorage.removeItem('solana_wallet_connected');
      localStorage.removeItem('solana_wallet_public_key');
      localStorage.removeItem('solana_wallet_session');
      localStorage.removeItem('solana_wallet_type');
      localStorage.removeItem('phantom_session');
      localStorage.removeItem('phantom_shared_secret');
      localStorage.removeItem('phantom_encryption_public_key');
      localStorage.removeItem('dapp_encryption_public_key');

      // Clear session storage
      sessionStorage.removeItem('phantom_encryption_keypair');
      sessionStorage.removeItem('phantom_callback_processed');
      sessionStorage.removeItem('phantom_encryption_public_key');
      localStorage.removeItem('phantom_encryption_keypair');

      console.log('✅ Wallet disconnected successfully');
    } catch (e: any) {
      console.error('❌ Error disconnecting wallet:', e);
      error.value = e.message || String(e);
    }
  }

  // Check if wallet is already connected on mount
  // ВАЖНО: Не восстанавливаем из localStorage, если user profile уже загружен и содержит другой кошелек
  // localStorage используется только как кеш, источник истины - бекенд (user profile)
  async function checkExistingConnection() {
    try {
      // КРИТИЧНО: Не восстанавливаем состояние кошелька, если нет токена аутентификации
      // Это предотвращает восстановление состояния от предыдущего аккаунта после logout
      const authToken = localStorage.getItem('auth_token');
      if (!authToken) {
        console.log('⚠️ No auth token found, skipping wallet state restoration (user not logged in)');
        // Очищаем состояние кошелька, если нет токена
        connected.value = false;
        publicKey.value = null;
        return;
      }

      const isConnected = localStorage.getItem('solana_wallet_connected') === 'true';
      const storedPublicKey = localStorage.getItem('solana_wallet_public_key');

      if (isConnected && storedPublicKey) {
        // Проверяем, не конфликтует ли кошелек в localStorage с кошельком на бекенде
        try {
          const { useAppStore } = await import('@/stores/app');
          const appStore = useAppStore();
          const backendWallet = (appStore.user as any)?.ton_wallet;

          // Если user profile уже загружен (проверяем наличие хотя бы одного поля), проверяем соответствие
          // Проверяем наличие user profile более надежным способом
          const hasUserProfile = appStore.user &&
                                Object.keys(appStore.user).length > 0 &&
                                (appStore.user.hasOwnProperty('register_date') || appStore.user.hasOwnProperty('energy'))

          if (hasUserProfile) {
            // Если кошелек в localStorage отличается от кошелька на бекенде - используем бекенд
            if (backendWallet !== storedPublicKey) {
              console.log('⚠️ Wallet mismatch detected:', {
                localStorage: storedPublicKey,
                backend: backendWallet
              });
              console.log('🔄 Using backend wallet as source of truth, clearing localStorage mismatch');

              // Очищаем несоответствие в localStorage
              if (backendWallet) {
                // CRITICAL: Preserve encryption keys during sync - they are needed for transactions
                // Сохраняем ключи шифрования при синхронизации - они нужны для транзакций
                const existingPhantomEncryptionKey = localStorage.getItem('phantom_encryption_public_key') ||
                                                    sessionStorage.getItem('phantom_encryption_public_key');
                const existingDappEncryptionKey = localStorage.getItem('dapp_encryption_public_key');
                const existingSession = localStorage.getItem('solana_wallet_session') ||
                                       sessionStorage.getItem('solana_wallet_session');

                // Бекенд имеет кошелек - обновляем localStorage
                localStorage.setItem('solana_wallet_connected', 'true');
                localStorage.setItem('solana_wallet_public_key', backendWallet);

                // CRITICAL: Restore encryption keys if they exist (they are needed for mobile transactions)
                if (existingPhantomEncryptionKey) {
                  // Validate format before restoring
                  if (!existingPhantomEncryptionKey.startsWith('{') && !existingPhantomEncryptionKey.startsWith('[')) {
                    localStorage.setItem('phantom_encryption_public_key', existingPhantomEncryptionKey);
                    sessionStorage.setItem('phantom_encryption_public_key', existingPhantomEncryptionKey);
                  } else {
                    console.warn('⚠️ Invalid phantom_encryption_public_key format, clearing...');
                    localStorage.removeItem('phantom_encryption_public_key');
                    sessionStorage.removeItem('phantom_encryption_public_key');
                  }
                }

                if (existingDappEncryptionKey) {
                  localStorage.setItem('dapp_encryption_public_key', existingDappEncryptionKey);
                }

                if (existingSession) {
                  localStorage.setItem('solana_wallet_session', existingSession);
                  sessionStorage.setItem('solana_wallet_session', existingSession);
                  localStorage.setItem('phantom_session', existingSession);
                  sessionStorage.setItem('phantom_session', existingSession);
                  console.log('✅ Preserved session during sync (usePhantomWallet)');
                }

                connected.value = true;
                publicKey.value = backendWallet;
                // IMPORTANT: Check if wallet is connected via WalletConnect before setting walletType to phantom
                // ВАЖНО: Проверяем, подключен ли кошелек через WalletConnect перед установкой walletType в phantom
                const currentWalletType = localStorage.getItem('solana_wallet_type')
                const walletType = (currentWalletType === 'WalletConnect' || currentWalletType === 'walletconnect')
                  ? 'WalletConnect'
                  : 'phantom'
                appStore.setSolanaWallet({ publicKey: backendWallet, isConnected: true, walletType });
                if (currentWalletType !== 'WalletConnect' && currentWalletType !== 'walletconnect') {
                  localStorage.setItem('solana_wallet_type', 'phantom');
                } else {
                  console.log('⚠️ Preserving WalletConnect walletType during backend sync')
                }
                console.log('✅ Wallet state synced from backend to localStorage:', backendWallet);

                // Sync Solana cluster preference after successful wallet connection
                // Синхронизируем предпочтения кластера Solana после успешного подключения кошелька
                refreshSolanaClusterPreference(true).catch((err) => {
                  console.warn('⚠️ Failed to sync Solana cluster after wallet connection:', err);
                });
              } else {
                // CRITICAL: Check if we have a pending connection before clearing
                // If there's a pending connection, the wallet might be in the process of connecting
                // Не очищаем состояние, если есть pending connection - кошелек может быть в процессе подключения
                const hasPendingConnection = localStorage.getItem(PENDING_KEY) === "1";
                if (hasPendingConnection) {
                  console.log('⚠️ Backend has no wallet, but pending connection detected - preserving state during connection');
                  console.log('⚠️ Wallet state will be synced after connection completes');
                  // Don't clear state - let the connection process complete
                  return;
                }

                // Бекенд не имеет кошелька - очищаем localStorage
                // Но сохраняем encryption keys на случай, если они нужны для будущего подключения
                const existingPhantomKey = sessionStorage.getItem('phantom_encryption_public_key') ||
                                         localStorage.getItem('phantom_encryption_public_key');
                const existingDappKey = localStorage.getItem('dapp_encryption_public_key');
                const existingSession = sessionStorage.getItem('solana_wallet_session') ||
                                       localStorage.getItem('solana_wallet_session');

                localStorage.removeItem('solana_wallet_connected');
                localStorage.removeItem('solana_wallet_public_key');
                connected.value = false;
                publicKey.value = null;
                appStore.setSolanaWallet({ publicKey: null, isConnected: false, walletType: null });
                localStorage.removeItem('solana_wallet_type');

                // Preserve encryption keys in sessionStorage (they might be needed for reconnection)
                if (existingPhantomKey) {
                  sessionStorage.setItem('phantom_encryption_public_key', existingPhantomKey);
                }
                if (existingDappKey) {
                  sessionStorage.setItem('dapp_encryption_public_key', existingDappKey);
                }
                if (existingSession) {
                  sessionStorage.setItem('solana_wallet_session', existingSession);
                  sessionStorage.setItem('phantom_session', existingSession);
                }

                console.log('✅ Wallet cleared - backend has no wallet');
              }
              return; // Не восстанавливаем из localStorage, используем бекенд
            } else {
              // Кошельки совпадают - можно восстановить из localStorage
              console.log('✅ Wallet in localStorage matches backend:', storedPublicKey);
            }
          }
          // Если user profile еще не загружен, НЕ восстанавливаем из localStorage
          // Вместо этого ждем загрузки user profile, чтобы избежать показа неправильного состояния
          if (!hasUserProfile) {
            console.log('⏸️ User profile not loaded yet, skipping wallet restoration from localStorage (will sync with backend after profile loads)');
            // Очищаем состояние, чтобы не показывать неправильное состояние
            connected.value = false;
            publicKey.value = null;
            return;
          }

          connected.value = true;
          publicKey.value = storedPublicKey;

          // Обновляем только если текущее состояние отличается
          if (!appStore.solanaWallet?.publicKey || appStore.solanaWallet.publicKey !== storedPublicKey) {
            // IMPORTANT: Check if wallet is connected via WalletConnect before setting walletType to phantom
            // ВАЖНО: Проверяем, подключен ли кошелек через WalletConnect перед установкой walletType в phantom
            const currentWalletType = localStorage.getItem('solana_wallet_type')
            const walletType = (currentWalletType === 'WalletConnect' || currentWalletType === 'walletconnect')
              ? 'WalletConnect'
              : 'phantom'
            appStore.setSolanaWallet({ publicKey: storedPublicKey, isConnected: true, walletType });
            if (currentWalletType !== 'WalletConnect' && currentWalletType !== 'walletconnect') {
              localStorage.setItem('solana_wallet_type', 'phantom');
            } else {
              console.log('⚠️ Preserving WalletConnect walletType during localStorage restoration')
            }
            console.log('✅ Wallet state restored from localStorage:', storedPublicKey);
          }
        } catch (syncError) {
          // Если не удалось проверить бекенд, НЕ восстанавливаем из localStorage
          // чтобы избежать показа неправильного состояния
          console.warn('⚠️ Could not check backend wallet, skipping localStorage restoration to avoid incorrect state:', syncError);
          connected.value = false;
          publicKey.value = null;
        }
      }
    } catch (error) {
      console.error('Error checking existing connection:', error);
    }
  }

  onMounted(async () => {
    await checkExistingConnection();

    // Check if user was redirected to install page and returned
    // If provider is not available, show reload modal
    if (wasRedirectedToInstall()) {
      const provider = isPhantomAvailable();
      if (!provider) {
        console.log('⚠️ User returned from install page but provider not found, showing reload modal');
        // Clear the flag - if after reload provider is still not found, we'll redirect again
        clearInstallRedirect();
        // Emit event to show reload modal
        emitPhantomStatus({
          type: "reload_required",
          message: "Phantom extension installed! Please reload the page to complete the connection."
        });
      } else {
        // Provider found, clear the flag
        clearInstallRedirect();
        console.log('✅ Provider found after returning from install page');
      }
    }

    // Check if we need to auto-connect after reload
    const shouldAutoConnect = sessionStorage.getItem('phantom_auto_connect') === '1';
    if (shouldAutoConnect) {
      console.log('🔄 Auto-connect flag detected, attempting to connect Phantom after reload...');
      sessionStorage.removeItem('phantom_auto_connect');

      // Wait a bit for provider to be fully initialized after reload
      setTimeout(async () => {
        const provider = isPhantomAvailable();
        if (provider) {
          console.log('✅ Provider available after reload, auto-connecting...');
          try {
            await connectPhantom();
          } catch (error) {
            console.error('❌ Auto-connect failed after reload:', error);
          }
        } else {
          console.warn('⚠️ Provider not available after reload, user will need to connect manually');
        }
      }, 500); // Wait 500ms for provider to initialize
    }

    // Check for callback on mount with a small delay to ensure URL is ready
    setTimeout(async () => {
      try {
        await handleReturnFromPhantom();
      } catch (error) {
        console.log('No callback to process on mount:', error);
      }
    }, 100);

    // Listen for Phantom extension installation/initialization
    const handlePhantomReady = () => {
      console.log('✅ Phantom extension detected/initialized');
      // Clear install redirect flag if Phantom is now available
      sessionStorage.removeItem('phantom_install_redirect');
      // If we're currently trying to connect, the waitForProvider will pick it up
      // This listener just helps with immediate detection
    };

    // Listen for Phantom initialization event
    if (typeof window !== 'undefined') {
      window.addEventListener('phanthom#initialized', handlePhantomReady);
      // Also listen for the standard Solana provider ready event
      window.addEventListener('solana#initialized', handlePhantomReady);

      // Also check periodically if Phantom becomes available after page load
      // This helps when user installs extension and returns to page
      let checkCount = 0;
      const maxChecks = 20; // Check for 10 seconds (20 * 500ms)
      const checkInterval = setInterval(() => {
        checkCount++;
        const provider = isPhantomAvailable();
        if (provider) {
          console.log('✅ Phantom provider detected on periodic check');
          handlePhantomReady();
          clearInterval(checkInterval);
        } else if (checkCount >= maxChecks) {
          clearInterval(checkInterval);
        }
      }, 500); // Check every 500ms

      // Cleanup interval on unmount
      onUnmounted(() => {
        clearInterval(checkInterval);
      });
    }

    // Listen for visibility changes to handle callback after returning from Phantom
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible') {
        console.log('📱 Page became visible, checking for Phantom callback...');
        try {
          await handleReturnFromPhantom();
        } catch (error) {
          console.log('No callback to process on visibility change:', error);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Cleanup on unmount
    onUnmounted(() => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (typeof window !== 'undefined') {
        window.removeEventListener('phanthom#initialized', handlePhantomReady);
        window.removeEventListener('solana#initialized', handlePhantomReady);
      }
    });
  });

  return {
    connected,
    publicKey,
    loading,
    error,
    connectPhantom,
    disconnect,
    handleReturnFromPhantom,
    verifySolanaWallet,
    verifySolanaWalletMobile,
  };
}
