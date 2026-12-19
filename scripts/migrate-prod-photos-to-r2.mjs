import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { validateEnvironment } from '../config/validate-environment.js'
import { isPublishedListing } from '../src/lib/publicListings.js'

const [mode = '--plan', ...extra] = process.argv.slice(2)
const env = process.env
const databaseUrl = env.VITE_SUPABASE_URL
const productionSite = 'https://kohausrealestate.com'
const bucket = 'kohaus-property-media-prod'
const legacyBucket = 'property-media'
const r2Endpoint = 'https://5820e2d6d939f4ff537b11ec07bebe02.r2.cloudflarestorage.com'

if (extra.length || !['--plan', '--copy', '--apply'].includes(mode)) throw new Error('Use --plan, --copy ou --apply.')
if (env.VITE_APP_ENV !== 'production') throw new Error('Este script exige VITE_APP_ENV=production.')
validateEnvironment(env)
if (!env.SUPABASE_SECRET_KEY) throw new Error('Configure SUPABASE_SECRET_KEY do PROD.')
const db = createClient(databaseUrl, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } })

const rows = []
for (let offset = 0; ; offset += 100) {
  const { data, error } = await db.from('dashboard_properties')
    .select('id,status,off_market,photos').order('id').range(offset, offset + 99)
  if (error) throw new Error(`Falha ao consultar imóveis PROD (${error.code}).`)
  rows.push(...data)
  if (data.length < 100) break
}

const isLegacy = path => typeof path === 'string' && path.length > 0 && !path.startsWith('r2/')
const fields = ['path', 'thumbnailPath']
const changes = rows.filter(row => row.photos?.some(photo => fields.some(field => isLegacy(photo[field]))))
const paths = [...new Set(changes.flatMap(row => row.photos.flatMap(photo => fields.map(field => photo[field]))).filter(isLegacy))]
console.log(`${paths.length} arquivos legados em ${changes.length} imóveis PROD.`)
if (mode === '--plan' || !paths.length) process.exit(0)

if (!env.R2_PROD_ACCESS_KEY_ID || !env.R2_PROD_SECRET_ACCESS_KEY) throw new Error('Configure as duas credenciais R2 de PROD.')
const awsEnv = {
  PATH: env.PATH,
  AWS_ACCESS_KEY_ID: env.R2_PROD_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY: env.R2_PROD_SECRET_ACCESS_KEY,
  AWS_DEFAULT_REGION: 'auto',
  AWS_CONFIG_FILE: '/dev/null',
  AWS_SHARED_CREDENTIALS_FILE: '/dev/null',
  AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required',
  AWS_RESPONSE_CHECKSUM_VALIDATION: 'when_required',
}
execFileSync('aws', ['--version'], { stdio: 'ignore' })
const work = await mkdtemp(join(tmpdir(), 'kohaus-r2-prod-'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const photoUrl = key => `/api/property-media?key=${encodeURIComponent(key)}`
const objects = new Map()
const mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

function s3(command, key, ...args) {
  return execFileSync('aws', ['--endpoint-url', r2Endpoint, 's3api', command,
    '--bucket', bucket, '--key', key, ...args], { env: awsEnv, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] })
}

async function replacePhotos(id, before, after) {
  const { data, error } = await db.from('dashboard_properties').update({ photos: after })
    .eq('id', id).eq('photos', JSON.stringify(before)).select('id').maybeSingle()
  if (error || !data) throw new Error(`Imóvel ${id}: referências alteradas em paralelo ou falha na atualização (${error?.code || 'conflito'}).`)
}

try {
  for (const oldKey of paths) {
    const { data, error } = await db.storage.from(legacyBucket).download(oldKey)
    if (error) throw new Error(`Falha ao ler a foto original ${oldKey}.`)
    const bytes = Buffer.from(await data.arrayBuffer())
    const digest = hash(bytes)
    const extension = Object.keys(mime).find(ext => mime[ext] === data.type)
      || /\.(jpg|png|webp)$/i.exec(oldKey)?.[1]?.toLowerCase()
    if (!extension) throw new Error(`Formato de imagem inesperado: ${oldKey}`)
    const id = hash(`kohaus-prod-legacy:${oldKey}:${digest}`).slice(0, 32)
      .replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5')
    const key = `r2/${id}.${extension}`
    const source = join(work, randomUUID())
    const downloaded = join(work, randomUUID())
    if (mode === '--copy') {
      await writeFile(source, bytes)
      s3('put-object', key, '--body', source, '--content-type', mime[extension])
    }
    const metadata = JSON.parse(s3('get-object', key, downloaded).toString())
    if (metadata.ContentType !== mime[extension] || hash(await readFile(downloaded)) !== digest) {
      throw new Error(`A cópia R2 diverge da foto original: ${oldKey}`)
    }
    objects.set(oldKey, { key, digest })
    await rm(downloaded)
    if (mode === '--copy') await rm(source)
  }
  console.log(`${objects.size} arquivos conferidos por SHA-256 no R2.`)
  if (mode === '--apply') {
    const backup = `property-media-before-${randomUUID()}.backup`
    await writeFile(backup, JSON.stringify(changes), {mode:0o600,flag:'wx'})
    console.log(`Referências anteriores salvas em ${backup}.`)
    const applied = []
    try {
      for (const row of changes) {
        const photos = row.photos.map(photo => {
          const main = objects.get(photo.path)
          const thumb = objects.get(photo.thumbnailPath)
          return {
            ...photo,
            ...(main && { path: main.key, url: photoUrl(main.key) }),
            ...(thumb && { thumbnailPath: thumb.key }),
          }
        })
        await replacePhotos(row.id, row.photos, photos)
        applied.push({ row, photos })
        if (row.off_market || !isPublishedListing(row)) continue
        for (const key of new Set(row.photos.flatMap(photo => fields.map(field => photo[field])).filter(key => objects.has(key)))) {
          const { key: target, digest } = objects.get(key)
          const response = await fetch(productionSite + photoUrl(target), { signal: AbortSignal.timeout(15000) })
          if (!response.ok || hash(Buffer.from(await response.arrayBuffer())) !== digest) {
            throw new Error(`O PROD publicado não serviu o arquivo ${target} corretamente.`)
          }
        }
      }
    } catch (error) {
      for (const { row, photos } of applied.reverse()) {
        try {
          await replacePhotos(row.id, photos, row.photos)
        } catch (rollbackError) {
          console.error(rollbackError.message)
        }
      }
      throw error
    }
    console.log(`${applied.length} imóveis atualizados. Fotos públicas verificadas pela rota publicada de PROD.`)
  }
} finally {
  await rm(work, { recursive: true, force: true })
}
