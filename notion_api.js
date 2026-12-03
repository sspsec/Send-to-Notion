// Official Notion REST API client (Internal Integration Token)

const NOTION_API_BASE = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";

function normalizeNotionId(raw) {
  if (!raw) return "";
  const noHyphens = String(raw).trim().replace(/-/g, "");
  const match = noHyphens.match(/[0-9a-fA-F]{32}/);
  if (!match) return "";
  const hex = match[0].toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Format a Date as local ISO-8601 with timezone offset, e.g. 2026-12-03T11:01:31+08:00
 */
function toLocalIsoString(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const tzOffsetMin = -date.getTimezoneOffset();
  const sign = tzOffsetMin >= 0 ? "+" : "-";
  const absMin = Math.abs(tzOffsetMin);
  const tzH = pad(Math.floor(absMin / 60));
  const tzM = pad(absMin % 60);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${tzH}:${tzM}`
  );
}

/**
 * Format a Date for <input type="datetime-local"> (YYYY-MM-DDTHH:mm)
 */
function toDatetimeLocalValue(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

async function notionFetch(token, path, method = "GET", body = null) {
  const headers = {
    Authorization: `Bearer ${token}`,
    "Notion-Version": NOTION_VERSION,
    "Content-Type": "application/json",
  };
  const opts = { method, headers };
  if (body !== null) {
    opts.body = JSON.stringify(body);
  }
  const resp = await fetch(`${NOTION_API_BASE}${path}`, opts);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.message || `HTTP ${resp.status}`);
  }
  return data;
}

function parseRestDatabase(db) {
  const dbTitle = (db.title || []).map((t) => t.plain_text).join("") || "未命名数据库";
  const properties = [];
  for (const [name, prop] of Object.entries(db.properties || {})) {
    const type = prop.type;
    if (!["title", "url", "rich_text", "select", "multi_select", "status", "date", "checkbox", "number"].includes(type)) {
      continue;
    }
    const entry = { id: prop.id, name, type };
    if (type === "select" && prop.select?.options) {
      entry.options = prop.select.options.map((o) => ({ name: o.name, color: o.color }));
    } else if (type === "multi_select" && prop.multi_select?.options) {
      entry.options = prop.multi_select.options.map((o) => ({ name: o.name, color: o.color }));
    } else if (type === "status" && prop.status?.options) {
      entry.options = prop.status.options.map((o) => ({ name: o.name, color: o.color }));
    }
    properties.push(entry);
  }
  properties.sort((a, b) => {
    if (a.type === "title") return -1;
    if (b.type === "title") return 1;
    if (a.type === "url") return -1;
    if (b.type === "url") return 1;
    return a.name.localeCompare(b.name, "zh-CN");
  });
  return { id: db.id, title: dbTitle, properties };
}

async function listAuthorizedDatabases(token) {
  const data = await notionFetch(token, "/search", "POST", {
    filter: { value: "database", property: "object" },
    page_size: 50,
  });
  return (data.results || []).map(parseRestDatabase);
}

async function fetchDatabaseSchema(token, rawDbId) {
  const dbId = normalizeNotionId(rawDbId);
  if (!dbId) throw new Error("无效的 Notion 数据库 ID 或链接");
  const db = await notionFetch(token, `/databases/${dbId}`, "GET");
  return parseRestDatabase(db);
}

function splitRichTextChunks(text, maxLen = 1900) {
  const str = String(text || "");
  if (!str) return [];
  const chunks = [];
  for (let i = 0; i < str.length; i += maxLen) {
    chunks.push(str.slice(i, i + maxLen));
  }
  return chunks;
}

function normalizeDateForNotion(val) {
  if (!val) return "";
  const s = String(val).trim();
  // Convert YYYY-MM-DDTHH:mm (from datetime-local) to local ISO-8601 with tz offset
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) {
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return toLocalIsoString(parsed);
    }
  }
  return s;
}

function buildPropertyPayload(schemaProps, fieldValues) {
  const props = {};
  for (const prop of schemaProps) {
    const val = fieldValues[prop.name];
    if (val === undefined || val === null || val === "") continue;

    switch (prop.type) {
      case "title":
        props[prop.name] = {
          title: splitRichTextChunks(val).map((c) => ({ text: { content: c } })),
        };
        break;
      case "rich_text":
        props[prop.name] = {
          rich_text: splitRichTextChunks(val).map((c) => ({ text: { content: c } })),
        };
        break;
      case "url":
        props[prop.name] = { url: String(val).trim() };
        break;
      case "select":
        props[prop.name] = { select: { name: String(val) } };
        break;
      case "status":
        props[prop.name] = { status: { name: String(val) } };
        break;
      case "multi_select": {
        const arr = Array.isArray(val) ? val : [val];
        const valid = arr.map((v) => String(v).trim()).filter(Boolean);
        if (valid.length > 0) {
          props[prop.name] = { multi_select: valid.map((name) => ({ name })) };
        }
        break;
      }
      case "date": {
        const iso = normalizeDateForNotion(val);
        if (iso) props[prop.name] = { date: { start: iso } };
        break;
      }
      case "checkbox":
        props[prop.name] = { checkbox: Boolean(val) };
        break;
      case "number": {
        const num = Number(val);
        if (!Number.isNaN(num)) props[prop.name] = { number: num };
        break;
      }
      default:
        break;
    }
  }
  return props;
}

function buildPageChildren({ highlightText, pageUrl, noteText, articleParagraphs, imageUrl, imageFileUploadId, description }) {
  const children = [];

  if (pageUrl && /^https?:\/\//i.test(pageUrl)) {
    children.push({
      object: "block",
      type: "bookmark",
      bookmark: { url: pageUrl },
    });
  }

  if (imageFileUploadId) {
    children.push({
      object: "block",
      type: "image",
      image: { type: "file_upload", file_upload: { id: imageFileUploadId } },
    });
  } else if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    children.push({
      object: "block",
      type: "image",
      image: { type: "external", external: { url: imageUrl } },
    });
  }

  if (highlightText && highlightText.trim()) {
    for (const chunk of splitRichTextChunks(highlightText.trim())) {
      children.push({
        object: "block",
        type: "quote",
        quote: {
          rich_text: [{ type: "text", text: { content: chunk } }],
        },
      });
    }
  }

  if (noteText && noteText.trim()) {
    children.push({
      object: "block",
      type: "callout",
      callout: {
        icon: { type: "emoji", emoji: "💡" },
        rich_text: [{ type: "text", text: { content: noteText.trim().slice(0, 1900) } }],
      },
    });
  }

  if (description && description.trim() && (!articleParagraphs || articleParagraphs.length === 0)) {
    children.push({
      object: "block",
      type: "paragraph",
      paragraph: {
        rich_text: [{ type: "text", text: { content: description.trim().slice(0, 1900) } }],
      },
    });
  }

  if (Array.isArray(articleParagraphs) && articleParagraphs.length > 0) {
    children.push({ object: "block", type: "divider", divider: {} });
    for (const item of articleParagraphs) {
      if (children.length >= 95) break;
      const text = (item.text || "").trim();
      if (!text) continue;
      if (item.type === "heading_2") {
        children.push({
          object: "block",
          type: "heading_2",
          heading_2: { rich_text: [{ type: "text", text: { content: text.slice(0, 1900) } }] },
        });
      } else {
        for (const chunk of splitRichTextChunks(text)) {
          if (children.length >= 95) break;
          children.push({
            object: "block",
            type: "paragraph",
            paragraph: { rich_text: [{ type: "text", text: { content: chunk } }] },
          });
        }
      }
    }
  }

  return children.slice(0, 95);
}

async function uploadFileToNotion(token, blob, filename = "image.png") {
  const contentType = blob.type && blob.type.startsWith("image/") ? blob.type : "image/png";
  const created = await notionFetch(token, "/file_uploads", "POST", {
    mode: "single_part",
    filename,
    content_type: contentType,
  });
  if (!created?.id) throw new Error("创建 Notion 文件上传任务失败");

  const form = new FormData();
  form.append("file", blob, filename);
  const sendResp = await fetch(`${NOTION_API_BASE}/file_uploads/${created.id}/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": NOTION_VERSION,
    },
    body: form,
  });
  const sendData = await sendResp.json().catch(() => ({}));
  if (!sendResp.ok) {
    throw new Error(sendData.message || `上传图片失败 (HTTP ${sendResp.status})`);
  }
  return created.id;
}

async function createNotionPage({
  token,
  dbId,
  schemaProps,
  fieldValues,
  highlightText,
  pageUrl,
  noteText,
  articleParagraphs,
  imageUrl,
  imageFileUploadId,
  description,
}) {
  const properties = buildPropertyPayload(schemaProps, fieldValues);
  const children = buildPageChildren({
    highlightText,
    pageUrl,
    noteText,
    articleParagraphs,
    imageUrl,
    imageFileUploadId,
    description,
  });
  const payload = {
    parent: { database_id: normalizeNotionId(dbId) },
    properties,
  };
  if (children.length > 0) {
    payload.children = children;
  }
  return notionFetch(token, "/pages", "POST", payload);
}
