# Send to Notion

[English](README.md) | 简体中文

一款轻量、注重隐私、开源的 Chrome 浏览器扩展（Manifest V3），可将网页、划词高亮、完整文章正文、链接以及防盗链图片直接保存到任意自定义 Notion 数据库。

## 效果预览

<p align="center">
  <img src="docs/popup.png" width="380" alt="Send to Notion 弹窗界面" />
  <br /><br />
  <img src="docs/context-menu.png" width="520" alt="右键快捷菜单" />
</p>

## 核心特性
- **原生 Notion 界面**：极简双栏属性表、彩色选项标签、自定义下拉框，支持自动浅色 / 深色主题适配。
- **自动获取数据库结构**：输入一次 Notion Internal Integration Token 即可自动列出所有已授权的数据库，并动态渲染对应字段（`title`、`url`、`rich_text`、`select`、`status`、`multi_select`、`date`、`checkbox`、`number`）。
- **自动填充触发时间**：日期字段会自动预填触发时的精确本地时间戳。
- **5 种右键快捷操作**：
  - 保存当前网页
  - 保存完整文章正文（自动提取 `<article>` / `<main>` 内容）
  - 保存划词高亮为 Quote 引用块
  - 无需打开即可直接保存任意链接
  - 保存任意图片（自动绕过 Referer 防盗链并通过 `/v1/file_uploads` 直接上传至 Notion）
- **双语支持（`en` / `zh_CN`）**：根据浏览器语言自动切换界面语言。
- **快捷键**：`Command + Shift + S`（Mac）/ `Alt + Shift + S` 打开弹窗，`Command/Ctrl + Enter` 快速保存。

## 安装与配置
1. 打开 `chrome://extensions/` 并开启右上角**开发者模式**。
2. 点击**加载已解压的扩展程序**，选择本项目文件夹。
3. 前往 [notion.so/profile/integrations](https://www.notion.so/profile/integrations) 创建一个 Internal Integration，在目标数据库右上角 `••• → Connections` 中授权该集成，然后将 Token 粘贴到扩展的设置页即可。
