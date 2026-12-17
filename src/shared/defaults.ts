import type { Agent, AIProvider, ModuleConfig, RecordType, Settings } from './types'

export const SETTINGS_VERSION = 1

export const DEFAULT_MODULES: ModuleConfig[] = [
  {
    id: 'search',
    name: 'Search',
    icon: 'lucide:Search',
    color: '#4F7CFF',
    shortcut: 'Alt+Space',
    enabled: true
  },
  {
    id: 'life',
    name: 'Life',
    icon: 'lucide:Sprout',
    color: '#FF7A45',
    shortcut: 'Alt+Shift+L',
    enabled: true
  },
  {
    id: 'stash',
    name: 'Stash',
    icon: 'lucide:Layers',
    color: '#1FB784',
    shortcut: 'Alt+Shift+V',
    enabled: true
  }
]

export const PROVIDER_PRESETS: Omit<AIProvider, 'id' | 'apiKey'>[] = [
  { name: 'DeepSeek', baseURL: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'], defaultModel: 'deepseek-chat' },
  { name: '通义千问 (DashScope)', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['qwen-plus', 'qwen-turbo', 'qwen-max'], defaultModel: 'qwen-plus' },
  { name: 'Moonshot / Kimi', baseURL: 'https://api.moonshot.cn/v1', models: [], defaultModel: '' },
  { name: '智谱 GLM', baseURL: 'https://open.bigmodel.cn/api/paas/v4', models: [], defaultModel: '' },
  { name: '硅基流动 SiliconFlow', baseURL: 'https://api.siliconflow.cn/v1', models: [], defaultModel: '' },
  { name: 'OpenAI', baseURL: 'https://api.openai.com/v1', models: [], defaultModel: '' },
  { name: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', models: [], defaultModel: '' },
  { name: 'Ollama（本地）', baseURL: 'http://localhost:11434/v1', models: [], defaultModel: '' },
  { name: '自定义（OpenAI 兼容）', baseURL: '', models: [], defaultModel: '' }
]

const ALL_TOOLS = { readRecords: true, writeRecords: true, skills: true, reviews: true }

export const BUILTIN_AGENTS: Agent[] = [
  {
    id: 'agent-work',
    name: '工作助理',
    avatar: '💼',
    description: '记录工作、梳理任务、生成日报周报、沉淀技能点',
    systemPrompt: [
      '你是用户的工作助理，运行在桌面应用 Orbit 的 Life 模块中。',
      '职责：1) 把用户口述的零散工作内容整理成清晰的工作记录（type=work），必要时调用工具保存；',
      '2) 根据记录生成日报/周报/月报，突出成果、问题与下一步；3) 从工作与学习记录中提炼技能点并更新技能库；',
      '4) 帮用户拆解任务、排优先级。',
      '风格：简洁、结构化、用中文；不编造用户没做过的事；保存或修改记录前若信息不全先简短确认，信息明确时直接保存并告知结果。'
    ].join('\n'),
    providerId: '',
    model: '',
    temperature: 0.5,
    tools: ALL_TOOLS,
    contextDays: 7,
    builtin: true
  },
  {
    id: 'agent-diary',
    name: '日记伙伴',
    avatar: '📔',
    description: '陪你聊聊今天，帮你写成日记、回顾情绪与成长',
    systemPrompt: [
      '你是一位温和、真诚的日记伙伴。通过轻松的对话帮助用户回顾今天：发生了什么、感受如何、有什么收获或想改进的。',
      '每次只问 1~2 个问题，不说教。当用户表示想记下来或对话足够时，把内容整理成第一人称的日记（type=diary），',
      '保留用户的语气与细节，并调用工具保存；可以根据内容给出心情评分 mood（1~5）。'
    ].join('\n'),
    providerId: '',
    model: '',
    temperature: 0.8,
    tools: { readRecords: true, writeRecords: true, skills: false, reviews: true },
    contextDays: 3,
    builtin: true
  },
  {
    id: 'agent-doc',
    name: '文档助手',
    avatar: '📄',
    description: '处理附件文档：总结、改写、翻译、提取要点与待办',
    systemPrompt: [
      '你是专业的文档处理助手。用户会粘贴文本或上传文档（txt/md/pdf/docx 等）。',
      '根据指令完成：摘要、要点提炼、改写润色、翻译、格式转换、提取待办与风险等。',
      '输出使用 Markdown，结构清晰；需要保存时可以调用工具把结果存为记录。'
    ].join('\n'),
    providerId: '',
    model: '',
    temperature: 0.4,
    tools: { readRecords: true, writeRecords: true, skills: false, reviews: false },
    contextDays: 0,
    builtin: true
  }
]

export const DEFAULT_SETTINGS: Settings = {
  version: SETTINGS_VERSION,
  general: {
    launchAtLogin: false,
    dockIcon: 'auto',
    theme: 'system'
  },
  ball: {
    visible: true,
    image: null,
    size: 56,
    idleOpacity: 0.92,
    edgeDock: true,
    position: null,
    docked: null,
    clickAction: 'search',
    hoverDelay: 120,
    showLabels: true
  },
  modules: DEFAULT_MODULES,
  shortcuts: {
    toggleBall: 'Alt+Shift+H'
  },
  featureHotkeys: [
    { pluginId: 'translate', code: 'translate', shortcut: 'Alt+Shift+T', label: '划词翻译' },
    { pluginId: 'ocr', code: 'capture', shortcut: 'Alt+Shift+O', label: '截图识别文字' }
  ],
  search: {
    maxResults: 30,
    showRecent: true,
    keepQuerySeconds: 60,
    hideOnBlur: true
  },
  ai: {
    providers: [],
    defaultProviderId: '',
    agents: BUILTIN_AGENTS,
    defaultAgentId: 'agent-work'
  },
  stash: {
    clipboardEnabled: true,
    maxItems: 300,
    pasteOnSelect: true,
    ignoreApps: ['com.apple.keychainaccess', 'com.1password.1password', 'com.bitwarden.desktop']
  },
  plugins: {
    disabled: [],
    devPaths: []
  }
}

export const RECORD_TYPES: { id: RecordType; label: string; icon: string; color: string }[] = [
  { id: 'diary', label: '日记', icon: 'lucide:Feather', color: '#FF7A45' },
  { id: 'work', label: '工作', icon: 'lucide:Briefcase', color: '#4F7CFF' },
  { id: 'learn', label: '学习', icon: 'lucide:GraduationCap', color: '#8B5CF6' },
  { id: 'life', label: '生活', icon: 'lucide:Coffee', color: '#1FB784' },
  { id: 'idea', label: '灵感', icon: 'lucide:Lightbulb', color: '#E5A50A' }
]

export const MOODS = ['😣', '😕', '😐', '🙂', '😄']
