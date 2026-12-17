// 主进程与渲染进程共享的类型定义

/** 图标描述：
 *  - `lucide:Search`   内置线性图标
 *  - `emoji:🔍`        Emoji
 *  - `img:/abs/path`   本地图片（会通过 orbit://file 协议加载）
 *  - `url:https://...` 远程/协议地址
 */
export type IconSpec = string

export type ModuleId = 'search' | 'life' | 'stash'

export interface ModuleConfig {
  id: ModuleId
  name: string
  icon: IconSpec
  color: string
  shortcut: string
  enabled: boolean
}

export interface BallSettings {
  visible: boolean
  image: string | null
  size: number
  idleOpacity: number
  edgeDock: boolean
  position: { x: number; y: number } | null
  docked: 'left' | 'right' | null
  clickAction: ModuleId | 'menu'
  hoverDelay: number
  showLabels: boolean
}

export interface FeatureHotkey {
  pluginId: string
  code: string
  shortcut: string
  label: string
}

export interface AIProvider {
  id: string
  name: string
  baseURL: string
  apiKey: string
  models: string[]
  defaultModel: string
}

export interface AgentToolPermissions {
  readRecords: boolean
  writeRecords: boolean
  skills: boolean
  reviews: boolean
}

export interface Agent {
  id: string
  name: string
  avatar: string
  description: string
  systemPrompt: string
  providerId: string
  model: string
  temperature: number
  tools: AgentToolPermissions
  /** 自动把最近 N 天的记录摘要注入上下文（0 = 不注入） */
  contextDays: number
  builtin?: boolean
}

export interface Settings {
  version: number
  general: {
    launchAtLogin: boolean
    dockIcon: 'auto' | 'always' | 'never'
    theme: 'system' | 'light' | 'dark'
  }
  ball: BallSettings
  modules: ModuleConfig[]
  shortcuts: {
    toggleBall: string
  }
  featureHotkeys: FeatureHotkey[]
  search: {
    maxResults: number
    showRecent: boolean
    keepQuerySeconds: number
    hideOnBlur: boolean
  }
  ai: {
    providers: AIProvider[]
    defaultProviderId: string
    agents: Agent[]
    defaultAgentId: string
  }
  stash: {
    clipboardEnabled: boolean
    maxItems: number
    pasteOnSelect: boolean
    ignoreApps: string[]
  }
  plugins: {
    disabled: string[]
    devPaths: string[]
  }
}

// ---------------- 插件 ----------------

export type CmdSpec =
  | string
  | { type: 'regex'; label: string; match: string; minLength?: number; maxLength?: number }
  | { type: 'over'; label: string; minLength?: number; maxLength?: number; exclude?: string }
  | { type: 'img'; label: string }
  | { type: 'files'; label: string; extensions?: string[]; fileType?: 'file' | 'directory' }

export type FeatureMode = 'ui' | 'list' | 'inline' | 'none'

export interface PluginFeature {
  code: string
  explain: string
  icon?: IconSpec
  cmds: CmdSpec[]
  mode?: FeatureMode
  /** inline 模式：仅当查询匹配此正则时才调用脚本 */
  match?: string
  /** ui 模式：覆盖入口，支持 {{payload}} {{payload_base64}} 模板 */
  entry?: string
  placeholder?: string
}

export interface PluginManifest {
  id: string
  name: string
  version?: string
  description?: string
  author?: string
  icon?: IconSpec
  /** UI 入口：相对路径的 html 或 http(s) 地址 */
  main?: string
  /** Node 侧脚本（CommonJS），可提供 list/inline 结果与 methods */
  script?: string
  /** UI 期望宽度；实际显示不超过屏幕可用宽度 */
  width?: number
  height?: number
  features: PluginFeature[]
}

export interface PluginInfo {
  id: string
  name: string
  version: string
  description: string
  author: string
  icon: string
  dir: string
  source: 'builtin' | 'user' | 'dev'
  enabled: boolean
  hasUI: boolean
  hasScript: boolean
  features: PluginFeature[]
  error?: string
}

