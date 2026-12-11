import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST_DIR = path.join(ROOT, 'dist')
const DB_PATH = path.resolve(process.env.DB_PATH || path.join(ROOT, 'data', 'birthday.sqlite'))
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.join(path.dirname(DB_PATH), 'uploads'))
const PORT = Number(process.env.PORT || 4174)
const MAX_BODY_BYTES = 14 * 1024 * 1024
const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024
const ID_PATTERN = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i
const PHOTO_PATH_PATTERN = /^\/uploads\/[a-f\d-]+-\d+\.(?:jpg|png|webp)$/i

class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

await mkdir(path.dirname(DB_PATH), { recursive: true })
await mkdir(UPLOAD_DIR, { recursive: true })
const db = new DatabaseSync(DB_PATH)
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS surprises (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    message TEXT NOT NULL,
    captions TEXT NOT NULL,
    photos TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admins (
    surprise_id TEXT PRIMARY KEY REFERENCES surprises(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    surprise_id TEXT NOT NULL REFERENCES surprises(id) ON DELETE CASCADE,
    viewed_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS views_surprise_recent ON views(surprise_id, viewed_at DESC);
`)

function hashToken(token) {
  return createHash('sha256').update(token).digest()
}

function jsonResponse(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  })
  response.end(JSON.stringify(value))
}

async function readJson(request) {
  const chunks = []
  let length = 0
  for await (const chunk of request) {
    length += chunk.length
    if (length > MAX_BODY_BYTES) throw new ApiError(413, 'Request is too large. Try smaller photos.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new ApiError(400, 'Request must contain valid JSON.')
  }
}

function validateId(id) {
  if (!ID_PATTERN.test(id)) throw new ApiError(404, 'This surprise could not be found.')
}

function validateConfig(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'Surprise details are missing.')
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const message = typeof input.message === 'string' ? input.message.trim() : ''
  const captions = Array.isArray(input.captions) ? input.captions.map((caption) => typeof caption === 'string' ? caption.trim() : '') : []
  const photos = Array.isArray(input.photos) ? input.photos : []

  if (!name || name.length > 30) throw new ApiError(400, 'Name must be between 1 and 30 characters.')
  if (!message || message.length > 600) throw new ApiError(400, 'Message must be between 1 and 600 characters.')
  if (captions.length !== 6 || captions.some((caption) => !caption || caption.length > 100)) {
    throw new ApiError(400, 'Add six memory captions, each no longer than 100 characters.')
  }
  if (photos.length !== 6 || photos.some((photo) => photo !== null && typeof photo !== 'string')) {
    throw new ApiError(400, 'Choose up to six photos.')
  }

  return { name, message, captions, photos }
}

async function removePhotoFiles(id, index) {
  for (const extension of ['jpg', 'png', 'webp']) {
    try {
      await unlink(path.join(UPLOAD_DIR, `${id}-${index}.${extension}`))
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
}

async function savePhotos(id, photos) {
  const saved = []
  for (const [index, photo] of photos.entries()) {
    if (photo === null) {
      await removePhotoFiles(id, index)
      saved.push(null)
      continue
    }
    if (PHOTO_PATH_PATTERN.test(photo) && photo.startsWith(`/uploads/${id}-`)) {
      saved.push(photo)
      continue
    }

    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo)
    if (!match) throw new ApiError(400, `Photo ${index + 1} must be a JPEG, PNG, or WebP image.`)
    const bytes = Buffer.from(match[2], 'base64')
    if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) {
      throw new ApiError(400, `Photo ${index + 1} must be smaller than 1.5 MB after resizing.`)
    }
    const extension = match[1] === 'jpeg' ? 'jpg' : match[1]
    const filename = `${id}-${index}.${extension}`
    const destination = path.join(UPLOAD_DIR, filename)
    const temporary = `${destination}.${randomBytes(5).toString('hex')}.tmp`
    await writeFile(temporary, bytes, { flag: 'wx' })
    await removePhotoFiles(id, index)
    await rename(temporary, destination)
    saved.push(`/uploads/${filename}`)
  }
  return saved
}

function getSurprise(id) {
  const row = db.prepare('SELECT id, name, message, captions, photos FROM surprises WHERE id = ?').get(id)
  if (!row) throw new ApiError(404, 'This surprise could not be found.')
  return {
    id: row.id,
    name: row.name,
    message: row.message,
    captions: JSON.parse(row.captions),
    photos: JSON.parse(row.photos),
  }
}

function requireAdmin(request, id) {
  const token = request.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1]
  if (!token) throw new ApiError(401, 'Owner access is required.')
  const row = db.prepare('SELECT token_hash FROM admins WHERE surprise_id = ?').get(id)
  if (!row || !timingSafeEqual(hashToken(token), Buffer.from(row.token_hash, 'hex'))) {
    throw new ApiError(403, 'Owner access is invalid. Open the creator browser to manage this surprise.')
  }
}

function getStats(id) {
  const surprise = db.prepare('SELECT created_at FROM surprises WHERE id = ?').get(id)
  const count = db.prepare('SELECT COUNT(*) AS total FROM views WHERE surprise_id = ?').get(id)
  const recent = db.prepare('SELECT viewed_at FROM views WHERE surprise_id = ? ORDER BY viewed_at DESC LIMIT 10').all(id)
  return {
    totalViews: Number(count.total),
    createdAt: surprise.created_at,
    recentViews: recent.map((view) => view.viewed_at),
  }
}

async function updateSurprise(id, input) {
  const config = validateConfig(input)
  const photos = await savePhotos(id, config.photos)
  db.prepare('UPDATE surprises SET name = ?, message = ?, captions = ?, photos = ? WHERE id = ?')
    .run(config.name, config.message, JSON.stringify(config.captions), JSON.stringify(photos), id)
  return { ...config, id, photos }
}

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
}

async function serveFile(response, filename) {
  try {
    const contents = await readFile(filename)
    response.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(filename)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': path.extname(filename) === '.html' ? 'no-cache' : 'public, max-age=3600',
    })
    response.end(contents)
  } catch (error) {
    if (error.code === 'ENOENT') {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('File not found')
      return
    }
    throw error
  }
}

async function serveStatic(pathname, response) {
  if (pathname.startsWith('/uploads/')) {
    const filename = decodeURIComponent(pathname.slice('/uploads/'.length))
    if (!/^[a-f\d-]+-\d+\.(?:jpg|png|webp)$/i.test(filename)) {
      response.writeHead(404)
      response.end()
      return
    }
    await serveFile(response, path.join(UPLOAD_DIR, filename))
    return
  }

  const relative = path.posix.normalize(pathname).replace(/^\/+/, '')
  const candidate = path.resolve(DIST_DIR, relative || 'index.html')
  if (candidate.startsWith(`${DIST_DIR}${path.sep}`) || candidate === path.join(DIST_DIR, 'index.html')) {
    try {
      await serveFile(response, candidate)
      return
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  await serveFile(response, path.join(DIST_DIR, 'index.html'))
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`)
    if (url.pathname === '/api/health' && request.method === 'GET') {
      jsonResponse(response, 200, { ok: true })
      return
    }

    if (url.pathname === '/api/surprises' && request.method === 'POST') {
      const config = validateConfig(await readJson(request))
      const id = randomUUID()
      const adminToken = randomBytes(32).toString('base64url')
      const photos = await savePhotos(id, config.photos)
      const createdAt = new Date().toISOString()
      db.prepare('INSERT INTO surprises (id, name, message, captions, photos, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, config.name, config.message, JSON.stringify(config.captions), JSON.stringify(photos), createdAt)
      db.prepare('INSERT INTO admins (surprise_id, token_hash) VALUES (?, ?)').run(id, hashToken(adminToken).toString('hex'))
      jsonResponse(response, 201, { id, adminToken, config: { ...config, id, photos } })
      return
    }

    const publicMatch = url.pathname.match(/^\/api\/surprises\/([^/]+)(?:\/(views))?$/)
    if (publicMatch) {
      const [, id, resource] = publicMatch
      validateId(id)
      if (!resource && request.method === 'GET') {
        jsonResponse(response, 200, getSurprise(id))
        return
      }
      if (resource === 'views' && request.method === 'POST') {
        if (db.prepare('SELECT id FROM surprises WHERE id = ?').get(id)) {
          db.prepare('INSERT INTO views (surprise_id, viewed_at) VALUES (?, ?)').run(id, new Date().toISOString())
        } else {
          throw new ApiError(404, 'This surprise could not be found.')
        }
        jsonResponse(response, 201, { recorded: true })
        return
      }
    }

    const adminMatch = url.pathname.match(/^\/api\/admin\/([^/]+)$/)
    if (adminMatch) {
      const [, id] = adminMatch
      validateId(id)
      requireAdmin(request, id)
      if (request.method === 'GET') {
        jsonResponse(response, 200, { config: getSurprise(id), stats: getStats(id) })
        return
      }
      if (request.method === 'PUT') {
        jsonResponse(response, 200, { config: await updateSurprise(id, await readJson(request)) })
        return
      }
    }

    if (url.pathname.startsWith('/api/')) {
      jsonResponse(response, 404, { error: 'API route not found.' })
      return
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      await serveStatic(url.pathname, response)
      return
    }
    jsonResponse(response, 405, { error: 'Method not allowed.' })
  } catch (error) {
    if (error instanceof ApiError) {
      jsonResponse(response, error.status, { error: error.message })
      return
    }
    console.error('Request failed:', error)
    jsonResponse(response, 500, { error: 'Something went wrong. Please try again.' })
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Birthday surprise server listening on port ${PORT}`)
})
