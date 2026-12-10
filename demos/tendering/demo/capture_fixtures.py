#!/usr/bin/env python3
"""
从真实后端抓取「招投标智能体」演示站所需的接口快照（fixtures.json）。

它做的事情：
1. 调真实后端 POST /api/v1/auth/login 拿 token（默认 admin / Demo@123456，可用环境变量覆盖）；
2. 用无头浏览器按路由表逐页访问前端（默认 http://localhost:5173），
   把页面发出的所有 GET /api/v1/** 响应原样记录下来；
3. 输出到 demo/fixtures.json，静态站里的 demo-api.js 用它来作答。

前置条件
  - 后端已启动（连真实库或库副本），例如：./dev-backend.sh start
  - 前端 dev server 已启动并指向该后端：
        cd frontend && VITE_API_PROXY=http://localhost:8001 npm run dev
  - 本机装了 playwright：
        python3 -m venv /tmp/pwenv && /tmp/pwenv/bin/pip install playwright

用法
  /tmp/pwenv/bin/python demos/tendering/demo/capture_fixtures.py
  # 可选环境变量：
  #   BACKEND=http://127.0.0.1:8001  FRONTEND=http://localhost:5173
  #   DEMO_USER=admin  DEMO_PASSWORD=Demo@123456
"""
import json
import os
import urllib.request
from urllib.parse import urlparse

BACKEND = os.environ.get('BACKEND', 'http://127.0.0.1:8001')
FRONTEND = os.environ.get('FRONTEND', 'http://localhost:5173')
USER = os.environ.get('DEMO_USER', 'admin')
PASSWORD = os.environ.get('DEMO_PASSWORD', 'Demo@123456')
OUT = os.environ.get('OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures.json'))

# 覆盖到的页面：路由 + 说明。项目/商机 ID 按真实库里的第一条替换。
ROUTES = [
    ('/', '投标决策驾驶舱'),
    ('/opportunities', '标讯中心'),
    ('/opportunities/archived', '标讯中心 · 历史归档'),
    ('/projects', '项目管理'),
    ('/projects/recycle', '项目管理 · 回收站'),
    ('/company-profile', '统一知识库'),
    ('/company-profile/materials', '统一知识库 · 材料库'),
    ('/data-sources', '标讯来源'),
    ('/data-market', '企业数据集市'),
    ('/competitors', '企业关系档案'),
    ('/reviews', '审核中心'),
    ('/reviews/knowledge', '知识审核'),
    ('/agent-center', '智能体中心'),
    ('/agent-center/token-stats', '智能体中心 · Token 统计'),
    ('/account', '个人账号'),
]
# 依赖真实 ID 的页面在 main() 里按库里的数据补进去


def login():
    body = json.dumps({'username': USER, 'password': PASSWORD}).encode()
    req = urllib.request.Request(
        BACKEND + '/api/v1/auth/login', data=body,
        headers={'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode())


def first_ids(token):
    """从真实库里取一个项目 ID、一个商机 ID、一个企业关系 ID，用于详情页路由。"""
    def get(path):
        req = urllib.request.Request(BACKEND + path, headers={'Authorization': 'Bearer ' + token})
        with urllib.request.urlopen(req, timeout=20) as resp:
            return json.loads(resp.read().decode())

    ids = {}
    try:
        ids['project'] = get('/api/v1/projects?page=1&page_size=1')['projects'][0]['id']
    except Exception:
        pass
    try:
        ids['opportunity'] = get('/api/v1/opportunities?page=1&page_size=1')['items'][0]['id']
    except Exception:
        pass
    try:
        ids['relation'] = get('/api/v1/enterprise_relations?page=1&page_size=1')['items'][0]['id']
    except Exception:
        pass
    return ids


def main():
    from playwright.sync_api import sync_playwright

    auth = login()
    token = auth['token']
    routes = list(ROUTES)

    ids = first_ids(token)
    if ids.get('opportunity'):
        routes.append((f"/opportunities/{ids['opportunity']}", '商机详情'))
    if ids.get('project'):
        pid = ids['project']
        routes += [
            (f'/project/{pid}/tender-analysis', '招标文件分析'),
            (f'/project/{pid}/scoring-prediction', '评分预测'),
            (f'/project/{pid}/kanban', '协作看板'),
            (f'/project/{pid}/bid-document', '标书编制'),
            (f'/project/{pid}/pre-submission', '提交前核查'),
            (f'/project/{pid}/review', '项目复盘'),
        ]
    if ids.get('relation'):
        routes += [
            (f"/competitors/{ids['relation']}", '企业关系详情'),
            (f"/data-market/{ids['relation']}", '数据集市详情'),
        ]
    routes.append(('/settings/roles-permissions', '组织管理 · 角色权限'))

    fixtures = {}

    def norm(url):
        p = urlparse(url)
        return p.path + (('?' + p.query) if p.query else '')

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        ctx.add_init_script(
            "localStorage.setItem('tendering_agent_token', %s);"
            "localStorage.setItem('tendering_agent_user', %s);"
            "localStorage.setItem('tendering_agent_permission_codes', %s);"
            % (json.dumps(token),
               json.dumps(json.dumps(auth.get('user'), ensure_ascii=False)),
               json.dumps(json.dumps(auth.get('permission_codes'), ensure_ascii=False)))
        )
        page = ctx.new_page()

        def on_response(r):
            if '/api/v1/' in r.url and r.request.method == 'GET':
                try:
                    fixtures[norm(r.url)] = r.json()
                except Exception:
                    pass

        page.on('response', on_response)
        for path, label in routes:
            try:
                page.goto(FRONTEND + path, wait_until='networkidle', timeout=45000)
                page.wait_for_timeout(2000)
                print(f'  {label:18s} {path}')
            except Exception as exc:
                print(f'  {label:18s} 失败：{type(exc).__name__}')
        browser.close()

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(fixtures, f, ensure_ascii=False, separators=(',', ':'))
    print(f'共 {len(fixtures)} 个接口快照 -> {OUT}')


if __name__ == '__main__':
    main()
