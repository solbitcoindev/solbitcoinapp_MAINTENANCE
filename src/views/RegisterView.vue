<template>
  <div class="flex items-center justify-center min-h-screen w-full px-6">
    <div class="relative w-full max-w-md">
      <div class="absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-blue-500/40 via-cyan-400/40 to-emerald-400/40 blur-xl opacity-50"></div>
      <form
        class="relative w-full rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-6 text-white shadow-2xl space-y-4"
        @submit.prevent="onSubmit"
        autocomplete="on"
      >
        <div class="text-center space-y-1">
            <h1 class="text-2xl font-semibold tracking-tight">{{ isLogin ? 'Sign in' : 'Create account' }}</h1>
            <p v-if="headerSubtitle" class="text-sm text-white/60">{{ headerSubtitle }}</p>
        </div>

        <template v-if="!isLogin">
          <div v-if="accountCreated !== 'confirmed'" class="space-y-2">
            <label class="block text-xs text-white/70">Username</label>
            <input v-model="username" name="username" required autocomplete="username" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="your_username" />
          </div>
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <label class="block text-xs text-white/70">Email</label>
              <span
                v-if="accountCreated === 'confirmed'"
                class="text-xs font-medium text-emerald-400"
              >Confirmed</span>
            </div>
            <input v-model="email" name="email" type="email" required autocomplete="email" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="you@example.com" />
            <div v-if="codeSentMessage" class="text-xs text-white/60">
              {{ codeSentMessage }}
            </div>
          </div>
          <div v-if="accountCreated === true" class="space-y-2">
            <label class="block text-xs text-white/70">Email code</label>
            <input v-model="emailCode" inputmode="numeric" autocomplete="one-time-code" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Enter verification code" />
          </div>
        <div v-if="accountCreated === 'confirmed'" class="space-y-2">
            <label class="block text-xs text-white/70">Referral code (optional)</label>
            <input v-model="referralCode" @input="saveReferralCodeToStorage" name="referral_code" autocomplete="off" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Enter referral code" />
            <div v-if="referralCodeError" class="text-xs text-red-400">{{ referralCodeError }}</div>
            <div v-if="referralCode && !referralCodeError" class="text-xs text-green-400">
              ✓ Referral code loaded
            </div>
        </div>
        <div v-if="accountCreated === 'confirmed'" class="space-y-2">
            <label class="block text-xs text-white/70">Password</label>
            <div class="relative">
              <input :type="showPassword ? 'text' : 'password'" v-model="password" name="password" required autocomplete="new-password" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Enter a strong password" />
              <button type="button" @click="showPassword = !showPassword" class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10" :aria-label="showPassword ? 'Hide password' : 'Show password'">{{ showPassword ? 'Hide' : 'Show' }}</button>
            </div>
          <!-- Показываем ошибки валидации только если они есть -->
          <div v-if="passwordValidationErrors.length > 0" class="text-xs text-red-400 space-y-1">
            <div v-for="error in passwordValidationErrors" :key="error" class="flex items-center">
              <span class="text-red-400 mr-1">•</span>
              <span>{{ error }}</span>
            </div>
          </div>

          <!-- Показываем краткую подсказку только если пароль пустой -->
          <div v-else-if="!password" class="text-xs text-white/60">
            <div>Password must contain: 6+ chars, A-Z, a-z, 0-9, special chars</div>
          </div>
        </div>
          <div v-if="accountCreated === 'confirmed'" class="space-y-2">
            <label class="block text-xs text-white/70">Confirm password</label>
            <div class="relative">
              <input :type="showPassword2 ? 'text' : 'password'" v-model="password2" name="password2" required autocomplete="new-password" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Repeat your password" />
              <button type="button" @click="showPassword2 = !showPassword2" class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10" :aria-label="showPassword2 ? 'Hide password' : 'Show password'">{{ showPassword2 ? 'Hide' : 'Show' }}</button>
            </div>
          </div>
          <button :disabled="loading || isConfirmingEmail" class="w-full py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-yellow-600 shadow-lg shadow-orange-500/30 text-black disabled:opacity-60 disabled:cursor-not-allowed font-medium">
            {{
              !accountCreated ? 'Send Code' :
              accountCreated === true ? (isConfirmingEmail ? 'Confirming...' : 'Confirm Email') :
              'Create Account'
            }}
          </button>
        </template>

        <template v-else>
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Email</label>
            <input v-model="identifier" name="identifier" required autocomplete="username" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="you@example.com" />
          </div>
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Password</label>
            <div class="relative">
              <input :type="showPassword ? 'text' : 'password'" v-model="password" name="password" required autocomplete="current-password" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Enter your password" />
              <button type="button" @click="showPassword = !showPassword" class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10" :aria-label="showPassword ? 'Hide password' : 'Show password'">{{ showPassword ? 'Hide' : 'Show' }}</button>
            </div>
          </div>
          <button :disabled="loading" class="w-full py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-yellow-600 shadow-lg shadow-orange-500/30 text-black disabled:opacity-60 disabled:cursor-not-allowed font-medium">Sign in</button>
        </template>

        <LoginModal v-if="showLoginModal" @close="showLoginModal=false" />
        <div v-if="errors.length" class="text-red-400 text-sm space-y-1">
          <div v-for="(e, i) in errors" :key="i">{{ e }}</div>
        </div>
        <div v-if="successMessage" class="text-green-400 text-sm">
          {{ successMessage }}
        </div>

        <!-- Кнопка переключения между логином и регистрацией -->
        <div class="text-center pt-2">
          <button type="button" class="text-sm text-yellow-500 hover:text-yellow-300 transition-colors" @click="isLogin = !isLogin">
            {{ isLogin ? 'Need an account? Sign up' : 'Already have an account? Sign in' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onBeforeUnmount, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { register, loginWithIdentifierPassword, confirmEmail, requestEmailCode } from '@/services/auth'
import LoginModal from '@/components/LoginModal.vue'

const router = useRouter()
const route = useRoute()

const username = ref('')
const email = ref('')
const emailCode = ref('')
const password = ref('')
const password2 = ref('')
const referralCode = ref('')
const referralCodeError = ref('')
const loading = ref(false)
const errors = ref([])
const showLoginModal = ref(false)
const isLogin = ref(false)
const identifier = ref('')
const showPassword = ref(false)
const showPassword2 = ref(false)

// resend code timer state
const secondsLeft = ref(0)
let timerId = null
const sendingCode = ref(false)
const codeSentMessage = ref('')
const accountCreated = ref(false)
const successMessage = ref('')
const isConfirmingEmail = ref(false)
const passwordValidationErrors = ref([])

const headerSubtitle = computed(() => {
  if (isLogin.value) return 'Continue your progress'
  if (accountCreated.value === 'confirmed') return ''
  return 'Start your journey'
})

// Константа для ключа sessionStorage
const REFERRAL_CODE_STORAGE_KEY = 'referral_code_pending'

// Функция для обработки реферального кода из URL и sessionStorage
const processReferralCode = () => {
  // Сначала проверяем URL параметр
  const refFromUrl = route.query.ref
  if (refFromUrl && typeof refFromUrl === 'string') {
    const code = refFromUrl.trim()
    if (code) {
      referralCode.value = code
      // Сохраняем в sessionStorage для сохранения между шагами
      sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
      console.log('📎 Referral code from URL:', code)
      return
    }
  }
  
  // Если в URL нет, проверяем sessionStorage
  const savedCode = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)
  if (savedCode) {
    referralCode.value = savedCode
    console.log('📎 Referral code from sessionStorage:', savedCode)
  }
}

// Функция для сохранения реферального кода в sessionStorage при ручном вводе
const saveReferralCodeToStorage = () => {
  if (referralCode.value && referralCode.value.trim()) {
    sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, referralCode.value.trim())
  }
}