export interface ListItem {
  title: string
  description?: string
  icon?: string
  badge?: string
  data?: unknown
}

// ---------------- 搜索 ----------------

export type SearchAction =
  | { type: 'app'; path: string }
  | { type: 'feature'; pluginId: string; code: string; payload: unknown; cmdType: string }
  | { type: 'inline'; pluginId: string; code: string; item: ListItem }
  | { type: 'command'; id: string }
  | { type: 'snippet'; id: string }
  | { type: 'list-item'; pluginId: string; code: string; item: ListItem }

export interface SearchResult {
  id: string
  /** answer 内联答案 / best 最佳匹配 / actions 对文本执行 / snippets 片段 / recent 最近使用 / list 插件列表 */
  group: 'answer' | 'best' | 'actions' | 'snippets' | 'recent' | 'list'
  kind: 'app' | 'feature' | 'command' | 'inline' | 'snippet' | 'list-item'
  title: string
  subtitle?: string
  icon?: string
  badge?: string
  score: number
  action: SearchAction
  /** 匹配到的字符下标，用于高亮 */
  highlight?: number[]
}

export interface SearchContext {
  query: string
  /** 剪贴板图片（dataURL），存在时可匹配 img 类型的指令 */
  image?: string | null
  files?: string[]
}

export interface PluginEnterPayload {
  pluginId: string
  code: string
  type: string
  payload: unknown
  feature: PluginFeature
}

// ---------------- Life ----------------

export type RecordType = 'diary' | 'work' | 'learn' | 'life' | 'idea'

export interface RecordVersion {
  title: string
  content: string
  savedAt: number
}

export interface LifeRecord {
  id: string
  type: RecordType
  title: string
  content: string
  tags: string[]
  date: string // YYYY-MM-DD
  mood?: number // 1-5
  createdAt: number
  updatedAt: number
  versions: RecordVersion[]
  source?: 'manual' | 'agent' | 'quick'
}

export interface Skill {
  id: string
  name: string
  category: string
  level: number // 1-5
  note: string
  evidence: string[] // record ids
  updatedAt: number
}

export type ReviewKind = 'daily' | 'weekly' | 'monthly' | 'custom'

export interface Review {
  id: string
  kind: ReviewKind
  title: string
  from: string
  to: string
  content: string
  createdAt: number
  updatedAt: number
}

export interface ToolCallInfo {
  id: string
  name: string
  arguments: string
  result?: string
  status: 'running' | 'done' | 'error'
}

export interface ChatAttachment {
  name: string
  path?: string
  chars: number
  text: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  reasoning?: string
  toolCalls?: ToolCallInfo[]
  attachments?: ChatAttachment[]
  createdAt: number
  editedAt?: number
  error?: string
}

export interface Conversation {
  id: string
  title: string
  agentId: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
  pinned?: boolean
}

export interface ChatStreamEvent {
  conversationId: string
  messageId: string
  type: 'start' | 'delta' | 'reasoning' | 'tool-start' | 'tool-end' | 'done' | 'error'
  content?: string
  tool?: ToolCallInfo
  error?: string
}

// ---------------- Stash ----------------

export interface ClipItem {
  id: string
  kind: 'text' | 'image' | 'files'
  text?: string
  image?: string // 文件路径
  files?: string[]
  size?: { width: number; height: number }
  app?: string
  pinned: boolean
  createdAt: number
}

export interface ShelfItem {
  id: string
  path: string
  name: string
  isDir: boolean
  size: number
  addedAt: number
}

export interface Snippet {
  id: string
  title: string
  content: string
  keyword: string
  createdAt: number
  updatedAt: number
}

// ---------------- 悬浮球布局 ----------------

export interface BallLayout {
  expanded: boolean
  /** 球心在窗口内的坐标 */
  cx: number
  cy: number
  /** 扇形展开的中心角度（弧度，屏幕坐标系） */
  angle: number
  docked: 'left' | 'right' | null
  dragging: boolean
}
