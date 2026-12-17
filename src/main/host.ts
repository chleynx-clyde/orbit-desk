// 宿主动作注册表：避免插件/搜索模块与窗口模块之间的循环依赖
import type { ModuleId, PluginEnterPayload } from '@shared/types'

export const host = {
  hideSearch: (_restoreFocus?: boolean): void => {},
  showSearch: (_query?: string): void => {},
  openModule: (_id: ModuleId): void => {},
  enterFeature: (_e: Omit<PluginEnterPayload, 'feature'>): void => {},
  exitPlugin: (): void => {},
  pasteText: async (_text: string): Promise<void> => {},
  pasteImage: async (_path: string): Promise<void> => {},
  openSettings: (_section?: string): void => {},
  toggleBall: (): void => {},
  quit: (): void => {}
}
