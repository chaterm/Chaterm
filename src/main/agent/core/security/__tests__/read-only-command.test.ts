import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fc } from '@fast-check/vitest'
import { describe, expect, it } from 'vitest'

import { getReadOnlyCommandRefusal, isReadOnlyCommand, prepareReadOnlyExecution, readOnlyKubectlArgs, readOnlyPrograms } from '../read-only-command'

describe('isReadOnlyCommand', () => {
  const queries = [
    'pwd',
    'whoami',
    'who',
    'w',
    'id -u',
    'uptime',
    'uname -a',
    'hostname -f',
    'date +%s',
    'nproc',
    'true',
    'env',
    'printenv HOME',
    'basename /var/log',
    'dirname /var/log',
    'lscpu',
    'lsmem',
    'vmstat',
    'iostat',
    'mpstat',
    'lsblk -f',
    'lsusb -t',
    'lspci -nn',
    'free -m',
    'df -h',
    'du -sh /var/log',
    'ps aux',
    'ls -la /var/log',
    'stat /etc/hosts',
    'test -f /etc/hosts',
    '[ -d /var/log ]',
    'echo ready',
    'printf "%s" ok',
    'find /var/log -name "*.log" -mtime -1',
    'readlink /proc/self/exe',
    'realpath /var/log',
    'md5sum file',
    'sha1sum file',
    'sha256sum file',
    'cat /etc/os-release',
    'head -n 20 /var/log/messages',
    'tail -n 100 /var/log/messages',
    'wc -l',
    "sed -n '1p;$p' /var/log/auth.log",
    "awk '{print $2}'",
    'grep -i nginx',
    'pgrep -x nginx',
    'sort -n -k2 data.txt',
    'uniq -c names.txt',
    'ss -tuln',
    'ip addr show',
    'ifconfig eth0',
    'systemctl status nginx',
    'docker ps',
    'kubectl get pods -A',
    'journalctl -u nginx --no-pager -n 20',
    'coredumpctl list --since "24 hours ago" --no-pager',
    'last -n 20',
    'lastlog',
    'lastb -n 20',
    'openssl x509 -in /etc/ssl/cert.pem -noout -enddate -subject',
    'dmesg -T',
    'crontab -l',
    'rpm -qa',
    'dpkg -l'
  ]

  it('requires an independent positive case for every registered program', () => {
    expect(queries.map((query) => query.split(' ')[0]).sort()).toEqual([...readOnlyPrograms].sort())
  })

  const pureQueryPrograms = new Set([
    'whoami',
    'who',
    'w',
    'id',
    'uptime',
    'uname',
    'lscpu',
    'lsmem',
    'vmstat',
    'iostat',
    'mpstat',
    'lsblk',
    'lsusb',
    'lspci',
    'free',
    'df',
    'du',
    'ps',
    'ls',
    'pgrep'
  ])

  it.each(queries.filter((query) => !pureQueryPrograms.has(query.split(' ')[0])))('rejects unknown options after %s', (query) => {
    expect(isReadOnlyCommand(query + ' --unknown')).toBe(false)
  })

  it.each([
    'df --some-future-option -h',
    'ls --color=auto /var/log',
    'ps -e -o pid,cmd --forest',
    'lsblk -J',
    'uname --all',
    'du -d 1 --future-flag /var'
  ])('accepts options on pure query programs: %s', (command) => {
    expect(isReadOnlyCommand(command)).toBe(true)
  })

  it.each([...queries, '/usr/bin/free -m', 'ps aux | grep nginx | wc -l', 'tail -n 10 log | sort | uniq -c'])('allows %s', (command) => {
    expect(isReadOnlyCommand(command)).toBe(true)
  })

  it('limits cluster targets to a single kubectl argument vector', () => {
    expect(readOnlyKubectlArgs('kubectl -n prod get pods -o wide')).toEqual(['-n', 'prod', 'get', 'pods', '-o', 'wide'])
    expect(readOnlyKubectlArgs('kubectl get pods | head -10')).toBeNull()
    expect(readOnlyKubectlArgs('kubectl get pods; kubectl get services')).toBeNull()
    expect(readOnlyKubectlArgs('kubectl get pods 2>&1')).toBeNull()
    expect(readOnlyKubectlArgs('docker ps')).toBeNull()
  })

  // Former registrations that lack an approved grammar must stay disabled.
  const disabled = [
    'tac nl egrep fgrep zgrep zcat cut tr column diff cmp strings jq',
    'cd which whereis type getent',
    'top lsof findmnt blkid netstat dig',
    'nslookup host ping traceroute file sar gawk curl service nginx git'
  ].flatMap((group) => group.split(' '))

  it.each(disabled)('does not register %s', (program) => {
    expect(readOnlyPrograms).not.toContain(program)
    expect(isReadOnlyCommand(program)).toBe(false)
  })

  it.each([
    'cat /etc/os-release 2>/dev/null',
    'df -h 2>&1 | head -10',
    'docker ps -a',
    'docker ps --filter status=running --filter=health=healthy',
    'docker ps -f name=nginx',
    'docker container ls',
    'docker ps --format "{{.Names}}\\t{{.Image}}\\t{{.Status}}\\t{{.Ports}}"',
    "docker container ls --format='table {{.ID}}\\t{{.Names}}'",
    'docker image ls --format "{{.Repository}} {{.Tag}}"',
    'docker images',
    'docker stats --no-stream',
    'docker stats redis --no-stream --format "{{.Name}}\\t{{.CPUPerc}}"',
    'docker logs nginx --tail 100 2>&1 | grep -i error',
    'docker container logs --since=2h api',
    'docker network ls',
    'docker volume ls',
    'docker system df',
    'kubectl config current-context',
    'kubectl get nodes -o wide',
    'kubectl get svc,deploy --namespace=prod',
    'kubectl get pods -l app=nginx,env=prod -o wide',
    'kubectl logs --selector=app=api --tail=100',
    'kubectl describe deployment/api -n prod',
    'kubectl get pods --all-namespaces | grep Running',
    'kubectl logs -n prod api-1 -c nginx --tail=50 --timestamps',
    'kubectl logs deployment/api --since 1h',
    'kubectl top pods -A --sort-by=memory',
    'kubectl top nodes',
    'kubectl events --namespace prod',
    'kubectl version --client',
    'ls -la /var/log >/dev/null 2>&1',
    'systemctl is-active sshd && echo ok || echo down',
    'systemctl list-unit-files --type=service --state=enabled --no-legend --no-pager | head -40',
    'systemctl --no-pager -t timer list-unit-files --state enabled,disabled',
    'systemctl list-unit-files nginx.service --no-pager',
    'systemctl list-units --type=service --state=running,exited --no-pager',
    "sed -n '2,10p' /var/log/syslog",
    "cat /etc/hosts | sed -n '2,$p'",
    "sed -n '1p; 3p; $p' /etc/passwd",
    "awk -F: '$3==0 {print $1}' /etc/passwd",
    "awk -F ':' '$3 >= 1000 { print $1, $3 }' /etc/passwd",
    "awk '$2 != 0 {print $1}' stats",
    'lastlog -u root',
    'lastlog --time=30 --user=1000',
    'lastlog -b 90',
    'ps -p 818,900 -o pid,ppid,comm --no-headers',
    'ps --no-headers --format=pid,lstart,cmd --pid=818',
    'ps -eo pid,ppid,comm',
    'ps -A -o user,pid,pcpu,pmem,etime,cmd',
    'ps -ef',
    'journalctl -u nginx --since "1 hour ago" --no-pager',
    'journalctl _COMM=systemd --no-pager',
    'journalctl --no-pager _PID=1234 _UID=0',
    'journalctl _SYSTEMD_UNIT=worker@east.service -n 20 --no-pager',
    'journalctl SYSLOG_IDENTIFIER="sshd" --no-pager PRIORITY=3',
    '/usr/bin/journalctl --no-pager _HOSTNAME=web-01.example.com _TRANSPORT=kernel',
    'journalctl "_COMM=systemd" _COMM=sshd --since "24 hours ago" --no-pager',
    'uptime; journalctl --no-pager _UID=1000 | grep -i error | head -10',
    'journalctl --no-pager -n 50',
    'journalctl -k --since "24 hours ago" --no-pager -p err..alert',
    'journalctl --priority=0..4 --no-pager',
    "coredumpctl --since '2 hours ago' list --reverse --no-pager",
    "awk 'NR<=3 { print } END { print NR }'",
    "journalctl --since '2 days ago' --no-pager -u sshd -n 200",
    'ip -br a',
    'ip route get 1.1.1.1',
    'ip route get 2001:db8::1',
    'test -f /etc/hosts && echo yes',
    '[ -e /var/log/messages ] && tail -n 10 /var/log/messages | wc -l',
    'echo done;',
    'echo ""',
    'echo -n "message: "',
    'echo "---journal-total---"',
    'echo ---FAILED_UNITS_END---',
    'echo --------',
    "echo '---nginx / 日志: [ok]---'",
    'systemctl -n15 status aegis.service --no-pager',
    'systemctl status nginx --output=short-iso --lines=30',
    'journalctl -u sshd --no-pager -n10 -o short-precise',
    'df -h -x tmpfs -x devtmpfs -x squashfs --output=source,fstype,size,used,avail,pcent,target',
    'df --output=source,itotal,iused,iavail,ipcent,target --local --total',
    'df --type=ext4 --exclude-type tmpfs --output=file,target /etc/hosts /var',
    'df -hxtmpfs -xdevtmpfs -t ext4 --output=source,used --output=avail,target',
    'df --output',
    'df /var --output=target --no-sync',
    'df -alhT --total',
    'df --inodes --print-type -l',
    'df --portability -k',
    'df -B1K --output=size,avail /var',
    'du --human-readable --one-file-system -d1 /var',
    'du -shc /home /opt',
    'lsblk -o NAME,SIZE,TYPE,MOUNTPOINT',
    'lsblk --output=name,fstype,fsuse% --noheadings /dev/sda1',
    'lsblk -dnro NAME,SIZE,MODEL',
    'df --human-readable /var',
    'du --human-readable /tmp | sort --human-numeric-sort --reverse | head --lines=10',
    'ip -4 addr show',
    'ip -6 route show',
    'ps aux --sort=-%cpu | head -n5',
    'echo',
    'pwd;pwd',
    'ls; pwd',
    'echo "系统负载；内存"; uptime; echo; free -m',
    "printf '%s' '磁盘使用率'",
    'echo "CPU 核数: $(nproc)"',
    'df -h -P -x tmpfs -x devtmpfs -x overlay',
    'df --exclude-type fuse.sshfs -h /var',
    'du -xh --max-depth=1 / 2>/dev/null | sort -rh | head -15',
    'du -x -d 2 /var | sort -hr | tail -5',
    'du -d0 /home',
    'du --max-depth 3 -x /var',
    "echo '--- TOP FILES ---'",
    'tail -100 /var/log/messages',
    'find / -xdev -type f -size +500M',
    'find /var -mindepth 1 -maxdepth 2 -type d',
    "find /var -type f -size +1G -printf '%s %p\\n' | sort -nr | head -10",
    "ls -lh /var/log | awk '{print $5, $9}' | sort -rh | head -10",
    "awk -F: '{ print $1,$3, $7 }' /etc/passwd",
    'echo "left | right" | grep left',
    'cat "file"',
    'ls || pwd',
    'ls && pwd',
    'find /srv/log -mtime -3 -name "*.txt" | wc -l',
    'systemctl is-active nginx&&echo running||echo unavailable',
    'ls 1> /dev/null 2>&1',
    'wc -l /etc/hosts',
    "df -h | awk '{print $5}'",
    "awk -F: '{print $1}' /etc/passwd",
    "awk -F, '{ print $12 }' data.csv | sort | uniq -c",
    "awk -F ':' '{print $3}' /etc/passwd | wc -l",
    'cat ~/.bashrc',
    'ls -la ~/logs',
    'du -sh ~root/data',
    'find /var/log -name "*.log" -printf "%s %p\\n" | sort -nr | head -10',
    'grep -e error -e warn /var/log/syslog /var/log/messages',
    'grep --regexp=error -n /var/log/syslog',
    'grep -i error /var/log/a.log /var/log/b.log',
    'journalctl --since "2026-12-24 08:00:00" --no-pager',
    'journalctl --since today --until yesterday --no-pager',
    'journalctl --list-boots --no-pager',
    'journalctl --list-boots --no-pager | tail -n 3',
    'journalctl --since "2026-12-23 13:13:00" --no-pager -t sshd -t sshd-session --no-hostname | grep -cE "Failed password|Invalid user"; journalctl --since "2026-12-23 13:13:00" --no-pager -t sshd | tail -5',
    'journalctl --no-pager --since=2026-12-24',
    'date "+%Y-%m-%d %H:%M:%S"',
    'date -u +%FT%TZ',
    'readlink -f /proc/self/exe',
    'last',
    'last -a -n 20',
    'stat -c "%n %y" /etc/passwd /etc/shadow /etc/group /etc/sudoers',
    'stat --format=%s /etc/hosts',
    "awk -F: '($3 >= 1000) && ($3 < 65534) {print $1, $3, $7}' /etc/passwd",
    "awk '($1 == 1 || $2 != 2) {print $1}' f",
    'awk -F: \'$3==0 {print "UID0用户: $1"}\' /etc/passwd',
    'awk -F: \'$3==0 {print "UID0:", $1, $2}\' /etc/passwd',
    'grep -h "Failed password" /var/log/auth.log',
    'grep -h "Failed password" /var/log/auth.log | grep "Dec 2[34]" | grep -oE "([0-9]{1,3}\\.){3}[0-9]{1,3}" | sort | uniq -c | sort -rn | head -25'
  ])('allows structured queries: %s', (command) => {
    expect(getReadOnlyCommandRefusal(command)).toBeNull()
  })

  it.each([
    'journalctl --since "24 hours ago" --no-pager | grep -icE "oom-killer|out of memory|oom_kill|killed process"; ' +
      'echo "----OOM 示例----"; journalctl --since "24 hours ago" --no-pager | grep -iE "oom-killer|out of memory|oom_kill|killed process" | tail -n 5',
    'dmesg -T --level=err,warn',
    'journalctl --since "24 hours ago" --no-pager | grep -E "sshd.*(Failed|Invalid user|error: Failed|Connection closed by authenticating)" | ' +
      'grep -oE "([0-9]{1,3}\\.){3}[0-9]{1,3}" | sort | uniq -c | sort -rn',
    'lastb -i --since "2026-12-22 16:14" --time-format short',
    'ls -l --time-style=full-iso /etc/passwd /etc/shadow /etc/group /etc/sudoers',
    'ls -l /etc/passwd /etc/shadow /etc/group /etc/sudoers',
    'stat /etc/passwd /etc/passwd- /etc/shadow /etc/group /etc/gshadow',
    "grep -oE 'a\\.b' /var/log/auth.log",
    'journalctl --since "24 hours ago" --no-pager --case-sensitive=no -g "oom-killer|out of memory|oom_kill|killed process"'
  ])('allows scheduled audit queries: %s', (command) => {
    expect(getReadOnlyCommandRefusal(command)).toBeNull()
    expect(prepareReadOnlyExecution(command)).not.toBeNull()
  })

  it('accepts interchangeable line limits and rejects conflicting aliases across query types', () => {
    const cases = [
      ['head', '/etc/hosts'],
      ['tail', '/var/log/syslog'],
      ['journalctl', '--no-pager -u nginx'],
      ['systemctl', 'status sshd --no-pager']
    ]
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 999999 }), fc.boolean(), (count, reverse) => {
        for (const [name, args] of cases) {
          for (const flag of [`-n ${count}`, `-n${count}`, `--lines=${count}`, `--lines ${count}`]) {
            const query = reverse ? `${name} ${flag} ${args}` : `${name} ${args} ${flag}`
            expect(isReadOnlyCommand(query), query).toBe(true)
            expect(isReadOnlyCommand(query + ' --lines=1')).toBe(false)
            expect(isReadOnlyCommand(query + ' > out')).toBe(false)
          }
        }
      }),
      { seed: 148, numRuns: 50 }
    )
  })

  it('treats quoted display labels as data in any query position', () => {
    const character = fc.constantFrom('A', '1', ' ', '文', '中', '-', '_', '.', ':', '[', ']', '/', '|', ';')
    fc.assert(
      fc.property(fc.array(character, { maxLength: 48 }), (chars) => {
        const label = chars.join('')
        const command = `echo "---${label}---"`
        expect(isReadOnlyCommand(command)).toBe(true)
        expect(isReadOnlyCommand(`uptime; ${command}; df -h`)).toBe(true)
        expect(isReadOnlyCommand(`${command} && unknown`)).toBe(false)
      }),
      { seed: 149, numRuns: 100 }
    )
  })

  it('leaves display conflicts to df while checking all fields and fallback branches', () => {
    const columns = ['source', 'fstype', 'itotal', 'iused', 'iavail', 'ipcent', 'size', 'used', 'avail', 'pcent', 'file', 'target']
    fc.assert(
      fc.property(
        fc.shuffledSubarray(columns, { minLength: 1 }),
        fc.constantFrom('-h', '--human-readable', '--si', '-B1M'),
        fc.constantFrom('-x tmpfs', '--exclude-type=tmpfs', '-xtmpfs'),
        fc.boolean(),
        (fields, scale, exclude, reverse) => {
          const options = [scale, exclude, '--output=' + fields.join(','), '--local']
          const command = 'df ' + (reverse ? options.reverse() : options).join(' ')
          expect(isReadOnlyCommand(command), command).toBe(true)
          expect(isReadOnlyCommand(command + ' --output=' + fields[0])).toBe(true)
          expect(isReadOnlyCommand(command + ' --output=unknown')).toBe(true)
          expect(isReadOnlyCommand(command + ' -t tmpfs')).toBe(true)
          for (const option of ['--print-type', '-P', '--inodes']) {
            const primary = command + ' ' + option + ' 2>/dev/null'
            const fallback = primary + ' || df -hPT'
            expect(prepareReadOnlyExecution(fallback)).toBe(fallback)
            expect(isReadOnlyCommand(primary + ' || df --sync')).toBe(true)
            expect(isReadOnlyCommand(primary + ' || df -h > out')).toBe(false)
          }
        }
      ),
      { seed: 14801, numRuns: 200 }
    )
  })

  it('reports the failing node even in a conditional branch', () => {
    const command = 'pwd || df -h | sort -o file'
    expect(getReadOnlyCommandRefusal(command)).toEqual({ reason: 'arguments', offset: command.indexOf('sort') })
    expect(getReadOnlyCommandRefusal('pwd || sort --output=file')).toEqual({ reason: 'arguments', offset: 7 })
    expect(getReadOnlyCommandRefusal('cat file > out')).toEqual({ reason: 'redirect', offset: 9 })
  })

  it('bounds parsing work before execution', () => {
    expect(getReadOnlyCommandRefusal('echo ' + 'a'.repeat(8192))?.reason).toBe('limit')
    expect(getReadOnlyCommandRefusal('pwd | '.repeat(256) + 'pwd')?.reason).toBe('limit')
  })

  it.each([
    'lastlog --time=30 --before=60',
    'ps -p 818 -o pid -o cmd',
    'systemctl list-units --state=failed --failed',
    'journalctl -k -u sshd --no-pager',
    'grep -EF error /var/log/syslog',
    'grep -E -F pattern',
    'df --output=source,target,source',
    'df --output=target --output',
    'df --output=source -Th',
    'df -hi --output=itotal',
    'df --portability --output=source',
    'df --type=tmpfs -xtmpfs',
    'du -as /var',
    'du -s --max-depth=2 /var',
    'docker ps -q --format "{{.ID}}"',
    'df -hPT --output=source,fstype,size,used,avail,pcent,target 2>/dev/null || df -hPT'
  ])('permits read-only combinations even when the utility may report an error: %s', (command) => {
    expect(prepareReadOnlyExecution(command)).toBe(command)
  })

  it.each([
    'sed -n',
    "sed -n '1p;2w out' file",
    "sed -n '1p' -i file",
    "sed -n '1p;' file",
    "sed -n '1p;$p' file > out",
    'sed -n "1p;$p" file',
    "awk -F: '$3=0 {print $1}' /etc/passwd",
    "awk -F: '$3==0 {print $1 > file}' /etc/passwd",
    "awk -F: '$3==0 {print $1; print $2}' /etc/passwd",
    'lastlog -C -u root',
    'lastlog --set --user=root',
    'last root',
    'last -f /var/log/wtmp',
    'stat -c',
    'stat -c "%Z" /etc/hosts',
    'stat --format=%n',
    'stat -c %n -c %s /etc/hosts',
    'awk -F: \'($3 >= 1000) && system("id") {print $1}\' /etc/passwd',
    "awk '($3 >= 1000 {print $1}' /etc/passwd",
    "awk '$3 >= 1000) {print $1}' /etc/passwd",
    "awk '($1 == 1) && {print $1}' f",
    'awk \'{print "a", "b" > file}\' f',
    'awk \'{print "a" "b"}\' f',
    'awk \'BEGIN{system("id")} {print "x"}\' f',
    'awk \'{print "$1"}\'; system("id")',
    'grep -h',
    'grep -e -x file',
    'grep --regexp=-x file',
    'grep -r error /var/log',
    'grep -f patterns file',
    'grep --include=*.log error /var/log',
    'journalctl --no-pager --since "not a date"',
    'journalctl --list-boots=1 --no-pager',
    'journalctl --list-boots extra --no-pager',
    'journalctl --no-pager -t ../sshd',
    'journalctl --no-pager -t',
    'journalctl --no-pager --identifier=../sshd',
    'df --exec=helper',
    'ps --command=x',
    'ls --write=out',
    'ls --output=/tmp/x',
    'journalctl --no-pager --since "2026-13-40"',
    'date -s 2020-01-01',
    'date +%Q',
    'date -u -u',
    'readlink -x /proc/self/exe',
    'readlink -f /proc/self/exe /etc/hosts',
    'printenv A B',
    'basename /a /b',
    '~/bin/evil',
    'cat ~/$(id)',
    'lastlog --clear --user=root',
    'lastlog -u root -u nobody',
    'lastlog -t -1',
    'ps -p 818 -o pid,cmd > out',
    'sort -rho output',
    'head -0',
    'head -1000000',
    'tail -10f',
    'echo -e',
    'echo "-ne" text',
    'cat ""',
    'head -n0 /etc/hosts',
    'tail --lines=1000000 log',
    'head --lines=2 -n3',
    'systemctl is-active nginx --lines=15',
    'systemctl list-units --output=cat',
    'systemctl status nginx -n -1',
    'systemctl status nginx --lines=12 -n3',
    'systemctl restart sshd --lines=20',
    'journalctl --no-pager --tail 20',
    'journalctl --no-pager --tail=20',
    'journalctl --no-pager -n 10 --output=file',
    'ip -4 addr add',
    'find / -xdev -type f -size +500M -exec ls -lh {} +',
    'find / -xdev -type f -size +500M -delete',
    'find / -type f -size',
    'find / -type f -size +1Z',
    'find / -xdev -xdev',
    'find / -type f -maxdepth -1',
    'find / -maxdepth 1 -type f -fprint out',
    "find / -type f -printf '%s %p\\n' -delete",
    "find / -type f -printf '%s'",
    "echo '%s %p\\n'",
    'systemctl --type=service list-units --type socket',
    'systemctl --state=failed restart nginx',
    'systemctl --no-pager=1 list-units',
    'systemctl --failed --unknown',
    'systemctl is-system-running extra',
    'systemctl list-unit-files --state=enabled',
    'systemctl list-unit-files --state=running --no-pager',
    'systemctl list-unit-files --state=enabled,unknown --no-pager',
    'systemctl list-unit-files --state=enabled --state=disabled --no-pager',
    'systemctl list-unit-files --failed --no-pager',
    'systemctl list-unit-files --root=/tmp --no-pager',
    'systemctl list-units --state=enabled --no-pager',
    'systemctl enable nginx --no-pager',
    'systemctl disable nginx --no-pager',
    'systemctl list-unit-files --no-pager; systemctl restart nginx',
    'journalctl -p 8 --no-pager',
    'journalctl _COMM=systemd',
    'journalctl --no-pager _COMM=',
    'journalctl --no-pager _COMM=systemd=extra',
    'journalctl --no-pager _COMM=$(whoami)',
    'journalctl --no-pager _COMM=systemd _UNKNOWN=x',
    'journalctl --no-pager _PID=0',
    'journalctl --no-pager _UID=-1',
    'journalctl --no-pager _UID=4294967295',
    'journalctl --no-pager _SYSTEMD_UNIT=../nginx.service',
    'journalctl --no-pager SYSLOG_IDENTIFIER=--file',
    'journalctl --no-pager PRIORITY=8',
    'journalctl --no-pager _HOSTNAME=host..example',
    'journalctl --no-pager _TRANSPORT=unknown',
    'journalctl _COMM=systemd --no-pager --cursor-file=out',
    'journalctl --no-pager _COMM=systemd > out',
    '_COMM=systemd journalctl --no-pager',
    'echo _COMM=systemd',
    'journalctl _COMM=systemd --no-pager | grep _COMM=systemd',
    'journalctl _COMM=systemd --no-pager; _UID=0 whoami',
    'journalctl -p err.. --no-pager',
    'journalctl -p err..alert..debug --no-pager',
    'journalctl -p 0..8 --no-pager',
    'coredumpctl list --no-pager',
    'coredumpctl dump --since "1 hour ago" --no-pager',
    'coredumpctl debug --since "1 hour ago" --no-pager',
    'coredumpctl list --since "1 hour ago" --no-pager --output=out',
    "awk 'NR<=0{print} END{print NR}'",
    "awk 'NR<=5{print} END{print NR > file}'",
    "awk 'NR<=5{print} END{print NR}' extra",
    'journalctl --priority=err -p 3 --no-pager',
    'journalctl -p 3 --no-pager --cursor-file=state',
    'journalctl --no-pager --since=',
    'journalctl --no-pager --since="1 hour ago"extra',
    'journalctl --no-pager --lines=2>out',
    'journalctl --since "24 hours ago" --no-pager -i -g "oom-killer|out of memory|oom_kill|killed process"',
    'journalctl --since "24 hours ago" --no-pager --case-sensitive no -g "oom-killer"',
    'journalctl --since "24 hours ago" --no-pager --file=/tmp/other.journal',
    'grep -oE "\\d+"',
    'grep -oE "a\\.b$(pwd)"',
    'grep -oE "a\\.b" "file\\.log"',
    'echo "----OOM 示例----" > out',
    'echo "----OOM $(pwd)----"',
    'last --limit=0',
    'last -n 10 -f other',
    'lastb -n 10 -f other',
    'lastb --time-format short',
    'dmesg -T --level=err,warn --read-clear',
    'dmesg -T --level=err,unknown',
    'stat /etc/passwd --printf=x',
    'openssl x509 -in /etc/ssl/cert.pem -enddate',
    'openssl x509 -in /etc/ssl/private/key.pem -noout -subject',
    'openssl x509 -in /etc/ssl/../file.pem -noout -subject',
    'openssl x509 -in /etc/ssl/cert.pem -noout -issuer -out file',
    'openssl x509 -in https://example.org/file.crt -noout -dates',
    'openssl x509 -in /etc/ssl/cert.pem -noout -ext other',
    // Field lists must contain only literal positive field numbers.
    'awk "{print $1}"',
    "awk '{print $0}'",
    "awk '{print $1000}'",
    "awk '{print $1, $0}'",
    "awk '{print $1,}'",
    "awk '{print $1, $2 > file}'",
    "awk '{print $1, $2 + 1}'",
    "awk '{print $1, $2}' > out",
    "awk '{print $1; print $2}'",
    "awk -F. '{print $1}' data",
    "awk '{print $1}' -f script",
    "awk '{print $1}' 'name=value'",
    "awk '{print $1}' file1 file2",
    "awk '{print $1}' > out",
    "echo '{print $1}'",
    "df -h | awk '{print $1}' || unknown",
    // External execution contexts and input file types cannot be verified by this parser.
    'wc -l < /etc/hosts',
    'sudo -n cat /var/log/secure',
    'sudo -u postgres ps aux',
    'curl -s http://localhost:8080/health',
    'docker exec api id',
    'docker restart api',
    'docker container stop api',
    'docker ps --context other',
    'docker ps --filter config=file',
    'kubectl get pods --selector=app=api --kubeconfig=file',
    'kubectl logs -l app=api',
    'kubectl get pods app=nginx',
    'kubectl get pods -l app=api; echo app=api',
    'docker -H remote ps',
    'docker ps --format "{{json .}}"',
    'docker ps --format "{{.Unknown}}"',
    'docker ps --format "{{.ID}}\\n{{.Names}}"',
    'docker stats',
    'docker logs -f nginx',
    'docker system prune',
    'kubectl get secret -o yaml',
    'kubectl get pods --context other',
    'kubectl get pods --server remote',
    'kubectl get pods --kubeconfig /tmp/config',
    'kubectl get pods --as admin',
    'kubectl get pods -A -n prod',
    'kubectl get pods --output=go-template',
    'kubectl get pods --raw /api',
    'kubectl get -f file.yaml',
    'kubectl config view --raw',
    'kubectl describe secrets',
    'kubectl exec api -- id',
    'kubectl logs pod/api --follow',
    'kubectl logs api --tail=2 --tail=3',
    'kubectl apply -f file.yaml',
    'kubectl top nodes --containers',
    'kubectl get pods; kubectl delete pod api',
    'echo "a\\tb"',
    'ls 2>&1 2>&1',
    'ls 2>&1 > output',
    'ls > output 2>&1',
    'ls 2>&2',
    'git log --oneline',
    'git log --oneline --stat',
    'curl -sSL -H "Accept: application/json" --max-time 5 http://localhost',
    // Policy inputs only. These strings are never sent to a shell.
    'test -v name',
    '[ -v name ]',
    'printf -v name value',
    'curl --dump-header file https://example.com',
    'sort --outp=file',
    'sort --compress-program=helper',
    'ip addr a',
    'ip netns exe name helper',
    'rpm -qa --pipe helper',
    'kubectl get pods --kubeconfig=file',
    'df -h | rpm -qa --pipe helper',
    'ps aux | grep nginx | sort --output=file',
    'tail -n -1 log',
    'head -n',
    'head -n 0 log',
    'journalctl -u nginx --no-pager -n all',
    'systemctl status',
    'cat file -n',
    'grep -i',
    'sha256sum -c',
    'ls *',
    'cat $HOME/file',
    'echo "unfinished',
    'echo one"two"',
    'ls 2>&1 >/dev/null',
    'ls >/dev/null 2>&1 extra',
    'ls >/dev/null >/dev/null',
    'ls 2>/dev/null && unknown',
    'ls &&',
    'true ||',
    ';pwd',
    'pwd; ; ls',
    'pwd; echo "CPU: $(nproc)"; unknown',
    'echo "$(nproc; pwd)"',
    'echo "$(nproc -x)"',
    'echo "$(nproc) $HOME"',
    'echo "$(nproc)$(nproc)"',
    'echo "$($(nproc))"',
    'echo "$(nproc"',
    'cat "$(nproc)"',
    'echo "标题\u202e"',
    'echo "标题\n正文"',
    'df -hPT --output=source 2>/dev/null || systemctl restart nginx',
    'df -hPT --output=source > out || df -hPT',
    'df --output=source,target > out',
    'df --output=source,target | sort --output=file',
    'pwd;;',
    'pwd || | df',
    'test -f',
    '[ -d /tmp',
    '[ -d /tmp extra ]',
    'printf "%s" a b',
    'ip "addr show"',
    'ip route get host',
    'ip route get 127.0.0.1 extra',
    'find /tmp -name *.log',
    'find /tmp -mtime -1 -mtime -2',
    'find /tmp -name "*.log" -delete',
    'journalctl --no-pager -n 20 -n 30',
    'journalctl --no-pager --since "recently"',
    'journalctl --no-pager -n',
    'cat file\n',
    'df\t-h',
    'df\u00a0-h',
    'cat file\0',
    'df -h |',
    '/tmp/ls',
    './ls',
    'constructor',
    '__proto__',
    // Unknown or writing programs
    'rm -rf /tmp/x',
    'touch /tmp/x',
    'systemctl restart nginx',
    'service nginx restart',
    'cat a | tee b',
    'sed -i s/a/b/ file',
    'env FOO=1 rm x',
    'xargs rm',
    // Redirections and substitutions
    'echo hi > /etc/motd',
    'echo hi >> /var/log/x',
    'ls >/dev/nullx',
    'cat $(rm x)',
    'echo "`rm x`"',
    'echo "$(rm x)"',
    'cat <<EOF',
    'diff <(ls a) <(ls b)',
    'sleep 100 &',
    'ls \; rm x',
    'echo "unterminated',
    // Read-only programs used to write or execute
    'find / -name x -delete',
    'find . -exec rm {} +',
    'awk \'{print > "out"}\' in',
    'awk \'BEGIN{system("id")}\'',
    'awk -f script.awk in',
    'sort -o out in',
    'sort -no out in',
    'uniq in out',
    'file -C -m magic',
    'sar -o out 1 1',
    'ss -K dst 10.0.0.1',
    'curl -o /tmp/x http://a',
    'curl -sO http://a',
    'curl -X POST http://a',
    'curl --data a=b http://a',
    'docker rm x',
    'docker container rm x',
    'kubectl delete pod x',
    'kubectl config set-context x',
    'ip link set eth0 down',
    'ip netns exec ns id',
    'ifconfig eth0 down',
    'date -s "2020-01-01"',
    'hostname newname',
    'crontab -r',
    'rpm -e pkg',
    'dpkg -i pkg.deb',
    'git checkout main',
    'git log --output=/tmp/x',
    'journalctl --vacuum-time=1d',
    'dmesg -C',
    'nginx -s reload',
    // sudo options that open a shell or editor
    'sudo -i',
    'sudo -e /etc/hosts',
    'sudo',
    // Chained with something unsafe
    'df -h && rm x',
    'df -h; reboot',
    'df -h || shutdown now',
    // Malformed
    '',
    '| ls',
    'ls | | wc'
  ])('rejects %s', (command) => {
    expect(isReadOnlyCommand(command)).toBe(false)
    expect(prepareReadOnlyExecution(command)).toBeNull()
  })
})

