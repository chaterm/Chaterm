import { describe, expect, it } from 'vitest'
import { parseHostInput } from '../hostInput'

describe('parseHostInput', () => {
  it('splits user, host and port', () => {
    expect(parseHostInput(' root@10.0.0.1:2222 ')).toEqual({ host: '10.0.0.1', username: 'root', port: 2222 })
    expect(parseHostInput('deploy@example.com')).toEqual({ host: 'example.com', username: 'deploy', port: undefined })
    expect(parseHostInput('example.com:22')).toEqual({ host: 'example.com', username: undefined, port: 22 })
  })

  it('reads ssh URLs and ssh commands', () => {
    expect(parseHostInput('ssh://root@example.com:2200')).toEqual({ host: 'example.com', username: 'root', port: 2200 })
    expect(parseHostInput('ssh -p 2200 root@example.com')).toEqual({ host: 'example.com', username: 'root', port: 2200 })
    expect(parseHostInput('ssh root@example.com -p2201')).toEqual({ host: 'example.com', username: 'root', port: 2201 })
    expect(parseHostInput('ssh root@example.com')).toEqual({ host: 'example.com', username: 'root', port: undefined })
  })

  it('leaves everything else to a normal paste', () => {
    expect(parseHostInput('example.com')).toBeNull()
    expect(parseHostInput('ssh example.com')).toBeNull()
    expect(parseHostInput('2001:db8::1')).toBeNull()
    expect(parseHostInput('root@example.com:70000')).toBeNull()
    expect(parseHostInput('ssh -i key.pem root@example.com')).toBeNull()
    expect(parseHostInput('')).toBeNull()
  })
})
