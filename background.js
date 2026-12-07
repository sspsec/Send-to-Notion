importScripts("notion_api.js");

const t = (key, fallback = "") => chrome.i18n.getMessage(key) || fallback || key;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "save-page-to-notion",
      title: t("menuSavePage", "Save this page to Notion"),
      contexts: ["page"],
    });
    chrome.contextMenus.create({
      id: "save-article-to-notion",
      title: t("menuSaveArticle", "Save full article to Notion"),
      contexts: ["page"],
    });
    chrome.contextMenus.create({
      id: "save-selection-to-notion",
      title: t("menuSaveSelection", "Save highlight to Notion"),
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: "save-link-to-notion",
      title: t("menuSaveLink", "Save this link to Notion"),
      contexts: ["link"],
    });
    chrome.contextMenus.create({
      id: "save-image-to-notion",
      title: t("menuSaveImage", "Save this image to Notion"),
      contexts: ["image"],
    });
  });
});

function showBadge(text, color) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 3000);
}

function notify(title, message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: "icons/icon128.png",
    title,
    message,
  });
}

function guessAutoFields(schemaProps, defaults = {}, { title = "", url = "", description = "" } = {}) {
  const values = { ...defaults };
  const nowIso = toLocalIsoString(new Date());
  for (const prop of schemaProps) {
    if (prop.type === "title" && !values[prop.name]) {
      values[prop.name] = title || "未命名网页";
    } else if (prop.type === "url" && !values[prop.name]) {
      values[prop.name] = url || "";
    } else if (prop.type === "date" && !values[prop.name]) {
      values[prop.name] = nowIso;
    } else if (prop.type === "rich_text" && !values[prop.name]) {
      const pname = prop.name.trim();
      if (/^(url|来源|source|link|链接)$/i.test(pname)) {
        values[prop.name] = url || "";
      } else if (/^(摘要|简介|描述|summary|description|desc)$/i.test(pname) && description) {
        values[prop.name] = description;
      }
    }
  }
  return values;
}

async function extractPageContentFromTab(tabId) {
  if (!tabId) return { description: "", articleParagraphs: [] };
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const desc =
          document.querySelector('meta[name="description"]')?.content ||
          document.querySelector('meta[property="og:description"]')?.content ||
          "";
        const root =
          document.querySelector("article") ||
          document.querySelector("main") ||
          document.querySelector('[role="main"]') ||
          document.body;
        const blocks = [];
        const seen = new Set();
        if (root) {
          for (const el of root.querySelectorAll("h1, h2, h3, p, li, blockquote")) {
            if (el.closest("nav, header, footer, aside, script, style, noscript")) continue;
            const text = (el.innerText || "").replace(/\s+/g, " ").trim();
            if (text.length < 8 || seen.has(text)) continue;
            seen.add(text);
            const tag = el.tagName.toLowerCase();
            blocks.push({
              type: tag === "h1" || tag === "h2" || tag === "h3" ? "heading_2" : "paragraph",
              text,
            });
            if (blocks.length >= 60) break;
          }
        }
        return { description: desc.trim(), articleParagraphs: blocks };
      },
    });
    return result || { description: "", articleParagraphs: [] };
  } catch {
    return { description: "", articleParagraphs: [] };
  }
}

