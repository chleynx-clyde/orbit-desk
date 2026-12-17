# Orbit 插件开发指南

Orbit 的 Search 模块完全由插件驱动：翻译、OCR、CyberChef、计算器、JSON 工具都是普通插件，和你自己写的插件地位完全一样。一个插件就是一个文件夹，最少只需要一个 `plugin.json`。

## 1. 三分钟上手

1. 打开 **设置 → 插件 → 新建插件**，输入名称，Orbit 会在用户插件目录生成模板并打开文件夹。
2. 修改 `plugin.json` / `index.html` / `script.js`。
3. 回到 **设置 → 插件**，点击「重新加载」；在 Search 中输入关键字即可看到你的插件。

如果你更喜欢在自己的代码仓库里开发，用 **设置 → 插件 → 开发目录** 选择插件文件夹即可。Orbit 会直接从该目录加载（不复制），改完点「重新加载」生效。

分发插件时，把文件夹压缩成 `.zip` 发给别人，对方用 **导入插件** 选择 zip 或文件夹即可安装。

## 2. 目录结构

```text
my-plugin/
├── plugin.json      # 必需：清单
├── logo.png         # 可选：图标（也可以用 lucide 图标名或 emoji）
├── index.html       # 可选：UI 页面（ui 模式）
└── script.js        # 可选：Node 侧脚本（list / inline / none 模式、methods）
```

## 3. plugin.json

```json
{
  "id": "my-tools",
  "name": "我的工具",
  "version": "1.0.0",
  "description": "一句话描述",
  "author": "you",
  "icon": "lucide:Wrench",
  "main": "index.html",
  "script": "script.js",
  "height": 480,
  "features": [
    {
      "code": "hello",
      "explain": "打开我的工具",
      "mode": "ui",
      "cmds": ["我的工具", "mytools", { "type": "over", "label": "用我的工具处理", "minLength": 1 }]
    }
  ]
}
```

| 字段 | 说明 |
| --- | --- |
| `id` | 唯一标识，字母数字及 `.-_` |
| `name` | 显示名称 |
| `icon` | 图标，见下方「图标写法」 |
| `main` | UI 入口：相对路径的 html，或 `https://` 网址（可以直接把在线工具包装成插件） |
| `script` | Node 侧脚本（CommonJS） |
| `width` | UI 插件的期望宽度（像素）；Search 会在同一个窗口内展开，最多占用当前屏幕的可用宽度 |
| `height` | UI 插件的期望高度（像素）；与 Search 顶栏合计不超过当前屏幕可用高度 |
| `features` | 功能列表，至少一个 |

