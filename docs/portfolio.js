"use strict";

window.ProjectPortfolio = (() => {
  const spec = window.PROPOSAL_SPEC;
  const exchange = window.ProjectExchange;
  const github = window.GitHubRecords;
  const localNotionAvailable = location.protocol === "http:" && ["127.0.0.1", "localhost"].includes(location.hostname);
  const parents = new Map(spec.workPackages.map(project => [project.id, project]));
  const labels = new Map(exchange.statuses);
  const legacyKey = "drug-safety-portfolio-v1";
  const views = [
    ["hierarchy", "项目层级", "#overview"],
    ["board", "状态看板", "#overview/board"],
    ["roadmap", "年度路线图", "#overview/roadmap"]
  ];
  const stages = [
    { label: "待安排", statuses: ["unknown", "todo"] },
    { label: "进行中", statuses: ["doing"] },
    { label: "待验收", statuses: ["review"] },
    { label: "受阻", statuses: ["blocked"] },
    { label: "已关闭", statuses: ["done", "cancelled"] }
  ];
  const groupsOpen = new Set(["WP01", "WP03"]);
  const filter = { query: "", status: "", parent: "" };
  const editDialog = document.getElementById("project-editor");
  const notionDialog = document.getElementById("notion-dialog");
  const githubDialog = document.getElementById("github-dialog");
  const submissionDialog = document.getElementById("submission-dialog");
  const guestDialog = document.getElementById("guest-submission-dialog");
  const main = document.getElementById("main");
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const empty = { owner: "", status: "unknown", due: "", progress: "", nextAction: "", evidence: "", updatedOn: "" };
  const knownPublic = window.PUBLISHED_PROJECTS || [];
  let publicItems = exchange.projectRecords(knownPublic, window.RESEARCH_PLAN, parents, { publicView: true });
  let items = publicItems;
  let connection = null;
  let legacyRows = null;
  let busy = false;
  let submitting = false;
  let guestReceipt;
  let lastGuestPayload;
  let submissions = [];
  let view = "hierarchy";
  let year = Number(spec.annualPlan[0].year);
  let editId = null;
  let editSnapshot;
  let importPreview = null;
  let importSequence = 0;
  let notify = () => {};

  function readLegacyChanges() {
    try {
      const snapshot = localStorage.getItem(legacyKey);
      if (!snapshot) return null;
      const saved = JSON.parse(snapshot);
      if (saved?.version !== 1) return null;
      const records = exchange.projectRecords(saved.items, window.RESEARCH_PLAN, parents);
      const edited = records.filter(item => item.origin !== "proposal" || item.updatedOn ||
        exchange.editableFields.some(field => item[field] !== empty[field]));
      const rows = exchange.parseCsv(exchange.exportCsv(edited, parents));
      const preview = exchange.prepareImport(rows, items, parents);
      if (preview.changes.length || preview.errors.length) return rows;
      if (localStorage.getItem(legacyKey) === snapshot) localStorage.removeItem(legacyKey);
    } catch {
      // A browser without readable legacy data can still use GitHub.
    }
    return null;
  }

  function useSnapshot(token, snapshot) {
    items = exchange.projectRecords(snapshot.records, window.RESEARCH_PLAN, parents);
    connection = { token, sha: snapshot.sha, reviews: snapshot.reviews };
    legacyRows = readLegacyChanges();
  }

  async function refreshPublished() {
    try {
      const { items: published } = await github.readPublished();
      if (!Array.isArray(published)) return;
      const visible = published.some(item => item.id === "WP03-06") ? published : [...knownPublic, ...published];
      publicItems = exchange.projectRecords(visible, window.RESEARCH_PLAN, parents, { publicView: true });
      if (!connection) {
        items = publicItems;
        update();
      }
    } catch {
      // A temporary service outage leaves the last available public items on screen.
    }
  }

  async function commit(next, expectedSha, reviews = connection?.reviews) {
    if (!connection) throw new Error("请先连接 GitHub。");
    const { token, sha } = connection;
    if (sha !== expectedSha) throw new Error("已收到较新的 GitHub 版本，请重新核对后保存。");
    try {
      const savedSha = await github.save(token, next, sha, reviews);
      useSnapshot(token, { sha: savedSha, records: next, reviews });
    } catch (error) {
      // A timeout may follow a successful PUT. Confirm the file before retrying.
      if (error.status && ![409, 422].includes(error.status)) throw error;
      const latest = await github.read(token).catch(() => null);
      if (!latest || latest.sha === sha) throw error;
      useSnapshot(token, latest);
      update();
      const intended = exchange.projectRecords(next, window.RESEARCH_PLAN, parents);
      if (JSON.stringify(items) !== JSON.stringify(intended) || JSON.stringify(latest.reviews) !== JSON.stringify(reviews)) {
        throw new Error("GitHub 上有新的修改，已读取最新版本。请重新核对后保存。");
      }
    }
  }

  function overdue(item, date) {
    return Boolean(item.due && item.due < date && !["done", "cancelled"].includes(item.status));
  }

  function needsAttention(item, date) {
    return item.status === "blocked" || overdue(item, date);
  }

  function selection(date) {
    const query = filter.query.trim().toLocaleLowerCase("zh-CN");
    return items.filter(item => {
      if (filter.parent && filter.parent !== item.parentId) return false;
      if (filter.status === "attention" && !needsAttention(item, date)) return false;
      if (filter.status && filter.status !== "attention" && filter.status !== item.status) return false;
      const search = [item.id, item.name, parents.get(item.parentId).name, item.owner, item.deliverable].join(" ").toLocaleLowerCase("zh-CN");
      return !query || search.includes(query);
    });
  }

  function badge(item) {
    return `<span class="project-badge ${item.status}">${labels.get(item.status)}</span>`;
  }

  function summary(date) {
    const counts = [
      ["", "子项目", items.length],
      ["doing", "进行中", items.filter(item => item.status === "doing").length],
      ["review", "待验收", items.filter(item => item.status === "review").length],
      ["attention", "需关注", items.filter(item => needsAttention(item, date)).length],
      ["done", "已验收", items.filter(item => item.status === "done").length]
    ];
    return counts.map(([key, label, count]) => `
      <button class="summary-filter ${key === filter.status ? "selected" : ""}"
              type="button" data-status-filter="${key}" aria-pressed="${key === filter.status}">
        <span>${label}</span><strong>${count}</strong>
      </button>`).join("");
  }

  function itemButton(item) {
    return `<button type="button" class="project-title" data-project-id="${item.id}">${escape(item.name)}</button>`;
  }

  function itemRow(item, date) {
    const nextAction = item.nextAction || item.suggestedNext;
    return `
      <li class="subproject-row">
        <div class="subproject-name">${itemButton(item)}<span class="project-id">${item.id}</span>
          ${item.updatedOn ? `<span class="meta-line subproject-update">更新于 ${item.updatedOn}</span>` : ""}</div>
        <div class="subproject-status">${badge(item)}${overdue(item, date) ? '<span class="project-badge blocked">目标已过</span>' : ""}</div>
        <div class="subproject-owner"><span class="compact-label">负责人</span>${escape(item.owner || "待分派")}</div>
        <div class="subproject-date"><span class="compact-label">目标日期</span>${item.due || '<span class="muted">待确定</span>'}</div>
        <div class="subproject-next">
          ${item.progress ? `<p>${escape(item.progress)}</p>` : '<p class="muted">进展待记录</p>'}
          <p class="next-action">${nextAction ? `<span>${item.nextAction ? "下一步" : "建议"}</span> ${escape(nextAction)}` : "下一步待填写"}</p>
        </div>
      </li>`;
  }

  function hierarchy(filtered, date) {
    const activeFilter = Boolean(filter.query.trim() || filter.status || filter.parent);
    return Array.from(parents.values()).map(parent => {
      const group = filtered.filter(item => item.parentId === parent.id);
      if (!group.length) return "";
      const total = items.filter(item => item.parentId === parent.id).length;
      const pending = group.filter(item => item.status === "review").length;
      const attention = group.filter(item => needsAttention(item, date)).length;
      const count = group.length === total ? total + " 个子项目" : group.length + " / " + total + " 匹配";
      return `
        <details class="project-group" data-project-parent="${parent.id}" ${activeFilter || groupsOpen.has(parent.id) ? "open" : ""}>
          <summary>
            <span class="parent-marker" aria-hidden="true"></span>
            <span class="parent-title"><span class="project-id">${parent.id}</span><strong>${parent.name}</strong></span>
            <span class="parent-count">${count}</span>
            ${pending ? `<span class="project-badge review">${pending} 待验收</span>` : ""}
            ${attention ? `<span class="project-badge blocked">${attention} 需关注</span>` : ""}
          </summary>
          <div class="subproject-columns" aria-hidden="true"><span>子项目</span><span>状态</span><span>负责人</span><span>目标日期</span><span>进展与下一步</span></div>
          <ul class="subproject-list" aria-label="${parent.name}的子项目">${group.map(item => itemRow(item, date)).join("")}</ul>
          ${connection ? `<div class="project-group-footer"><button type="button" class="text-button" data-add-project="${parent.id}">新增子项目</button></div>` : ""}
        </details>`;
    }).join("");
  }

  function boardCard(item, date) {
    return `
      <li class="board-item">
        <div class="board-card-meta"><span class="project-id">${item.id}</span>${badge(item)}</div>
        ${itemButton(item)}
        <p>${escape(item.nextAction || item.suggestedNext || "下一步待填写")}</p>
        <div class="board-card-meta"><span>${escape(item.owner || "待分派")}</span>
          ${item.due ? `<span class="${overdue(item, date) ? "date-overdue" : ""}">${item.due}${overdue(item, date) ? " · 目标已过" : ""}</span>` : ""}</div>
      </li>`;
  }

  function board(filtered, date) {
    return `<div class="project-board">${stages.map((stage, index) => {
      const group = filtered.filter(item => stage.statuses.includes(item.status));
      const first = group.slice(0, 4);
      const remaining = group.slice(4);
      return `
        <section class="board-lane" aria-labelledby="board-stage-${index}">
          <div class="board-lane-header"><h2 id="board-stage-${index}">${stage.label}</h2><span class="count-badge">${group.length}</span></div>
          ${group.length ? `<ul class="board-list">${first.map(item => boardCard(item, date)).join("")}</ul>` : '<p class="lane-empty">暂无记录</p>'}
          ${remaining.length ? `<details class="board-more"><summary>查看其余 ${remaining.length} 项</summary><ul class="board-list">${remaining.map(item => boardCard(item, date)).join("")}</ul></details>` : ""}
        </section>`;
    }).join("")}</div>`;
  }

  function planList(group, date, emptyText, showDue = false) {
    if (!group.length) return `<p class="lane-empty">${emptyText}</p>`;
    return `<ul class="roadmap-list">${group.map(item => `
      <li><div>${itemButton(item)}<span class="meta-line">${item.id} · ${parents.get(item.parentId).name}</span></div>
          <div>${badge(item)}${showDue && item.due ? `<span class="meta-line ${overdue(item, date) ? "date-overdue" : ""}">目标 ${item.due}</span>` : ""}</div></li>`).join("")}</ul>`;
  }

  function roadmap(filtered, date) {
    const annual = spec.annualPlan.find(entry => Number(entry.year) === year);
    const planned = filtered.filter(item => item.years.includes(year));
    const dated = filtered.filter(item => item.due?.startsWith(year + "-")).sort((a, b) => a.due.localeCompare(b.due));
    const unscheduled = filtered.filter(item => !item.years.length && !item.due);
    const outside = filtered.filter(item => item.due && !spec.annualPlan.some(entry => item.due.startsWith(entry.year + "-")))
      .sort((a, b) => a.due.localeCompare(b.due));
    return `
      <div class="roadmap-years" aria-label="按年查看标书计划">${spec.annualPlan.map(entry => `
        <button type="button" data-plan-year="${entry.year}" aria-pressed="${Number(entry.year) === year}">
          <span class="year-marker" aria-hidden="true"></span><strong>${entry.year}</strong>
          ${entry.year === annual.year ? '<span class="meta-line">当前查看</span>' : ""}
        </button>`).join("")}</div>
      <section class="panel roadmap-baseline">
        <div class="panel-head"><h2>${year} 年标书计划</h2><a href="requirements.html#scope">表 5.1 · 第 63 页</a></div>
        <div class="panel-body"><p>${annual.text}</p></div>
      </section>
      <div class="grid-two equal roadmap-detail">
        <section class="panel">
          <div class="panel-head"><div><h2>关联的标书子项目 <span class="count-badge">${planned.length}</span></h2><p>根据表 5.1 的年度安排归类</p></div></div>
          ${planList(planned, date, "当前筛选下，本年暂无关联子项目。")}
        </section>
        <section class="panel">
          <div class="panel-head"><div><h2>本地目标日期 <span class="count-badge">${dated.length}</span></h2><p>按已填写的日期排序</p></div></div>
          ${planList(dated, date, "本年暂无已登记的目标日期。", true)}
        </section>
      </div>
      ${unscheduled.length ? `<details class="panel unscheduled"><summary>未归入年度且未填目标日期 · ${unscheduled.length} 项</summary>${planList(unscheduled, date, "")}</details>` : ""}
      ${outside.length ? `<details class="panel unscheduled"><summary>标书年份之外的目标日期 · ${outside.length} 项</summary>${planList(outside, date, "", true)}</details>` : ""}`;
  }

  function update() {
    const target = document.getElementById("project-results");
    if (!target) return;
    const date = exchange.today();
    const filtered = selection(date);
    document.getElementById("github-status").textContent = connection
      ? "项目记录已连接到 GitHub 私有仓库"
      : "当前显示标书计划和已公开的项目记录。";
    main.querySelector("[data-open-github]").textContent = connection ? "管理员已连接" : "管理员入口";
    main.querySelector("[data-migrate-legacy]").hidden = !legacyRows;
    main.querySelector("[data-review-submissions]").hidden = !connection;
    main.querySelector(".portfolio-heading [data-add-project]").hidden = !connection;
    document.getElementById("project-totals").innerHTML = summary(date);
    document.getElementById("project-result-count").textContent = filtered.length + " 个子项目";
    document.getElementById("project-status-filter").value = filter.status;
    if (!filtered.length && view !== "roadmap") {
      target.innerHTML = '<div class="empty-state panel"><h2>没有匹配的子项目</h2><p>调整搜索词或清空筛选条件。</p><button class="button" type="button" data-clear-filter>清空筛选</button></div>';
    } else {
      target.innerHTML = { hierarchy, board, roadmap }[view](filtered, date);
    }
  }

  function render(currentView, statusMessage) {
    view = views.some(([id]) => id === currentView) ? currentView : "hierarchy";
    notify = statusMessage;
    return `
      <div class="page-heading portfolio-heading">
        <div><h1>项目管理</h1><p class="lead">${parents.size} 个研究部分 · 2026–2030 年标书计划</p></div>
        <div class="button-row">
          <button type="button" class="button primary" data-open-guest>提交项目信息</button>
          <button type="button" class="button" data-open-github>连接 GitHub</button>
          <button type="button" class="button" data-review-submissions hidden>审核项目提交</button>
          <button type="button" class="button" data-open-notion>Notion 接入</button>
          <button type="button" class="button" data-add-project="">新增子项目</button>
        </div>
      </div>
      <div class="project-base-note">
        <span id="github-status" role="status"></span>
        <button type="button" class="text-button" data-migrate-legacy hidden>迁移此浏览器的旧记录</button>
      </div>
      <div class="project-summary" id="project-totals" aria-label="按子项目状态筛选"></div>
      <div class="project-viewbar">
        <nav class="view-links" aria-label="项目管理视图">${views.map(([id, title, href]) => `
          <a href="${href}" ${id === view ? 'aria-current="page"' : ""}>${title}</a>`).join("")}</nav>
        <span class="view-caption">按子项目计数</span>
      </div>
      <div class="project-toolbar">
        <label class="filter-field search-field"><span class="visually-hidden">搜索子项目</span>
          <input id="project-search" name="project-search" type="search" placeholder="搜索名称、编号或负责人…" value="${escape(filter.query)}" autocomplete="off">
        </label>
        <label class="filter-field"><span class="visually-hidden">研究部分</span>
          <select id="project-parent-filter" name="project-parent-filter">
            <option value="">全部研究部分</option>
            ${Array.from(parents.values()).map(parent => `<option value="${parent.id}" ${filter.parent === parent.id ? "selected" : ""}>${parent.name}</option>`).join("")}
          </select>
        </label>
        <label class="filter-field"><span class="visually-hidden">子项目状态</span>
          <select id="project-status-filter" name="project-status-filter">
            <option value="">全部状态</option><option value="attention">需关注（受阻或目标已过）</option>
            ${exchange.statuses.map(([key, title]) => `<option value="${key}">${title}</option>`).join("")}
          </select>
        </label>
        <span id="project-result-count" class="result-count" aria-live="polite"></span>
      </div>
      <div id="project-results"></div>
      <div class="project-base-note">
        <a href="requirements.html#decisions">查看待确认事项</a>
      </div>`;
  }

  function openGitHub() {
    githubDialog.innerHTML = `
      <form id="github-connect-form">
        <h2 id="github-dialog-title">${connection ? "GitHub 项目记录" : "管理员连接 GitHub"}</h2>
        <p>项目记录由 GitHub 私有仓库保存。</p>
        <p><a href="${github.recordUrl}" target="_blank" rel="noopener noreferrer">打开 ${github.repository}</a></p>
        ${connection ? "" : `<label for="github-token">GitHub 细粒度令牌
          <input id="github-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required>
        </label>
        <p class="field-help">管理员令牌需选中正式库和待审库，开启 Contents 与 Issues 的读写权限。刷新页面后请重新连接。
          <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">创建令牌</a>
        </p>`}
        <p id="github-error" class="error-message" role="alert"></p>
        <div class="button-row">
          <button type="button" class="button" data-close-github>关闭</button>
          ${connection ? `<button type="button" class="button" data-disconnect-github>断开连接</button>
          <button type="button" class="button primary" data-refresh-github>读取最新记录</button>`
          : '<button type="submit" class="button primary">连接并读取</button>'}
        </div>
      </form>`;
    githubDialog.showModal();
  }

  async function fetchGitHub(token, reconnect) {
    if (busy || !token) return;
    busy = true;
    const action = githubDialog.querySelector("button.primary");
    const errorField = document.getElementById("github-error");
    action.disabled = true;
    errorField.textContent = "";
    try {
      const snapshot = await (reconnect ? github.connect(token) : github.read(token));
      useSnapshot(token, snapshot);
      githubDialog.close();
      update();
      returnFocus(main.querySelector("[data-open-github]"));
      notify("已读取 GitHub 上的 " + items.length + " 个子项目。");
    } catch (error) {
      errorField.textContent = error.message;
    } finally {
      action.disabled = false;
      busy = false;
    }
  }

  function openGuest(item) {
    guestReceipt = crypto.randomUUID();
    lastGuestPayload = null;
    guestDialog.innerHTML = `
      <form id="guest-submission-form">
        <h2 id="guest-submission-title">提交项目信息</h2>
        <p>提交后进入待审核区。通过审核的项目信息将在公开工作台显示。</p>
        <div class="form-grid">
          <label class="full">子项目名称<input name="name" required maxlength="110" value="${escape(item?.name)}"></label>
          <label>所属研究部分<select name="parentId" required>
            <option value="">请选择</option>
            ${Array.from(parents.values()).map(parent => `
              <option value="${parent.id}" ${parent.id === (item?.parentId || filter.parent) ? "selected" : ""}>${escape(parent.name)}</option>`).join("")}
          </select></label>
          <label>已有子项目编号（更新时填写）
            <input name="existingId" placeholder="例如 WP03-06" pattern="WP0[1-5]-[0-9]{2,4}" maxlength="9" value="${escape(item?.id)}">
          </label>
          <label class="full">项目情况<textarea name="progress" required rows="4" maxlength="1200"></textarea></label>
        </div>
        <details class="import-entry">
          <summary>补充项目进度、负责人和目标日期</summary>
          <div class="form-grid">
            <label>状态<select name="status"><option value="">沿用现有状态或待安排</option>
              ${exchange.statuses.map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}
            </select></label>
            <label>负责人<input name="owner" maxlength="60"></label>
            <label>目标日期<input name="due" type="date"></label>
            <label>下一步<input name="nextAction" maxlength="500"></label>
            <label class="full">预期交付物<textarea name="deliverable" rows="2" maxlength="250"></textarea></label>
            <label class="full">验收或阻塞依据（仅管理员查看）
              <textarea name="evidence" rows="2" maxlength="1000"></textarea></label>
          </div>
        </details>
        <input name="website" hidden tabindex="-1" autocomplete="off">
        <p id="guest-submission-error" class="error-message" role="alert" tabindex="-1"></p>
        <div class="button-row">
          <button type="button" class="button" data-close-guest>取消</button>
          <button type="submit" class="button primary">提交审核</button>
        </div>
      </form>`;
    guestDialog.showModal();
  }

  async function sendGuest(form) {
    if (submitting) return;
    const payload = Object.fromEntries(new FormData(form));
    payload.existingId = payload.existingId.trim().toUpperCase();
    const key = JSON.stringify(payload);
    if (lastGuestPayload && lastGuestPayload !== key) guestReceipt = crypto.randomUUID();
    lastGuestPayload = key;
    const button = form.querySelector('button[type="submit"]');
    const errorField = document.getElementById("guest-submission-error");
    submitting = true;
    button.disabled = true;
    button.textContent = "正在提交…";
    errorField.textContent = "";
    try {
      const result = await github.sendSubmission({ ...payload, receipt: guestReceipt });
      if (result.receipt !== guestReceipt) throw new Error("尚未确认送达。请保留表单并重试。");
      guestDialog.innerHTML = `<h2 id="guest-submission-title" tabindex="-1">已提交，等待审核</h2>
        <p>管理员审核通过后，工作台会显示项目内容。</p>
        <p class="field-help">提交编号 ${escape(result.receipt)}</p>
        <div class="button-row"><button type="button" class="button primary" data-close-guest>完成</button></div>`;
      document.getElementById("guest-submission-title").focus();
    } catch (error) {
      errorField.textContent = error.message;
      errorField.focus();
    } finally {
      submitting = false;
      button.disabled = false;
      button.textContent = "提交审核";
    }
  }

  function draftFrom(entry) {
    return entry.receipt ? exchange.submissionDraft(entry, parents) : exchange.submissionFields(entry.body, parents);
  }

  function showSubmissions(message = "") {
    const cards = submissions.map(entry => {
      const key = github.submissionKey(entry);
      const decision = connection.reviews.find(item => github.submissionKey(item) === key);
      let draft;
      let errorMessage = "";
      try { draft = draftFrom(entry); }
      catch (error) { errorMessage = error.message; }
      const fields = draft ? [
        ["研究部分", parents.get(draft.parentId).name], ["已有子项目编号", draft.existingId],
        ["状态", draft.changesStatus ? labels.get(draft.fields.status) : ""],
        ...exchange.columns.filter(([, key]) => ["name", "owner", "due", "progress", "nextAction", "deliverable", "evidence"].includes(key))
          .map(([label, key]) => [label, draft.fields[key]])
      ].filter(([, value]) => value) : [];
      return `<details class="import-entry" ${submissions.length <= 3 ? "open" : ""}>
        <summary><span class="project-id">${entry.receipt ? escape(entry.receipt.slice(0, 8)) : "#" + entry.number}</span> ${escape(entry.title)}
          <small>${escape(entry.receipt ? "网站访客 · " + (entry.submittedAt || "").slice(0, 10) : entry.user?.login)}</small></summary>
        <dl>${fields.map(([label, value]) => `<dt>${label}</dt><dd>${escape(value)}</dd>`).join("")}</dl>
        ${errorMessage ? `<p class="field-help">${escape(errorMessage)}</p>` : ""}
        <div class="button-row">
          <a class="text-button" href="${escape(entry.html_url)}" target="_blank" rel="noopener noreferrer">查看原提交</a>
          ${decision ? `<button type="button" class="button" data-review-key="${escape(key)}">完成结案</button>` : `
            <button type="button" class="button" data-review-key="${escape(key)}" data-review-choice="returned">退回</button>
            <button type="button" class="button primary" data-review-key="${escape(key)}" data-review-choice="approved" ${draft ? "" : "disabled"}>通过并发布</button>`}
        </div>
      </details>`;
    }).join("");
    submissionDialog.innerHTML = `<h2 id="submission-dialog-title">审核项目提交</h2>
      <p id="submission-feedback" role="status">${escape(message)}</p>
      ${cards ? `<div class="import-changes">${cards}</div>` : '<p class="muted">当前列表没有待审核提交。</p>'}
      <div class="button-row">
        <button type="button" class="button" data-close-submissions>关闭</button>
        <button type="button" class="button" data-reload-submissions>读取最新提交</button>
      </div>`;
  }

  async function loadSubmissions() {
    if (busy || !connection) return;
    busy = true;
    try {
      submissions = await github.listSubmissions(connection.token, connection.reviews);
      showSubmissions();
    } catch (error) {
      showSubmissions(error.message);
    } finally {
      busy = false;
    }
  }

  function openSubmissions() {
    if (!connection) { openGitHub(); return; }
    submissions = [];
    showSubmissions("正在读取 GitHub 待审记录…");
    submissionDialog.showModal();
    loadSubmissions();
  }

  async function reviewSubmission(key, choice) {
    if (busy || !connection) return;
    const original = submissions.find(entry => github.submissionKey(entry) === key);
    if (!original) return;
    busy = true;
    const status = document.getElementById("submission-feedback");
    status.textContent = "正在提交审核结果…";
    try {
      const { token, sha, reviews } = connection;
      let decision = reviews.find(review => github.submissionKey(review) === key);
      const latest = await github.readSubmission(token, original);
      if (!original.receipt && latest.state !== "open") {
        submissions = submissions.filter(entry => github.submissionKey(entry) !== key);
        showSubmissions("该提交已在 GitHub 结案。");
        return;
      }
      const changed = original.receipt ? latest.sha !== original.sha
        : latest.body !== original.body || latest.updated_at !== original.updated_at;
      if (!decision && changed) {
        submissions = submissions.map(entry => github.submissionKey(entry) === key ? latest : entry);
        showSubmissions("提交人已更新内容，请查看新版本后审核。");
        return;
      }
      if (!decision) {
        if (!["approved", "returned"].includes(choice)) throw new Error("请选择通过或退回。");
        decision = { ...(original.receipt ? { receipt: original.receipt } : { number: original.number }), status: choice };
        let next = items;
        if (choice === "approved") {
          const draft = draftFrom(latest);
          const existing = items.find(item => item.id === draft.existingId || item.previousIds?.includes(draft.existingId));
          if (draft.existingId && !existing) throw new Error("正式项目库中找不到该子项目编号。");
          const changes = Object.fromEntries(["owner", "due", "progress", "nextAction", "deliverable", "evidence"]
            .filter(key => draft.fields[key]).map(key => [key, draft.fields[key]]));
          if (draft.changesStatus) changes.status = draft.fields.status;
          const record = existing
            ? { ...existing, ...exchange.cleanFields({ ...existing, ...changes }), updatedOn: exchange.today() }
            : { ...draft.fields, id: nextProjectId(draft.parentId), parentId: draft.parentId,
              origin: "added", years: [], updatedOn: exchange.today() };
          decision.projectId = record.id;
          next = existing ? items.map(item => item.id === existing.id ? record : item) : [...items, record];
        }
        await commit(next, sha, [...reviews, decision]);
        update();
        if (choice === "approved") refreshPublished();
      }
      if (!original.receipt) await github.closeSubmission(token, original.number, decision.status === "approved");
      submissions = submissions.filter(entry => github.submissionKey(entry) !== key);
      const message = decision.status === "approved"
        ? "已通过，正式项目编号为 " + decision.projectId + "。" : "已退回该提交。";
      showSubmissions(message);
      notify(message);
    } catch (error) {
      const saved = connection.reviews.some(review => github.submissionKey(review) === key);
      showSubmissions(saved ? "审核结果已保存，可以重试结案。" + error.message : error.message);
    } finally {
      busy = false;
    }
  }

  function renderEditor(item, parentId) {
    if (!connection) {
      const details = [["负责人", item.owner], ["目标日期", item.due], ["项目情况", item.progress],
        ["下一步", item.nextAction || item.suggestedNext], ["预期交付物", item.deliverable]]
        .filter(([, value]) => value);
      editDialog.innerHTML = `<h2 id="project-editor-title">${escape(item.name)}</h2>
        <p class="field-help">${item.id} · ${escape(parents.get(item.parentId).name)} ${badge(item)}</p>
        ${details.length ? `<div class="import-entry"><dl>
          ${details.map(([label, value]) => `<dt>${label}</dt><dd>${escape(value)}</dd>`).join("")}
        </dl></div>` : ""}
        <div class="button-row">
          <button type="button" class="button" data-close-editor>关闭</button>
          <button type="button" class="button primary" data-submit-update="${item.id}">提交项目更新</button>
        </div>`;
      editDialog.showModal();
      return;
    }
    editId = item?.id || null;
    editSnapshot = connection.sha;
    const data = { ...empty, ...item };
    const fromProposal = data.origin === "proposal";
    const group = parentId || item?.parentId || filter.parent || "WP01";
    const notionUrl = editId && [editId, ...(data.previousIds ?? [])]
      .map(id => spec.notionProject.tracker.pages[id]).find(Boolean);
    editDialog.innerHTML = `
      <form id="project-edit-form">
        <h2 id="project-editor-title">${editId ? escape(data.name) : "新增子项目"}</h2>
        ${editId ? `<p class="field-help">${editId} · ${parents.get(group).name}
          ${fromProposal ? " · " + escape(data.reference) : " · " + (data.origin === "notion" ? "导入记录" : "工作台新增")}
          ${data.updatedOn ? " · 更新于 " + data.updatedOn : ""}
          ${notionUrl ? ` · <a href="${escape(notionUrl)}" target="_blank" rel="noopener noreferrer">在 Notion 查看</a>` : ""}</p>` : ""}
        ${fromProposal ? `
          <div class="editor-source"><h3>预期交付物</h3><p>${escape(data.deliverable)}</p>
          ${data.suggestedNext ? `<p class="muted">建议：${escape(data.suggestedNext)}</p>` : ""}
          ${editId === "WP02-07" ? '<a href="#task" data-flow-demo>查看材料审核演示</a>' : ""}</div>` : `
          <div class="form-grid">
            ${editId ? "" : `<label>研究部分<select name="parentId">${Array.from(parents.values()).map(parent =>
              `<option value="${parent.id}" ${parent.id === group ? "selected" : ""}>${parent.name}</option>`
            ).join("")}</select></label>`}
            <label>子项目名称<input name="name" required maxlength="110" value="${escape(data.name)}" autocomplete="off"></label>
            <label class="full">预期交付物<textarea name="deliverable" rows="2" maxlength="250">${escape(data.deliverable)}</textarea></label>
          </div>`}
        <div class="form-grid">
          <label>状态<select name="status">${exchange.statuses.map(([key, label]) =>
            `<option value="${key}" ${key === data.status ? "selected" : ""}>${label}</option>`
          ).join("")}</select></label>
          <label>负责人<input name="owner" maxlength="60" value="${escape(data.owner)}" autocomplete="off"></label>
          <label>目标日期<input name="due" type="date" value="${data.due}"></label>
          <label>下一步<input name="nextAction" maxlength="500" value="${escape(data.nextAction)}" autocomplete="off"></label>
          <label class="full">实质进展<textarea name="progress" rows="2" maxlength="1200">${escape(data.progress)}</textarea></label>
          <label class="full">验收或阻塞依据 <span class="muted">（验收时必填）</span>
            <textarea name="evidence" rows="2" maxlength="1000" placeholder="填写材料编号或说明…">${escape(data.evidence)}</textarea></label>
        </div>
        ${connection && editId ? `<fieldset class="project-move">
          <legend>管理员操作 · 调整所属研究部分</legend>
          <p class="field-help">编号按目标部分自动更新，旧编号、审核记录和 Notion 条目可继续追溯。</p>
          <label for="move-project-parent">目标研究部分<select id="move-project-parent">
            ${Array.from(parents.values()).map(parent =>
              `<option value="${parent.id}" ${parent.id === data.parentId ? "selected" : ""}>${parent.id} · ${escape(parent.name)}</option>`
            ).join("")}
          </select></label>
          <p id="project-move-message" class="field-help" role="status" aria-live="polite"></p>
          <div class="button-row"><button type="button" class="button" data-move-project>调整所属研究部分</button></div>
        </fieldset>` : ""}
        <p class="error-message" id="project-edit-error" role="alert"></p>
        <div class="button-row"><button type="button" class="button" data-close-editor>取消</button><button type="submit" class="button primary">保存到 GitHub</button></div>
      </form>`;
    editDialog.showModal();
  }

  function nextProjectId(parentId) {
    const usedIds = items.flatMap(item => [item.id, ...(item.previousIds ?? [])])
      .filter(id => typeof id === "string" && id.startsWith(parentId + "-"));
    const number = Math.max(0, ...usedIds.map(id => Number(id.slice(parentId.length + 1)))
      .filter(Number.isSafeInteger)) + 1;
    if (number > 9999) throw new Error("该研究部分的子项目编号已用完。");
    return parentId + "-" + String(number).padStart(2, "0");
  }
  async function saveEditor(form) {
    if (busy) return;
    const current = items.find(item => item.id === editId);
    const submitted = Object.fromEntries(new FormData(form));
    const button = form.querySelector('button[type="submit"]');
    const field = document.getElementById("project-edit-error");
    busy = true;
    button.disabled = true;
    button.textContent = "正在保存…";
    field.textContent = "";
    try {
      const parentId = current?.parentId || submitted.parentId;
      if (!parents.has(parentId)) throw new Error("请选择所属研究部分。");
      const values = exchange.cleanFields({ ...current, ...submitted });
      const id = current?.id || nextProjectId(parentId);
      const item = { years: [], origin: "added", ...current, ...values, id, parentId, updatedOn: exchange.today() };
      const next = current ? items.map(row => row.id === id ? item : row) : [...items, item];
      await commit(next, editSnapshot);
      groupsOpen.add(parentId);
      editDialog.close();
      update();
      returnFocus(main.querySelector('[data-project-id="' + id + '"]'));
      notify("已将 " + id + " 保存到 GitHub。");
    } catch (error) {
      field.textContent = error.message;
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = "保存到 GitHub";
    }
  }

  async function moveProject(button) {
    if (busy || !connection || !editId) return;
    const current = items.find(item => item.id === editId);
    const targetId = document.getElementById("move-project-parent")?.value;
    const message = document.getElementById("project-move-message");
    if (!current || !parents.has(targetId)) {
      message.textContent = "请选择有效的目标研究部分。";
      return;
    }
    if (targetId === current.parentId && current.id.startsWith(targetId + "-")) {
      message.textContent = "该项目已经属于这个研究部分。";
      return;
    }
    const fromName = parents.get(current.parentId).name;
    const toName = parents.get(targetId).name;
    const oldId = current.id;
    const newId = nextProjectId(targetId);
    if (!window.confirm(`确认将“${current.name}”从“${fromName}”移至“${toName}”，并将编号从 ${oldId} 改为 ${newId}？旧编号将保留为历史关联。`)) return;
    busy = true;
    button.disabled = true;
    button.textContent = "正在保存…";
    message.textContent = "正在更新 GitHub 项目记录…";
    try {
      const previousIds = [...new Set([...(current.previousIds ?? []), oldId])];
      const moved = { ...current, id: newId, parentId: targetId, previousIds, updatedOn: exchange.today() };
      const next = items.map(item => item.id === current.id ? moved : item);
      const oldIds = new Set([oldId, ...(current.previousIds ?? [])]);
      const reviews = connection.reviews.map(review => oldIds.has(review.projectId)
        ? { ...review, projectId: newId } : review);
      await commit(next, editSnapshot, reviews);
      groupsOpen.add(targetId);
      editDialog.close();
      update();
      returnFocus(main.querySelector('[data-project-id="' + newId + '"]'));
      notify(`已将 ${oldId} 更新为 ${newId} 并移至“${toName}”；旧编号及审核关联已保留。`);
    } catch (error) {
      message.textContent = error.message;
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = "调整所属研究部分";
    }
  }
  function returnFocus(preferred) {
    const fallback = main.querySelector("[data-add-project]");
    const visible = preferred?.getClientRects().length ? preferred : fallback;
    (visible || main).focus();
  }

  function openNotion(rows = null) {
    importPreview = null;
    importSequence += 1;
    const { name, url, tracker } = spec.notionProject;
    const disabled = connection ? "" : "disabled";
    notionDialog.innerHTML = `
      <div class="dialog-content">
        <h2 id="notion-dialog-title">${rows ? "迁移旧项目记录" : "Notion 接入"}</h2>
        ${rows ? '<p>按子项目编号核对旧记录和 GitHub 上的变更。确认后保存到 GitHub。</p>' : `<div class="button-row">
          <a class="button primary" href="${escape(tracker.url)}" target="_blank" rel="noopener noreferrer">打开「${escape(tracker.name)}」</a>
          <a class="text-button" href="${escape(url)}" target="_blank" rel="noopener noreferrer" aria-label="查看${escape(name)}">查看课题总览</a>
        </div>
        <div class="notion-method">
          <h3>导出项目记录</h3>
          <p>导出从 GitHub 读取的项目进展和匹配编号。</p>
          <button type="button" class="button" data-export-notion ${disabled}>下载 CSV</button>
          <a class="text-button" href="https://www.notion.com/help/import-data-into-notion#csv" target="_blank" rel="noopener noreferrer">Notion 导入说明</a>
        </div>
        <div class="notion-method">
          <h3>读取变更</h3>
          <p>${connection ? "选择已经导出的 CSV" + (localNotionAvailable ? "，或读取已授权的 Notion 数据源" : "") + "。核对变更后保存到 GitHub。" : "连接 GitHub 后可导入项目记录。"}</p>
          <label class="csv-field" for="notion-csv">选择 CSV<input type="file" id="notion-csv" accept=".csv,text/csv" ${disabled}></label>
          <button type="button" class="button" data-read-notion ${localNotionAvailable ? "" : "hidden"} ${disabled}>读取 Notion 数据源</button>
          ${localNotionAvailable ? '<p class="field-help">通过本地预览服务配置只读连接后可直接读取。</p>' : ""}
        </div>`}
        <div id="notion-feedback" aria-live="polite"></div>
        <p id="notion-save-error" class="error-message" role="alert"></p>
        <div class="button-row"><button type="button" class="button" data-close-notion>关闭</button>
          <button type="button" class="button primary" data-apply-import hidden>将变更保存到 GitHub</button></div>
      </div>`;
    notionDialog.showModal();
    if (rows) showImport(rows);
  }

  function exportNotion() {
    if (!connection) return;
    const url = URL.createObjectURL(new Blob([exchange.exportCsv(items, parents)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.download = "药品安全研究_Notion子项目.csv";
    link.href = url;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("已导出当前工作台的全部子项目。");
  }

  function feedback(message) {
    document.getElementById("notion-feedback").textContent = message;
  }

  function showImport(rows) {
    const preview = exchange.prepareImport(rows, items, parents);
    importPreview = { ...preview, snapshot: connection.sha, rows };
    const additions = preview.changes.filter(change => !change.previous).length;
    const updates = preview.changes.length - additions;
    const header = `<p class="import-summary">新增 ${additions} · 更新 ${updates} · 相同 ${preview.unchanged} · 跳过 ${preview.errors.length}</p>`;
    const changed = preview.changes.map(change => {
      const fields = exchange.columns.filter(([, key]) => change.fields.includes(key));
      const summary = change.previous ? fields.map(([label]) => label).join("、") : "新增子项目";
      const details = fields.map(([label, key]) => {
        const value = change.next[key];
        const current = key === "status" ? labels.get(value) : value;
        const prior = key === "status" ? labels.get(change.previous?.status) : change.previous?.[key];
        return `<dt>${label}</dt><dd>${change.previous && prior ? `<span class="muted">原记录：${escape(prior)}</span><br>` : ""}
          ${escape(current || "（空）")}</dd>`;
      }).join("");
      return `<li><details class="import-entry"><summary><span class="project-id">${change.next.id}</span> ${escape(change.next.name)}
        <small>${summary}</small></summary><dl>${details}</dl></details></li>`;
    }).join("");
    const skipped = preview.errors.slice(0, 6).map(error => `<li>第 ${error.row} 条 · ${escape(error.id)} ${escape(error.message)}</li>`).join("");
    document.getElementById("notion-feedback").innerHTML = header +
      (changed ? `<details class="import-changes" ${preview.changes.length <= 10 ? "open" : ""}>
        <summary>查看 ${preview.changes.length} 项变更</summary><ul class="import-list">${changed}</ul></details>` : "") +
      (skipped ? `<ul class="import-list import-errors">${skipped}</ul>` : "") +
      (preview.errors.length > 6 ? `<p class="field-help">另有 ${preview.errors.length - 6} 条跳过。</p>` : "");
    notionDialog.querySelector("[data-apply-import]").hidden = !preview.changes.length;
  }

  async function prepareNotionImport(file) {
    if (!connection || busy) return;
    const request = ++importSequence;
    const button = notionDialog.querySelector("[data-read-notion]");
    const apply = notionDialog.querySelector("[data-apply-import]");
    apply.hidden = true;
    importPreview = null;
    button.disabled = true;
    document.getElementById("notion-save-error").textContent = "";
    feedback(file ? "正在检查 CSV…" : "正在读取 Notion 数据源…");
    try {
      let rows;
      if (file) {
        if (file.size > 3_000_000) throw new Error("CSV 超过 3 MB，请按研究部分分批导入。");
        rows = exchange.parseCsv(await file.text());
      } else {
        if (!localNotionAvailable) throw new Error("请通过本地预览服务配置 Notion 后重试，或选择 CSV 文件。");
        const response = await fetch("./api/notion/items", {
          headers: { "X-Research-Workspace": "1" }, cache: "no-store"
        });
        if (!response.headers.get("Content-Type")?.includes("application/json")) {
          throw new Error("当前没有本地 Notion 连接，请使用 CSV 或通过预览服务配置数据源。");
        }
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Notion 读取失败，请重试。");
        rows = result.rows;
      }
      if (notionDialog.open && request === importSequence) showImport(rows);
    } catch (error) {
      if (notionDialog.open && request === importSequence) feedback(error.message);
    } finally {
      if (request === importSequence) button.disabled = false;
    }
  }

  async function applyImport() {
    if (busy || !connection || !importPreview?.changes.length) return;
    busy = true;
    const button = notionDialog.querySelector("[data-apply-import]");
    const field = document.getElementById("notion-save-error");
    button.disabled = true;
    button.textContent = "正在保存…";
    field.textContent = "";
    try {
      const map = new Map(items.map(item => [item.id, item]));
      for (const { next } of importPreview.changes) map.set(next.id, next);
      const count = importPreview.changes.length;
      await commit(Array.from(map.values()), importPreview.snapshot);
      importPreview = null;
      notionDialog.close();
      update();
      returnFocus(main.querySelector("[data-open-notion]"));
      notify("已将 " + count + " 项变更保存到 GitHub。");
    } catch (error) {
      if (connection.sha !== importPreview.snapshot) showImport(importPreview.rows);
      field.textContent = error.message;
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = "将变更保存到 GitHub";
    }
  }

  main.addEventListener("input", event => {
    if (event.target.id !== "project-search") return;
    filter.query = event.target.value;
    update();
  });
  main.addEventListener("change", event => {
    if (event.target.id === "project-status-filter") filter.status = event.target.value;
    else if (event.target.id === "project-parent-filter") filter.parent = event.target.value;
    else return;
    update();
  });
  main.addEventListener("toggle", event => {
    const parentId = event.target.dataset?.projectParent;
    if (!parentId || !event.target.isConnected) return;
    if (event.target.open) groupsOpen.add(parentId);
    else groupsOpen.delete(parentId);
  }, true);
  main.addEventListener("click", event => {
    const action = event.target.closest("button");
    if (!action) return;
    if (action.hasAttribute("data-open-github")) openGitHub();
    if (action.hasAttribute("data-open-guest")) openGuest();
    if (action.hasAttribute("data-review-submissions")) openSubmissions();
    if (action.hasAttribute("data-migrate-legacy") && legacyRows) openNotion(legacyRows);
    if (action.hasAttribute("data-add-project")) renderEditor(null, action.dataset.addProject);
    if (action.hasAttribute("data-project-id")) {
      const item = items.find(row => row.id === action.dataset.projectId);
      if (item) renderEditor(item);
    }
    if (action.hasAttribute("data-open-notion")) openNotion();
    if (action.hasAttribute("data-plan-year")) {
      year = Number(action.dataset.planYear);
      update();
      main.querySelector('[data-plan-year="' + year + '"]').focus({ preventScroll: true });
    }
    if (action.hasAttribute("data-status-filter")) {
      filter.status = action.dataset.statusFilter;
      update();
      main.querySelector('[data-status-filter="' + filter.status + '"]').focus({ preventScroll: true });
    }
    if (action.hasAttribute("data-clear-filter")) {
      filter.query = "";
      filter.status = "";
      filter.parent = "";
      document.getElementById("project-search").value = "";
      document.getElementById("project-parent-filter").value = "";
      update();
      document.getElementById("project-search").focus();
    }
  });
  editDialog.addEventListener("submit", event => {
    event.preventDefault();
    saveEditor(event.target);
  });
  editDialog.addEventListener("click", event => {
    const move = event.target.closest("[data-move-project]");
    if (move) {
      moveProject(move);
      return;
    }
    const guestUpdate = event.target.closest("[data-submit-update]");
    if (guestUpdate) {
      const item = items.find(row => row.id === guestUpdate.dataset.submitUpdate);
      if (item) {
        editDialog.close();
        openGuest(item);
      }
      return;
    }
    if (!event.target.closest("[data-close-editor], [data-flow-demo]")) return;
    if (busy) event.preventDefault();
    else editDialog.close();
  });
  notionDialog.addEventListener("change", event => {
    if (event.target.id === "notion-csv" && event.target.files.length) prepareNotionImport(event.target.files[0]);
  });
  notionDialog.addEventListener("click", event => {
    if (busy) return;
    if (event.target.closest("[data-close-notion]")) notionDialog.close();
    if (event.target.closest("[data-export-notion]")) exportNotion();
    if (event.target.closest("[data-read-notion]")) prepareNotionImport();
    if (event.target.closest("[data-apply-import]")) applyImport();
  });
  notionDialog.addEventListener("close", () => { importSequence += 1; });

  githubDialog.addEventListener("submit", event => {
    event.preventDefault();
    const input = document.getElementById("github-token");
    const token = input?.value.trim();
    if (input) input.value = "";
    if (token) fetchGitHub(token, true);
  });
  githubDialog.addEventListener("click", event => {
    if (busy) return;
    if (event.target.closest("[data-close-github]")) githubDialog.close();
    if (event.target.closest("[data-refresh-github]") && connection) fetchGitHub(connection.token, false);
    if (event.target.closest("[data-disconnect-github]")) {
      connection = null;
      items = publicItems;
      legacyRows = null;
      githubDialog.close();
      update();
      returnFocus(main.querySelector("[data-open-github]"));
      notify("已断开 GitHub 连接。");
    }
  });
  submissionDialog.addEventListener("click", event => {
    if (busy) return;
    if (event.target.closest("[data-close-submissions]")) submissionDialog.close();
    if (event.target.closest("[data-reload-submissions]")) loadSubmissions();
    const review = event.target.closest("[data-review-key]");
    if (review && !review.disabled) reviewSubmission(review.dataset.reviewKey, review.dataset.reviewChoice);
  });
  guestDialog.addEventListener("submit", event => {
    event.preventDefault();
    sendGuest(event.target);
  });
  guestDialog.addEventListener("click", event => {
    if (!submitting && event.target.closest("[data-close-guest]")) guestDialog.close();
  });
  guestDialog.addEventListener("cancel", event => {
    if (submitting) event.preventDefault();
  });
  for (const dialog of [editDialog, notionDialog, githubDialog, submissionDialog]) {
    dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  }

  refreshPublished();
  return { render, update };
})();
