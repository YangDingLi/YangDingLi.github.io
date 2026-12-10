/**
 * 演示模式注入层（非工程源码改动）
 *
 * 这个文件只在 GitHub Pages 的静态部署里被额外加载，作用有两个：
 * 1. 预置一份登录态，让页面直接进入工作台而不是登录页；
 * 2. 接管所有 /api/v1/** 的 fetch 请求，用真实后端导出的接口快照作答。
 *
 * 快照由 backend 连真实 app.db 启动后，用无头浏览器逐页访问导出（见 README）。
 * 只支持读：写操作类按钮在演示环境不会真正落库。
 */
(function () {
  var FIXTURE_URL = '/demos/tendering/demo/fixtures.json'
  var TOKEN_KEY = 'tendering_agent_token'
  var rawFetch = window.fetch.bind(window)

  // ---------- 0. 深链还原 ----------
  // 直接访问或刷新子路由时 GitHub Pages 会落到站点根 404.html，它把原路径暂存到
  // sessionStorage 再跳回 /demos/tendering/；这里把它还原成用户本来要去的页面。
  try {
    var pendingRoute = sessionStorage.getItem('demo_pending_route')
    if (pendingRoute && pendingRoute.indexOf('/demos/tendering') === 0) {
      sessionStorage.removeItem('demo_pending_route')
      history.replaceState(null, '', pendingRoute)
    }
  } catch (e) {
    /* 忽略会话存储不可用 */
  }

  // ---------- 1. 预置登录态 ----------
  var DEMO_USER = {
    "id": "user-admin-001",
    "username": "admin",
    "name": "系统管理员",
    "role": "",
    "title": "超级管理员",
    "department": "智能投标运营中心",
    "avatar_color": "",
    "description": ""
  }
  var DEMO_PERMISSIONS = ["agent.automation.manage", "agent.automation.view", "agent.plan.manage", "agent.profile.manage", "agent.profile.publish", "agent.task.manage", "agent.task.parameter.manage", "agent.task.publish", "agent.task.retry", "agent.task.takeover", "ai.eval.run", "ai.model.manage", "ai.model.view", "ai.quality.triage", "ai.route.manage", "ai.route.view", "automation.event.subscribe", "automation.run.replay", "data_source.audit", "data_source.authorize", "data_source.manage", "data_source.pull", "data_source.register", "data_source.view", "governance.person.permission.grant", "governance.person.role.assign", "governance.role.manage", "governance.role.permission.publish", "governance.team.create", "governance.team.implstaff.bind", "governance.team.leader.assign", "governance.team.member.account.create", "governance.team.member.manage", "governance.team.member.role.assign", "knowledge.view", "notice.collection.policy.manage", "notice.dedup.policy.manage", "notice.discovery.policy.manage", "notice.policy.view", "notice.view", "opportunity.assignment.policy.manage", "project.archive", "project.material.manage", "project.overview.confirm", "project.overview.manage", "project.purge", "project.response.delete", "project.restore", "project.review_policy.manage", "project.task.review", "project.view"]

  try {
    if (!localStorage.getItem(TOKEN_KEY)) {
      localStorage.setItem(TOKEN_KEY, 'demo-mode-snapshot')
      localStorage.setItem('tendering_agent_user', JSON.stringify(DEMO_USER))
      localStorage.setItem('tendering_agent_permission_codes', JSON.stringify(DEMO_PERMISSIONS))
    }
  } catch (e) {
    /* 隐私模式下 localStorage 不可写时忽略 */
  }

  // ---------- 2. 载入快照 ----------
  var fixturePromise = rawFetch(FIXTURE_URL)
    .then(function (r) { return r.json() })
    .catch(function () { return {} })

  var cache = null

  function normalize(pathname, search) {
    return pathname + (search || '')
  }

  function stripQuery(key) {
    var i = key.indexOf('?')
    return i === -1 ? key : key.slice(0, i)
  }

  function pick(fixtures, pathname, search) {
    var exact = normalize(pathname, search)
    if (fixtures[exact]) return fixtures[exact]
    var noQuery = stripQuery(exact)
    if (fixtures[noQuery]) return fixtures[noQuery]
    // 忽略分页参数：第 2 页以后没有快照时，退回同路径的首屏数据
    var keys = Object.keys(fixtures)
    for (var i = 0; i < keys.length; i++) {
      if (stripQuery(keys[i]) === noQuery) return fixtures[keys[i]]
    }
    // 带路径参数的接口（如 /projects/:id/xxx）：按前缀兜底
    for (var j = 0; j < keys.length; j++) {
      if (stripQuery(keys[j]).indexOf(noQuery + '/') === 0) return fixtures[keys[j]]
    }
    return null
  }

  function jsonResponse(body) {
    return new Response(JSON.stringify(body), {
      status: 200,
      statusText: 'OK',
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    })
  }

  function emptyShape(pathname) {
    // 没有快照的接口：给一个不至于让页面崩掉的中性响应
    if (/(events|stream)$/.test(pathname)) return []
    return { items: [], total: 0, page: 1, page_size: 20 }
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input && input.url
    if (!url) return rawFetch(input, init)

    var parsed
    try {
      parsed = new URL(url, window.location.origin)
    } catch (e) {
      return rawFetch(input, init)
    }

    var apiIndex = parsed.pathname.indexOf('/api/v1/')
    if (apiIndex === -1) return rawFetch(input, init)

    var pathname = parsed.pathname.slice(apiIndex)
    var search = parsed.search || ''
    var method = (init && init.method) || (input && input.method) || 'GET'

    return fixturePromise.then(function (fixtures) {
      cache = fixtures
      var hit = pick(fixtures, pathname, search)
      if (hit !== null) return jsonResponse(hit)
      if (method !== 'GET') {
        return jsonResponse({
          data: null,
          message: '演示环境为只读接口快照，写操作不会落库',
          demo_readonly: true
        })
      }
      return jsonResponse(emptyShape(pathname))
    })
  }

  // ---------- 2.5 SSE 静默化 ----------
  // 真实环境靠 EventSource 推进 AI 任务进度，静态站没有后端流；
  // 这里换成一个不连网、不抛错的空实现，避免页面顶部刷出一串连接失败提示。
  function DemoEventSource(url) {
    this.url = String(url || '')
    this.readyState = 0
    this.onopen = null
    this.onmessage = null
    this.onerror = null
    var self = this
    setTimeout(function () {
      self.readyState = 1
      if (typeof self.onopen === 'function') self.onopen({ type: 'open' })
    }, 0)
  }
  DemoEventSource.CONNECTING = 0
  DemoEventSource.OPEN = 1
  DemoEventSource.CLOSED = 2
  DemoEventSource.prototype.addEventListener = function () {}
  DemoEventSource.prototype.removeEventListener = function () {}
  DemoEventSource.prototype.dispatchEvent = function () { return true }
  DemoEventSource.prototype.close = function () { this.readyState = 2 }
  try {
    window.EventSource = DemoEventSource
  } catch (e) {
    /* 个别环境不允许覆盖时保持原生实现 */
  }

  // ---------- 3. 演示标识 ----------
  function mountBadge() {
    if (document.getElementById('demo-mode-badge')) return
    var el = document.createElement('div')
    el.id = 'demo-mode-badge'
    var narrow = window.innerWidth < 900
    el.textContent = narrow
      ? '演示版 · 桌面端产品，建议用电脑浏览'
      : '演示版 · 真实产品前端 + 真实接口快照（只读）'
    el.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:14px', 'transform:translateX(-50%)',
      'z-index:99999', 'padding:6px 14px', 'border-radius:999px',
      'background:rgba(38,50,56,.88)', 'color:#fff', 'font-size:12px',
      'line-height:18px', 'font-family:system-ui,-apple-system,"PingFang SC",sans-serif',
      'letter-spacing:.2px', 'box-shadow:0 6px 18px rgba(0,0,0,.18)',
      'pointer-events:none', 'white-space:nowrap'
    ].join(';')
    document.body.appendChild(el)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountBadge)
  } else {
    mountBadge()
  }
})()
