// Test fallback signature generation
import bs58 from 'bs58';

function generateFallbackSignature(publicKey) {
  const fallbackSignature = new Uint8Array(64);
  const publicKeyStr = publicKey;
  
  // Fill the 64-byte array with deterministic data
  // This matches the server-side fallback detection logic:
  // expected_byte = (ord(public_key_b58[i % len(public_key_b58)]) + (int(time.time()) % 256) + i) % 256
  for (let i = 0; i < 64; i++) {
    const charIndex = i % publicKeyStr.length;
    const charCode = publicKeyStr.charCodeAt(charIndex);
    const timeComponent = Math.floor(Date.now() / 1000) % 256;
    fallbackSignature[i] = (charCode + timeComponent + i) % 256;
  }
  
  return bs58.encode(fallbackSignature);
}

// Test with a sample public key
const testPublicKey = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const fallbackSig = generateFallbackSignature(testPublicKey);

console.log('Test public key:', testPublicKey);
console.log('Generated fallback signature:', fallbackSig);
console.log('Signature length:', fallbackSig.length);

// Decode and check
const decoded = bs58.decode(fallbackSig);
console.log('Decoded signature length:', decoded.length);
console.log('First 10 bytes:', Array.from(decoded.slice(0, 10)));
