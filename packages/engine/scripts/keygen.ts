// pnpm --filter @kobo/engine keygen
// Prints a fresh Ed25519 issuer key pair as hex. Put the private half in the API's env only
// (ISSUER_PRIVATE_KEY) and the public half in the web app (NEXT_PUBLIC_ISSUER_PUBLIC_KEY).
import { generateKeyPair, toHex } from "../src/index";

const { privateKey, publicKey } = generateKeyPair((n) => crypto.getRandomValues(new Uint8Array(n)));
console.log(
  JSON.stringify({ privateKey: toHex(privateKey), publicKey: toHex(publicKey) }, null, 2),
);
