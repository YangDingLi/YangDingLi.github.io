/**
 * 演示模式注入层（Flutter Web 版，不改工程源码）
 *
 * 在作品集的静态部署里额外加载，作用：
 *  1. 用真实后端导出的接口快照接管「当前形态的 api 前缀」下的请求（JSON 走 XHR/fetch 拦截，图片走 Service Worker）；
 *  2. 预置演示标识，说明这是只读快照。
 *
 * 快照来自 shared/fixtures.js（`self.__LC_FIXTURES__`），由抓取脚本生成。
 * 设计态、预览态共用同一份快照，接口路径一致。
 */
(function () {
  // 当前形态的接口前缀：由页面 <base href> 推导，如 /demos/lowcode/design/api
  var API_BASE = new URL('api', document.baseURI).pathname.replace(/\/$/, '')
  var DATA = self.__LC_FIXTURES__ || { api: {}, files: {} }

  var NativeXHR = window.XMLHttpRequest
  var nativeFetch = window.fetch.bind(window)

  function stripBase(path) {
    return path.indexOf(API_BASE) === 0 ? path.slice(API_BASE.length) : path
  }

  function isApi(path) {
    return path.indexOf(API_BASE + '/') === 0
  }

  function sortDeep(v) {
    if (Array.isArray(v)) return v.map(sortDeep)
    if (v && typeof v === 'object') {
      var out = {}
      Object.keys(v).sort().forEach(function (k) { out[k] = sortDeep(v[k]) })
      return out
    }
    return v
  }

  // 数字型字符串与数字等价（设计态发字符串、预览态发数字，语义相同）
  function normalize(v) {
    if (Array.isArray(v)) return v.map(normalize)
    if (v && typeof v === 'object') {
      var out = {}
      Object.keys(v).sort().forEach(function (k) { out[k] = normalize(v[k]) })
      return out
    }
    if (typeof v === 'string' && /^\d{6,}$/.test(v)) return Number(v)
    return v
  }

  function bodyKey(raw) {
    if (raw === null || raw === undefined || raw === '') return ''
    // 预览态用字节数组发请求体，先解码成字符串
    if (raw instanceof ArrayBuffer) raw = new TextDecoder().decode(new Uint8Array(raw))
    else if (ArrayBuffer.isView(raw)) raw = new TextDecoder().decode(raw)
    else if (typeof raw !== 'string') raw = String(raw)
    try { return JSON.stringify(normalize(sortDeep(JSON.parse(raw)))) } catch (e) { return raw }
  }

  // 快照键只规范化一次，后续直接查
  var KEY_INDEX = null
  function keyIndex() {
    if (KEY_INDEX) return KEY_INDEX
    KEY_INDEX = {}
    Object.keys(DATA.api || {}).forEach(function (k) {
      var head = k, body = ''
      var i = k.indexOf('#')
      if (i >= 0) { head = k.slice(0, i); body = k.slice(i + 1) }
      var norm = head + (body ? '#' + bodyKey(body) : '')
      if (!KEY_INDEX[norm]) KEY_INDEX[norm] = DATA.api[k].body
    })
    return KEY_INDEX
  }

  function pick(method, path, rawBody) {
    var api = DATA.api || {}
    var base = method + ' ' + path
    var bk = bodyKey(rawBody)
    var idx = keyIndex()
    if (bk && idx[base + '#' + bk]) return { json: idx[base + '#' + bk] }
    if (api[base]) return { json: api[base].body }
    var keys = Object.keys(idx)
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] === base || keys[i].indexOf(base + '#') === 0) return { json: idx[keys[i]] }
    }
    var f = (DATA.files || {})[path]
    if (f) return { file: f }
    return null
  }

  function b64ToArrayBuffer(b64) {
    var bin = atob(b64)
    var buf = new ArrayBuffer(bin.length)
    var view = new Uint8Array(buf)
    for (var i = 0; i < bin.length; i++) view[i] = bin.charCodeAt(i)
    return buf
  }

  var EMPTY = { code: '0', message: '演示环境只读快照', data: null, success: true }

  // ---------- XHR ----------
  function MockXHR() {
    this.readyState = 0
    this.status = 0
    this.statusText = ''
    this.response = null
    this.responseText = ''
    this.responseType = ''
    this.responseURL = ''
    this.timeout = 0
    this.withCredentials = false
    this.upload = { addEventListener: function () {}, removeEventListener: function () {} }
    this._headers = {}
    this._resHeaders = {}
    this._listeners = {}
  }

  MockXHR.prototype.open = function (method, url) {
    this._method = (method || 'GET').toUpperCase()
    this._url = url
    this.responseURL = url
    this.readyState = 1
    this._fire('readystatechange')
  }
  MockXHR.prototype.setRequestHeader = function (k, v) { this._headers[k] = v }
  MockXHR.prototype.getResponseHeader = function (k) {
    var key = String(k).toLowerCase()
    for (var h in this._resHeaders) if (h.toLowerCase() === key) return this._resHeaders[h]
    return null
  }
  MockXHR.prototype.getAllResponseHeaders = function () {
    var self = this
    return Object.keys(self._resHeaders).map(function (h) { return h + ': ' + self._resHeaders[h] }).join('\r\n')
  }
  MockXHR.prototype.addEventListener = function (t, fn) {
    (this._listeners[t] = this._listeners[t] || []).push(fn)
  }
  MockXHR.prototype.removeEventListener = function (t, fn) {
    var arr = this._listeners[t]
    if (!arr) return
    var i = arr.indexOf(fn)
    if (i >= 0) arr.splice(i, 1)
  }
  MockXHR.prototype.dispatchEvent = function () { return true }
  MockXHR.prototype._fire = function (type) {
    var evt = { type: type, target: this, currentTarget: this }
    var h = this['on' + type]
    if (typeof h === 'function') { try { h.call(this, evt) } catch (e) {} }
    var list = this._listeners[type]
    if (list) list.slice().forEach(function (fn) { try { fn.call(this, evt) } catch (e) {} }, this)
  }
  MockXHR.prototype.abort = function () {
    if (this._proxy) return this._proxy.abort()
    this.readyState = 0
    this._fire('abort')
    this._fire('loadend')
  }
  MockXHR.prototype.send = function (rawBody) {
    var self = this
    var pathname
    try { pathname = new URL(this._url, location.href).pathname } catch (e) { pathname = this._url }
    var path = stripBase(pathname)

    if (!isApi(pathname)) {
      var raw = new NativeXHR()
      ;['onreadystatechange', 'onload', 'onerror', 'onloadend', 'onprogress', 'onabort', 'onloadstart', 'ontimeout'].forEach(function (k) {
        if (typeof self[k] === 'function') raw[k] = function (e) { self[k].call(self, e) }
      })
      Object.keys(self._listeners).forEach(function (t) {
        self._listeners[t].forEach(function (fn) { raw.addEventListener(t, fn) })
      })
      raw.open(self._method, self._url)
      if (self.responseType) raw.responseType = self.responseType
      raw.timeout = self.timeout
      raw.withCredentials = self.withCredentials
      raw.send(rawBody || null)
      self._proxy = raw
      return
    }

    var hit = pick(self._method, path, rawBody)
    var ct, buf
    if (hit && hit.file) {
      ct = hit.file.contentType || 'application/octet-stream'
      buf = b64ToArrayBuffer(hit.file.base64)
    } else {
      var json = hit ? hit.json : EMPTY
      ct = 'application/json; charset=utf-8'
      buf = new TextEncoder().encode(JSON.stringify(json)).buffer
    }
    self._resHeaders['content-type'] = ct
    setTimeout(function () {
      self.status = 200
      self.statusText = 'OK'
      self.readyState = 2
      self._fire('readystatechange')
      self.readyState = 3
      self._fire('readystatechange')
      self._fire('progress')
      if (self.responseType === 'arraybuffer') {
        self.response = buf
      } else if (self.responseType === 'blob') {
        self.response = new Blob([buf], { type: ct })
      } else if (ct.indexOf('json') >= 0) {
        var text = new TextDecoder().decode(new Uint8Array(buf))
        self.responseText = text
        self.response = self.responseType === 'json' ? JSON.parse(text) : text
      } else {
        self.response = buf
      }
      self.readyState = 4
      self._fire('readystatechange')
      self._fire('load')
      self._fire('loadend')
    }, 1)
  }

  window.XMLHttpRequest = MockXHR

  // ---------- fetch ----------
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || ''
    var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase()
    var pathname
    try { pathname = new URL(url, location.href).pathname } catch (e) { return nativeFetch(input, init) }
    if (!isApi(pathname)) return nativeFetch(input, init)

    var hit = pick(method, stripBase(pathname), init && init.body)
    var body, ct
    if (hit && hit.file) {
      ct = hit.file.contentType
      body = b64ToArrayBuffer(hit.file.base64)
    } else {
      ct = 'application/json; charset=utf-8'
      body = JSON.stringify(hit ? hit.json : EMPTY)
    }
    return Promise.resolve(new Response(body, { status: 200, headers: { 'Content-Type': ct } }))
  }

  // ---------- Service Worker：接住 <img> 请求 ----------
  if (navigator.serviceWorker && navigator.serviceWorker.register) {
    var nativeRegister = navigator.serviceWorker.register.bind(navigator.serviceWorker)
    navigator.serviceWorker.register = function (url, opts) {
      if (String(url).indexOf('flutter_service_worker') >= 0) {
        return Promise.reject(new Error('demo: flutter sw disabled'))
      }
      return nativeRegister(url, opts)
    }
    nativeRegister(new URL('sw.js', document.baseURI).pathname).catch(function () {})
  }

  // ---------- 演示标识 ----------
  function badge() {
    if (document.getElementById('lc-demo-badge')) return
    var el = document.createElement('div')
    el.id = 'lc-demo-badge'
    el.textContent = window.__LC_BADGE__ || '演示版 · 真实产品前端 + 真实接口快照（只读）'
    el.style.cssText = ['position:fixed', 'left:50%', 'bottom:10px', 'transform:translateX(-50%)',
      'z-index:99999', 'padding:5px 12px', 'border-radius:999px', 'background:rgba(38,50,56,.86)',
      'color:#fff', 'font-size:12px', 'line-height:18px',
      'font-family:system-ui,-apple-system,"PingFang SC",sans-serif', 'pointer-events:none',
      'white-space:nowrap', 'box-shadow:0 6px 18px rgba(0,0,0,.18)'].join(';')
    document.body.appendChild(el)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge)
  else badge()
})()