// Инициализация при монтировании компонента
onMounted(() => {
  console.log('🔍 RegisterView mounted, checking referral code...')
  console.log('🔍 Current route.query.ref:', route.query.ref)
  console.log('🔍 Current sessionStorage:', sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY))
  
  processReferralCode()
  
  // Дополнительная проверка после монтирования
  const finalCheck = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY) || route.query.ref
  if (finalCheck) {
    const code = typeof finalCheck === 'string' ? finalCheck.trim() : String(finalCheck).trim()
    if (code) {
      referralCode.value = code
      sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
      console.log('📎 Final referral code check on mount:', code)
    }
  }
})

// Отслеживаем изменения в URL параметрах (включая первую загрузку)
watch(() => route.query.ref, (newRef) => {
  if (newRef && typeof newRef === 'string') {
    const code = newRef.trim()
    if (code) {
      referralCode.value = code
      sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
      console.log('📎 Referral code updated from URL (watch):', code)
    }
  }
}, { immediate: true })

const startTimer = (seconds = 60) => {
  secondsLeft.value = seconds
  clearInterval(timerId)
  timerId = setInterval(() => {
    if (secondsLeft.value > 0) {
      secondsLeft.value -= 1
    } else {
      clearInterval(timerId)
      timerId = null
    }
  }, 1000)
}

