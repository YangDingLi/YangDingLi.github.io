# 杨顶立 · 个人主页

个人门户站点，介绍自己的经历与作品，并把重点项目做成可在线操作的纯前端 Demo。

访问地址：<https://yangdingli.github.io>

## 站点结构

```
index.html                       单页门户（内联样式与脚本，无构建依赖）
assets/avatar.jpg                头像
assets/杨顶立-全栈工程师-简历.pdf    可下载简历
demos/tendering/                 招投标智能体在线 Demo
  ├── index.html                 三个视图：驾驶舱 / 标讯中心 / 招标文件解析
  ├── data.js                    数据快照（由真实数据库生成，勿手改）
  └── extract_data.py            从 app.db 抽取快照的脚本
.nojekyll                        关闭 Jekyll 处理，直接发布静态文件
```

## 招投标智能体 Demo

- 访问：`/demos/tendering/`
- 数据来自项目真实数据库 `backend/data/app.db` 的只读快照：172 条标讯、79 份 AI 初筛评估、9 个在跟商机、231 个招标文件章节、51 条结构化条款
- 纯静态，无后端、无构建；数据里不含任何凭证或个人隐私字段
- 数据需要更新时重新生成：

```bash
python3 demos/tendering/extract_data.py
# 数据库路径可用环境变量覆盖：TENDER_DB=/path/to/app.db
```

## 本地预览

```bash
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000
```

## 发布

推送到 `main` 分支即自动部署，无需额外配置。

```bash
git add -A && git commit -m "更新内容" && git push
```

## 后续计划

- [x] 招投标智能体：纯前端 Demo（真实数据快照）
- [ ] 轻翼低代码平台：拖拽搭建的交互 Demo
- [ ] 作品详情页
