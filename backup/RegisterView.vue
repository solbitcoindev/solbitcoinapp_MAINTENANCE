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
          <!-- Контейнер для плавной анимации высоты -->
          <div ref="stepContainer" class="step-container">
            <!-- Шаг 1: Username и Email -->
            <Transition name="slide-fade" mode="out-in" @before-leave="measureCurrentHeight" @before-enter="measureNextHeight" @after-leave="animateHeightChange" @after-enter="() => { nextTick(() => { updateContainerHeight() }) }">
              <div v-if="accountCreated !== 'confirmed' && accountCreated !== true" key="step1" class="space-y-4">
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
                  <div class="relative">
                    <input
                      v-model="email"
                      name="email"
                      type="email"
                      required
                      autocomplete="email"
                      :class="['w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40', email && !email.includes('@') ? 'pr-24' : '']"
                      placeholder="you@example.com"
                    />
                    <button
                      v-if="email && !email.includes('@')"
                      type="button"
                      @click="email += '@gmail.com'"
                      class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/40 hover:text-white/60 transition-colors text-sm"
                    >
                      @gmail.com
                    </button>
                  </div>
                  <div v-if="codeSentMessage" class="text-xs text-white/60">
                    {{ codeSentMessage }}
                  </div>
                </div>
              </div>
            </Transition>

            <!-- Шаг 2: Код подтверждения -->
            <Transition name="slide-fade" mode="out-in" @before-leave="measureCurrentHeight" @before-enter="measureNextHeight" @after-leave="animateHeightChange" @after-enter="() => { nextTick(() => { updateContainerHeight() }) }">
              <div v-if="accountCreated === true" key="step2" class="space-y-4">
                <div class="space-y-2">
                  <label class="block text-xs text-white/70">Email code</label>
                  <input
                    v-model="emailCode"
                    autocomplete="one-time-code"
                    @input="handleCodeInput"
                    class="code-input w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40 text-center text-lg tracking-widest uppercase"
                    placeholder="Enter code"
                    maxlength="12"
                  />
                </div>
              </div>
            </Transition>

            <!-- Шаг 3: Пароль и реферальный код -->
            <Transition name="slide-fade" mode="out-in" @before-leave="measureCurrentHeight" @before-enter="measureNextHeight" @after-leave="animateHeightChange" @after-enter="() => { nextTick(() => { nextTick(() => { updateContainerHeight() }) }) }">
              <div v-if="accountCreated === 'confirmed'" key="step3" class="space-y-4">
                <div class="space-y-2">
                  <label class="block text-xs text-white/70">Referral code (optional)</label>
                  <div class="relative">
                    <input
                      v-model="referralCode"
                      @input="saveReferralCodeToStorage"
                      name="referral_code"
                      autocomplete="off"
                      :disabled="!!referralCodeError"
                      :class="['w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40', (referralCode || referralCodeError) ? 'pr-20' : '', referralCodeError ? 'opacity-60 cursor-not-allowed' : '']"
                      placeholder="Enter referral code"
                    />
                    <button
                      v-show="referralCode || referralCodeError"
                      type="button"
                      @click="clearReferralCode"
                      class="absolute inset-y-0 right-2 my-auto h-9 px-3 rounded-md bg-white/5 text-white/70 hover:text-white hover:bg-white/10 transition-colors text-sm font-medium z-20 flex items-center justify-center min-w-[60px]"
                      title="Clear referral code"
                    >
                      Clear
                    </button>
                  </div>
                  <div v-if="referralCodeError" class="text-xs text-red-400">{{ referralCodeError }}</div>
                  <div v-if="referralCode && !referralCodeError" class="text-xs text-green-400">
                    ✓ Referral code loaded
                  </div>
                </div>
                <div class="space-y-2">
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
                <div class="space-y-2">
                  <label class="block text-xs text-white/70">Confirm password</label>
                  <div class="relative">
                    <input :type="showPassword2 ? 'text' : 'password'" v-model="password2" name="password2" required autocomplete="new-password" class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40" placeholder="Repeat your password" />
                    <button type="button" @click="showPassword2 = !showPassword2" class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10" :aria-label="showPassword2 ? 'Hide password' : 'Show password'">{{ showPassword2 ? 'Hide' : 'Show' }}</button>
                  </div>
                </div>
              </div>
            </Transition>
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
import { ref, watch, onBeforeUnmount, computed, onMounted, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { register, loginWithIdentifierPassword, confirmEmail, requestEmailCode } from '@/services/auth'
import LoginModal from '@/components/LoginModal.vue'

const router = useRouter()
const route = useRoute()

const stepContainer = ref(null)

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
      return
    }
  }

  // Если в URL нет, проверяем sessionStorage
  const savedCode = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)
  if (savedCode) {
    referralCode.value = savedCode
  }
}

