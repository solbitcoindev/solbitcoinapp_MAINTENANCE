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

        <!-- Индикатор прогресса регистрации -->
        <div v-if="!isLogin" class="flex items-center justify-center gap-2 py-2">
          <div
            v-for="step in 3"
            :key="step"
            :class="[
              'h-2 rounded-full transition-all duration-300',
              getStepStatus(step) === 'completed' ? 'bg-emerald-400 w-8' :
              getStepStatus(step) === 'active' ? 'bg-yellow-500 w-8' :
              'bg-white/20 w-2'
            ]"
          />
        </div>

        <template v-if="!isLogin">
          <!-- Контейнер для плавной анимации высоты -->
          <div ref="stepContainer" class="step-container">
            <!-- Шаг 1: Username и Email -->
            <Transition name="slide-fade" mode="out-in" @before-leave="measureCurrentHeight" @before-enter="measureNextHeight" @after-leave="animateHeightChange" @after-enter="() => { nextTick(() => { updateContainerHeight() }) }">
              <div v-if="accountCreated !== 'confirmed' && accountCreated !== true" key="step1" class="space-y-4">
              <div class="space-y-2">
                <label class="block text-xs text-white/70">Username</label>
                <input
                  ref="usernameInput"
                  v-model="username"
                  name="username"
                  required
                  autocomplete="username"
                  @blur="validateEmail"
                  class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40"
                  placeholder="your_username"
                />
                <div v-if="emailValidationError" class="text-xs text-red-400">{{ emailValidationError }}</div>
              </div>
        <div class="space-y-2">
                <div class="flex items-center justify-between">
          <label class="block text-xs text-white/70">Email</label>
                  <span v-if="emailValid && email" class="text-xs text-emerald-400">✓ Valid</span>
                </div>
                <div class="relative">
                  <input
                    ref="emailInput"
                    v-model="email"
                    name="email"
                    type="email"
                    required
                    autocomplete="email"
                    @input="validateEmail"
                    @blur="validateEmail"
                    :class="[
                      'w-full rounded-xl bg-white/10 outline-none ring-1 transition px-4 py-3 placeholder:text-white/40',
                      emailValid && email ? 'ring-emerald-400/50 focus:ring-2 focus:ring-emerald-400/60' :
                      emailValidationError ? 'ring-red-400/50 focus:ring-2 focus:ring-red-400/60' :
                      'ring-white/10 focus:ring-2 focus:ring-cyan-400/60',
                      email && !email.includes('@') ? 'pr-24' : ''
                    ]"
                    placeholder="you@example.com"
                  />
                  <button
                    v-if="email && !email.includes('@')"
                    type="button"
                    @click="email += '@gmail.com'; validateEmail()"
                    class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/40 hover:text-white/60 transition-colors text-sm"
                  >
                    @gmail.com
                  </button>
                </div>
                <div v-if="codeSentMessage" class="text-xs text-white/60 flex items-center gap-1">
                  <span class="text-emerald-400">✓</span>
                  <span>{{ codeSentMessage }}</span>
                </div>
              </div>
              </div>
            </Transition>

            <!-- Шаг 2: Код подтверждения -->
            <Transition name="slide-fade" mode="out-in" @before-leave="measureCurrentHeight" @before-enter="measureNextHeight" @after-leave="animateHeightChange" @after-enter="() => { nextTick(() => { updateContainerHeight() }) }">
              <div v-if="accountCreated === true" key="step2" class="space-y-4">
              <div class="space-y-2">
                <div class="flex items-center justify-between mb-2">
                  <label class="block text-xs text-white/70">Verification code</label>
                  <button
                    v-if="secondsLeft === 0"
                    type="button"
                    @click="resendCode"
                    :disabled="sendingCode"
                    class="text-xs text-yellow-500 hover:text-yellow-300 transition-colors disabled:opacity-50"
                  >
                    Resend code
                  </button>
                  <span v-else class="text-xs text-white/60">Resend in {{ secondsLeft }}s</span>
                </div>
                <div class="bg-white/5 rounded-xl p-3 mb-2">
                  <p class="text-xs text-white/60">Code sent to:</p>
                  <p class="text-sm text-white font-medium">{{ email }}</p>
                </div>
                <input
                  ref="emailCodeInput"
                  v-model="emailCode"
                  autocomplete="one-time-code"
                  @input="handleCodeInput"
                  class="code-input w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40 text-center text-lg tracking-widest uppercase"
                  placeholder="Enter code"
                  maxlength="12"
                />
                <div v-if="codeSentMessage" class="text-xs text-white/60 flex items-center gap-1">
                  <span class="text-emerald-400">✓</span>
                  <span>{{ codeSentMessage }}</span>
                </div>
              </div>
              </div>
            </Transition>

            <!-- Шаг 3: Пароль и реферальный код -->
            <Transition name="slide-fade" mode="out-in" @before-leave="measureCurrentHeight" @before-enter="measureNextHeight" @after-leave="animateHeightChange" @after-enter="() => { nextTick(() => { nextTick(() => { updateContainerHeight() }) }) }">
              <div v-if="accountCreated === 'confirmed'" key="step3" class="space-y-4">
              <div class="space-y-2">
                <label class="block text-xs text-white/70">Referral code (optional)</label>
                <input
                  v-model="referralCode"
                  @input="saveReferralCodeToStorage"
                  name="referral_code"
                  autocomplete="off"
                  class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40"
                  placeholder="Enter referral code"
                />
                <div v-if="referralCodeError" class="text-xs text-red-400">{{ referralCodeError }}</div>
                <div v-if="referralCode && !referralCodeError" class="text-xs text-green-400 flex items-center gap-1">
                  <span>✓</span>
                  <span>Referral code loaded</span>
                </div>
              </div>
              <div class="space-y-2">
                <label class="block text-xs text-white/70">Password</label>
                <div class="relative">
                  <input
                    ref="passwordInput"
                    :type="showPassword ? 'text' : 'password'"
                    v-model="password"
                    name="password"
                    required
                    autocomplete="new-password"
                    @input="checkPasswordValidation"
                    class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40"
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    @click="showPassword = !showPassword"
                    class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10"
                    :aria-label="showPassword ? 'Hide password' : 'Show password'"
                  >
                    {{ showPassword ? 'Hide' : 'Show' }}
                  </button>
                </div>

                <!-- Улучшенная валидация пароля с визуальными индикаторами -->
                <div v-if="password || passwordValidationErrors.length > 0" class="space-y-1.5 mt-2">
                  <div
                    v-for="rule in passwordRules"
                    :key="rule.key"
                    :class="[
                      'flex items-center gap-2 text-xs transition-colors',
                      rule.valid ? 'text-emerald-400' : 'text-white/40'
                    ]"
                  >
                    <span :class="rule.valid ? 'text-emerald-400' : 'text-white/20'">
                      {{ rule.valid ? '✓' : '○' }}
                    </span>
                    <span>{{ rule.label }}</span>
                  </div>
                </div>
                <div v-else class="text-xs text-white/60 mt-2">
                  Password must meet all requirements above
                </div>
              </div>
              <div class="space-y-2">
                <label class="block text-xs text-white/70">Confirm password</label>
          <div class="relative">
            <input
                    ref="password2Input"
                    :type="showPassword2 ? 'text' : 'password'"
                    v-model="password2"
                    name="password2"
                    required
                    autocomplete="new-password"
                    @input="checkPasswordMatch"
                    :class="[
                      'w-full rounded-xl bg-white/10 outline-none ring-1 transition px-4 py-3 placeholder:text-white/40',
                      password2 && password === password2 ? 'ring-emerald-400/50 focus:ring-2 focus:ring-emerald-400/60' :
                      password2 && password !== password2 ? 'ring-red-400/50 focus:ring-2 focus:ring-red-400/60' :
                      'ring-white/10 focus:ring-2 focus:ring-cyan-400/60'
                    ]"
                    placeholder="Repeat your password"
                  />
                  <button
                    type="button"
                    @click="showPassword2 = !showPassword2"
                    class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10"
                    :aria-label="showPassword2 ? 'Hide password' : 'Show password'"
                  >
                    {{ showPassword2 ? 'Hide' : 'Show' }}
                  </button>
                </div>
                <div v-if="password2 && password !== password2" class="text-xs text-red-400 flex items-center gap-1">
                  <span>✗</span>
                  <span>Passwords do not match</span>
                </div>
                <div v-else-if="password2 && password === password2" class="text-xs text-emerald-400 flex items-center gap-1">
                  <span>✓</span>
                  <span>Passwords match</span>
                </div>
              </div>
              </div>
            </Transition>
          </div>

          <!-- Улучшенные сообщения об успехе для регистрации -->
          <div v-if="successMessage && !isLogin && !(accountCreated === 'confirmed' && password)" class="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 w-full max-w-full overflow-hidden">
            <div class="text-emerald-400 text-sm flex items-start gap-2 break-words">
              <span class="text-emerald-400 mt-0.5 flex-shrink-0">✓</span>
              <span class="break-words">{{ successMessage }}</span>
            </div>
          </div>

          <button
            :disabled="loading || isConfirmingEmail || !canProceed"
            class="w-full py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-yellow-600 shadow-lg shadow-orange-500/30 text-black disabled:opacity-60 disabled:cursor-not-allowed font-medium transition-all"
          >
            <span v-if="loading || isConfirmingEmail" class="flex items-center justify-center gap-2">
              <svg class="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              {{
                !accountCreated ? 'Sending...' :
                accountCreated === true ? 'Confirming...' :
                'Creating Account...'
              }}
            </span>
            <span v-else>
              {{
                !accountCreated ? 'Send Code' :
                accountCreated === true ? 'Confirm Email' :
                'Create Account'
              }}
            </span>
          </button>
        </template>

        <template v-else>
          <div class="space-y-2">
            <label class="block text-xs text-white/70">Email</label>
            <input
              ref="loginEmailInput"
              v-model="identifier"
              name="identifier"
              required
              autocomplete="username"
              class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40"
              placeholder="you@example.com"
            />
          </div>
        <div class="space-y-2">
          <label class="block text-xs text-white/70">Password</label>
          <div class="relative">
            <input
                ref="loginPasswordInput"
              :type="showPassword ? 'text' : 'password'"
              v-model="password"
                name="password"
              required
              autocomplete="current-password"
              class="w-full rounded-xl bg-white/10 outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-cyan-400/60 transition px-4 py-3 placeholder:text-white/40"
              placeholder="Enter your password"
            />
            <button
              type="button"
              @click="showPassword = !showPassword"
              class="absolute inset-y-0 right-2 my-auto h-9 px-2 rounded-md text-white/70 hover:text-white hover:bg-white/10"
              :aria-label="showPassword ? 'Hide password' : 'Show password'"
            >
              {{ showPassword ? 'Hide' : 'Show' }}
            </button>
          </div>
        </div>
          <button
            :disabled="loading"
            class="w-full py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-yellow-600 shadow-lg shadow-orange-500/30 text-black disabled:opacity-60 disabled:cursor-not-allowed font-medium transition-all"
          >
            <span v-if="loading" class="flex items-center justify-center gap-2">
              <svg class="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Signing in...
            </span>
            <span v-else>Sign in</span>
          </button>
        </template>

        <!-- Улучшенные сообщения об ошибках -->
        <Transition name="slide-fade">
          <div v-if="errors.length" class="bg-red-500/10 border border-red-500/30 rounded-xl p-3 space-y-1">
            <div v-for="(e, i) in errors" :key="i" class="text-red-400 text-sm flex items-start gap-2">
              <span class="text-red-400 mt-0.5">✗</span>
              <span>{{ e }}</span>
            </div>
          </div>
        </Transition>

        <!-- Улучшенные сообщения об успехе для логина -->
        <Transition name="slide-fade">
          <div v-if="successMessage && isLogin" class="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 w-full max-w-full overflow-hidden">
            <div class="text-emerald-400 text-sm flex items-start gap-2 break-words">
              <span class="text-emerald-400 mt-0.5 flex-shrink-0">✓</span>
              <span class="break-words">{{ successMessage }}</span>
            </div>
          </div>
        </Transition>

        <!-- Кнопка переключения между логином и регистрацией -->
        <div class="text-center pt-2">
          <button
            type="button"
            class="text-sm transition-colors"
            @click="isLogin = !isLogin"
          >
            <template v-if="isLogin">
              <span class="text-white">Need an account? </span>
              <span class="text-yellow-500 hover:text-yellow-300 font-bold text-base">Sign up</span>
            </template>
            <template v-else>
              <span class="text-white">Already have an account? </span>
              <span class="text-yellow-500 hover:text-yellow-300 font-bold text-base">Sign in</span>
            </template>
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
import { useAppStore } from '@/stores/app'