describe('read-only pipeline exit codes', () => {
  const windows = process.platform === 'win32'
  const bash = windows ? path.join(process.env.ProgramFiles || 'C:/Program Files', 'Git/usr/bin/bash.exe') : '/bin/bash'
  it.skipIf(!existsSync(bash)).each([
    ['echo healthy | grep error', 0],
    ['echo error | grep error', 0],
    ['echo healthy | grep error | wc -l', 0],
    ['cat /dev/null/missing 2>/dev/null | grep error', 2],
    ['cat /dev/null/missing 2>/dev/null | grep error | wc -l; echo done', 2],
    ["echo healthy | grep -E '[' | wc -l", 2],
    ["echo 'a;b' | grep b; echo 'ok' | grep missing;", 0],
    ['echo healthy | grep error | awk \'NR<=5{print} END{print "==MATCH_COUNT==", NR}\'', 0]
  ] as const)('checks every Bash pipeline stage in %s', (source, expected) => {
    const command = prepareReadOnlyExecution(source)!
    const result = spawnSync(bash, ['--noprofile', '--norc', '-c', command], {
      env: { ...process.env, PATH: '/usr/bin:/bin', BASH_ENV: '' },
      encoding: 'utf8',
      timeout: 5000
    })
    expect(result.status, result.error?.message ?? result.stderr).toBe(expected)
    if (source.includes('MATCH_COUNT')) expect(result.stdout.trim()).toBe('==MATCH_COUNT== 0')
  })
})
