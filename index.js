/**
 * Host half of the turn notification bundle.
 *
 * The client module owns what to announce; this half owns *how* the announcement
 * survives a minimized / covered window and Windows Focus Assist: it spawns a
 * detached PowerShell process that draws an always-on-top WinForms card in the
 * bottom-right corner. A native top-level window is the only surface that is
 * still visible when the DSH window is minimized (an in-app overlay and a toast
 * both give up there: the overlay is clipped with the window, and a toast is
 * suppressed by do-not-disturb).
 *
 * The route is deliberately dumb: POST JSON in, spawn once, 200 out. Nothing is
 * queued and nothing is retried — the client already re-announces on the next
 * turn.
 */

import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
const SCRIPT = fileURLToPath(new URL('./popup.ps1', import.meta.url))
const POPUP_ROUTE = '/turn-notify/popup'
const HEALTH_ROUTE = '/turn-notify/health'
const MAX_BYTES = 64 * 1024
const MAX_POPUPS = 3

/** @type {import('node:child_process').ChildProcess[]} */
const children = []

function clampText(value, limit) {
  return typeof value === 'string' ? value.slice(0, limit) : ''
}

/**
 * Draw one card. The payload travels base64-encoded so quotes, newlines and CJK
 * text never survive a trip through the Windows command line.
 */
function showPopup(input) {
  const payload = {
    badge: clampText(input.badge, 32),
    title: clampText(input.title, 120),
    body: clampText(input.body, 400),
    button: clampText(input.button, 16) || 'OK',
    tone: input.tone === 'error' || input.tone === 'ask' ? input.tone : 'done',
    timeout: Number.isFinite(input.timeout) ? Math.min(Math.max(input.timeout, 6), 600) : 45,
    offsetY: Number.isFinite(input.offsetY) ? Math.min(Math.max(input.offsetY, 0), 400) : 24,
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
  const child = spawn(
    POWERSHELL,
    ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Payload', encoded],
    // `detached: true` together with `windowsHide: true` makes Windows PowerShell
    // exit before it can create the first window (measured: exit 0 after ~310 ms,
    // no card). A plain child with ignored stdio keeps its window and still leaves
    // nothing to reap.
    { detached: false, stdio: 'ignore', windowsHide: true },
  )
  child.on('error', () => {})
  child.on('exit', () => {
    const at = children.indexOf(child)
    if (at >= 0) children.splice(at, 1)
  })
  child.unref()
  children.push(child)
  // Never let stray cards pile up if the user walks away for an hour.
  while (children.length > MAX_POPUPS) {
    const oldest = children.shift()
    try { oldest?.kill() } catch {}
  }
}

function readJson(req, res, done) {
  const chunks = []
  let size = 0
  let aborted = false
  req.on('data', (chunk) => {
    if (aborted) return
    size += chunk.length
    if (size > MAX_BYTES) {
      aborted = true
      res.writeHead(413, { 'content-type': 'application/json' })
      res.end('{"ok":false,"error":"payload too large"}')
      req.destroy()
      return
    }
    chunks.push(chunk)
  })
  req.on('end', () => {
    if (aborted) return
    let body
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end('{"ok":false,"error":"invalid json"}')
      return
    }
    done(body)
  })
}

function handlePopup(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405, { allow: 'POST' })
    res.end()
    return
  }
  readJson(req, res, (body) => {
    try {
      showPopup(body && typeof body === 'object' ? body : {})
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end('{"ok":true}')
    } catch (error) {
      res.writeHead(500, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: false, error: String(error && error.message ? error.message : error) }))
    }
  })
}

function handleHealth(req, res) {
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify({ ok: true, popups: children.length, script: SCRIPT }))
}

export function apply(ctx) {
  ctx.inject(['webServer'], (scoped) => {
    const server = scoped.webServer
    if (!server || typeof server.register !== 'function') return () => {}
    scoped.effect(
      () => server.register({ kind: 'exact', path: POPUP_ROUTE, handler: handlePopup }),
      'dsh-turn-notify: popup route',
    )
    scoped.effect(
      () => server.register({ kind: 'exact', path: HEALTH_ROUTE, handler: handleHealth }),
      'dsh-turn-notify: health route',
    )
    return () => {
      for (const child of children.splice(0)) {
        try { child.kill() } catch {}
      }
    }
  })
}