const router = useRouter()
const route = useRoute()
const app = useAppStore()

// Refs для полей ввода
const usernameInput = ref(null)
const emailInput = ref(null)
const emailCodeInput = ref(null)
const passwordInput = ref(null)
const password2Input = ref(null)
const loginEmailInput = ref(null)
const loginPasswordInput = ref(null)
const stepContainer = ref(null)

const username = ref('')
const email = ref('')
const emailCode = ref('')
const password = ref('')
const password2 = ref('')
const referralCode = ref('')
const referralCodeError = ref('')
const referralCodeFromUrl = ref(false) // Флаг, что код пришел из URL
const loading = ref(false)
const errors = ref([])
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

// Валидация email
const emailValid = ref(false)
const emailValidationError = ref('')

// Ключи для sessionStorage
const REFERRAL_CODE_STORAGE_KEY = 'referral_code_pending'
const REGISTRATION_CREDENTIALS_KEY = 'registration_credentials'

const headerSubtitle = computed(() => {
  if (isLogin.value) return 'Continue your progress'
  if (accountCreated.value === 'confirmed') return 'Almost there!'
  if (accountCreated.value === true) return 'Check your email'
  return 'Start your journey'
})

// Правила валидации пароля с визуальными индикаторами
const passwordRules = computed(() => {
  const pwd = password.value
  return [
    {
      key: 'length',
      label: 'At least 6 characters',
      valid: pwd.length >= 6
    },
    {
      key: 'uppercase',
      label: 'One uppercase letter (A-Z)',
      valid: /[A-Z]/.test(pwd)
    },
    {
      key: 'lowercase',
      label: 'One lowercase letter (a-z)',
      valid: /[a-z]/.test(pwd)
    },
    {
      key: 'number',
      label: 'One number (0-9)',
      valid: /\d/.test(pwd)
    },
    {
      key: 'special',
      label: 'One special character (!@#$%...)',
      valid: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pwd)
    }
  ]
})

