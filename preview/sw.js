/**
 * 演示用 Service Worker：只接住当前形态接口前缀下的请求。
 * 主要处理 <img> 这类不走 XMLHttpRequest 的请求（应用截图、图标）。
 */
const API_BASE = new URL('api', self.registration.scope).pathname.replace(/\/$/, '')
const FIXTURES_JS = '/demos/lowcode/shared/fixtures.js'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

importScripts(FIXTURES_JS)

function b64ToBytes(b64) {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return
  if (!url.pathname.startsWith(API_BASE + '/')) return

  const path = url.pathname.slice(API_BASE.length)
  const data = self.__LC_FIXTURES__ || { files: {} }
  const file = (data.files || {})[path]

  if (file) {
    event.respondWith(new Response(b64ToBytes(file.base64), {
      status: 200,
      headers: { 'Content-Type': file.contentType || 'application/octet-stream' }
    }))
    return
  }
  event.respondWith(new Response(JSON.stringify({ code: '0', message: '演示环境只读快照', data: null, success: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  }))
})
