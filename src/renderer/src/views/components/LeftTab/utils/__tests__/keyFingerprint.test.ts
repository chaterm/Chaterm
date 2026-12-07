import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { describeKey } from '../keyFingerprint'

const sshString = (value: string | Buffer): Buffer => {
  const body = Buffer.from(value)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(body.length)
  return Buffer.concat([length, body])
}

// Synthetic key material: correctly framed, but not a usable key.
const publicBlob = (algorithm: string) => Buffer.concat([sshString(algorithm), sshString(Buffer.alloc(32, 7))])
const fingerprintOf = (blob: Buffer) => `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}`

const opensshPrivateKey = (blob: Buffer, body?: Buffer) => {
  const count = Buffer.alloc(4)
  count.writeUInt32BE(1)
  const data = body ?? Buffer.concat([Buffer.from('openssh-key-v1\0'), sshString('none'), sshString('none'), sshString(''), count, sshString(blob)])
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${data.toString('base64')}\n-----END OPENSSH PRIVATE KEY-----`
}

describe('describeKey', () => {
  it('fingerprints the public key field', async () => {
    const blob = publicBlob('ssh-rsa')
    expect(await describeKey('', `ssh-rsa ${blob.toString('base64')} me@host`)).toEqual({ type: 'RSA', fingerprint: fingerprintOf(blob) })
  })

  it('reads the public key embedded in an OpenSSH private key', async () => {
    const ed25519 = publicBlob('ssh-ed25519')
    expect(await describeKey(opensshPrivateKey(ed25519), '')).toEqual({ type: 'ED25519', fingerprint: fingerprintOf(ed25519) })

    const ecdsa = publicBlob('ecdsa-sha2-nistp256')
    expect((await describeKey(opensshPrivateKey(ecdsa), ''))?.type).toBe('ECDSA')

    const other = publicBlob('ssh-dss')
    expect((await describeKey(opensshPrivateKey(other), ''))?.type).toBe('ssh-dss')
  })

  it('returns nothing when no public key can be found', async () => {
    const blob = publicBlob('ssh-ed25519')
    expect(await describeKey('', '')).toBeNull()
    expect(await describeKey('-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----', '')).toBeNull()
    expect(await describeKey('', 'ssh-rsa not*base64')).toBeNull()
    expect(await describeKey('', `ssh-rsa ${Buffer.from([0, 0]).toString('base64')}`)).toBeNull()
    expect(await describeKey('', `ssh-rsa ${Buffer.from([0, 0, 0, 9, 1]).toString('base64')}`)).toBeNull()
    expect(await describeKey(opensshPrivateKey(blob, Buffer.from('not-an-openssh-key')), '')).toBeNull()
    expect(await describeKey(opensshPrivateKey(blob, Buffer.from('openssh-key-v1\0')), '')).toBeNull()
  })
})
