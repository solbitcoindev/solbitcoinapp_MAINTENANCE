import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import path from 'path'
import fetch from 'node-fetch'
import { Connection, clusterApiUrl } from '@solana/web3.js'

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

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'))
})

const PORT = process.env.PORT || 80 // Використовуємо змінну середовища для порту або 80 за замовчуванням

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`) // Виводимо правильний порт
})