// Функция для сохранения реферального кода в sessionStorage при ручном вводе
const saveReferralCodeToStorage = () => {
  // Если есть ошибка, не сохраняем (поле заблокировано)
  if (referralCodeError.value) {
    return
  }
  if (referralCode.value && referralCode.value.trim()) {
    sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, referralCode.value.trim())
  }
}

// Функция для очистки реферального кода
const clearReferralCode = () => {
  referralCode.value = ''
  referralCodeError.value = ''
  // Очищаем sessionStorage
  sessionStorage.removeItem(REFERRAL_CODE_STORAGE_KEY)
}

// Функция для обновления высоты контейнера
const updateContainerHeight = (immediate = false) => {
  if (!stepContainer.value) return

  const container = stepContainer.value
  const activeStep = container.querySelector('.space-y-4')

  if (!activeStep) return

  // Для немедленного обновления (без анимации) - убираем transition
  if (immediate) {
    const currentTransition = container.style.transition
    container.style.transition = 'none'
    container.style.minHeight = 'auto'
    container.style.height = 'auto'
    void container.offsetHeight
    const height = activeStep.scrollHeight
    container.style.minHeight = `${height}px`
    container.style.height = 'auto'
    // Восстанавливаем transition в следующем кадре
    requestAnimationFrame(() => {
      container.style.transition = currentTransition || ''
    })
  } else {
    // Для плавной анимации - используем requestAnimationFrame для синхронизации
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const currentTransition = container.style.transition
        container.style.transition = 'none'
        container.style.minHeight = 'auto'
        container.style.height = 'auto'
        void container.offsetHeight
        const height = activeStep.scrollHeight
        container.style.transition = currentTransition || ''
        container.style.minHeight = `${height}px`
        container.style.height = 'auto'
      })
    })
  }
}

// Переменные для управления высотой
const currentHeight = ref(null)
const nextHeight = ref(null)

// Функция для измерения высоты перед исчезновением старого контента
const measureCurrentHeight = (el) => {
  if (!stepContainer.value || !el) return
  currentHeight.value = el.scrollHeight
}

// Функция для измерения высоты нового контента
const measureNextHeight = (el) => {
  if (!stepContainer.value || !el) return

  const container = stepContainer.value

  // Сохраняем текущую высоту контейнера
  if (!currentHeight.value && container.style.minHeight) {
    currentHeight.value = parseInt(container.style.minHeight) || el.scrollHeight
  }

  // Временно показываем элемент для измерения
  const originalStyles = {
    visibility: el.style.visibility,
    position: el.style.position,
    opacity: el.style.opacity,
    height: el.style.height,
    width: el.style.width
  }

  el.style.visibility = 'hidden'
  el.style.position = 'absolute'
  el.style.opacity = '1'
  el.style.height = 'auto'
  el.style.width = '100%'

  // Принудительный reflow
  void el.offsetHeight

  nextHeight.value = el.scrollHeight

  // Восстанавливаем стили
  Object.assign(el.style, originalStyles)

  // Устанавливаем текущую высоту контейнера для плавного перехода
  if (currentHeight.value) {
    container.style.transition = 'none'
    container.style.minHeight = `${currentHeight.value}px`
    void container.offsetHeight
  }
}

// Функция для изменения высоты после исчезновения старого контента
const animateHeightChange = () => {
  if (!stepContainer.value || !nextHeight.value) return

  const container = stepContainer.value

  // Восстанавливаем transition и анимируем к новой высоте
  requestAnimationFrame(() => {
    container.style.transition = ''
    container.style.minHeight = `${nextHeight.value}px`
  })
}

