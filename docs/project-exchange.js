"use strict";

window.ProjectExchange = (() => {
  const columns = [
    ["子项目", "name"],
    ["子项目编号", "id"],
    ["父项目编号", "parentId"],
    ["所属研究部分", "parentName"],
    ["状态", "status"],
    ["负责人", "owner"],
    ["目标日期", "due"],
    ["实质进展", "progress"],
    ["下一步", "nextAction"],
    ["验收或阻塞依据", "evidence"],
    ["预期交付物", "deliverable"],
    ["标书定位", "reference"],
    ["更新日期", "updatedOn"]
  ];
  const requiredColumns = ["子项目", "子项目编号", "父项目编号"];
  const statuses = [
    ["unknown", "待核实"],
    ["todo", "未启动"],
    ["doing", "进行中"],
    ["review", "待验收"],
    ["blocked", "受阻"],
    ["done", "已验收"],
    ["cancelled", "已取消"]
  ];
  const editableFields = ["owner", "status", "due", "progress", "nextAction", "evidence"];
  const fieldLengths = {
    name: 110, deliverable: 250, owner: 60, progress: 1200, nextAction: 500, evidence: 1000
  };
  const itemIdPattern = /^WP0[1-5]-\d{2,4}$/;
  const dateFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
  });

  function today() {
    const parts = Object.fromEntries(dateFormat.formatToParts().map(part => [part.type, part.value]));
    return parts.year + "-" + parts.month + "-" + parts.day;
  }

  function dateValue(value) {
    const standard = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const notion = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    const iso = standard ? value : notion
      ? notion[3] + "-" + notion[1].padStart(2, "0") + "-" + notion[2].padStart(2, "0")
      : "";
    if (!iso) return "";
    const date = new Date(iso + "T00:00:00Z");
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? "" : iso;
  }

  function csvDate(iso) {
    if (!iso) return "";
    const [year, month, day] = iso.split("-");
    return [month, day, year].join("/");
  }

  function cleanFields(input, { publicView = false } = {}) {
    const values = {};
    for (const [key, limit] of Object.entries(fieldLengths)) {
      values[key] = String(input[key] ?? "").trim();
      if (values[key].length > limit) {
        throw new Error(columns.find(([, field]) => field === key)[0] + "超过 " + limit + " 个字。");
      }
    }
    if (!values.name) throw new Error("请填写子项目名称。");
    values.status = input.status || "unknown";
    if (!statuses.some(([key]) => key === values.status)) throw new Error("状态不在工作台支持的范围内。");
    values.due = dateValue(input.due || "");
    if (input.due && !values.due) throw new Error("目标日期无效，请使用 YYYY-MM-DD 或 MM/DD/YYYY。");
    if (values.status === "done" && !values.evidence && !publicView) throw new Error("选择「已验收」时，请填写验收依据。");
    if (values.status === "blocked" && !values.nextAction) throw new Error("选择「受阻」时，请填写解阻的下一步。");
    return values;
  }

  function csvCell(value) {
    let cell = String(value ?? "");
    // Spreadsheet clients must open formula-like text as text.
    if (/^\s*[=+\-@]|^[\t\r\n]|^'/.test(cell)) cell = "'" + cell;
    return '"' + cell.replaceAll('"', '""') + '"';
  }

  function exportCsv(items, parents) {
    const labels = new Map(statuses);
    const lines = [columns.map(([label]) => csvCell(label)).join(",")];
    for (const item of items) {
      const row = {
        ...item,
        parentName: parents.get(item.parentId)?.name,
        status: labels.get(item.status),
        due: csvDate(item.due),
        updatedOn: csvDate(item.updatedOn)
      };
      lines.push(columns.map(([, key]) => csvCell(row[key])).join(","));
    }
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }

  function parseCsv(content) {
    const input = content.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    let closedQuote = false;
    const addCell = () => {
      row.push(cell);
      cell = "";
      closedQuote = false;
    };
    const addRow = () => {
      addCell();
      if (row.some(value => value.trim() !== "")) rows.push(row);
      row = [];
    };

    for (let i = 0; i < input.length; i += 1) {
      const char = input[i];
      if (quoted) {
        if (char !== '"') cell += char;
        else if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
          closedQuote = true;
        }
      } else if (char === ",") {
        addCell();
      } else if (char === "\r" || char === "\n") {
        if (char === "\r" && input[i + 1] === "\n") i += 1;
        addRow();
      } else if (char === '"' && !cell && !closedQuote) {
        quoted = true;
      } else {
        if (closedQuote || char === '"') throw new Error("CSV 引号格式有误，请从工作台或 Notion 重新导出。");
        cell += char;
      }
    }
    if (quoted) throw new Error("CSV 中有未闭合的引号。");
    if (row.length || cell || closedQuote) addRow();
    const headers = (rows.shift() || []).map(value => value.trim());
    if (!requiredColumns.every(key => headers.includes(key))) {
      throw new Error("CSV 需要包含「子项目」「子项目编号」「父项目编号」三列。");
    }
    if (new Set(headers).size !== headers.length) throw new Error("CSV 表头含有重复列名。");
    if (rows.some(values => values.length !== headers.length)) throw new Error("CSV 各行列数须与表头一致。");
    return rows.map(values => Object.fromEntries(headers.map((key, index) => [key, values[index]])));
  }

  function itemFromRow(row, current, parents) {
    const id = String(row["子项目编号"] ?? "").trim();
    const parentId = String(row["父项目编号"] ?? "").trim();
    if (current && parentId !== current.parentId) {
      throw new Error("已有项目调整所属研究部分时，请使用管理员操作同步更新项目编号。");
    }
    if (!itemIdPattern.test(id) || !parents.has(parentId) || (!current && !id.startsWith(parentId + "-"))) {
      throw new Error("新项目编号需与所属研究部分一致；已有项目请保留原编号。");
    }
    const candidate = { ...current };
    const keys = ["name", "deliverable", ...editableFields];
    for (const [label, key] of columns) {
      if (!keys.includes(key) || !Object.hasOwn(row, label)) continue;
      // Titles, deliverables and source locators from the proposal stay fixed.
      if (current?.origin === "proposal" && (key === "name" || key === "deliverable")) continue;
      const raw = String(row[label] ?? "");
      const value = /^'(?:\s*[=+\-@]|[\t\r\n]|')/.test(raw) ? raw.slice(1) : raw;
      if (key === "status") {
        const label = value.trim();
        const status = statuses.find(([, text]) => text === label);
        if (label && !status) throw new Error("状态「" + label + "」未映射，请使用工作台的状态名称。");
        candidate.status = status?.[0] || "unknown";
      } else {
        candidate[key] = value.trim();
      }
    }
    return {
      years: [],
      ...candidate,
      ...cleanFields(candidate),
      id: current?.id || id,
      parentId: current?.parentId || parentId,
      previousIds: current?.previousIds ?? [],
      origin: current?.origin || "notion",
      updatedOn: today()
    };
  }
  function prepareImport(rows, items, parents) {
    if (!Array.isArray(rows) || rows.length > 500) throw new Error("每次最多预览 500 条子项目记录。");
    const currentItems = new Map();
    for (const item of items) {
      for (const id of new Set([item.id, ...(item.previousIds ?? [])])) {
        const existing = currentItems.get(id);
        if (existing && existing !== item) throw new Error("项目编号历史关联存在冲突，请先核对 GitHub 记录。");
        currentItems.set(id, item);
      }
    }
    const counts = new Map();
    for (const row of rows) {
      const id = String(row["子项目编号"] ?? "").trim();
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    const changes = [];
    const errors = [];
    let unchanged = 0;
    for (const [index, row] of rows.entries()) {
      const id = String(row["子项目编号"] ?? "").trim();
      try {
        if (id && counts.get(id) > 1) throw new Error("同一批次内编号重复。");
        const previous = currentItems.get(id);
        const next = itemFromRow(row, previous, parents);
        const fields = ["name", "deliverable", "parentId", ...editableFields];
        const updated = fields.filter(key => previous?.[key] !== next[key]);
        if (previous && !updated.length) unchanged += 1;
        else changes.push({ previous, next, fields: updated });
      } catch (error) {
        errors.push({ row: index + 1, id, message: error.message });
      }
    }
    return { changes, errors, unchanged };
  }

  function projectRecords(records, plan, parents, options) {
    if (!Array.isArray(records)) throw new Error("项目记录格式有误。");
    const recorded = new Map();
    const aliases = new Map();
    for (const row of records) {
      const previousIds = row?.previousIds ?? [];
      if (!row || typeof row.id !== "string" || !itemIdPattern.test(row.id) ||
          !parents.has(row.parentId) || recorded.has(row.id) || !Array.isArray(previousIds) ||
          previousIds.length > 50 || new Set(previousIds).size !== previousIds.length ||
          previousIds.some(id => typeof id !== "string" || !itemIdPattern.test(id) || id === row.id)) {
        throw new Error("项目记录中存在无效或重复的编号。");
      }
      const normalized = { ...row, previousIds };
      for (const id of [row.id, ...previousIds]) {
        if (aliases.has(id)) throw new Error("项目记录中存在冲突的历史编号。");
        aliases.set(id, normalized);
      }
      recorded.set(row.id, normalized);
    }
    const items = plan.map(item => {
      const row = aliases.get(item.id);
      if (row) recorded.delete(row.id);
      const progress = Object.fromEntries(editableFields.map(field => [field, row?.[field]]));
      return { ...item, id: row?.id ?? item.id, previousIds: row?.previousIds ?? [], parentId: row?.parentId ?? item.parentId,
        ...cleanFields({ ...item, ...progress }, options), origin: "proposal", updatedOn: dateValue(row?.updatedOn) };
    });
    for (const row of recorded.values()) {
      items.push({
        ...cleanFields(row, options), id: row.id, parentId: row.parentId, previousIds: row.previousIds, years: [],
        updatedOn: dateValue(row.updatedOn), origin: row.origin === "notion" ? "notion" : "added"
      });
    }
    return items;
  }
  function submissionDraft(record, parents) {
    const { parentId, existingId = "", fields } = record;
    if (!parents.has(parentId) || !fields?.progress) throw new Error("提交中缺少研究部分或项目情况。");
    if (existingId && !itemIdPattern.test(existingId)) {
      throw new Error("已有子项目编号格式不正确。");
    }
    return { parentId, existingId, fields: cleanFields({ ...fields, status: fields.status || "todo" }),
      changesStatus: Boolean(fields.status) };
  }

  function submissionFields(body, parents) {
    const fields = new Map([
      ["子项目名称", "name"], ["所属研究部分", "parent"], ["已有子项目编号", "existingId"],
      ["项目情况", "progress"], ["负责人", "owner"], ["目标日期", "due"],
      ["预期交付物", "deliverable"], ["下一步", "nextAction"]
    ]);
    const text = String(body ?? "").replaceAll("\r\n", "\n");
    const headings = Array.from(text.matchAll(/^### ([^\n]+)$/gm)).filter(match => fields.has(match[1].trim()));
    const values = {};
    for (const [index, heading] of headings.entries()) {
      const key = fields.get(heading[1].trim());
      if (Object.hasOwn(values, key)) throw new Error("提交中有重复的表单字段。");
      const value = text.slice(heading.index + heading[0].length, headings[index + 1]?.index).trim();
      values[key] = value === "_No response_" ? "" : value;
    }
    const parentId = /^WP0[1-5]\b/.exec(values.parent)?.[0];
    if (!parents.has(parentId) || !values.progress) throw new Error("请通过网站的项目提交表单填写研究部分和项目情况。");
    const existingId = values.existingId || "";
    if (existingId && !itemIdPattern.test(existingId)) {
      throw new Error("已有子项目编号格式不正确。");
    }
    return submissionDraft({ parentId, existingId, fields: values }, parents);
  }

  return { columns, statuses, editableFields, today, dateValue, cleanFields, exportCsv, parseCsv, prepareImport,
    projectRecords, submissionDraft, submissionFields };
})();
