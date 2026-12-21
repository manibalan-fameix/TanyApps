// Makes the key pair for new-order alerts (Web Push). Run once per environment and keep it: with a new pair every phone must turn alerts on again.
//   node scripts/vapid-keys.ts
import { createECDH } from "node:crypto"

const pair = createECDH("prime256v1")
pair.generateKeys()
console.log(`VAPID_PUBLIC_KEY=${pair.getPublicKey("base64url")}`)
console.log(`VAPID_PRIVATE_KEY=${pair.getPrivateKey().toString("base64url").padStart(43, "A")}`)