const onSendCode = async () => {
  errors.value = []
  if (!email.value) return
  try {
    sendingCode.value = true
    codeSentMessage.value = ''
    const res = await requestEmailCode(email.value)
    codeSentMessage.value = res?.message || 'Code sent'
    startTimer(60)
  } catch (e) {
    const data = e?.response?.data
    if (data && typeof data === 'object') {
      errors.value = Object.entries(data).flatMap(([, v]) => Array.isArray(v) ? v : [String(v)])
    } else {
      errors.value = [e?.message || 'Failed to send the code']
    }
    // Не запускать таймер при ошибке (например, "Code is required")
    secondsLeft.value = 0
  } finally {
    sendingCode.value = false
  }
}

// Функция валидации пароля
const validatePassword = (password) => {
  const errors = []

  if (password.length < 6) {
    errors.push('Password must be at least 6 characters long')
  }

  if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    errors.push('Password must contain at least one special character (!@#$%^&*()_+-=[]{}|;:,.<>?)')
  }

  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter')
  }

  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter')
  }

  if (!/\d/.test(password)) {
    errors.push('Password must contain at least one number')
  }

  return errors
}

// Функция для проверки пароля в реальном времени
const checkPasswordValidation = () => {
  if (password.value && accountCreated.value === 'confirmed') {
    passwordValidationErrors.value = validatePassword(password.value)
  } else {
    passwordValidationErrors.value = []
  }
}

