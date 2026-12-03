"use strict";

window.GitHubRecords = (() => {
  const owner = "LuciferTTH";
  const server = "https://api.github.com";
  const repository = owner + "/drug-safety-workbench-data";
  const submissionsRepository = owner + "/drug-safety-workbench-submissions";
  const submissionsApi = server + "/repos/" + submissionsRepository;
  const submissionsUrl = "https://github.com/" + submissionsRepository;
  const publicApi = "https://drug-safety-workbench-api.petitejoy8.chatgpt.site/api/";
  const receiptPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const branch = "main";
  const file = "project-records.json";
  const api = server + "/repos/" + repository;
  const contents = api + "/contents/" + file;
  const recordUrl = "https://github.com/" + repository + "/blob/" + branch + "/" + file;
  const maxBytes = 1_000_000;

  const submissionKey = entry => entry.receipt || String(entry.number);

  function decodeFile(file, limit = maxBytes) {
    if (file.encoding !== "base64" || typeof file.content !== "string" || file.size > limit) {
      throw new Error("GitHub 上的记录文件格式有误。");
    }
    const bytes = Uint8Array.from(atob(file.content), character => character.charCodeAt(0));
    if (bytes.length > limit) throw new Error("GitHub 上的记录文件过大。");
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  }

  async function request(token, url, method = "GET", body) {
    const headers = {
      Accept: "application/vnd.github+json", Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2026-03-10"
    };
    if (body) headers["Content-Type"] = "application/json";
    let response;
    try {
      response = await fetch(url, {
        method, headers, body: body && JSON.stringify(body),
        cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(15000)
      });
    } catch {
      throw new Error("暂时无法连接 GitHub。请检查网络后重试。");
    }
    if (!response.ok) {
      const messages = {
        401: "GitHub 令牌已失效，请重新连接。",
        403: "GitHub 拒绝本次操作，请核对令牌对相应仓库的 Contents 或 Issues 权限。",
        404: "无法访问 GitHub 资源，请检查令牌是否选中了相应仓库。",
        409: "GitHub 上的记录版本已更新。",
        422: "GitHub 无法接受这次提交。请刷新记录后重试。",
        429: "GitHub 暂时限制请求频率，请稍后重试。"
      };
      const error = new Error(messages[response.status] ?? "GitHub 请求失败（HTTP " + response.status + "）。");
      error.status = response.status;
      throw error;
    }
    return response.json();
  }

  async function read(token) {
    const data = await request(token, contents + "?ref=" + branch);
    if (data.type !== "file" || data.encoding !== "base64" || typeof data.content !== "string" ||
        typeof data.sha !== "string" || data.size > maxBytes) {
      throw new Error("GitHub 记录文件无法读取，请检查文件格式和大小。");
    }
    try {
      const body = decodeFile(data);
      if (body.version !== 1 || !Array.isArray(body.items)) throw new Error("Invalid records");
      const reviews = body.reviews ?? [];
      if (!Array.isArray(reviews) || reviews.some(review => !review || !["approved", "returned"].includes(review.status) ||
          (review.receipt ? !receiptPattern.test(review.receipt) || review.number != null
            : !Number.isSafeInteger(review.number) || review.number < 1)) ||
          new Set(reviews.map(submissionKey)).size !== reviews.length) throw new Error("Invalid reviews");
      return { sha: data.sha, records: body.items, reviews };
    } catch {
      throw new Error("GitHub 记录文件的 JSON 格式有误，请检查该文件的提交记录。");
    }
  }

  async function connect(token) {
    const [account, metadata] = await Promise.all([request(token, server + "/user"), request(token, api)]);
    if (account.login?.toLowerCase() !== owner.toLowerCase()) throw new Error("请用管理员 " + owner + " 的令牌连接正式项目库。");
    if (metadata.private !== true) throw new Error("请将项目数据仓库设置为私有后再连接。");
    return read(token);
  }

  async function save(token, records, sha, reviews) {
    const bytes = new TextEncoder().encode(JSON.stringify({ version: 1, items: records, reviews }, null, 2) + "\n");
    if (bytes.length > maxBytes) throw new Error("项目记录文件超过 GitHub 接口的读取上限。");
    const chunks = [];
    for (let offset = 0; offset < bytes.length; offset += 0x4000) {
      chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x4000)));
    }
    const result = await request(token, contents, "PUT", {
      message: "更新药品安全研究工作台项目记录",
      content: btoa(chunks.join("")), branch, sha
    });
    if (typeof result.content?.sha !== "string") throw new Error("请刷新 GitHub 记录以确认保存结果。");
    return result.content.sha;
  }

  async function listIssues(token) {
    const issues = [];
    for (let page = 1; ; page += 1) {
      const batch = await request(token, submissionsApi + "/issues?state=open&sort=created&direction=asc&per_page=100&page=" + page);
      if (!Array.isArray(batch)) throw new Error("GitHub 待审列表格式有误。");
      issues.push(...batch.filter(issue => !issue.pull_request && Number.isSafeInteger(issue.number)));
      if (batch.length < 100) return issues;
    }
  }

  function inboxRecord(file, receipt) {
    const record = decodeFile(file, 16384);
    if (record.version !== 1 || record.receipt !== receipt || !record.fields || typeof file.sha !== "string") {
      throw new Error("待审提交文件格式有误。");
    }
    return { ...record, sha: file.sha, title: record.fields.name, html_url:
      submissionsUrl + "/blob/" + branch + "/submissions/" + receipt + ".json" };
  }

  async function listInbox(token, reviews) {
    const root = await request(token, submissionsApi + "/git/trees/" + branch);
    const folder = root.tree?.find(entry => entry.type === "tree" && entry.path === "submissions");
    if (!folder) return [];
    const directory = await request(token, submissionsApi + "/git/trees/" + folder.sha);
    if (!Array.isArray(directory.tree) || directory.truncated) throw new Error("无法完整读取待审提交列表。");
    const reviewed = new Set(reviews.map(submissionKey));
    const pending = directory.tree
      .filter(entry => entry.type === "blob" && entry.path.endsWith(".json"))
      .map(entry => ({ receipt: entry.path.slice(0, -5), sha: entry.sha }))
      .filter(entry => receiptPattern.test(entry.receipt) && !reviewed.has(entry.receipt));
    const records = [];
    for (let offset = 0; offset < pending.length; offset += 8) {
      const files = await Promise.all(pending.slice(offset, offset + 8).map(async entry => {
        const file = await request(token, submissionsApi + "/git/blobs/" + entry.sha);
        return inboxRecord(file, entry.receipt);
      }));
      records.push(...files);
    }
    return records;
  }

  async function listSubmissions(token, reviews) {
    const metadata = await request(token, submissionsApi);
    if (metadata.private !== true) throw new Error("请将项目待审仓库设置为私有。");
    const entries = (await Promise.all([listInbox(token, reviews), listIssues(token)])).flat();
    return entries.sort((left, right) => String(left.submittedAt || left.created_at || "")
      .localeCompare(String(right.submittedAt || right.created_at || "")));
  }

  async function readSubmission(token, entry) {
    if (!entry.receipt) return request(token, submissionsApi + "/issues/" + entry.number);
    const file = await request(token, submissionsApi + "/contents/submissions/" + entry.receipt + ".json?ref=" + branch);
    return inboxRecord(file, entry.receipt);
  }

  function closeSubmission(token, number, approved) {
    return request(token, submissionsApi + "/issues/" + number, "PATCH", {
      state: "closed", state_reason: approved ? "completed" : "not_planned"
    });
  }

  async function publicRequest(path, payload) {
    let response;
    try {
      response = await fetch(publicApi + path, {
        method: payload ? "POST" : "GET",
        headers: payload ? { "Content-Type": "application/json" } : undefined,
        body: payload && JSON.stringify(payload),
        cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(25000)
      });
    } catch {
      throw new Error("暂时无法连接项目服务，请检查网络后重试。");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "项目服务暂时无法处理请求。");
    return data;
  }

  const readPublished = () => publicRequest("projects");
  const sendSubmission = payload => publicRequest("submissions", payload);

  return { repository, recordUrl, connect, read, save, submissionKey,
    listSubmissions, readSubmission, closeSubmission, readPublished, sendSubmission };
})();