// Проверка возможности продолжить
const canProceed = computed(() => {
  if (!accountCreated.value) {
    return emailValid.value && email.value && username.value
  }
  if (accountCreated.value === true) {
    return emailCode.value && emailCode.value.length >= 4 && emailCode.value.length <= 12
  }
  if (accountCreated.value === 'confirmed') {
    const allRulesValid = passwordRules.value.every(rule => rule.valid)
    return allRulesValid && password.value && password2.value && password.value === password2.value
  }
  return false
})

// Получение статуса шага для индикатора прогресса
const getStepStatus = (step) => {
  if (!accountCreated.value) {
    return step === 1 ? 'active' : 'pending'
  }
  if (accountCreated.value === true) {
    return step === 1 ? 'completed' : step === 2 ? 'active' : 'pending'
  }
  if (accountCreated.value === 'confirmed') {
    return step <= 2 ? 'completed' : 'active'
  }
  return 'pending'
}

// Валидация email
const validateEmail = () => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!email.value) {
    emailValid.value = false
    emailValidationError.value = ''
    return
  }
  if (emailRegex.test(email.value.toLowerCase())) {
    emailValid.value = true
    emailValidationError.value = ''
  } else {
    emailValid.value = false
    emailValidationError.value = 'Please enter a valid email address'
  }
}

