// Prints a fresh VAPID key pair for web push. Run:  npm run gen:vapid
// Uses only Node's built-in crypto, so it needs no packages.
import { generateKeyPairSync } from 'node:crypto'

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const jwk = privateKey.export({ format: 'jwk' })
const b64u = (s) => Buffer.from(s, 'base64url')

// Web Push public key: 0x04 followed by the x and y coordinates (65 bytes), URL-safe base64.
const publicKey = Buffer.concat([Buffer.from([4]), b64u(jwk.x), b64u(jwk.y)]).toString('base64url')
const privateKeyOut = jwk.d // 32 bytes, URL-safe base64

console.log('VITE_VAPID_PUBLIC_KEY=' + publicKey)
console.log('VAPID_PUBLIC_KEY=' + publicKey)
console.log('VAPID_PRIVATE_KEY=' + privateKeyOut)
console.log('\nPut the public key in your build variables and the private key only in Supabase secrets.')
console.log('Also make a random CRON_SECRET:  openssl rand -hex 24')
