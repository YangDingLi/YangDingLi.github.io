# 杨顶立 · 个人主页

个人门户站点，介绍自己的经历与作品，并把重点项目做成可在线操作的 Demo。

访问地址：<https://yangdingli.github.io>

## 站点结构

```
index.html                          单页门户（内联样式与脚本，无构建依赖）
assets/avatar.jpg                   头像
assets/杨顶立-全栈工程师-简历.pdf      可下载简历
404.html                            子路由回退：招投标 / 低代码设计态 / 预览态的路径兜底
demos/tendering/                    招投标智能体 Demo（产品真实前端构建产物）
  ├── index.html                    真实前端入口（额外引入 demo/demo-api.js）
  ├── assets/                       前端构建产物，与产品仓库一致
  └── demo/
      ├── demo-api.js               演示注入层：预置登录态 + 用快照接管 /api/v1 请求
      ├── fixtures.json             接口快照（真实后端导出，勿手改）
      └── capture_fixtures.py       重新抓取快照的脚本
demos/lowcode/                      轻翼低代码平台 Demo（真实构建产物，双形态）
  ├── design/                       设计态：designer_web 构建产物（/design/home 应用列表，/design/main 编辑器）
  ├── shared/                       两态共用：接口快照 fixtures.js + 注入层 demo-api.js + sw.js
  └── poster/                       应用截图（作品集封面用）
preview/                            运行态预览：previewer_web 构建产物
  ├── index.html                    应用选择页
  └── <appId>/index.html            按设计态 DSL 直接渲染的真实页面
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

## 轻翼低代码平台 Demo

- 设计态：<https://yangdingli.github.io/demos/lowcode/design/home>（点任意应用卡片进入可视化编辑器）
- 运行态预览：<https://yangdingli.github.io/preview/>（选一个应用，看设计产物跑起来的样子）

- **两个入口跑的都是产品真实前端构建产物**：设计态来自 `sunny-mobile-lowcode/designer_web/build/web`，
  预览态来自 `previewer_web/build/web`，只改了 `index.html` 的 `base href`、`base_url` / `beaver_url`
  指向同源快照前缀，并额外引入 `shared/` 下的注入层；不改任何 Dart 源码。
- **数据是真实库快照**：`shared/fixtures.js` 里 21 个接口响应（登录、用户信息、应用列表、设计/执行配置、
  应用 DSL、环境与系统列表等）和 6 张图片，来自本地 real 库的实际返回，`demo-api.js` 同时拦截 XHR 与 fetch，
  `sw.js` 接住 `<img>` 请求。
- **预览态不需要发布版本**：直接用设计态保存的 DSL 渲染，URL 形如 `/preview/<appId>-<pageId>`。
- 两态共用一份 CanvasKit（`demos/lowcode/design/canvaskit`），已删掉调试符号与 skwasm 变体以减小体积。
- 写操作不落库，页面底部有只读提示。

需要重抓快照时（本地 `local-run.sh start` 起到 8081/8082 之后）：

```bash
# 设计态：登录 → 首页 → 点进编辑器，拦截 /api/** 响应；预览态：逐个 /preview/<appId> 访问
# 生成 shared/fixtures.js 后两态通用，键为「方法 路径#紧凑排序后的请求体」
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
- [x] 轻翼低代码平台：设计态（可视化编排）+ 运行态预览（真实 DSL 渲染）
- [ ] 作品详情页