// Обработка ввода кода (принимает буквы и цифры)
const handleCodeInput = (e) => {
  // Оставляем только буквы и цифры, преобразуем в верхний регистр
  emailCode.value = e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12)
}

// Проверка совпадения паролей
const checkPasswordMatch = () => {
  // Просто для визуальной обратной связи
}

// Функция для обработки реферального кода из URL и sessionStorage
const processReferralCode = () => {
  const refFromUrl = route.query.ref
  if (refFromUrl && typeof refFromUrl === 'string') {
    const code = refFromUrl.trim()
    if (code) {
      referralCode.value = code
      referralCodeFromUrl.value = true
      sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
      return
    }
  }

  const savedCode = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)
  if (savedCode) {
    referralCode.value = savedCode
    // Проверяем, пришел ли сохраненный код из URL (если он совпадает с текущим URL параметром)
    referralCodeFromUrl.value = route.query.ref === savedCode
  }
}

// Функция для сохранения реферального кода в sessionStorage при ручном вводе
const saveReferralCodeToStorage = () => {
  const trimmedCode = referralCode.value?.trim() || ''
  if (trimmedCode) {
    sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, trimmedCode)
    // Если код введен вручную (не из URL), сбрасываем флаг
    if (!route.query.ref || route.query.ref !== trimmedCode) {
      referralCodeFromUrl.value = false
    }
  } else {
    // Если поле очищено и код не из URL, очищаем sessionStorage
    if (!referralCodeFromUrl.value) {
      sessionStorage.removeItem(REFERRAL_CODE_STORAGE_KEY)
    }
  }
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

