# Send to Notion

English | [简体中文](README_ZH.md)

A lightweight, privacy-first, open-source Chrome extension (Manifest V3) for saving web pages, highlighted text, full articles, links, and anti-hotlink images directly into any custom Notion database.

## Preview

<p align="center">
  <img src="docs/popup.png" width="380" alt="Send to Notion Popup" />
  <br /><br />
  <img src="docs/context-menu.png" width="520" alt="Right-Click Context Menu" />
</p>

## Features
- **Native Notion UI**: Clean 2-column property table, colored option pills, custom dropdowns, and automatic Light / Dark mode.
- **Auto Schema Discovery**: Enter your Notion Internal Integration Token once to automatically list all authorized databases and dynamically render their fields (`title`, `url`, `rich_text`, `select`, `status`, `multi_select`, `date`, `checkbox`, `number`).
- **Auto Trigger Time**: Date fields are automatically pre-filled with the exact local trigger timestamp.
- **5 Right-Click Actions**:
  - Save current page
  - Save full article text (clean `<article>` / `<main>` extraction)
  - Save highlighted selection as a Quote block
  - Save any link without opening it
  - Save any image (automatically bypasses Referer anti-hotlink protection and uploads directly to Notion via `/v1/file_uploads`)
- **Bilingual (`en` / `zh_CN`)**: Automatically adapts to your browser language.
- **Keyboard Shortcut**: `Command + Shift + S` (Mac) / `Alt + Shift + S` to open, `Command/Ctrl + Enter` to save.

## Installation
1. Open `chrome://extensions/` and enable **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Create an Internal Integration at [notion.so/profile/integrations](https://www.notion.so/profile/integrations), connect it to your target databases (`••• → Connections`), and paste the token in Settings.
