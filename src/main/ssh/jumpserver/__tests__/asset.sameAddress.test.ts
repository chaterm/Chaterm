import { describe, expect, it, vi } from 'vitest'

vi.mock('ssh2', () => ({ Client: class {} }))
vi.mock('../connectionManager', () => ({
  getPackageInfo: () => ({ name: 'chaterm', version: 'test' })
}))
vi.mock('../../jumpHost', () => ({ createJumpHostTunnel: vi.fn() }))

import JumpServerClient from '../asset'

const createConnectedClient = (pages: string[]) => {
  const client = new JumpServerClient({ host: '10.1.1.1', username: 'ops', password: 'secret' })
  ;(client as any).isConnected = true
  const executeCommand = vi.fn()
  pages.forEach((page) => executeCommand.mockResolvedValueOnce(page))
  ;(client as any).executeCommand = executeCommand
  return client
}

const header = `  ID | NAME      | ADDRESS         | PLATFORM | ORGANIZATION | COMMENT
-----+-----------+-----------------+----------+--------------+---------`

describe('JumpServer asset refresh with assets sharing one address', () => {
  it('keeps a host and a database that share an IP', async () => {
    const client = createConnectedClient([
      `${header}
  1  | mysql-169 | 172.100.100.169 | MySQL    | Default      |
  2  | host-169  | 172.100.100.169 | Linux    | Default      |
Page: 1, Count: 2, Total Page: 1, Total Count: 2`
    ])

    const assets = await client.getAllAssets()

    expect(assets.map((asset) => asset.name)).toEqual(['mysql-169', 'host-169'])
  })

  it('keeps a same-IP asset found on a later page and stops when a page repeats', async () => {
    const firstPage = `${header}
  1  | mysql-169 | 172.100.100.169 | MySQL    | Default      |
Page: 1, Count: 1, Total Page: 3, Total Count: 3`
    const client = createConnectedClient([
      firstPage,
      `${header}
  2  | host-169  | 172.100.100.169 | Linux    | Default      |
Page: 2, Count: 1, Total Page: 3, Total Count: 3`,
      firstPage
    ])

    const assets = await client.getAllAssets()

    expect(assets.map((asset) => asset.name)).toEqual(['mysql-169', 'host-169'])
  })
})