// Загрузка сохраненных credentials при монтировании
onMounted(() => {
  processReferralCode()

  // Инициализация высоты контейнера после монтирования
  nextTick(() => {
    updateContainerHeight(true)
  })

  // Проверяем сохраненные credentials после регистрации
  const savedCredentials = sessionStorage.getItem(REGISTRATION_CREDENTIALS_KEY)
  if (savedCredentials) {
    try {
      const { email: savedEmail, password: savedPassword } = JSON.parse(savedCredentials)
      if (savedEmail && savedPassword) {
        isLogin.value = true
        identifier.value = savedEmail
        password.value = savedPassword
        sessionStorage.removeItem(REGISTRATION_CREDENTIALS_KEY)
        nextTick(() => {
          if (loginPasswordInput.value) {
            loginPasswordInput.value.focus()
          }
        })
      }
    } catch (e) {
      console.error('Error parsing saved credentials:', e)
      sessionStorage.removeItem(REGISTRATION_CREDENTIALS_KEY)
    }
  }

  // Дополнительная проверка после монтирования
  const refFromUrl = route.query.ref
  if (refFromUrl) {
    const code = typeof refFromUrl === 'string' ? refFromUrl.trim() : String(refFromUrl).trim()
    if (code) {
      referralCode.value = code
      referralCodeFromUrl.value = true
      sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
    }
  } else {
    // Если нет кода в URL, проверяем sessionStorage, но не помечаем как из URL
    const savedCode = sessionStorage.getItem(REFERRAL_CODE_STORAGE_KEY)
    if (savedCode) {
      referralCode.value = savedCode
      referralCodeFromUrl.value = false
    }
  }
})

