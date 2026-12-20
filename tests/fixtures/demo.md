---
title: 把 Markdown 读成一本书
author: 墨读
date: 2026-12-18
description: 一份用来体验排版、代码高亮与目录跳转的示例文档。
tags:
  - Markdown
  - Electron
  - 阅读器
category: 示例
---

# 把 Markdown 读成一本书

> 墨读 · 本地 Markdown 阅读器示例文档
>
> 好的阅读器不应该抢走文字的注意力。它只是把页面清理干净，让你重新回到句子本身。

欢迎来到**墨读**。这是一份用来体验排版、代码高亮与目录跳转的示例文档。你可以从左侧文件树打开其他文章，也可以把整个文件夹交给它管理。

![纸上阅读](assets/reading.svg)

## 排版与阅读

正文使用可调的阅读字体、字号、行高与页面宽度，所有偏好都会写入本机的 `.db` 配置文件。试试下面的段落节奏：

阅读是一场缓慢的注意力练习。当字号、行高与栏宽恰好合适时，眼睛会忘记自己在阅读，只剩下句子一个接一个地落下来。

你可以：

- 用 `⌘ O` / `Ctrl+O` 打开一个文件；
- 用 `⌘ ⇧ O` / `Ctrl+Shift+O` 打开整个文件夹；
- 把文件或文件夹直接拖进窗口；
- 在设置里切换浅色、深色或跟随系统；
- 用右侧目录在长文章里快速移动。

### 引用与强调

> 阅读不是为了记住更多，而是为了让一些问题在你心里停留得更久。

一些强调方式：**粗体**、*斜体*、~~删除线~~、`inline code`，以及指向 [CommonMark](https://commonmark.org/) 的链接。文件之间也可以互相跳转，例如这篇[阅读指南](guides/reading.md)。

## 代码高亮

代码块带有语言标签和复制按钮，适合边读文档边浏览实现：

```ts
interface ReaderConfig {
  theme: 'light' | 'dark' | 'system';
  fontSize: number;
  contentWidth: number;
}

function resolveTheme(theme: ReaderConfig['theme'], prefersDark: boolean) {
  return theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
}
```

配置文件中的表结构也需要被清楚地说明：

```sql
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE recent_files (
  path TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  last_opened_at INTEGER NOT NULL,
  scroll_ratio REAL NOT NULL DEFAULT 0
);
```

## 表格

| 功能 | 说明 | 是否持久化 |
| --- | --- | --- |
| 主题与字体 | 浅色 / 深色 / 跟随系统，正文衬线或无衬线 | 是 |
| 字号与行高 | 在阅读设置中实时调整 | 是 |
| 文件树 | 递归展示文件夹中的 Markdown 文件 | 会话记忆 |
| 阅读位置 | 关闭后再次打开，回到上次的滚动位置 | 是 |
| 窗口尺寸 | 记住上次的窗口大小与位置 | 是 |

## 任务清单

- [x] 打开一份 Markdown 文档
- [x] 渲染标题、列表、引用与代码块
- [x] 加载本地图片
- [ ] 从目录跳转到「任务清单」
- [ ] 把读到一半的文章合上，下次继续

## 图片与本地资源

文档中的相对图片路径会通过受限的本地协议读取，仅允许访问已打开的文件夹内的图片资源。外部链接会交给系统默认浏览器打开，阅读窗口不会跳走。

如果在阅读过程中文件被其他编辑器修改，墨读会重新载入内容，并尽量保留当前阅读位置。

### 写在最后

你可以从设置里打开本机的 `markdown-reader.db` 所在文件夹，查看自己的配置文件；也可以用“清空阅读记录”只清除最近阅读列表。设置页底部的 SQLite 版本来自实际运行的数据库引擎。

祝你阅读愉快。
