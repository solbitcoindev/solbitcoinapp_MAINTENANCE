import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import path from 'path'
import fetch from 'node-fetch'
import { Connection, PublicKey, clusterApiUrl } from '@solana/web3.js'

const __dirname = path.resolve() // Додаємо цю лінію для отримання __dirname

const app = express()
app.use(express.json({ limit: '1mb' }))

app.use(cors())
app.use(express.static(path.join(__dirname, 'dist'))) // Вказуємо правильний шлях до статичних файлів

// Lightweight relay to broadcast signed Solana transactions from mobile browsers (avoids CORS)
app.post('/api/solana/broadcast', async (req, res) => {
  try {
    const { encodedTransaction, cluster } = req.body || {}
    if (!encodedTransaction) {
      return res.status(400).json({ error: 'encodedTransaction is required (base64)' })
    }
    const targetCluster = cluster === 'mainnet-beta' ? 'mainnet-beta' : 'devnet'
    // Prefer env overrides, else use known endpoints
    const endpoint = process.env.SOLANA_RPC_URL || (targetCluster === 'devnet'
      ? 'https://rpc.ankr.com/solana_devnet'
      : 'https://api.mainnet-beta.solana.com')

    const connection = new Connection(endpoint)
    const signature = await connection.sendEncodedTransaction(encodedTransaction, {
      skipPreflight: false,
      maxRetries: 3,
    })

    try {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash()
      await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
    } catch (_) {
      // best-effort confirm; ignore
    }

    return res.json({ signature })
  } catch (e) {
    console.error('Broadcast error:', e)
    return res.status(500).json({ error: e.message || String(e) })
  }
})

// Получение баланса SOL через бэкенд (скрывает API ключ Helius от клиента)
app.post('/api/solana/balance', async (req, res) => {
  try {
    const { publicKey, cluster } = req.body || {}
    if (!publicKey) {
      return res.status(400).json({ error: 'publicKey is required' })
    }

    const targetCluster = cluster === 'mainnet-beta' ? 'mainnet-beta' : 'devnet'
    
    // Используем Helius RPC с API ключом из переменных окружения (скрыт от клиента)
    let endpoint
    if (targetCluster === 'devnet') {
      endpoint = process.env.SOLANA_RPC_URL || 'https://rpc.ankr.com/solana_devnet'
    } else {
      // Для mainnet используем Helius с API ключом из env
      const heliusApiKey = process.env.HELIUS_API_KEY || '2d2a41e7-bd39-4729-889b-528c38714d84'
      endpoint = `https://mainnet.helius-rpc.com/?api-key=${heliusApiKey}`
    }

    const connection = new Connection(endpoint)
    const pubkeyObj = new PublicKey(publicKey)
    
    const balance = await connection.getBalance(pubkeyObj, 'confirmed')
    
    return res.json({ balance })
  } catch (e) {
    console.error('Balance fetch error:', e)
    return res.status(500).json({ error: e.message || String(e) })
  }
})

// Получение latest blockhash через бэкенд (скрывает API ключ Helius от клиента)
// Getting latest blockhash through backend (hides Helius API key from client)
app.post('/api/solana/blockhash', async (req, res) => {
  try {
    const { cluster } = req.body || {}
    const targetCluster = cluster === 'mainnet-beta' ? 'mainnet-beta' : 'devnet'
    
    // Используем Helius RPC с API ключом из переменных окружения (скрыт от клиента)
    // Use Helius RPC with API key from environment variables (hidden from client)
    let endpoint
    if (targetCluster === 'devnet') {
      endpoint = process.env.SOLANA_RPC_URL || 'https://rpc.ankr.com/solana_devnet'
    } else {
      // Для mainnet используем Helius с API ключом из env
      // For mainnet use Helius with API key from env
      const heliusApiKey = process.env.HELIUS_API_KEY || '2d2a41e7-bd39-4729-889b-528c38714d84'
      endpoint = `https://mainnet.helius-rpc.com/?api-key=${heliusApiKey}`
    }

    const connection = new Connection(endpoint)
    const blockhashResult = await connection.getLatestBlockhash('finalized')
    
    return res.json({ 
      blockhash: blockhashResult.blockhash,
      lastValidBlockHeight: blockhashResult.lastValidBlockHeight
    })
  } catch (e) {
    console.error('Blockhash fetch error:', e)
    return res.status(500).json({ error: e.message || String(e) })
  }
})

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'))
})

const PORT = process.env.PORT || 80 // Використовуємо змінну середовища для порту або 80 за замовчуванням

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`) // Виводимо правильний порт
})
