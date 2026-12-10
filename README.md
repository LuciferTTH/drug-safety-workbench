# 药品安全研究工作台 v0.4.1

工作台基于标书 v2.4，涵盖项目层级、状态看板、年度路线图，以及任务、数据接入和成果审核演示。预置五个研究部分与 25 个子项目。

## 运行

打开 `docs/index.html`，也可运行 `python preview.py` 后访问 `http://127.0.0.1:8765/`。

## 保存项目记录

工作台把项目记录保存到私有仓库 `LuciferTTH/drug-safety-workbench-data` 的 `main` 分支和 `project-records.json` 文件。

1. 管理员 `LuciferTTH` 创建细粒度 GitHub 令牌。仓库访问范围选择 `drug-safety-workbench-data` 和 `drug-safety-workbench-submissions`，把 Contents 和 Issues 设为 Read and write。
2. 在工作台选择「管理员入口」并输入令牌。令牌只用于当前页面会话，刷新后重新连接即可读回项目记录。
3. 新增、编辑和 CSV 导入都会写入 GitHub。浏览器旧记录可在「迁移此浏览器的旧记录」中核对后提交。

[工作台](https://lucifertth.github.io/drug-safety-workbench/) · [私有数据仓库](https://github.com/LuciferTTH/drug-safety-workbench-data) · [GitHub 令牌说明](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)

## 管理员调整所属研究部分

管理员连接 GitHub 后，在子项目详情选择「调整所属研究部分」并确认。操作保留原子项目编号，以及已有提交、审核记录和 Notion 关联。

## 项目提交和审核

访客在工作台选择「提交项目信息」即可填写。更新已有项目时填写子项目编号，也可从项目详情打开更新表单。提交成功后会收到编号。

管理员通过「审核项目提交」核对内容。通过后写入正式项目库并显示在公开工作台。退回时在 GitHub 保留审核结果。验收或阻塞依据仅供管理员查看。

[私有待审仓库](https://github.com/LuciferTTH/drug-safety-workbench-submissions)

## 提交接口

访客表单向 Worker 的 `/api/submissions` 提交，由后端写入 GitHub 私有待审仓库。公开页面通过 `/api/projects` 读取获准公开的项目字段。部署时在后端配置加密变量 `WORKBENCH_GITHUB_TOKEN`，范围为两个私有仓库的 Contents 读写权限。

## GitHub Pages

静态页面的发布源为 `main` 分支的 `/docs` 目录。该目录含 `.nojekyll`，资源使用相对路径，可从仓库子路径加载。启用 Pages 前核对站点的访问范围。

[配置 GitHub Pages 发布源](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 本地读取 Notion

如已单独授权 Notion 只读内部连接，可运行 `python preview.py --notion-source <数据源ID>` 并在终端输入令牌。网页上的「读取 Notion 数据源」会显示变更预览。确认导入后保存到 GitHub。

[Notion 内部连接授权](https://developers.notion.com/guides/authorization/overview#internal-connection-auth-flow-set-up)
