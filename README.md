# 药品安全研究工作台 v0.2.2

工作台基于标书 v2.4，涵盖项目层级、状态看板、年度路线图，以及任务、数据接入和成果审核演示。预置五个研究部分与 25 个子项目。

## 运行

打开 `docs/index.html`，也可运行 `python preview.py` 后访问 `http://127.0.0.1:8765/`。

Notion 接入可打开课题库和对应条目。通过 CSV 导入，在网页预览按编号匹配的变更后应用。进展存储按浏览器和网址区分，迁移时请从原网址导出 CSV。

## GitHub Pages

静态页面的发布源为 `main` 分支的 `/docs` 目录。该目录含 `.nojekyll`，资源使用相对路径，可从仓库子路径加载。启用 Pages 前核对站点的访问范围。

[配置 GitHub Pages 发布源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 本地读取 Notion

如已单独授权 Notion 只读内部连接，可运行 `python preview.py --notion-source <数据源ID>` 并在终端输入令牌。网页上的「读取 Notion 数据源」会显示变更预览。

[Notion 内部连接授权](https://developers.notion.com/guides/authorization/overview#internal-connection-auth-flow-set-up)
