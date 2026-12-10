# 杨顶立 · 个人主页

个人门户站点，介绍自己的经历与作品，并把重点项目做成可在线操作的 Demo。

访问地址：<https://yangdingli.github.io>

## 站点结构

```
index.html                          单页门户（内联样式与脚本，无构建依赖）
assets/avatar.jpg                   头像
assets/杨顶立-全栈工程师-简历.pdf      可下载简历
404.html                            子路由回退：把作品集 Demo 的原路径带回去再跳转
demos/tendering/                    招投标智能体 Demo（产品真实前端构建产物）
  ├── index.html                    真实前端入口（额外引入 demo/demo-api.js）
  ├── assets/                       前端构建产物，与产品仓库一致
  └── demo/
      ├── demo-api.js               演示注入层：预置登录态 + 用快照接管 /api/v1 请求
      ├── fixtures.json             接口快照（真实后端导出，勿手改）
      └── capture_fixtures.py       重新抓取快照的脚本
.nojekyll                           关闭 Jekyll 处理，直接发布静态文件
```

## 招投标智能体 Demo

- 访问：<https://yangdingli.github.io/demos/tendering/>
- **跑的是产品真实前端**：由 `tendering-bidding-agent-dev-ydl/frontend` 执行
  `VITE_BASE_PATH=/demos/tendering/ npm run build` 得到，页面、路由、交互逻辑与线上产品一致；
  该仓库不包含后端，也不改动前端源码，只是额外加载了一个注入层。
- **数据是真实库的快照**：`fixtures.json` 里 88 个接口响应，来自 backend 连真实
  `backend/data/app.db` 启动后的实际返回，覆盖驾驶舱、标讯中心、招标文件分析（51 条要求 /
  45 条风险 / 231 个章节）、智能体中心（274 条运行记录）等 24 个页面。
- 注入层做的事：预置一份登录态，把 `/api/v1/**` 的 GET 请求按「路径 + 查询串」映射到快照；
  SSE 通道换成空实现。写操作不会落库，页面会提示只读。
- 快照里不含任何凭证、手机号等隐私字段，账号信息只保留姓名、部门、角色。

需要更新快照时（后端与前端 dev server 都在跑）：

```bash
# 1. 后端连库启动（该演示抓取用的是库副本，避免触碰真实库）
./dev-backend.sh start                       # 默认 8000
# 2. 前端 dev server 指向该后端
cd frontend && VITE_API_PROXY=http://localhost:8000 npm run dev
# 3. 抓快照（需要 playwright，见脚本头部注释）
/tmp/pwenv/bin/python demos/tendering/demo/capture_fixtures.py
```

## 本地预览

```bash
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
```

作品集 Demo 是单页应用，本地预览子路由（如 `/demos/tendering/opportunities`）需要带路由回退的
静态服务器，直接刷新会 404；线上由根目录 `404.html` 兜住。

## 发布

推送到 `main` 分支即自动部署，无需额外配置。

```bash
git add -A && git commit -m "更新内容" && git push
```

## 后续计划

- [x] 招投标智能体：真实前端 + 真实接口快照的只读 Demo
- [ ] 轻翼低代码平台：设计态 / 运行态演示
- [ ] 作品详情页