**图标写法**：`"lucide:Wrench"`（[lucide 图标名](https://lucide.dev/icons)）、`"🔧"` 或 `"emoji:🔧"`、`"logo.png"`（相对插件目录）、`https://...`。

### 3.1 feature

| 字段 | 说明 |
| --- | --- |
| `code` | 功能标识，在插件内唯一 |
| `explain` | 功能说明，显示在结果副标题 |
| `mode` | `ui`（默认）/ `list` / `inline` / `none`，见第 4 节 |
| `cmds` | 触发指令，见 3.2 |
| `match` | 仅 `inline` 模式：查询匹配此正则时才调用脚本 |
| `entry` | 仅 `ui` 模式：覆盖 `main`，支持 `{{payload}}`、`{{payload_base64}}` 模板，例如 `"https://example.com/?q={{payload}}"` |
| `placeholder` | 进入 list 模式后主输入框的占位文字 |
| `icon` | 覆盖插件图标 |

### 3.2 cmds：触发方式

| 写法 | 含义 |
| --- | --- |
| `"翻译"` | 关键字。支持拼音全拼与首字母（`fanyi` / `fy`）以及模糊匹配；输入 `翻译 hello` 时，空格后的内容作为 payload 传入 |
| `{ "type": "regex", "label": "格式化 JSON", "match": "/^\\s*[\\[{]/" }` | 输入内容匹配正则时，出现在「对输入内容执行」分组 |
| `{ "type": "over", "label": "翻译", "minLength": 1, "maxLength": 5000, "exclude": "^https?:" }` | 任意文本都可触发（可限定长度、排除正则） |
| `{ "type": "img", "label": "识别图片文字" }` | 剪贴板 / 拖入的是图片时出现，payload 为图片 dataURL |
| `{ "type": "files", "label": "压缩图片", "extensions": ["png","jpg"], "fileType": "file" }` | 复制或拖入文件时出现，payload 为文件路径数组 |

## 4. 四种模式

### ui：嵌入网页

进入后在 Search 窗口下方嵌入 `main` 页面，页面中可以使用 `window.orbit` API（第 6 节）。顶栏提供「分离为独立窗口」和「开发者工具」按钮，调试很方便。
需要更大布局的 UI 可在 `plugin.json` 配置 `width` 和 `height`，进入功能后 Search 窗口会自动扩展，退出后恢复原尺寸；CyberChef 使用这种方式在原窗口展示三栏。

```html
<script>
  orbit.onPluginEnter(({ code, type, payload }) => {
    document.querySelector('#input').value = typeof payload === 'string' ? payload : ''
  })
  // 用 Search 的主输入框作为插件的输入框
  orbit.setSubInput((text) => render(text), '输入内容…')
</script>
```

> 小技巧：在 `index.html` 中引入 `../_shared/orbit-plugin.css` 只对内置插件有效；自己的插件请自带样式。推荐跟随系统深浅色：`@media (prefers-color-scheme: dark) {...}`。

### list：在搜索框里直接出列表

无需写页面。进入后主输入框变成插件输入框，每次输入都会调用脚本的 `search`，结果以列表展示；回车调用 `select`。

```js
// script.js
module.exports = {
  features: {
    emoji: {
      search(query, api, ctx) {
        return [{ title: '😀', description: 'grinning', data: '😀' }]
      },
      select(item, api, ctx) {
        api.pasteText(item.data) // 粘贴回原应用；不写 select 时默认复制 item.data
      }
    }
  }
}
```

`select` 返回 `false` 或 `{ keepOpen: true }` 时窗口保持打开。

### inline：直接给答案

用户在主搜索框输入时，查询匹配 `feature.match` 正则，就调用 `search`，把前 3 条结果以「答案卡片」显示在最顶部（计算器、时间戳转换就是这样做的）。脚本需在 600ms 内返回。

```json
{ "code": "ts", "explain": "时间戳转换", "mode": "inline", "match": "^\\d{10}(\\d{3})?$", "cmds": [] }
```

### none：执行即走

回车后调用脚本的 `enter(payload, api, ctx)`，不显示任何界面，适合「锁屏」「打开网址」这类动作。

## 5. script.js 中的 api

脚本运行在主进程（Node 环境，可以 `require` Node 内置模块）。每个钩子都会收到 `api`：

| API | 说明 |
| --- | --- |
| `api.plugin` | `{ id, dir, dataDir }`，`dataDir` 是插件专属的持久目录 |
| `api.copyText(text)` / `api.readText()` | 读写剪贴板文本 |
| `api.readImage()` / `api.copyImage(dataURL或路径)` | 读写剪贴板图片 |
| `api.pasteText(text)` | 隐藏 Orbit 并把文本粘贴到之前的前台应用（需要辅助功能权限） |
| `api.openExternal(url)` / `api.openPath(p)` / `api.showItemInFolder(p)` | 打开网址 / 文件 |
| `api.notify(title, body)` | 系统通知 |
| `api.hideMainWindow()` | 隐藏 Search |
| `api.redirect(pluginId, code, payload)` | 跳转到另一个插件功能 |
| `api.fetch(url, init)` | Node 原生 fetch |
| `api.ai.chat({ messages, system, temperature }, onDelta)` | 调用用户配置的大模型，返回完整文本，`onDelta` 接收流式片段 |
| `api.ocr(dataURL或路径或Buffer)` | macOS 本地 OCR，返回 `{ text, lines }` |
| `api.exec(cmd, args, { timeout })` | 执行命令，返回 `{ stdout, stderr, code }` |
| `api.download(url, dest, onProgress)` / `api.unzip(zip, dir)` | 下载与解压 |
| `api.db.get/set/remove/all` | 插件私有的 KV 存储（JSON 持久化） |

`methods` 导出的函数可以在 UI 页面里用 `orbit.invoke('方法名', ...参数)` 调用，适合把需要 Node 能力的逻辑放到脚本里：

```js
module.exports = {
  methods: {
    async readFileHead(path) {
      return require('fs').readFileSync(path, 'utf8').slice(0, 1000)
    }
  },
  onLoad(api) { /* 插件加载时调用一次 */ }
}
```

## 6. 页面中的 window.orbit

| API | 说明 |
| --- | --- |
| `onPluginEnter(cb)` | 进入插件时回调 `{ code, type, payload }`（type 为 `text` / `img` / `files` …） |
| `setSubInput(onChange, placeholder, onKey?)` | 把主搜索框作为插件输入框；`onKey` 接收 `Enter`/`ArrowUp`/`ArrowDown` |
| `setSubInputValue(v)` / `removeSubInput()` | 设置 / 移除子输入框 |
| `setHeight(px)` | 调整高度 |
| `hideMainWindow()` / `outPlugin()` | 隐藏窗口 / 退出插件回到搜索 |
| `redirect(pluginId, code, payload)` | 跳到其他插件 |
| `copyText` / `copyImage` / `readText` / `readImage` / `pasteText` | 剪贴板 |
| `notify(title, body)` | 通知 |
| `openExternal(url)` / `openPath(p)` / `showItemInFolder(p)` | 打开 |
| `getPath('data'|'plugin'|'home'|'downloads'|'desktop'|'documents'|'temp')` | 常用目录 |
| `pathForFile(file)` | 拖入的 `File` 对象 → 本地路径 |
| `http(url, init)` | 由主进程代发 HTTP 请求（无 CORS 限制），返回 `{ status, ok, headers, text }` |
| `ai.available()` / `ai.chat(opts, onDelta)` | 大模型 |
| `ocr(image)` / `screenCapture()` | 本地 OCR / 交互式截图 |
| `db.get/set/remove/all` | 插件私有存储 |
| `invoke(name, ...args)` | 调用 script.js 的 `methods` |
| `openSettings(section)` | 打开 Orbit 设置，例如 `'ai'` |

## 7. 快捷键直达

任何 feature 都可以在 **设置 → Search → 功能快捷键** 绑定全局快捷键。按下时 Orbit 会读取当前选中的文本（或剪贴板）作为 payload 直接进入该功能，例如「⌥⇧T 划词翻译」「⌥⇧O 截图 OCR」。

## 8. 把现成的网页工具变成插件

很多工具本身就是网页，三行配置就能包装（`examples/plugins/regex101`）：

```json
{
  "id": "regex101",
  "name": "Regex101",
  "icon": "lucide:Regex",
  "main": "https://regex101.com/",
  "height": 560,
  "features": [{ "code": "open", "explain": "正则表达式测试", "cmds": ["regex", "正则"] }]
}
```

离线工具（如 CyberChef）可以把静态文件放进插件目录，`main` 指向本地 html。内置的 CyberChef 插件演示了「首次使用时下载离线包到 `dataDir`」的做法，可以参考 `resources/plugins/cyberchef`。

## 9. 调试

- UI 插件：Search 顶栏的「虫子」按钮打开 DevTools。
- 脚本：`console.log` 输出在启动 Orbit 的终端（`npm run dev`）里；脚本抛出的错误会显示在 **设置 → 插件** 对应条目下。
- 修改 `plugin.json` 或 `script.js` 后需要「重新加载」；修改 `index.html` 只需在插件页面里 `⌘R`。
