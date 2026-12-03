"use strict";

window.ProjectPortfolio = (() => {
  const spec = window.PROPOSAL_SPEC;
  const exchange = window.ProjectExchange;
  const localNotionAvailable = location.protocol === "http:" && ["127.0.0.1", "localhost"].includes(location.hostname);
  const parents = new Map(spec.workPackages.map(project => [project.id, project]));
  const labels = new Map(exchange.statuses);
  const storageKey = "drug-safety-portfolio-v1";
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
  const groupsOpen = new Set(["WP01"]);
  const filter = { query: "", status: "", parent: "" };
  const editDialog = document.getElementById("project-editor");
  const notionDialog = document.getElementById("notion-dialog");
  const main = document.getElementById("main");
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const empty = { owner: "", status: "unknown", due: "", progress: "", nextAction: "", evidence: "", updatedOn: "" };
  let storageSnapshot;
  let items = load();
  let view = "hierarchy";
  let year = Number(spec.annualPlan[0].year);
  let editId = null;
  let editSnapshot;
  let importPreview = null;
  let importSequence = 0;
  let notify = () => {};

  function load() {
    let records = [];
    try {
      storageSnapshot = localStorage.getItem(storageKey);
      const stored = JSON.parse(storageSnapshot);
      if (stored?.version === 1 && Array.isArray(stored.items)) records = stored.items;
    } catch {
      storageSnapshot = undefined;
    }
    const saved = new Map(records.filter(row => row && typeof row.id === "string").map(row => [row.id, row]));
    const baseline = window.RESEARCH_PLAN.map(item => {
      const recorded = saved.get(item.id);
      saved.delete(item.id);
      const stable = { ...empty, ...item, origin: "proposal" };
      if (!recorded) return stable;
      const fields = Object.fromEntries(exchange.editableFields.map(key => [key, recorded[key] ?? empty[key]]));
      try {
        return { ...stable, ...exchange.cleanFields({ ...stable, ...fields }), updatedOn: exchange.dateValue(recorded.updatedOn) };
      } catch {
        return stable;
      }
    });
    for (const item of saved.values()) {
      if (!exchange.itemIdPattern.test(item.id) || !parents.has(item.parentId) || !item.id.startsWith(item.parentId + "-")) continue;
      try {
        baseline.push({
          ...exchange.cleanFields(item), id: item.id, parentId: item.parentId, years: [],
          updatedOn: exchange.dateValue(item.updatedOn), origin: item.origin === "notion" ? "notion" : "local"
        });
      } catch {
        // Keep invalid stored entries out of the view.
      }
    }
    return baseline;
  }

  function commit(next, expectedSnapshot) {
    let currentSnapshot;
    try {
      currentSnapshot = localStorage.getItem(storageKey);
    } catch { /* This browser may disable local storage. */ }
    if (expectedSnapshot !== undefined && currentSnapshot !== undefined && currentSnapshot !== expectedSnapshot) {
      items = load();
      update();
      throw new Error("另一标签页已保存更改。请关闭当前窗口后重新操作。");
    }
    items = next;
    try {
      const value = JSON.stringify({ version: 1, items });
      localStorage.setItem(storageKey, value);
      storageSnapshot = value;
      return true;
    } catch {
      return false;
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
          <div class="project-group-footer"><button type="button" class="text-button" data-add-project="${parent.id}">新增子项目</button></div>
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
          <button type="button" class="button" data-open-notion>Notion 接入</button>
          <button type="button" class="button primary" data-add-project="">新增子项目</button>
        </div>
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
        <span>进展记录保存在当前浏览器</span><a href="requirements.html#decisions">查看待确认事项</a>
      </div>`;
  }

  function renderEditor(item, parentId) {
    editId = item?.id || null;
    editSnapshot = storageSnapshot;
    const data = { ...empty, ...item };
    const fromProposal = data.origin === "proposal";
    const group = parentId || item?.parentId || filter.parent || "WP01";
    const notionUrl = editId && spec.notionProject.tracker.pages[editId];
    editDialog.innerHTML = `
      <form id="project-edit-form">
        <h2 id="project-editor-title">${editId ? escape(data.name) : "新增子项目"}</h2>
        ${editId ? `<p class="field-help">${editId} · ${parents.get(group).name}
          ${fromProposal ? " · " + escape(data.reference) : " · " + (data.origin === "notion" ? "导入记录" : "本地新增")}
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
        <p class="error-message" id="project-edit-error" role="alert"></p>
        <div class="button-row"><button type="button" class="button" data-close-editor>取消</button><button class="button primary">保存子项目</button></div>
      </form>`;
    editDialog.showModal();
  }

  function saveEditor(form) {
    const current = items.find(item => item.id === editId);
    const submitted = Object.fromEntries(new FormData(form));
    try {
      const parentId = current?.parentId || submitted.parentId;
      if (!parents.has(parentId)) throw new Error("请选择所属研究部分。");
      const values = exchange.cleanFields({ ...current, ...submitted });
      const nextNumber = Math.max(0, ...items.filter(item => item.parentId === parentId).map(item => Number(item.id.split("-")[1]))) + 1;
      if (!current && nextNumber > 9999) throw new Error("该研究部分的子项目编号已用完。");
      const id = current?.id || parentId + "-" + String(nextNumber).padStart(2, "0");
      const item = { years: [], origin: "local", ...current, ...values, id, parentId, updatedOn: exchange.today() };
      const next = current ? items.map(row => row.id === id ? item : row) : [...items, item];
      const saved = commit(next, editSnapshot);
      groupsOpen.add(parentId);
      editDialog.close();
      update();
      returnFocus(main.querySelector('[data-project-id="' + id + '"]'));
      notify(saved ? "已保存 " + id + " 的进展。" : "当前页已更新。浏览器存储不可用，请导出 CSV 保留记录。");
    } catch (error) {
      document.getElementById("project-edit-error").textContent = error.message;
    }
  }

  function returnFocus(preferred) {
    const fallback = main.querySelector("[data-add-project]");
    const visible = preferred?.getClientRects().length ? preferred : fallback;
    (visible || main).focus();
  }

  function openNotion() {
    importPreview = null;
    importSequence += 1;
    const { name, url, tracker } = spec.notionProject;
    notionDialog.innerHTML = `
      <div class="dialog-content">
        <h2 id="notion-dialog-title">Notion 接入</h2>
        <div class="button-row">
          <a class="button primary" href="${escape(tracker.url)}" target="_blank" rel="noopener noreferrer">打开「${escape(tracker.name)}」</a>
          <a class="text-button" href="${escape(url)}" target="_blank" rel="noopener noreferrer" aria-label="查看${escape(name)}">查看课题总览</a>
        </div>
        <div class="notion-method">
          <h3>备份当前记录</h3>
          <p>导出当前浏览器中的项目进展和匹配编号。可用 CSV 备份或初始化另一个数据库。</p>
          <button type="button" class="button" data-export-notion>下载 Notion CSV</button>
          <a class="text-button" href="https://www.notion.com/help/import-data-into-notion#csv" target="_blank" rel="noopener noreferrer">Notion 导入说明</a>
        </div>
        <div class="notion-method">
          <h3>读取变更</h3>
          <p>选择子项目库导出的 CSV${localNotionAvailable ? "，或读取已授权的数据源" : ""}。先核对按编号匹配的变更，再应用到本地看板。</p>
          <label class="csv-field" for="notion-csv">选择 CSV<input type="file" id="notion-csv" accept=".csv,text/csv"></label>
          <button type="button" class="button" data-read-notion ${localNotionAvailable ? "" : "hidden"}>读取 Notion 数据源</button>
          ${localNotionAvailable ? '<p class="field-help">通过本地预览服务配置只读连接后可直接读取。</p>' : ""}
        </div>
        <div id="notion-feedback" aria-live="polite"></div>
        <div class="button-row"><button type="button" class="button" data-close-notion>关闭</button>
          <button type="button" class="button primary" data-apply-import hidden>将变更应用到本地</button></div>
      </div>`;
    notionDialog.showModal();
  }

  function exportNotion() {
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
    importPreview = { ...preview, snapshot: storageSnapshot };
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
    const request = ++importSequence;
    const button = notionDialog.querySelector("[data-read-notion]");
    const apply = notionDialog.querySelector("[data-apply-import]");
    apply.hidden = true;
    importPreview = null;
    button.disabled = true;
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

  function applyImport() {
    if (!importPreview?.changes.length) return;
    try {
      const map = new Map(items.map(item => [item.id, item]));
      for (const { next } of importPreview.changes) map.set(next.id, next);
      const count = importPreview.changes.length;
      const saved = commit(Array.from(map.values()), importPreview.snapshot);
      importPreview = null;
      notionDialog.close();
      update();
      returnFocus(main.querySelector("[data-open-notion]"));
      notify(saved ? "已将 " + count + " 项变更应用到此工作台。" : "当前页已导入；请导出 CSV 以保留记录。");
    } catch (error) {
      importPreview = null;
      notionDialog.querySelector("[data-apply-import]").hidden = true;
      feedback(error.message);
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
    if (event.target.closest("[data-close-editor], [data-flow-demo]")) editDialog.close();
  });
  notionDialog.addEventListener("change", event => {
    if (event.target.id === "notion-csv" && event.target.files.length) prepareNotionImport(event.target.files[0]);
  });
  notionDialog.addEventListener("click", event => {
    if (event.target.closest("[data-close-notion]")) notionDialog.close();
    if (event.target.closest("[data-export-notion]")) exportNotion();
    if (event.target.closest("[data-read-notion]")) prepareNotionImport();
    if (event.target.closest("[data-apply-import]")) applyImport();
  });
  notionDialog.addEventListener("close", () => { importSequence += 1; });

  return { render, update };
})();
