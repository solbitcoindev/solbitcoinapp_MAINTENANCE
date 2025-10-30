import { Connection } from '@solana/web3.js'

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({ ok: true })
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const { encodedTransaction, cluster } = req.body || {}
    if (!encodedTransaction) {
      return res.status(400).json({ error: 'encodedTransaction is required (base64)' })
    }
    const targetCluster = cluster === 'mainnet-beta' ? 'mainnet-beta' : 'devnet'
    const endpoint = process.env.SOLANA_RPC_URL || (targetCluster === 'devnet'
      ? 'https://rpc.ankr.com/solana_devnet'
      : 'https://api.mainnet-beta.solana.com')

    const connection = new Connection(endpoint)
    const signature = await connection.sendEncodedTransaction(encodedTransaction, {
      skipPreflight: false,
      maxRetries: 3
    })

    try {
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash()
      await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')
    } catch (_) {}

    return res.status(200).json({ signature })
  } catch (e) {
    return res.status(500).json({ error: e.message || String(e) })
  }
}