async function fetchImageBlob(imageUrl, tabId, pageUrl = "") {
  const ruleId = Math.floor(Math.random() * 900000) + 10000;
  let referer = "";
  try {
    if (pageUrl && /^https?:\/\//i.test(pageUrl)) {
      referer = new URL(pageUrl).origin + "/";
    } else {
      referer = new URL(imageUrl).origin + "/";
    }
  } catch {
    referer = "";
  }

  // 1. Fetch from service worker (bypasses CORS) with temporary Referer rule (bypasses anti-hotlink)
  try {
    if (referer && chrome.declarativeNetRequest?.updateSessionRules) {
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [ruleId],
        addRules: [
          {
            id: ruleId,
            priority: 1,
            action: {
              type: "modifyHeaders",
              requestHeaders: [
                { header: "Referer", operation: "set", value: referer },
              ],
            },
            condition: {
              urlFilter: imageUrl.split("#")[0],
              resourceTypes: ["xmlhttprequest", "other", "image"],
            },
          },
        ],
      });
    }

    const resp = await fetch(imageUrl);
    if (resp.ok) {
      const blob = await resp.blob();
      if (blob.size > 0) {
        return blob;
      }
    }
  } catch {
    // Fallback to tab context
  } finally {
    if (chrome.declarativeNetRequest?.updateSessionRules) {
      chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] }).catch(() => {});
    }
  }

  // 2. Fallback: fetch inside the active tab with page cookies
  if (tabId) {
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        args: [imageUrl],
        func: async (url) => {
          const r = await fetch(url, { credentials: "include" });
          if (!r.ok) return null;
          const b = await r.blob();
          const buf = await b.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = "";
          for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
          return { b64: btoa(binary), type: b.type || "image/png" };
        },
      });
      if (result?.b64) {
        const bin = atob(result.b64);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: result.type });
      }
    } catch {
      // Ignore
    }
  }
  return null;
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    const store = await chrome.storage.local.get(["notionToken", "databases", "activeDbId"]);
    const token = store.notionToken;
    const databases = store.databases || [];
    const db = databases.find((d) => d.id === store.activeDbId) || databases[0];

    if (!token || !db) {
      notify("Save to Notion 未配置", "请先点击插件图标，在「设置」中填入 Notion Token。");
      showBadge("!", "#d97706");
      return;
    }

    const menuId = info.menuItemId;
    let pageUrl = info.pageUrl || tab?.url || "";
    let pageTitle = tab?.title || pageUrl || "未命名网页";
    let highlightText = "";
    let imageUrl = "";
    let imageFileUploadId = "";
    let articleParagraphs = [];
    let description = "";

    if (menuId === "save-selection-to-notion") {
      highlightText = (info.selectionText || "").trim();
      if (highlightText) {
        pageTitle = highlightText;
      }
    } else if (menuId === "save-link-to-notion") {
      pageUrl = info.linkUrl || pageUrl;
      pageTitle = info.linkText?.trim() || pageUrl;
    } else if (menuId === "save-image-to-notion") {
      imageUrl = info.srcUrl || "";
      pageTitle = `${tab?.title || "网页图片"} - 图片摘录`;
      if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
        const blob = await fetchImageBlob(imageUrl, tab?.id, pageUrl);
        if (blob) {
          const cleanName = (imageUrl.split("?")[0].split("/").pop() || "image.png").slice(0, 60);
          imageFileUploadId = await uploadFileToNotion(token, blob, cleanName);
        }
      }
    } else if (menuId === "save-article-to-notion") {
      const extracted = await extractPageContentFromTab(tab?.id);
      articleParagraphs = extracted.articleParagraphs;
      description = extracted.description;
    }

    const fieldValues = guessAutoFields(db.properties || [], db.defaults || {}, {
      title: pageTitle,
      url: pageUrl,
      description,
    });

    await createNotionPage({
      token,
      dbId: db.id,
      schemaProps: db.properties || [],
      fieldValues,
      highlightText,
      pageUrl,
      noteText: "",
      articleParagraphs,
      imageUrl,
      imageFileUploadId,
      description,
    });

    showBadge("OK", "#16a34a");
    const labelMap = {
      "save-page-to-notion": "页面已保存到 Notion",
      "save-article-to-notion": `文章正文已保存（${articleParagraphs.length} 段）`,
      "save-selection-to-notion": "高亮文字已保存到 Notion",
      "save-link-to-notion": "链接已保存到 Notion",
      "save-image-to-notion": "图片已保存到 Notion",
    };
    const previewTitle = pageTitle.length > 60 ? `${pageTitle.slice(0, 60)}…` : pageTitle;
    notify(labelMap[menuId] || "已保存到 Notion", `「${db.title}」：${previewTitle}`);
  } catch (err) {
    showBadge("ERR", "#dc2626");
    notify("保存到 Notion 失败", err.message || String(err));
  }
});
