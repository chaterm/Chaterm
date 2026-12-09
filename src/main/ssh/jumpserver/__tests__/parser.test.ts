import { describe, it, expect } from 'vitest'
import {
  parseJumpserverOutput,
  parseJumpServerUsers,
  hasUserSelectionPrompt,
  getJumpServerAssetKey,
  pickJumpServerAssetId,
  hasAssetListPrompt,
  findJumpServerUserId
} from '../parser'

describe('JumpServer Parser', () => {
  describe('parseJumpserverOutput', () => {
    describe('parse Chinese format', () => {
      const chineseOutput = `
  ID | 名称                             | 地址        | 平台           | 组织            | 备注                          
-----+----------------------------------+-------------+----------------+-----------------+-------------------------------
  1  | demo-app-01                      | 192.0.2.10   | Linux          | ExampleOrg      | 示例资产A                     
  2  | demo-db-01                       | 198.51.100.20| Linux          | ExampleOrg      | 数据库节点                    
  3  | demo-cache-01                    | 203.0.113.30 | Linux          | ExampleOrg      |                               
  4  | qa-proxy-01                      | 192.0.2.40   | Linux          | ExampleOrg      | 代理                          
  5  | ops-bastion-01                   | 198.51.100.50| Linux          | ExampleOrg      | 跳板                          
页码：1，每页行数：15，总页数：6，总数量：88
提示：输入资产ID直接登录，二级搜索使用 // + 字段，如：//192 上一页：b 下一页：n
搜索：
`

      it('should parse asset list with Chinese headers', () => {
        const result = parseJumpserverOutput(chineseOutput)

        expect(result.assets).toHaveLength(5)
        expect(result.assets[0]).toEqual({
          id: 1,
          name: 'demo-app-01',
          address: '192.0.2.10',
          platform: 'Linux',
          organization: 'ExampleOrg',
          comment: '示例资产A'
        })
        expect(result.assets[2]).toEqual({
          id: 3,
          name: 'demo-cache-01',
          address: '203.0.113.30',
          platform: 'Linux',
          organization: 'ExampleOrg',
          comment: ''
        })
      })

      it('should parse Chinese pagination info', () => {
        const result = parseJumpserverOutput(chineseOutput)

        expect(result.pagination).toEqual({
          currentPage: 1,
          totalPages: 6
        })
      })
    })

    describe('parse English format', () => {
      const englishOutput = `
  ID | NAME                             | ADDRESS     | PLATFORM       | ORGANIZATION       | COMMENT                    
-----+----------------------------------+-------------+----------------+--------------------+----------------------------
  1  | demo-app-01                      | 192.0.2.10   | Linux          | ExampleOrg      | sample asset A                
  2  | demo-db-01                       | 198.51.100.20| Linux          | ExampleOrg      | database node                 
  3  | demo-cache-01                    | 203.0.113.30 | Linux          | ExampleOrg      | cache layer                   
  4  | qa-proxy-01                      | 192.0.2.40   | Linux          | ExampleOrg      | proxy                         
  5  | ops-bastion-01                   | 198.51.100.50| Linux          | ExampleOrg      | bastion host                  
  6  | staging-worker-02                | 203.0.113.60 | Linux          | ExampleOrg      | autoscale node                
Page: 1, Count: 15, Total Page: 6, Total Count: 88
Enter ID number directly login, multiple search use // + field, such as: //16 Page up: b        Page down: n
Search: 
`

      it('should parse asset list with English headers', () => {
        const result = parseJumpserverOutput(englishOutput)

        expect(result.assets).toHaveLength(6)
        expect(result.assets[0]).toEqual({
          id: 1,
          name: 'demo-app-01',
          address: '192.0.2.10',
          platform: 'Linux',
          organization: 'ExampleOrg',
          comment: 'sample asset A'
        })
        expect(result.assets[5]).toEqual({
          id: 6,
          name: 'staging-worker-02',
          address: '203.0.113.60',
          platform: 'Linux',
          organization: 'ExampleOrg',
          comment: 'autoscale node'
        })
      })

      it('should parse English pagination info', () => {
        const result = parseJumpserverOutput(englishOutput)

        expect(result.pagination).toEqual({
          currentPage: 1,
          totalPages: 6
        })
      })
    })

    describe('edge cases', () => {
      it('empty output should return empty assets and default pagination', () => {
        const result = parseJumpserverOutput('')

        expect(result.assets).toEqual([])
        expect(result.pagination).toEqual({
          currentPage: 1,
          totalPages: 1
        })
      })

      it('output without header should return empty assets', () => {
        const noHeaderOutput = `
Some random text
Another line without table format
`
        const result = parseJumpserverOutput(noHeaderOutput)

        expect(result.assets).toEqual([])
      })

      it('separator only output should return empty assets', () => {
        const separatorOnlyOutput = `-----+----------------------------------+-------------+----------------+-----------------+-------------------------------`
        const result = parseJumpserverOutput(separatorOnlyOutput)

        expect(result.assets).toEqual([])
      })
    })
  })

  describe('parseJumpServerUsers', () => {
    const userSelectionOutput = `
  ID | NAME          | USERNAME     
-----+---------------+--------------
  1  | admin         | admin        
  2  | developer     | dev_user     
  3  | operator      | ops_user     
Tips: Input account ID to confirm
Back: b
ID> 
`

    it('should correctly parse user list', () => {
      const users = parseJumpServerUsers(userSelectionOutput)

      expect(users).toHaveLength(3)
      expect(users[0]).toEqual({
        id: 1,
        name: 'admin',
        username: 'admin'
      })
      expect(users[1]).toEqual({
        id: 2,
        name: 'developer',
        username: 'dev_user'
      })
      expect(users[2]).toEqual({
        id: 3,
        name: 'operator',
        username: 'ops_user'
      })
    })

    it('should stop parsing when encountering Tips', () => {
      const outputWithTips = `
  ID | NAME          | USERNAME     
-----+---------------+--------------
  1  | admin         | admin        
Tips: Some tips here
  2  | should_not_appear | hidden   
`
      const users = parseJumpServerUsers(outputWithTips)

      expect(users).toHaveLength(1)
      expect(users[0].name).toBe('admin')
    })

    it('should stop parsing when encountering Back prompt', () => {
      const outputWithBack = `
  ID | NAME          | USERNAME     
-----+---------------+--------------
  1  | admin         | admin        
Back: b
  2  | should_not_appear | hidden   
`
      const users = parseJumpServerUsers(outputWithBack)

      expect(users).toHaveLength(1)
    })

    it('should stop parsing when encountering ID prompt', () => {
      const outputWithIdPrompt = `
  ID | NAME          | USERNAME     
-----+---------------+--------------
  1  | admin         | admin        
ID> 
  2  | should_not_appear | hidden   
`
      const users = parseJumpServerUsers(outputWithIdPrompt)

      expect(users).toHaveLength(1)
    })

    it('empty output should return empty user list', () => {
      const users = parseJumpServerUsers('')

      expect(users).toEqual([])
    })

    it('output without header should return empty user list', () => {
      const noHeaderOutput = 'Some random text without user table'
      const users = parseJumpServerUsers(noHeaderOutput)

      expect(users).toEqual([])
    })

    it('should skip separator lines', () => {
      const outputWithSeparator = `
  ID | NAME          | USERNAME     
---+---+---
  1  | admin         | admin        
`
      const users = parseJumpServerUsers(outputWithSeparator)

      expect(users).toHaveLength(1)
      expect(users[0].name).toBe('admin')
    })

    it('should parse Chinese user selection table', () => {
      const chineseUserSelectionOutput = `
  ID    | 名称                                                                    | 用户名                                                                   
--------+-------------------------------------------------------------------------+--------------------------------------------------------------------------
  1     | test_sftp                                                               | test_sftp                                                                
  2     | app_user                                                                | app_user                                                                 
提示：输入资产[centos-demo(192.0.2.10)]的账号ID
返回：B/b
`
      const users = parseJumpServerUsers(chineseUserSelectionOutput)

      expect(users).toHaveLength(2)
      expect(users[0]).toEqual({
        id: 1,
        name: 'test_sftp',
        username: 'test_sftp'
      })
      expect(users[1]).toEqual({
        id: 2,
        name: 'app_user',
        username: 'app_user'
      })
    })
  })

  describe('hasUserSelectionPrompt', () => {
    it('should detect output containing user selection prompt', () => {
      const promptOutput = `
Please select account ID to connect:
  ID | NAME          | USERNAME     
-----+---------------+--------------
  1  | admin         | admin        
`
      expect(hasUserSelectionPrompt(promptOutput)).toBe(true)
    })

    it('should detect full user selection prompt', () => {
      const fullPromptOutput = `
Select account ID to login:
  ID | NAME          | USERNAME     
-----+---------------+--------------
  1  | admin         | admin        
  2  | developer     | dev_user     
`
      expect(hasUserSelectionPrompt(fullPromptOutput)).toBe(true)
    })

    it('should detect Chinese user selection prompt', () => {
      const chinesePromptOutput = `
  ID    | 名称                                                                    | 用户名                                                                   
--------+-------------------------------------------------------------------------+--------------------------------------------------------------------------
  1     | test_sftp                                                               | test_sftp                                                                
  2     | app_user                                                                | app_user                                                                 
提示：输入资产[centos-demo(192.0.2.10)]的账号ID
返回：B/b
`
      expect(hasUserSelectionPrompt(chinesePromptOutput)).toBe(true)
    })

    it('should return false when account ID is missing', () => {
      const noAccountIdOutput = `
  ID | NAME          | USERNAME     
-----+---------------+--------------
  1  | admin         | admin        
`
      expect(hasUserSelectionPrompt(noAccountIdOutput)).toBe(false)
    })

    it('should return false when header is missing', () => {
      const noHeaderOutput = `
Please select account ID to connect:
Some other content
`
      expect(hasUserSelectionPrompt(noHeaderOutput)).toBe(false)
    })

    it('should return false for empty output', () => {
      expect(hasUserSelectionPrompt('')).toBe(false)
    })

    it('should return false when only partial keywords exist', () => {
      // only account ID without header
      expect(hasUserSelectionPrompt('account ID')).toBe(false)
      // only ID and NAME without account ID
      expect(hasUserSelectionPrompt('ID | NAME')).toBe(false)
    })
  })

  describe('getJumpServerAssetKey', () => {
    it('should distinguish assets sharing one address by name', () => {
      const host = { name: 'host-169', address: '172.100.100.169' }
      const database = { name: 'mysql-169', address: '172.100.100.169' }

      expect(getJumpServerAssetKey(host)).not.toBe(getJumpServerAssetKey(database))
      expect(getJumpServerAssetKey(host)).toBe(getJumpServerAssetKey({ ...host }))
    })
  })

  describe('pickJumpServerAssetId', () => {
    const searchResult = `172.100.100.169
  ID | NAME      | ADDRESS         | PLATFORM | ORGANIZATION | COMMENT
-----+-----------+-----------------+----------+--------------+---------
  1  | mysql-169 | 172.100.100.169 | MySQL    | Default      |
  2  | host-169  | 172.100.100.169 | Linux    | Default      |
  3  | host-16   | 172.100.100.16  | Linux    | Default      |
Page: 1, Count: 3, Total Page: 1, Total Count: 3
[Host]> `

    it('should pick the asset whose name matches among assets sharing the address', () => {
      expect(pickJumpServerAssetId(searchResult, '172.100.100.169', 'host-169')).toBe(2)
      expect(pickJumpServerAssetId(searchResult, '172.100.100.169', 'mysql-169')).toBe(1)
    })

    it('should fall back to the first asset with the address when the name is unknown', () => {
      expect(pickJumpServerAssetId(searchResult, '172.100.100.169')).toBe(1)
      expect(pickJumpServerAssetId(searchResult, '172.100.100.169', 'renamed')).toBe(1)
    })

    it('should return null until the list is complete', () => {
      expect(pickJumpServerAssetId(searchResult.replace('[Host]> ', ''), '172.100.100.169', 'host-169')).toBeNull()
    })

    it('should return null when no listed asset has the address', () => {
      expect(pickJumpServerAssetId(searchResult, '172.100.100.1', 'host-1')).toBeNull()
      expect(pickJumpServerAssetId('[Host]> ', '172.100.100.169', 'host-169')).toBeNull()
    })
  })

  // JumpServer v5 text mode: localized headers, "Asset>" / "Account>" prompts, row range instead of page numbers.
  describe('JumpServer v5 text mode', () => {
    const rule = '-'.repeat(80)
    const assetList = (range: string) => `172.16.0.5
  序号 | 名称    | 地址        | 平台  | 组织    | 备注
-------+---------+-------------+-------+---------+----------
  1    | mysql-5 | 172.16.0.5  | MySQL | Default | 示例资产
  2    | host-5  | 172.16.0.5  | Linux | Default |
${rule}
搜索：172.16.0.5                                      ${range}
共匹配 6 台资产，其中 5 台可连接
[n] 下一页 · [序号] 选择资产 · [b] 返回帮助页 · [?] 查看帮助 · [exit] 结束会话
Asset> `

    const accountList = `1
  Number | Name      | Username
---------+-----------+-----------
  1      | developer | dev_user
  2      | admin     | root
${'─'.repeat(80)}
Current asset: host-5(172.16.0.5) · Protocol: ssh
[number] Select an account · [b] Back to assets · [?] View help · [exit] End session
Account> `

    it('should detect the asset list prompt of both versions', () => {
      expect(hasAssetListPrompt('[Host]> ')).toBe(true)
      expect(hasAssetListPrompt('Asset> ')).toBe(true)
      expect(hasAssetListPrompt('Opt> ')).toBe(false)
    })

    it('should parse an asset list with a localized number column', () => {
      const { assets } = parseJumpserverOutput(assetList('1-2 / 可连接 5 / 总数 6'))

      expect(assets).toEqual([
        { id: 1, name: 'mysql-5', address: '172.16.0.5', platform: 'MySQL', organization: 'Default', comment: '示例资产' },
        { id: 2, name: 'host-5', address: '172.16.0.5', platform: 'Linux', organization: 'Default', comment: '' }
      ])
    })

    it('should derive the pages from the row range', () => {
      expect(parseJumpserverOutput(assetList('1-2 / 可连接 5 / 总数 6')).pagination).toEqual({ currentPage: 1, totalPages: 3 })
      expect(parseJumpserverOutput(assetList('3-4 / Connectable 5 / Total 6')).pagination).toEqual({ currentPage: 2, totalPages: 3 })
      expect(parseJumpserverOutput(assetList('1-5/5/6')).pagination).toEqual({ currentPage: 1, totalPages: 1 })
    })

    it('should report the last page as the last one even when it is short', () => {
      const { currentPage, totalPages } = parseJumpserverOutput(assetList('5-5 / 可连接 5 / 总数 6')).pagination

      expect(currentPage).toBe(totalPages)
      expect(totalPages).toBeGreaterThanOrEqual(3)
    })

    it('should keep the default pagination for an empty result', () => {
      expect(parseJumpserverOutput(`${rule}\n搜索：10.9.9.9    0-0 / 可连接 0 / 总数 0\nAsset> `).pagination).toEqual({
        currentPage: 1,
        totalPages: 1
      })
    })

    it('should pick the asset under the "Asset>" prompt', () => {
      expect(pickJumpServerAssetId(assetList('1-2 / 可连接 5 / 总数 6'), '172.16.0.5', 'host-5')).toBe(2)
    })

    it('should detect and parse the account table under the "Account>" prompt', () => {
      expect(hasUserSelectionPrompt(accountList)).toBe(true)
      expect(parseJumpServerUsers(accountList)).toEqual([
        { id: 1, name: 'developer', username: 'dev_user' },
        { id: 2, name: 'admin', username: 'root' }
      ])
    })

    it('should not take an "Account>" prompt without a table for a selection', () => {
      expect(hasUserSelectionPrompt('Connection failed\r\n[number] Select an account\r\nAccount> ')).toBe(false)
    })

    it('should find the ID an account is listed under', () => {
      expect(findJumpServerUserId(accountList, { name: 'admin', username: 'root' })).toBe(2)
      expect(findJumpServerUserId(accountList, { name: 'admin', username: 'other' })).toBeUndefined()
    })
  })
})
