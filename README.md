# Orbit

Orbit 是一款 macOS 桌面工具：从屏幕边缘的一张小唱片，或用全局快捷键，打开搜索启动器、工作记录和剪贴板。**不用配置模型或 API Key，也能启动应用、查离线命令、写记录和管理剪贴板。**

![在 Orbit Search 中输入 wx，以拼音首字母找到企业微信](docs/screenshots/search.png)

## 从哪里开始

| 想做什么 | 默认快捷键 | 用法 |
| --- | --- | --- |
| **Search**：启动应用、运行插件 | `⌥ Space` | 输入应用名或拼音首字母；输入算式直接看结果。搜索「命令速查」可离线查 Linux、Python 和 CTF 工具文档。 |
| **Life**：留下工作记录与日记 | `⌥ ⇧ L` | 用 Markdown 写记录、查看或恢复历史版本。配置模型后，可把记录整理成周报，或与 Agent 讨论选中的文档。 |
| **Stash**：暂存复制过的内容 | `⌥ ⇧ V` | 找回文本、图片与文件路径，置顶常用项；拖文件到悬浮球可放进文件架，原文件不会被复制。 |

`⌥` 是 Option，`⇧` 是 Shift。将鼠标移到悬浮球上也能展开这三个入口。在「设置 → 悬浮球」选择图片即可替换唱片封面；开启 macOS 的「减少动态效果」会停止旋转。

## 安装

Orbit 面向 **macOS**，可分别构建 Apple Silicon 和 Intel 安装包。如果本仓库的 **Releases** 已提供 DMG，请在「关于本机」确认芯片类型：M 系列选 `arm64.dmg`，Intel 选 `x64.dmg`。打开 DMG，将 `Orbit.app` 拖到「应用程序」，启动后按 `⌥ Space`。如果没有发布包，使用下面的源码启动步骤。

本项目的本地打包配置不启用 Apple 公证。若系统提示无法验证开发者，请先核对下载来源和发布者提供的校验值；也可以从源码构建。无需关闭系统的安全检查。

## 从源码运行

在 macOS 上准备 **Node.js 24 LTS（含 npm）** 和 **Xcode Command Line Tools**。若尚未安装 Apple 工具链，先运行 `xcode-select --install`。克隆或下载本仓库后，在包含 `package.json` 的目录执行：

```sh
npm ci                 # 使用已提交的锁文件；首次安装会下载 Electron
npm run build:helper   # 用 Swift 编译 OCR、剪贴板监听等功能依赖的原生助手
npm run dev            # 启动开发版；用菜单栏图标或快捷键打开
```

检查或打包：

```sh
npm run typecheck                # 检查主进程和渲染进程类型
npm run build                    # 构建主进程、preload 和界面
npm run build:mac -- --publish never  # 为当前 Mac 架构生成 DMG，不上传
npm run build:mac:intel          # 生成 Intel x64 DMG，可在 Apple Silicon 上交叉打包
```

安装包位于 `dist/`。只需要 `.app` 时可以使用 `npm run build:unpack`。项目使用 Electron、React、TypeScript 和 Swift；离线速查的资料已随源码提供，运行插件无需重新抓取文档。

## 插件

- **本机工具**：计算器、JSON 格式化、编码与哈希、Spotlight 文件搜索、Vision OCR、离线命令速查。CyberChef 首次需要下载或导入官方离线包，之后可以在 Search 窗口中使用。
- **联网工具**：翻译、网页搜索、问 AI。模型可在设置中配置为兼容 OpenAI 接口的服务，包括本机运行的 Ollama。
- **开发自己的插件**：从 [插件开发指南](docs/PLUGIN_GUIDE.md) 和 [示例插件](examples/plugins/) 开始。在「设置 → 插件」导入目录或 ZIP，也可挂载开发目录。**只安装你信任的插件**：带 `script.js` 的插件运行在主进程，可使用 Node.js 读写文件或访问网络。

## 数据、联网与系统权限

- **存储**：在「设置 → 通用 → 数据目录」可打开实际目录。打包版通常使用 `~/Library/Application Support/Orbit/`。记录、对话和剪贴板历史保存在本机；若配置了 API Key，它随设置保存在本地 `settings.json`，请勿分享该文件或把整个数据目录上传到 Issue。
- **剪贴板**：默认记录，最多保留 **300 条未置顶记录**，按条数而非天数淘汰。置顶记录不计入上限。在「设置 → Stash」可以关闭记录、调整上限或指定忽略的应用。
- **联网**：在线翻译会把待译文本发送给翻译服务。使用 AI 时，所选模型服务会收到对应请求，包括依配置加入的对话、记录或附件内容。打开网页搜索、外部资料或下载 CyberChef 也需要网络。
- **macOS 权限**：划词读取、自动粘贴依赖「辅助功能」；截图 OCR 依赖「屏幕录制」。只在使用相应功能时授权；普通搜索不要求这两项权限。

## 参与开发

欢迎提交 Issue 或 Pull Request。报告问题时请写明 **macOS 版本、芯片类型、Orbit 版本、复现步骤和实际结果**；截图或日志中请遮盖剪贴板、聊天内容、文件路径及密钥。插件问题请附插件名和版本。

| 路径 | 内容 |
| --- | --- |
| [`src/main`](src/main)、[`src/preload`](src/preload)、[`src/renderer`](src/renderer) | Electron 主进程、窗口桥接与 React 界面 |
| [`native`](native) | macOS Swift 助手源码 |
| [`resources/plugins`](resources/plugins) | 内置插件及其本地资源 |
| [`examples/plugins`](examples/plugins) | 可单独导入的插件示例 |

## 许可证与署名

Orbit 自有代码使用 [MIT 许可证](LICENSE)。第三方资料保留各自的许可证：命令速查的 tldr 页面使用 CC BY 4.0，Python 文档使用 PSF License v2（其中的代码示例另可按 0BSD 使用），详见[来源、修改说明及随包许可](resources/plugins/command-reference/SOURCES.md)。界面及部分插件图标使用 [Lucide / Feather](resources/licenses/lucide.txt)。[CyberChef](https://github.com/gchq/CyberChef) 是 GCHQ 的独立开源项目，其离线程序由用户另行获取。
