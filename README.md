# Spark · 代码片段库

双击 `index.html` 即可试用。也可以在项目根目录运行 `python -m http.server 8000 --bind 127.0.0.1`，然后打开 [本地页面](http://127.0.0.1:8000/)。运行无需构建或访问 CDN。

## 使用

- 点击标题或预览查看全文。卡片右下角的铅笔直接编辑，复制按钮复制完整代码。删除入口在详情中。
- 搜索标题、语言、代码和标签。输入 `#标签` 或点击标签进行精确匹配。支持按语言和收藏筛选、按更新时间或标题排序。
- 切换网格与紧凑列表。详情和编辑窗口可以把代码字号调到 12–22 像素，点击数字恢复默认值。浏览器记住字号、主题、界面语言和视图。
- 按 `/` 或 `Ctrl/⌘ + K` 搜索，编辑代码时按 `Tab` 缩进，按 `Ctrl/⌘ + Enter` 保存。按 `Esc` 关闭弹窗，有未保存的编辑时会先询问。

## 存储与备份

通过 HTTP 或 HTTPS 初次访问且未连接 GitHub 时，默认只读预览站点根目录的 `snippets.json`。点击“只读”可切换到可编辑的本地库或连接 GitHub。直接双击打开时使用本地库。

首次使用本地库会显示 9 条可编辑示例。数据保存在当前浏览器的 localStorage 中，清除网站数据会删除本地库。直接打开文件、本地服务器和线上站点使用不同的存储空间。请定期在设置中导出 JSON。导出仅包含当前库的片段。

### 连接 GitHub

1. 在 [GitHub 设置](https://github.com/settings/tokens?type=beta) 中为目标仓库创建 Fine-grained Token，保存片段需要 Contents 读写权限。
2. 打开 Spark 设置，填写 `用户名/仓库名` 和令牌，点击“连接仓库”。默认只在本次页面中使用令牌。勾选记住后会在浏览器中明文保存，仅在可信设备和站点上使用。沿用 `gh-spark-token` 和 `gh-spark-repo`，兼容旧键 `spark_token` 和 `spark_repo`。
3. 连接只读取仓库默认分支中的 `snippets.json`。文件不存在时显示空库，首次保存才创建。连接成功只表示可以读取，写权限以实际提交为准。当前同步支持最大 1 MiB 的 JSON 文件。
4. 新建、编辑、收藏和删除会提交到当前仓库。遇到版本冲突时请复制草稿，再刷新片段库并重新编辑。断开连接会移除保存的凭据并返回本地库。

本地库和 GitHub 库相互独立，切换时不会合并。公开仓库及公开站点中的文件可能被任何人读取，请勿放入密钥和私人片段。

## 部署和测试

可沿用 GitHub Pages 的分支根目录部署。请一起发布 `index.html`、`styles.css`、`app.js`、`storage.js`、`examples.js`、`logo.svg` 和 `vendor/`。站点与数据仓库可分开使用。发布前检查根目录的 `snippets.json` 是否适合公开。

`vendor/` 包含 Vue 3.5.30、highlight.js 11.11.1、Lucide 图标子集及对应许可证。

本机已安装 Node.js 和 Chrome 时，可用以下命令运行浏览器回归测试。测试使用临时本地服务器和模拟 GitHub 接口，不提交真实数据。

```sh
npm install --no-save --package-lock=false playwright
node tests/spark.cjs
```
