"use strict";

window.GitHubRecords = (() => {
  const owner = "LuciferTTH";
  const server = "https://api.github.com";
  const repository = owner + "/drug-safety-workbench-data";
  const submissionsRepository = owner + "/drug-safety-workbench-submissions";
  const submissionsApi = server + "/repos/" + submissionsRepository;
  const submissionsUrl = "https://github.com/" + submissionsRepository;
  const submissionForm = submissionsUrl + "/issues/new?template=project-submission.yml";
  const branch = "main";
  const file = "project-records.json";
  const api = server + "/repos/" + repository;
  const contents = api + "/contents/" + file;
  const recordUrl = "https://github.com/" + repository + "/blob/" + branch + "/" + file;
  const maxBytes = 1_000_000;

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
      const bytes = Uint8Array.from(atob(data.content), character => character.charCodeAt(0));
      const body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (body.version !== 1 || !Array.isArray(body.items)) throw new Error("Invalid records");
      const reviews = body.reviews ?? [];
      if (!Array.isArray(reviews) || reviews.some(review => !review || !Number.isSafeInteger(review.number) ||
          review.number < 1 || !["approved", "returned"].includes(review.status)) ||
          new Set(reviews.map(review => review.number)).size !== reviews.length) throw new Error("Invalid reviews");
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

  async function listSubmissions(token) {
    const metadata = await request(token, submissionsApi);
    if (metadata.private !== true) throw new Error("请将项目待审仓库设置为私有。");
    const issues = [];
    for (let page = 1; ; page += 1) {
      const batch = await request(token, submissionsApi + "/issues?state=open&sort=created&direction=asc&per_page=100&page=" + page);
      if (!Array.isArray(batch)) throw new Error("GitHub 待审列表格式有误。");
      issues.push(...batch.filter(issue => !issue.pull_request && Number.isSafeInteger(issue.number)));
      if (batch.length < 100) return issues;
    }
  }

  function readSubmission(token, number) {
    return request(token, submissionsApi + "/issues/" + number);
  }

  function closeSubmission(token, number, approved) {
    return request(token, submissionsApi + "/issues/" + number, "PATCH", {
      state: "closed", state_reason: approved ? "completed" : "not_planned"
    });
  }

  return { repository, recordUrl, submissionsUrl, submissionForm, connect, read, save,
    listSubmissions, readSubmission, closeSubmission };
})();
