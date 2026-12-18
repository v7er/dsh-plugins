/**
 * Mint a fresh long-lived Outline admin session for Caddy's local auto-sign-in.
 * Reads the admin user's encrypted jwtSecret from the local Postgres volume,
 * decrypts it with SECRET_KEY, and writes only the signed session token to
 * docker.env. No secret is printed.
 */
import { execFileSync } from 'node:child_process'
import { createDecipheriv, createHmac } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const composeFile = join(here, 'compose.yml')
const envFile = join(here, 'docker.env')
const email = process.env.OUTLINE_ADMIN_EMAIL ?? 'owner@dsh.local'
const years = Number(process.env.OUTLINE_SESSION_YEARS ?? '10')

function base64url(value: string): string {
  return Buffer.from(value).toString('base64url')
}

if (!existsSync(envFile)) throw new Error(`Missing ${envFile}`)
if (!Number.isFinite(years) || years <= 0) throw new Error('OUTLINE_SESSION_YEARS must be a positive number')
const env = readFileSync(envFile, 'utf8')
const secretKey = /^SECRET_KEY=(.*)$/m.exec(env)?.[1]?.trim()
if (secretKey === undefined || !/^[0-9a-f]{64}$/i.test(secretKey)) {
  throw new Error('docker.env needs a 64-character hex SECRET_KEY')
}

const quotedEmail = email.replaceAll("'", "''")
const sql = `SELECT id || '|' || encode("jwtSecret", 'hex') FROM users WHERE email = '${quotedEmail}' LIMIT 1;`
const row = execFileSync('docker', [
  'compose', '-f', composeFile, 'exec', '-T', 'postgres',
  'psql', '-U', 'user', '-d', 'outline', '-tAc', sql,
], { encoding: 'utf8' }).trim()
const separator = row.indexOf('|')
if (separator <= 0) throw new Error(`Outline admin user ${email} was not found`)
const userId = row.slice(0, separator)
const ciphertext = Buffer.from(row.slice(separator + 1), 'hex')
if (ciphertext.length < 17) throw new Error('Outline jwtSecret ciphertext is malformed')
const decipher = createDecipheriv('aes-256-cbc', Buffer.from(secretKey, 'hex'), ciphertext.subarray(0, 16))
const plaintext = decipher.update(ciphertext.subarray(16), undefined, 'utf8') + decipher.final('utf8')
const parsed: unknown = JSON.parse(plaintext)
if (typeof parsed !== 'string') throw new Error('Outline jwtSecret did not decrypt to a string')
const expiresAt = new Date(Date.now() + years * 365.25 * 24 * 60 * 60 * 1000).toISOString()
const unsigned = `${base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${base64url(JSON.stringify({
  id: userId,
  expiresAt,
  type: 'session',
  service: 'email',
  iat: Math.floor(Date.now() / 1000),
}))}`
const token = `${unsigned}.${createHmac('sha256', parsed).update(unsigned).digest('base64url')}`
const lines = env.split(/\r?\n/).filter(line => !line.startsWith('OUTLINE_SESSION_TOKEN='))
lines.push(`OUTLINE_SESSION_TOKEN=${token}`)
writeFileSync(envFile, `${lines.join('\n').replace(/\n+$/, '')}\n`)
execFileSync('docker', ['compose', '-f', composeFile, 'up', '-d', '--force-recreate', '--no-deps', 'caddy'], { stdio: 'inherit' })
console.log(`Updated OUTLINE_SESSION_TOKEN for ${email}; valid until ${expiresAt}. Caddy restarted.`)
