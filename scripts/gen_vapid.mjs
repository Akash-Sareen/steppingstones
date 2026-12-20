// Prints a fresh VAPID key pair for web push. Run:  npm run gen:vapid
import webpush from 'web-push'
const k = webpush.generateVAPIDKeys()
console.log('VITE_VAPID_PUBLIC_KEY=' + k.publicKey)
console.log('VAPID_PUBLIC_KEY=' + k.publicKey)
console.log('VAPID_PRIVATE_KEY=' + k.privateKey)
console.log('\nPut the public key in your build variables and the private key only in Supabase secrets.')
console.log('Also make a random CRON_SECRET:  openssl rand -hex 24')
