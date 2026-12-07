// A byte order mark or zero-width character pasted along with a credential is invisible
// in the input but makes the provider reject the key.
export function sanitizeSecret(value: string): string {
  return value.replace(/[\uFEFF\u200B-\u200D\u2060]/g, '').trim()
}
