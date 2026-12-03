"use strict";
(function () {
  var spec = window.PROPOSAL_SPEC;
  var storageKey = "drug-safety-prototype-v01";
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var clone = function (v) { return JSON.parse(JSON.stringify(v)); };
  var main = document.getElementById("main");
  var noticeTimer;
  var role = "submitter";
  var route = "overview";
  var state;
  function emptyDraft() {
    return { org: "示例医院A（虚构）", dataset: "", source: "traditional", periodStart: "", periodEnd: "", dictionary: "", mapping: "", quality: "", use: "", domains: [], materials: false, checkMap: false, checkQuality: false, checkScope: false };
  }
  function initialState() {
    return { schema: 1, task: { title: "登记示例医院的数据目录与CDM映射材料", owner: "示例提交人", due: "", execution: "未启动" }, draft: emptyDraft(), editing: true, submissions: [], activeVersion: null, events: [{ text: "初始化虚构的数据接入任务", actor: "系统演示", time: new Date().toISOString() }] };
  }
  try {
    var saved = JSON.parse(sessionStorage.getItem(storageKey));
    state = saved && saved.schema === 1 && Array.isArray(saved.submissions) && saved.task && saved.draft ? saved : initialState();
  } catch (_) { state = initialState(); }
  function persist() { try { sessionStorage.setItem(storageKey, JSON.stringify(state)); } catch (_) { notify("当前浏览器无法保存会话；本次页面内仍可演示。"); } }
  function log(text) { state.events.push({ text: text, actor: role === "reviewer" ? "示例审核人" : role === "submitter" ? "示例提交人" : "系统演示", time: new Date().toISOString() }); }
  function notify(text) {
    var el = document.getElementById("status-message"); el.textContent = text;
    clearTimeout(noticeTimer); noticeTimer = setTimeout(function () { el.textContent = ""; }, 6000);
  }
  function stamp(value) {
    return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
  }
  function dateLabel(value) {
    if (!value) return "待确定";
    var parts = value.split("-").map(Number);
    return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])));
  }
  function latest() { return state.submissions[state.submissions.length - 1] || null; }
  function reviewState() {
    if (state.editing && state.submissions.length) return "新草稿未提交";
    return latest() ? latest().status : "未提交";
  }
  function tag(text, tone) { return '<span class="tag ' + (tone || "") + '">' + esc(text) + '</span>'; }
  function reviewTag(text) { return tag(text, text === "已验收" ? "green" : text === "需修改" ? "red" : text === "待审核" ? "amber" : ""); }
  function pageHeading(kicker, title, description, actions) {
    return '<div class="page-heading"><div><div class="eyebrow">' + kicker + '</div><h1>' + title + '</h1><p class="lead">' + description + '</p></div><div class="button-row">' + (actions || "") + '</div></div>';
  }
  function statuses() {
    return '<div class="status-strip"><div><small>示例任务执行</small>' + tag(state.task.execution, state.task.execution === "执行完成" ? "green" : "blue") + '</div><div><small>当前材料审核</small>' + reviewTag(reviewState()) + '</div><div><small>区块链存证</small>' + tag("未启用") + '</div></div>';
  }
  function readOnlyMessage() {
    return role === "observer" ? '<div class="notice read-only">当前为只读演示身份，可查看页面与示例历史。角色切换仅为界面演示，正式系统需后台身份与权限校验。</div>' : "";
  }
  function eventsHtml(limit) {
    return '<ol class="timeline">' + state.events.slice().reverse().slice(0, limit || 20).map(function (e) {
      return '<li><strong>' + esc(e.text) + '</strong><small>' + esc(e.actor) + ' · ' + stamp(e.time) + ' · 演示记录</small></li>';
    }).join("") + '</ol>';
  }
  function criteria() {
    var d = state.draft;
    return [
      { label: "数据范围、来源与时间范围已记录", ok: Boolean(d.dataset && d.periodStart && d.periodEnd && d.domains.length) },
      { label: "CDM字典及映射版本已记录", ok: Boolean(d.dictionary && d.mapping && d.checkMap) },
      { label: "质量报告与问题处理已说明", ok: Boolean(d.quality && d.checkQuality && d.materials) },
      { label: "使用范围与材料依据已记录", ok: Boolean(d.use && d.checkScope) }
    ];
  }
  function renderTask() {
    var disabled = role !== "submitter" ? " disabled" : "";
    return pageHeading("Demo-001 / WP02", "数据接入任务", "用一个虚构的医院数据目录交付，演示分派、提交、退回与验收。当前操作不改变任何实际研究记录。", '<button class="button" data-action="export">导出演示进展</button><button class="button" data-action="configure"' + disabled + '>分派示例任务</button>' + (state.task.execution === "未启动" ? '<button class="button primary" data-action="start"' + disabled + '>启动示例任务</button>' : '<a class="button primary" href="#intake">继续登记材料</a>')) +
      readOnlyMessage() + statuses() +
      '<div class="grid-two"><div><section class="panel"><div class="panel-head"><h2>' + esc(state.task.title) + '</h2>' + tag("虚构任务", "blue") + '</div><div class="panel-body"><div class="definition-grid"><dl><dt>所属研究部分</dt><dd>WP02 数据平台与共享机制</dd></dl><dl><dt>演示负责人</dt><dd>' + esc(state.task.owner) + '</dd></dl><dl><dt>规划目标日期</dt><dd>' + dateLabel(state.task.due) + '</dd></dl><dl><dt>交付物</dt><dd>数据目录、CDM映射、质量与用途材料</dd></dl><dl><dt>依赖条件</dt><dd>机构与数据范围、用途、字典和质控规则需明确</dd></dl><dl><dt>标书来源</dt><dd>第19、29—35页</dd></dl></div><div class="notice spacer">原型只登记模拟材料条目；不上传真实数据，不计算正式哨点评分。真实执行前需核实人员、授权和接入条件。</div></div></section><section class="panel"><div class="panel-head"><h2>验收条件</h2><span class="meta-line">工程化流程建议</span></div><div class="panel-body"><ul class="criteria">' + criteria().map(function (c) { return '<li><span class="checkmark ' + (c.ok ? '' : 'pending') + '" aria-hidden="true">' + (c.ok ? '✓' : '·') + '</span><span>' + c.label + '<small class="meta-line">' + (c.ok ? '示例材料已登记；仍需审核' : '待补充示例材料') + '</small></span></li>'; }).join("") + '</ul></div></section></div><section class="panel"><div class="panel-head"><h2>操作历史</h2><span class="meta-line">当前浏览器会话</span></div><div class="panel-body">' + eventsHtml(12) + '</div></section></div>';
  }
  function formField(id, label, value, type, disabled) {
    return '<label for="' + id + '">' + label + '<input id="' + id + '" name="' + id + '" type="' + (type || 'text') + '" value="' + esc(value) + '" maxlength="180" autocomplete="off"' + disabled + '></label>';
  }
  function renderIntake() {
    var d = state.draft;
    var editable = role === "submitter" && state.editing && state.task.execution !== "未启动";
    var disabled = editable ? "" : " disabled";
    var s = latest();
    var current = !state.editing && s ? (s.status === "待审核" ? 2 : 3) : 1;
    var topAction = editable ? '<button class="button" data-action="example">填入示例材料</button>' : (role === "submitter" && s && s.status !== "待审核" && !state.editing ? '<button class="button primary" data-action="revise">修订并创建新草稿</button>' : "");
    var gate = state.task.execution === "未启动" ? '<div class="notice amber">请先在任务详情页启动示例任务，再登记材料。<a href="#task">前往任务详情</a></div>' : !state.editing ? '<div class="notice">' + (s && s.status === "待审核" ? '当前提交版本已冻结，等待示例审核人处理。' : '此处显示最近提交材料。修订时创建新草稿，原有审核和有效版本继续保留。') + '</div>' : '';
    return pageHeading("Data intake / 示例材料目录", "登记接入材料", "对应标书的数据结构调查、通用数据模型和共享机制。只录入虚构目录与材料说明，不接收真实文件。", topAction) +
      readOnlyMessage() + gate +
      '<ol class="flow-track" aria-label="数据接入演示步骤">' + ["启动任务", "登记材料", "提交审核", "验收与版本"].map(function (v, i) { return '<li class="' + (i === current ? 'current' : i < current ? 'done' : '') + '">' + (i + 1) + ' ' + v + '</li>'; }).join("") + '</ol>' +
      '<div class="grid-two"><section class="panel"><div class="panel-head"><div><h2>' + (state.editing ? '接入材料草稿' : '最近提交材料') + '</h2><p>' + (state.submissions.length ? '下一次提交将生成新版本；有效版本不随草稿改变' : '首次提交将冻结为v1') + '</p></div>' + tag("虚构机构与数据", "blue") + '</div><div class="panel-body"><form id="intake-form" novalidate><div class="form-grid">' +
      formField("org", "机构名称（示例）", d.org, "text", disabled) +
      formField("dataset", "数据目录名称", d.dataset, "text", disabled) +
      '<label for="source">来源类型<select id="source" name="source"' + disabled + '><option value="traditional"' + (d.source === "traditional" ? " selected" : "") + '>传统医疗参照数据库</option><option value="shared"' + (d.source === "shared" ? " selected" : "") + '>新信息共享平台</option></select></label>' +
      formField("dictionary", "CDM字典版本", d.dictionary, "text", disabled) +
      formField("periodStart", "数据范围开始日期（示例）", d.periodStart, "date", disabled) +
      formField("periodEnd", "数据范围结束日期（示例）", d.periodEnd, "date", disabled) +
      formField("mapping", "源数据到CDM的映射版本", d.mapping, "text", disabled) +
      formField("use", "用途与授权依据说明（示例）", d.use, "text", disabled) +
      '<label class="full" for="quality">质量检查与未解决问题<textarea id="quality" name="quality" maxlength="1200"' + disabled + '>' + esc(d.quality) + '</textarea></label></div><fieldset><legend>医院CDM数据类别 · 标书第31页</legend><div class="check-grid">' +
      spec.hospitalDomains.map(function (v, i) { return '<label class="check-label" for="domain-' + i + '"><input id="domain-' + i + '" name="domains" value="' + esc(v) + '" type="checkbox"' + (d.domains.indexOf(v) >= 0 ? " checked" : "") + disabled + '><span>' + v + '</span></label>'; }).join("") +
      '</div></fieldset><fieldset><legend>提交前核对 · 仅为示例确认</legend>' +
      [["checkMap", "已核对字段映射与字典版本"], ["checkQuality", "已说明质量问题与处理情况"], ["checkScope", "已登记用途、范围及材料依据"]].map(function (c) { return '<label class="check-label" for="' + c[0] + '"><input id="' + c[0] + '" name="' + c[0] + '" type="checkbox"' + (d[c[0]] ? " checked" : "") + disabled + '><span>' + c[1] + '</span></label>'; }).join("") +
      '</fieldset><div id="form-error" class="error-message" role="alert"></div><div class="form-actions"><button type="button" class="button" data-action="save"' + disabled + '>保存示例草稿</button><button type="submit" class="button primary"' + disabled + '>提交本版本审核</button></div></form></div></section>' +
      '<div><section class="panel"><div class="panel-head"><h2>材料目录</h2>' + tag("未上传真实文件") + '</div><div class="panel-body">' +
      (d.materials ? materialRows() : '<p class="muted">尚未添加示例材料条目。</p>') +
      '<button class="button spacer" data-action="materials"' + disabled + '>' + (d.materials ? '示例材料条目已加入' : '加入示例材料条目') + '</button><p class="field-help">仅创建虚构的材料名称，不会选择、读取或上传电脑中的文件。</p></div></section>' +
      '<section class="panel"><div class="panel-head"><h2>与标书保持一致</h2></div><div class="panel-body"><ul class="summary-list"><li><strong>六类医院数据</strong><p>包含随访信息，不能仅登记常见的前五类。</p><span class="meta-line">第31页</span></li><li><strong>保留传统参照</strong><p>传统医疗数据库与新共享平台分别登记，支撑后续比较研究。</p><span class="meta-line">第19—20页</span></li><li><strong>不自动判定哨点资格</strong><p>本原型不对43变量评分，正式计分规则需核对。</p><span class="meta-line">第30—31页 · 待确认D04</span></li></ul></div></section></div></div>';
  }
  function materialRows() {
    return [["数据结构调查说明", "覆盖情况、时间范围与未获得的数据"], ["CDM映射说明", "源字段、目标变量、编码与版本"], ["质量检查说明", "缺失、重复、时序及未解决问题"], ["用途与共享说明", "研究用途、机构确认与使用范围"]].map(function (m) {
      return '<div class="material-row"><div>' + m[0] + '<small>' + m[1] + '</small></div>' + tag("示例条目") + '</div>';
    }).join("");
  }
  function renderReview() {
    var requestedVersion = /^#review\/v(\d+)$/.exec(location.hash);
    var s = requestedVersion ? state.submissions.find(function (v) { return v.version === Number(requestedVersion[1]); }) || latest() : latest();
    var head = pageHeading("Review & evidence / 示例版本", "成果审核", "审核针对冻结的提交版本。退回后重新提交，既往版本和审核意见继续保留。", '<a class="button" href="#intake">查看接入材料</a>');
    if (!s) return head + '<section class="panel"><div class="empty-state"><div class="eyebrow">No submission</div><h2>尚无示例提交</h2><p>以提交人身份启动任务、登记材料并提交，即可体验版本审核。</p><a href="#task" class="button primary">开始示例流程</a></div></section>';
    var canReview = role === "reviewer" && s === latest() && s.status === "待审核";
    var d = s.snapshot;
    var pendingNote = role !== "reviewer" && s.status === "待审核" ? '<div class="notice amber">当前身份不能审核。请在顶部切换为“审核人（示例）”，体验退回或验收。</div>' : "";
    var versionRows = state.submissions.slice().reverse().map(function (v) {
      return '<div class="version-card"><div class="version-header"><strong>v' + v.version + '</strong>' + reviewTag(v.status) + '</div><p>' + stamp(v.submittedAt) + ' · ' + esc(v.snapshot.dictionary) + ' · ' + esc(v.snapshot.mapping) + '</p>' + (v.review ? '<p>审核意见：' + esc(v.review.comment) + '</p>' : '<p>等待示例审核人处理</p>') + (state.activeVersion === v.version ? '<div class="badge-line">' + tag("当前有效示例版本", "green") + '</div>' : '') + '<a class="subtle-link" href="#review/v' + v.version + '">查看v' + v.version + '材料</a></div>';
    }).join("");
    return head + readOnlyMessage() + (s !== latest() ? '<div class="notice amber">正在查看历史示例版本v' + s.version + '，其材料和审核意见保持不变。<a href="#review">查看最新提交版本</a></div>' : '') + pendingNote + statuses() +
      '<div class="grid-two"><section class="panel"><div class="panel-head"><div><h2>提交版本 v' + s.version + '</h2><p>' + esc(d.org) + ' · ' + stamp(s.submittedAt) + ' · 示例提交</p></div>' + reviewTag(s.status) + '</div><div class="panel-body"><div class="definition-grid"><dl><dt>数据目录</dt><dd>' + esc(d.dataset) + '</dd></dl><dl><dt>来源类型</dt><dd>' + (d.source === "traditional" ? '传统医疗参照数据库' : '新信息共享平台') + '</dd></dl><dl><dt>CDM字典</dt><dd>' + esc(d.dictionary) + '</dd></dl><dl><dt>映射版本</dt><dd>' + esc(d.mapping) + '</dd></dl><dl><dt>数据时间范围（示例）</dt><dd>' + dateLabel(d.periodStart) + ' 至 ' + dateLabel(d.periodEnd) + '</dd></dl><dl><dt>数据类别</dt><dd>' + d.domains.map(esc).join('、') + '</dd></dl><dl><dt>用途与材料依据</dt><dd>' + esc(d.use) + '</dd></dl><dl><dt>质量检查说明</dt><dd>' + esc(d.quality) + '</dd></dl></div><div class="spacer">' + materialRows() + '</div>' +
      (s.review ? '<div class="review-note"><strong>v' + s.version + ' 审核意见</strong><p class="no-margin">' + esc(s.review.comment) + '</p><small class="meta-line">示例审核人 · ' + stamp(s.review.time) + '</small></div>' : '') +
      (canReview ? '<form id="review-form" class="spacer"><label for="review-comment">审核意见<textarea id="review-comment" name="review-comment" maxlength="1200" placeholder="退回时请明确需要补充的材料…"></textarea></label><div id="review-error" class="error-message" role="alert"></div><div class="button-row"><button type="button" class="button" data-action="reject">退回修改</button><button type="button" class="button primary" data-action="accept">验收本版本</button></div></form>' : '') +
      (role === "submitter" && s.status !== "待审核" && !state.editing ? '<div class="button-row spacer"><button class="button primary" data-action="revise">修订并创建新草稿</button></div>' : '') +
      '<div class="notice spacer">这是示例材料的流程验收，不构成科学结论、伦理批准、机构授权或真实数据接入。存证功能未启用。</div></div></section><div><section class="panel"><div class="panel-head"><h2>版本与有效性</h2></div><div class="panel-body">' + versionRows + (state.editing ? '<div class="version-card"><strong>新草稿</strong><p>正在修订，尚未提交；不替代已验收版本。</p></div>' : '') + '</div></section><section class="panel"><div class="panel-head"><h2>审核与提交历史</h2></div><div class="panel-body">' + eventsHtml(12) + '</div></section></div></div>';
  }
  function syncDraftFromForm() {
    var form = document.getElementById("intake-form");
    if (!form || !state.editing || role !== "submitter") return;
    ["org", "dataset", "source", "periodStart", "periodEnd", "dictionary", "mapping", "quality", "use"].forEach(function (id) { state.draft[id] = form.elements[id].value.trim(); });
    ["checkMap", "checkQuality", "checkScope"].forEach(function (id) { state.draft[id] = form.elements[id].checked; });
    state.draft.domains = Array.from(form.querySelectorAll('input[name="domains"]:checked')).map(function (el) { return el.value; });
  }
  function validateDraft() {
    var d = state.draft;
    var required = [["org", "机构名称"], ["dataset", "数据目录名称"], ["dictionary", "CDM字典版本"], ["mapping", "映射版本"], ["periodStart", "开始日期"], ["periodEnd", "结束日期"], ["quality", "质量说明"], ["use", "用途与材料依据"]];
    for (var i = 0; i < required.length; i++) if (!d[required[i][0]]) return { field: required[i][0], text: "请填写" + required[i][1] + "。" };
    if (d.periodStart > d.periodEnd) return { field: "periodEnd", text: "结束日期不能早于开始日期。" };
    if (!d.domains.length) return { field: "domain-0", text: "请至少登记一类数据，未获得的类别在质量说明中记录。" };
    if (!d.materials) return { field: null, text: "请加入示例材料条目后再提交。" };
    if (!d.checkMap || !d.checkQuality || !d.checkScope) return { field: "checkMap", text: "请完成提交前的三项示例核对。" };
    return null;
  }
  function submitDraft() {
    if (role !== "submitter" || !state.editing || state.task.execution === "未启动") return;
    syncDraftFromForm();
    var error = validateDraft();
    if (error) {
      document.getElementById("form-error").textContent = error.text;
      if (error.field) document.getElementById(error.field).focus();
      return;
    }
    var version = state.submissions.length + 1;
    state.submissions.push({ version: version, snapshot: clone(state.draft), submittedAt: new Date().toISOString(), status: "待审核", review: null });
    state.editing = false; state.task.execution = "执行完成"; log("提交示例材料v" + version + "，冻结版本并等待审核"); persist();
    location.hash = "review"; notify("示例v" + version + "已提交。切换审核人可体验退回与验收。");
  }
  function recordReview(outcome) {
    var s = latest();
    if (role !== "reviewer" || !s || s.status !== "待审核") return;
    var comment = document.getElementById("review-comment").value.trim();
    if (outcome === "需修改" && !comment) {
      document.getElementById("review-error").textContent = "请填写具体退回原因。"; document.getElementById("review-comment").focus(); return;
    }
    s.status = outcome; s.review = { comment: comment || "示例材料满足本任务列出的流程验收条件。", time: new Date().toISOString(), actor: "示例审核人" };
    if (outcome === "已验收") { state.activeVersion = s.version; state.task.execution = "执行完成"; }
    else state.task.execution = "进行中";
    log("示例材料v" + s.version + (outcome === "已验收" ? "验收通过，登记有效版本" : "退回修改；保留原提交与意见")); persist(); render();
    notify(outcome === "已验收" ? "示例v" + s.version + "已验收；存证仍未启用。" : "已退回示例v" + s.version + "。提交人可修订后重新提交。");
  }
  function exportProgress() {
    var s = latest();
    var text = [
      "药品安全研究网站 · 交互原型进展导出",
      "性质：全部为演示；不代表项目实际进展。",
      "标书版本：" + spec.sourceName,
      "核对日期：" + spec.asOf,
      "",
      "实际项目：人员、机构接入、任务日期和完成情况待核实。",
      "演示任务：" + state.task.title,
      "演示负责人：" + state.task.owner,
      "规划目标日期（示例）：" + dateLabel(state.task.due),
      "执行状态（示例）：" + state.task.execution,
      "审核状态（示例）：" + reviewState(),
      "有效示例版本：" + (state.activeVersion ? "v" + state.activeVersion : "无"),
      "区块链存证：未启用；没有真实回执。",
      "最近提交：" + (s ? "v" + s.version + "，" + s.snapshot.dataset : "无"),
      "下一步：" + (s && s.status === "需修改" ? "根据退回意见修订并重提。" : s && s.status === "待审核" ? "由示例审核人审核冻结版本。" : state.activeVersion ? "保留有效版本，按实际项目证据另行初始化正式记录。" : "启动示例任务并补齐材料。"),
      "", "版本历史："
    ].concat(state.submissions.map(function (v) { return "v" + v.version + " | " + v.status + " | " + (v.review ? v.review.comment : "待审核"); }), ["", "待确认事项："], spec.decisions.map(function (d) { return d.id + " " + d.title + "：" + d.text; })).join("\n");
    var url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    var a = document.createElement("a"); a.href = url; a.download = "药品安全研究_示例进展.txt"; a.click(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    notify("已导出演示进展；文件明确标注不代表实际研究进展。");
  }
  function configureTask() {
    document.getElementById("task-title").value = state.task.title;
    document.getElementById("task-owner").value = state.task.owner;
    document.getElementById("task-due").value = state.task.due;
    document.getElementById("task-dialog").showModal();
  }
  function action(name) {
    if (name === "export") { exportProgress(); return; }
    if (name === "configure" && role === "submitter") { configureTask(); return; }
    if (name === "accept") { recordReview("已验收"); return; }
    if (name === "reject") { recordReview("需修改"); return; }
    if (role !== "submitter") return;
    if (name === "start" && state.task.execution === "未启动") {
      state.task.execution = "进行中"; log("启动虚构数据接入任务"); persist(); render(); notify("示例任务已启动，可以登记材料。"); return;
    }
    if (name === "revise" && latest() && latest().status !== "待审核" && !state.editing) {
      state.draft = clone(latest().snapshot); state.editing = true; state.task.execution = "进行中";
      log("基于示例v" + latest().version + "创建新草稿；历史版本不变"); persist();
      if (route === "intake") render();
      else location.hash = "intake";
      notify("已创建新草稿，原有效版本继续保留。"); return;
    }
    if (!state.editing || state.task.execution === "未启动") return;
    if (name === "example") {
      state.draft = { org: "示例医院A（虚构）", dataset: "示例医院六类数据目录", source: "traditional", periodStart: "2026-01-01", periodEnd: "2026-06-30", dictionary: "demo-cdm-v0.1", mapping: "demo-map-v0.1", quality: "虚构示例：六类数据的覆盖情况已登记；部分随访日期缺失，需在分析方案中说明处理规则。此处不含任何患者记录。", use: "示例用途说明，仅用于本地交互演示；不构成实际授权", domains: spec.hospitalDomains.slice(), materials: true, checkMap: true, checkQuality: true, checkScope: true };
      log("填入虚构目录、材料与核对项"); persist(); render(); notify("已填入虚构示例，可修改后提交审核。"); return;
    }
    if (name === "save") { syncDraftFromForm(); log("保存示例材料草稿"); persist(); render(); notify("示例草稿已保存在当前浏览器会话。"); return; }
    if (name === "materials") { syncDraftFromForm(); state.draft.materials = true; log("登记四个虚构材料条目，未上传文件"); persist(); render(); notify("已登记示例材料名称，没有读取或上传真实文件。"); }
  }
  function render() {
    var routeParts = location.hash.slice(1).split("/");
    var routeName = routeParts[0];
    route = ["overview", "task", "intake", "review"].indexOf(routeName) >= 0 ? routeName : "overview";
    document.querySelectorAll("[data-nav]").forEach(function (el) { if (el.dataset.nav === route) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current"); });
    document.getElementById("demo-controls").hidden = route === "overview";
    if (route === "overview") {
      main.innerHTML = window.ProjectPortfolio.render(routeParts[1], notify);
      window.ProjectPortfolio.update();
    } else {
      main.innerHTML = { task: renderTask, intake: renderIntake, review: renderReview }[route]();
    }
    document.title = { overview: "项目管理", task: "任务演示", intake: "数据接入", review: "成果审核" }[route] + " · 药品安全研究工作台";
    var form = document.getElementById("intake-form");
    if (form) form.addEventListener("submit", function (event) { event.preventDefault(); submitDraft(); });
  }
  main.addEventListener("click", function (event) {
    var button = event.target.closest("[data-action]");
    if (button && !button.disabled) action(button.dataset.action);
  });
  main.addEventListener("change", function (event) {
    if (event.target.closest("#intake-form") && role === "submitter" && state.editing) { syncDraftFromForm(); persist(); }
  });
  main.addEventListener("input", function (event) {
    if (event.target.closest("#intake-form") && role === "submitter" && state.editing) { syncDraftFromForm(); persist(); }
  });
  document.getElementById("role").addEventListener("change", function (event) { role = event.target.value; render(); notify("已切换演示身份；这不是正式登录或权限验证。"); });
  document.getElementById("reset-demo").addEventListener("click", function () { document.getElementById("reset-dialog").showModal(); });
  document.getElementById("cancel-reset").addEventListener("click", function () { document.getElementById("reset-dialog").close(); });
  document.getElementById("confirm-reset").addEventListener("click", function () {
    state = initialState(); persist(); role = "submitter"; document.getElementById("role").value = role;
    document.getElementById("reset-dialog").close(); location.hash = "overview"; notify("本地示例记录已重置。");
  });
  document.getElementById("cancel-task").addEventListener("click", function () { document.getElementById("task-dialog").close(); });
  document.querySelector(".skip").addEventListener("click", function (event) {
    event.preventDefault(); main.focus(); main.scrollIntoView({ block: "start" });
  });
  document.getElementById("task-form").addEventListener("submit", function (event) {
    event.preventDefault(); if (role !== "submitter") return;
    var title = document.getElementById("task-title").value.trim(), owner = document.getElementById("task-owner").value.trim();
    if (!title || !owner) return;
    state.task.title = title; state.task.owner = owner; state.task.due = document.getElementById("task-due").value;
    log("更新示例任务分派与规划目标"); persist(); document.getElementById("task-dialog").close(); render(); notify("已更新示例分派，正式研究人员信息未改变。");
  });
  window.addEventListener("hashchange", function () { render(); window.scrollTo({ top: 0, behavior: "instant" }); main.focus({ preventScroll: true }); });
  persist(); render();
})();