const onSubmit = async () => {
  console.log('🚀 onSubmit called - isLogin:', isLogin.value, 'accountCreated:', accountCreated.value)
  console.log('🚀 accountCreated type:', typeof accountCreated.value)
  console.log('🚀 accountCreated === "confirmed":', accountCreated.value === 'confirmed')
  console.log('🚀 Current form state:', {
    username: username.value,
    email: email.value,
    emailCode: emailCode.value,
    password: password.value ? '***' : 'empty',
    password2: password2.value ? '***' : 'empty'
  })
  errors.value = []
  successMessage.value = ''
  loading.value = true
  try {
    if (!isLogin.value) {
      console.log('🔍 Entering registration flow')
      if (!accountCreated.value) {
        // Первый шаг: отправляем код подтверждения
        console.log('📧 Step 1: Sending email code for:', email.value)
        
        // Убеждаемся, что реферальный код сохранен в sessionStorage перед переходом к следующему шагу
        if (route.query.ref && typeof route.query.ref === 'string') {
          const code = route.query.ref.trim()
          if (code) {
            sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
            referralCode.value = code
            console.log('📎 Step 1: Saved referral code to storage:', code)
          }
        } else {
          // Проверяем, есть ли уже сохраненный код
          const savedCode = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)
          if (savedCode) {
            console.log('📎 Step 1: Found saved referral code:', savedCode)
          }
        }
        
        if (!email.value) {
          errors.value = ['Please enter your email address']
          return
        }
        await requestEmailCode(email.value.toLowerCase())
        accountCreated.value = true
        successMessage.value = 'Confirmation code sent! Please check your email and enter the code.'
        errors.value = []
        console.log('✅ Step 1 completed: Code sent, accountCreated set to true')
        return
      } else if (accountCreated.value === true) {
        // Второй шаг: подтверждаем код
        console.log('🔐 Step 2: Confirming email code:', emailCode.value)
        
        // Проверяем, что реферальный код все еще в sessionStorage
        const savedCode = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)
        console.log('📎 Step 2: Referral code in storage:', savedCode || 'none')
        
        if (!emailCode.value) {
          errors.value = ['Please enter the confirmation code']
          return
        }

        // Подтверждаем email
        if (isConfirmingEmail.value) {
          console.log('⚠️ Already confirming email, ignoring duplicate request')
          return // Защита от повторных нажатий
        }
        isConfirmingEmail.value = true

        console.log('🔄 Calling confirmEmail with code:', emailCode.value)
        try {
          const result = await confirmEmail({ code: emailCode.value })
          console.log('✅ confirmEmail result:', result)

          // Переходим к третьему шагу - вводу пароля
          // Восстанавливаем реферальный код в поле из всех возможных источников
          const codeToRestore = referralCode.value?.trim() || savedCode || (route.query.ref ? String(route.query.ref).trim() : '')
          if (codeToRestore) {
            referralCode.value = codeToRestore
            sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, codeToRestore)
            console.log('📎 Step 2: Restored referral code to field:', codeToRestore)
          } else {
            console.warn('⚠️ Step 2: No referral code found to restore')
          }
          
          accountCreated.value = 'confirmed'
          successMessage.value = 'Please enter your password to complete registration.'
          errors.value = []
          console.log('✅ Step 2 completed: Email confirmed, accountCreated set to confirmed')
          return
        } catch (error) {
          console.error('❌ Step 2 failed: Email confirmation error:', error)
          console.error('❌ Error details:', error?.response?.data)
          if (error?.response?.data?.error === 'Invalid confirmation code') {
            errors.value = ['This confirmation code has already been used or has expired. Please request a new code.']
          } else {
            errors.value = [error?.response?.data?.error || 'Email confirmation failed']
          }
          return
        } finally {
          // Задержка перед сбросом флага, чтобы предотвратить повторные вызовы
          setTimeout(() => {
            isConfirmingEmail.value = false
            console.log('🔄 isConfirmingEmail reset to false')
          }, 1000)
        }
      } else if (accountCreated.value === 'confirmed') {
        // Третий шаг: создаем пользователя с паролем
        console.log('👤 Step 3: Creating account with password:', username.value, email.value)
        if (!password.value || !password2.value) {
          errors.value = ['Please enter password and confirm it']
          return
        }

        if (password.value !== password2.value) {
          errors.value = ['Passwords do not match']
          return
        }

        // Валидация пароля
        const passwordErrors = validatePassword(password.value)
        if (passwordErrors.length > 0) {
          passwordValidationErrors.value = passwordErrors
          errors.value = ['Please fix password requirements above']
          return
        }

        console.log('🔄 Creating user with password:', { username: username.value, email: email.value })
        console.log('🔄 About to call register function...')
        
        // Используем код из поля или из sessionStorage или из URL
        // Важно: проверяем все возможные источники
        const savedCode = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)
        const codeFromField = referralCode.value?.trim() || ''
        const codeFromUrl = route.query.ref ? String(route.query.ref).trim() : ''
        
        // Приоритет: поле > sessionStorage > URL
        let codeToUse = codeFromField || savedCode || codeFromUrl || undefined
        
        // Если нашли код, убеждаемся что он сохранен
        if (codeToUse && !savedCode) {
          sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, codeToUse)
          console.log('📎 Step 3: Saved referral code to storage:', codeToUse)
        }
        
        console.log('🔄 Step 3: Referral code check before registration:', {
          fromField: codeFromField || 'empty',
          fromStorage: savedCode || 'empty',
          fromUrl: codeFromUrl || 'empty',
          finalCode: codeToUse || 'none',
          willBeSent: !!codeToUse,
          routeQuery: route.query
        })
        
        if (!codeToUse) {
          console.warn('⚠️ Step 3: No referral code found! Check URL parameter and sessionStorage')
          console.warn('⚠️ Full route object:', route)
          console.warn('⚠️ Full query:', route.query)
        } else {
          console.log('✅ Step 3: Referral code will be sent:', codeToUse)
        }
        
        const registerResult = await register({ 
          username: username.value, 
          email: email.value.toLowerCase(), 
          password: password.value, 
          password2: password2.value,
          referral_code: codeToUse
        })
        console.log('✅ Register function completed:', registerResult)

        // Очищаем sessionStorage после успешной регистрации
        sessionStorage.removeItem(REFERRAL_CODE_STORAGE_KEY)
        console.log('🧹 Cleared referral code from sessionStorage')

        // Переключаемся на экран логина
        console.log('✅ Step 3 completed: Account created successfully')
        isLogin.value = true
        successMessage.value = 'Account created successfully! Please sign in with your email and password.'

        // Очищаем поля регистрации и устанавливаем email для логина
        identifier.value = email.value.toLowerCase() // Устанавливаем email для логина в нижнем регистре
        username.value = ''
        email.value = ''
        emailCode.value = ''
        password.value = ''
        password2.value = ''
        referralCode.value = ''
        referralCodeError.value = ''
        accountCreated.value = false
      } else {
        console.log('❌ Unexpected accountCreated value:', accountCreated.value)
      }
    } else {
      await loginWithIdentifierPassword(identifier.value.toLowerCase(), password.value)

      // Всегда переходим на прелоадер после логина
      router.push('/preload')
    }
  } catch (e) {
    const data = e?.response?.data
    if (data && typeof data === 'object') {
      if (data.referral_code) {
        referralCodeError.value = data.referral_code
        errors.value = []
      } else {
        errors.value = Object.entries(data).flatMap(([, v]) => Array.isArray(v) ? v : [String(v)])
      }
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
    emailCode.value = ''
    password.value = ''
    password2.value = ''
    // Не очищаем referralCode при переключении, восстанавливаем из sessionStorage
    processReferralCode()
    referralCodeError.value = ''
    codeSentMessage.value = ''
    secondsLeft.value = 0
    accountCreated.value = false
    successMessage.value = ''
    clearInterval(timerId)
    timerId = null
  }
})

// Watch password changes for real-time validation
watch(password, () => {
  checkPasswordValidation()
})

// Watch accountCreated changes to reset validation
watch(accountCreated, () => {
  if (accountCreated.value !== 'confirmed') {
    passwordValidationErrors.value = []
  }
})

onBeforeUnmount(() => {
  clearInterval(timerId)
  timerId = null
})
</script>

<style scoped>
</style>

