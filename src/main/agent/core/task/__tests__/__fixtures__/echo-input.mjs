import { createInterface } from 'node:readline'

const input = createInterface({ input: process.stdin })
process.stdout.write('Password: ')
input.once('line', (line) => {
  // The terminal keeps stdin open. Exit once the echo has been flushed.
  process.stdout.write(line + '\n', () => process.exit(0))
})
