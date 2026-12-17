# 离线资料来源与授权

此插件将参考资料随 `command-reference.zip` 一起分发。**打开、浏览、全文搜索和复制示例不需要联网**；仅用户主动点击“打开原始出处”时才会打开外部浏览器。插件不运行任何示例命令，不下载依赖，不调用远程 API。

## Linux / CTF：tldr-pages

- 项目：https://github.com/tldr-pages/tldr
- 固定快照：`2dfc10d53e480521cb686c3ef467c4ff6f3f13d1`，从该快照的英文 `pages/common` 与 `pages/linux` 导入。
- 本地内容保留完整的原始 Markdown 页面；部分安全工具页面归入 CTF 分类，来源 URL 随每条记录提供。
- 著作权归 **tldr-pages team and contributors**（Copyright © 2014–present）。内容许可 **CC BY 4.0**：https://creativecommons.org/licenses/by/4.0/ 。完整许可和署名说明参见包内 `TLDR_LICENSE.md`。
- 加工仅限于 JSON 封装、提取标题/摘要/搜索索引与按类别展示；没有将页面文字冒充 Orbit 原创。

## Python：官方离线文本手册

- 项目：https://docs.python.org/3/archives/python-3.15-docs-text.zip
- 使用 Python 3.15 的官方 `library`、`tutorial`、`howto` 纯文本页面；内容原样保留并为全文搜索建立索引。旧版本的 API 可能不同，请以项目实际 Python 版本为准。
- Python 软件及文档 © 2001 Python Software Foundation. All Rights Reserved. 文档使用 **Python Software Foundation License Version 2**；Python 文档内代码示例同时可按 Zero-Clause BSD 许可证使用。完整官方许可文本见包内 `PYTHON_LICENSE.txt`，在线说明：https://docs.python.org/3/license.html 。
- 转换仅限于将官方 UTF-8 文档嵌入 JSON 数据文件并提取标题/摘要；不声称官方文档由 Orbit 维护。

## Orbit 自编 CTF 速查

- 包内 `commands.js` 的中文说明、范例与注意事项由 Orbit 编写。每条相关卡片附有工具官方手册或进一步阅读链接；这些链接不代表将其网站资料复制到离线包内。
- [CTF Wiki](https://github.com/ctf-wiki/ctf-wiki) 采用 CC BY-NC-SA 4.0，**没有将它的文章复制进此插件**；如需阅读其完整教程，请另按原项目许可取得副本。
- 某些系统命令以及第三方工具未随插件安装；卡片是速查资料，不是可执行程序。