// Инициализация при монтировании компонента
onMounted(() => {
  processReferralCode()

  // Инициализация высоты контейнера после монтирования
  nextTick(() => {
    updateContainerHeight(true)
  })

  // Дополнительная проверка после монтирования
  const finalCheck = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY) || route.query.ref
  if (finalCheck) {
    const code = typeof finalCheck === 'string' ? finalCheck.trim() : String(finalCheck).trim()
    if (code) {
      referralCode.value = code
      sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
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

// Обработка ввода кода (принимает буквы и цифры)
const handleCodeInput = (e) => {
  // Оставляем только буквы и цифры, преобразуем в верхний регистр
  emailCode.value = e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12)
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
  errors.value = []
  successMessage.value = ''
  loading.value = true
  try {
    if (!isLogin.value) {
      if (!accountCreated.value) {
        // Первый шаг: отправляем код подтверждения
        // Убеждаемся, что реферальный код сохранен в sessionStorage перед переходом к следующему шагу
        if (route.query.ref && typeof route.query.ref === 'string') {
          const code = route.query.ref.trim()
          if (code) {
            sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
            referralCode.value = code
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
        return
      } else if (accountCreated.value === true) {
        // Второй шаг: подтверждаем код
        // Проверяем, что реферальный код все еще в sessionStorage
        const savedCode = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)

        if (!emailCode.value || emailCode.value.length < 4) {
          errors.value = ['Please enter the confirmation code (at least 4 characters)']
          return
        }

        // Подтверждаем email
        if (isConfirmingEmail.value) {
          return // Защита от повторных нажатий
        }
        isConfirmingEmail.value = true

        try {
          await confirmEmail({ code: emailCode.value })

          // Переходим к третьему шагу - вводу пароля
          // Восстанавливаем реферальный код в поле из всех возможных источников
          const codeToRestore = referralCode.value?.trim() || savedCode || (route.query.ref ? String(route.query.ref).trim() : '')
          if (codeToRestore) {
            referralCode.value = codeToRestore
            sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, codeToRestore)
          }

          accountCreated.value = 'confirmed'
          successMessage.value = 'Please enter your password to complete registration.'
          errors.value = []
          return
        } catch (error) {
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
          }, 1000)
        }
      } else if (accountCreated.value === 'confirmed') {
        // Третий шаг: создаем пользователя с паролем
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
        }

        await register({
          username: username.value,
          email: email.value.toLowerCase(),
          password: password.value,
          password2: password2.value,
          referral_code: codeToUse
        })

        // Очищаем sessionStorage после успешной регистрации
        sessionStorage.removeItem(REFERRAL_CODE_STORAGE_KEY)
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
  // Обновляем высоту при изменении пароля (появляются/исчезают подсказки и ошибки)
  if (accountCreated.value === 'confirmed') {
    nextTick(() => {
      updateContainerHeight()
    })
  }
})

// Watch password2 для обновления высоты
watch(password2, () => {
  if (accountCreated.value === 'confirmed') {
    nextTick(() => {
      updateContainerHeight()
    })
  }
})

// Watch accountCreated changes to reset validation
watch(accountCreated, () => {
  if (accountCreated.value !== 'confirmed') {
    passwordValidationErrors.value = []
  }
})

// Анимация высоты контейнера при смене шагов
// Не обновляем здесь - только через @after-enter для плавности

// Обновляем высоту при изменении содержимого (ошибки, сообщения)
watch([errors, successMessage, passwordValidationErrors, codeSentMessage], () => {
  nextTick(() => {
    updateContainerHeight()
  })
})

onBeforeUnmount(() => {
  clearInterval(timerId)
  timerId = null
})
</script>

<style scoped>
/* Контейнер для плавной анимации высоты */
.step-container {
  position: relative;
  transition: min-height 0.5s cubic-bezier(0.16, 1, 0.3, 1);
  overflow: visible;
}

/* Плавные анимации переходов между шагами */
.slide-fade-enter-active {
  transition: opacity 0.5s ease-out, transform 0.5s cubic-bezier(0.16, 1, 0.3, 1);
  transition-delay: 0.9s; /* После исчезновения (0.4s) + изменения высоты (0.5s) */
}

.slide-fade-leave-active {
  transition: opacity 0.4s ease-in, transform 0.4s cubic-bezier(0.7, 0, 0.84, 0);
  position: absolute;
  width: 100%;
}

.slide-fade-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.slide-fade-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}

.slide-fade-enter-to,
.slide-fade-leave-from {
  opacity: 1;
  transform: translateY(0);
}

/* Placeholder в обычном регистре, ввод в верхнем */
.code-input::placeholder {
  text-transform: none;
  font-size: 0.875rem;
  letter-spacing: normal;
}
</style>

