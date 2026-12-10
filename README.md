# 杨顶立 · 个人主页

个人门户站点，介绍自己的经历与作品，并逐步把重点项目做成可在线操作的纯前端 Demo。

访问地址：<https://yangdingli.github.io>

## 站点结构

```
index.html                       单页门户（内联样式与脚本，无构建依赖）
assets/avatar.jpg                头像
assets/杨顶立-全栈工程师-简历.pdf    可下载简历
.nojekyll                        关闭 Jekyll 处理，直接发布静态文件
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

- [ ] 招投标智能体：纯前端 Demo（mock 数据）
- [ ] 轻翼低代码平台：纯前端 Demo（mock 数据）
- [ ] 作品详情页