// Отслеживаем изменения в URL параметрах
watch(() => route.query.ref, (newRef) => {
  if (newRef && typeof newRef === 'string') {
    const code = newRef.trim()
    if (code) {
      referralCode.value = code
      referralCodeFromUrl.value = true
      sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
    }
  } else if (!newRef) {
    // Если параметр ref удален из URL, сбрасываем флаг
    referralCodeFromUrl.value = false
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

// Повторная отправка кода
const resendCode = async () => {
  if (!email.value || sendingCode.value) return
  errors.value = []
  try {
    sendingCode.value = true
    codeSentMessage.value = ''
    const res = await requestEmailCode(email.value.toLowerCase())
    codeSentMessage.value = res?.message || 'Code sent successfully!'
    startTimer(60)
    successMessage.value = 'Verification code resent! Please check your email.'
  } catch (e) {
    const data = e?.response?.data
    if (data && typeof data === 'object') {
      errors.value = Object.entries(data).flatMap(([, v]) => Array.isArray(v) ? v : [String(v)])
    } else {
      errors.value = [e?.message || 'Failed to resend the code']
    }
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
  if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
    errors.push('Password must contain at least one special character')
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
  errors.value = []
  successMessage.value = ''
  loading.value = true
  try {
    if (!isLogin.value) {
      if (!accountCreated.value) {
        // Первый шаг: отправляем код подтверждения
        if (route.query.ref && typeof route.query.ref === 'string') {
          const code = route.query.ref.trim()
          if (code) {
            sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, code)
            referralCode.value = code
            referralCodeFromUrl.value = true
          }
        }

        if (!email.value || !emailValid.value) {
          errors.value = ['Please enter a valid email address']
          return
        }
        if (!username.value) {
          errors.value = ['Please enter a username']
          return
        }

        await requestEmailCode(email.value.toLowerCase())
        accountCreated.value = true
        successMessage.value = 'Confirmation code sent! Please check your email and enter the code.'
        errors.value = []
        codeSentMessage.value = 'Code sent to ' + email.value.toLowerCase()
        startTimer(60)

        // Автофокус на поле кода
        await nextTick()
        if (emailCodeInput.value) {
          emailCodeInput.value.focus()
        }
        return
      } else if (accountCreated.value === true) {
        // Второй шаг: подтверждаем код
        if (!emailCode.value || emailCode.value.length < 4) {
          errors.value = ['Please enter the confirmation code (at least 4 characters)']
          return
        }

        if (isConfirmingEmail.value) {
          return
        }
        isConfirmingEmail.value = true

        try {
          await confirmEmail({ code: emailCode.value })

          const codeFromUrl = route.query.ref ? String(route.query.ref).trim() : ''
          const codeFromField = referralCode.value?.trim() || ''
          const codeToRestore = codeFromField || codeFromUrl || ''
          if (codeToRestore) {
            referralCode.value = codeToRestore
            if (codeFromUrl) {
              referralCodeFromUrl.value = true
            }
            sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, codeToRestore)
          }

          accountCreated.value = 'confirmed'
          errors.value = []

          // Показываем сообщение только на короткое время, затем скрываем
          successMessage.value = 'Email confirmed! Please create your password.'
          setTimeout(() => {
            if (accountCreated.value === 'confirmed') {
              successMessage.value = ''
            }
          }, 3000)

          // Автофокус на поле пароля
          await nextTick()
          if (passwordInput.value) {
            passwordInput.value.focus()
          }
          return
        } catch (error) {
          if (error?.response?.data?.error === 'Invalid confirmation code') {
            errors.value = ['This confirmation code has already been used or has expired. Please request a new code.']
          } else {
            errors.value = [error?.response?.data?.error || 'Email confirmation failed']
          }
          return
        } finally {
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

        const passwordErrors = validatePassword(password.value)
        if (passwordErrors.length > 0) {
          passwordValidationErrors.value = passwordErrors
          errors.value = ['Please fix password requirements above']
          return
        }

        const codeFromField = referralCode.value?.trim() || ''
        const codeFromUrl = route.query.ref ? String(route.query.ref).trim() : ''

        // Используем код из поля, если он есть
        // Если поле пустое, используем код из URL (если есть)
        // НЕ используем код из sessionStorage, если поле пустое (чтобы избежать использования неверного кода)
        let codeToUse = codeFromField || codeFromUrl || undefined

        // Сохраняем в sessionStorage только если код из URL
        if (codeToUse && codeFromUrl && !codeFromField) {
          sessionStorage.setItem(REFERRAL_CODE_STORAGE_KEY, codeToUse)
        }

        await register({
          username: username.value,
          email: email.value.toLowerCase(),
          password: password.value,
          password2: password2.value,
          referral_code: codeToUse
        })

        // Автоматический логин после регистрации
        try {
          await loginWithIdentifierPassword(email.value.toLowerCase(), password.value)
          await app.initUser()

          // Очищаем sessionStorage
          sessionStorage.removeItem(REFERRAL_CODE_STORAGE_KEY)
          sessionStorage.removeItem(REGISTRATION_CREDENTIALS_KEY)

          // Проверяем, заблокирован ли пользователь после логина
          // Если заблокирован, сразу показываем Security Agent на /preload
          if (app.blocked) {
            console.log('🚫 User is blocked, redirecting to preload with Security Agent')
            router.push('/preload')
            return
          }

          // Переходим на прелоадер
          router.push('/preload')
          return
        } catch {
          // Если автологин не удался, сохраняем credentials для ручного логина
          sessionStorage.setItem(REGISTRATION_CREDENTIALS_KEY, JSON.stringify({
            email: email.value.toLowerCase(),
            password: password.value
          }))

          isLogin.value = true
          successMessage.value = 'Account created successfully! Please sign in with your email and password.'
          identifier.value = email.value.toLowerCase()

          await nextTick()
          if (loginPasswordInput.value) {
            loginPasswordInput.value.focus()
          }
        }

        // Очищаем поля регистрации
        username.value = ''
        email.value = ''
        emailCode.value = ''
        password2.value = ''
        referralCode.value = ''
        referralCodeError.value = ''
        accountCreated.value = false
        emailValid.value = false
      }
    } else {
      await loginWithIdentifierPassword(identifier.value.toLowerCase(), password.value)
      await app.initUser()

      sessionStorage.removeItem(REGISTRATION_CREDENTIALS_KEY)

      // Проверяем, заблокирован ли пользователь после логина
      // Если заблокирован, сразу показываем Security Agent на /preload
      if (app.blocked) {
        console.log('🚫 User is blocked, redirecting to preload with Security Agent')
        router.push('/preload')
        return
      }

      router.push('/preload')
    }
  } catch (e) {
    // Проверяем, не заблокирован ли пользователь
    const isUserBlocked = e?.response?.data?.error === 'User is blocked'
    
    if (isUserBlocked) {
      // Устанавливаем блокировку и редиректим на /preload
      app.setBlocked(true)
      console.log('🚫 User is blocked during login, redirecting to preload with Security Agent')
      router.push('/preload')
      return
    }
    
    const data = e?.response?.data
    if (data && typeof data === 'object') {
      if (data.referral_code) {
        referralCodeError.value = data.referral_code
        errors.value = []
      } else {
        errors.value = Object.entries(data).flatMap(([, v]) => Array.isArray(v) ? v : [String(v)])
      }
    } else {
      if (isLogin.value) {
        errors.value = [e?.message || 'Invalid email or password. Please check your credentials and try again.']
      } else {
        errors.value = [e?.message || 'An error occurred. Please try again.']
      }
    }
  } finally {
    loading.value = false
  }
}

// Reset state when switching between Sign in and Create account
watch(isLogin, (now) => {
  errors.value = []
  loading.value = false
  showPassword.value = false
  showPassword2.value = false
  emailValidationError.value = ''
  emailValid.value = false

  if (now) {
    if (!identifier.value) {
      identifier.value = ''
    }
    if (!password.value) {
      password.value = ''
    }
    nextTick(() => {
      if (loginEmailInput.value) {
        loginEmailInput.value.focus()
      }
    })
  } else {
    username.value = ''
    email.value = ''
    emailCode.value = ''
    password.value = ''
    password2.value = ''
    processReferralCode()
    referralCodeError.value = ''
    codeSentMessage.value = ''
    secondsLeft.value = 0
    accountCreated.value = false
    successMessage.value = ''
    clearInterval(timerId)
    timerId = null
    // Не сбрасываем referralCodeFromUrl, так как processReferralCode установит правильное значение

    nextTick(() => {
      if (usernameInput.value) {
        usernameInput.value.focus()
      }
    })
  }
})

// Watch password changes for real-time validation
watch(password, () => {
  checkPasswordValidation()
  // Обновляем высоту при изменении пароля (появляются/исчезают подсказки)
  if (accountCreated.value === 'confirmed') {
    nextTick(() => {
      updateContainerHeight()
    })
  }
})

// Watch passwordRules для обновления высоты при изменении правил валидации
watch(passwordRules, () => {
  if (accountCreated.value === 'confirmed') {
    nextTick(() => {
      updateContainerHeight()
    })
  }
}, { deep: true })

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
