export interface KeySummary {
  type: string
  fingerprint: string
}

const OPENSSH_MAGIC = 'openssh-key-v1\0'

const decodeBase64 = (value: string): Uint8Array | null => {
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
  } catch {
    return null
  }
}

// Reads one length-prefixed string of the SSH wire format; null when the data is cut short.
const readString = (bytes: Uint8Array, offset: number): { value: Uint8Array; next: number } | null => {
  if (offset + 4 > bytes.length) return null
  const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0)
  const end = offset + 4 + length
  if (end > bytes.length) return null
  return { value: bytes.subarray(offset + 4, end), next: end }
}

const toText = (bytes: Uint8Array): string => String.fromCharCode(...bytes)

// An OpenSSH private key carries its public key unencrypted, even when the key has a passphrase.
const publicBlobFromPrivateKey = (privateKey: string): Uint8Array | null => {
  if (!privateKey.includes('BEGIN OPENSSH PRIVATE KEY')) return null
  const bytes = decodeBase64(privateKey.replace(/-----(BEGIN|END)[\s\S]+?KEY-----/g, '').replace(/\s+/g, ''))
  if (!bytes || toText(bytes.subarray(0, OPENSSH_MAGIC.length)) !== OPENSSH_MAGIC) return null

  // Skip cipher name, KDF name and KDF options, then the 4-byte key count.
  let offset = OPENSSH_MAGIC.length
  for (let i = 0; i < 3; i++) {
    const field = readString(bytes, offset)
    if (!field) return null
    offset = field.next
  }
  return readString(bytes, offset + 4)?.value ?? null
}

const publicBlobFromPublicKey = (publicKey: string): Uint8Array | null => {
  const encoded = publicKey.trim().split(/\s+/)[1]
  return encoded ? decodeBase64(encoded) : null
}

const keyTypeOf = (algorithm: string): string => {
  if (algorithm === 'ssh-ed25519') return 'ED25519'
  if (algorithm === 'ssh-rsa') return 'RSA'
  if (algorithm.startsWith('ecdsa-')) return 'ECDSA'
  return algorithm
}

// Type and SHA256 fingerprint of a key, in the form `ssh-keygen -l` prints it.
// Null when neither field holds a public key, e.g. a PEM private key pasted on its own.
export const describeKey = async (privateKey: string, publicKey: string): Promise<KeySummary | null> => {
  const blob = publicBlobFromPublicKey(publicKey) ?? publicBlobFromPrivateKey(privateKey)
  const algorithm = blob && readString(blob, 0)
  if (!blob || !algorithm) return null

  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', blob as BufferSource))
  return {
    type: keyTypeOf(toText(algorithm.value)),
    fingerprint: `SHA256:${btoa(toText(digest)).replace(/=+$/, '')}`
  }
}
