import { describe, expect, it } from 'vitest'

import { isReadOnlyCommand } from '../read-only-command'

describe('isReadOnlyCommand', () => {
  it.each([
    'df -h',
    'uptime',
    '/usr/bin/free -m',
    'ps aux | grep nginx | wc -l',
    'cat /etc/os-release 2>/dev/null',
    'ls -la /var/log >/dev/null 2>&1',
    'systemctl status nginx',
    'systemctl is-active sshd && echo ok || echo down',
    'journalctl -u nginx --since "1 hour ago" --no-pager',
    "df -h | awk '{print $5}'",
    "awk -F: '{print $1}' /etc/passwd",
    'find /var/log -name "*.log" -mtime -1',
    'sort -n -k2 data.txt',
    'uniq -c names.txt',
    'wc -l < /etc/hosts',
    'sudo -n cat /var/log/secure',
    'sudo -u postgres ps aux',
    'curl -s http://localhost:8080/health',
    'docker ps -a',
    'docker container ls',
    'kubectl get pods -A',
    'kubectl config current-context',
    'ip addr show',
    'ifconfig eth0',
    'date +%s',
    'hostname -f',
    'crontab -l',
    'rpm -qa',
    'git log --oneline',
    'echo done;'
  ])('allows %s', (command) => {
    expect(isReadOnlyCommand(command)).toBe(true)
  })

  it.each([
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
  })
})
