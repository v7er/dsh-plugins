import React from 'react'
import { createPortal } from 'react-dom'
import { Command } from 'cmdk'
import { FlowView } from './flow-view'
import { jobPanelPlacement } from './jobs-panel'

const h: any = React.createElement
const NS = 'dshEnhance'
const API = '/dsh-enhance/terminals'
/** Re-check a Session folder for Git while a new project may still be running `git init`. */
let sidebarRight: any = null
let shortcutsService: any = null
let layoutService: any = null
let sessionsService: any = null
let workspacesService: any = null
let uiWorkspaceService: any = null
let paletteContext: any = null

    const en = {
      'meta.title': 'Terminal and workspace',
      'meta.description': 'Terminal dock and workspace browser.',
      'dock.new': 'New terminal',
      'dock.close': 'Close terminal',
      'dock.empty': 'No terminal open',
      'dock.missingTtyd': 'ttyd is not installed. Install it with: brew install ttyd',
      'dock.title': 'Terminal',
      'global.title': 'Global',
      'global.collapse': 'Collapse global bar',
      'global.expand': 'Expand global bar',
      'global.split': 'Split global bar',
      'global.newTab': 'New tab',
      'global.closeTab': 'Close tab',
      'global.switch': 'Switch tab',
      'global.noTab': 'No tab open. Press ⌘T to add one.',
      'global.noFocus': 'Focus the global bar first.',
      'global.resize': 'Resize global bar',
      'dock.tabDescription': 'Run commands in a persistent shell beside the conversation.',
      'settings.title': 'dsh-enhance',
      'settings.loading': 'Loading…',
      'settings.customLeftbar': 'Custom workspace browser',
      'settings.customLeftbarHint': 'Replace the shipped sidebar browser.',
      'settings.globalBar': 'Global bar',
      'settings.globalBarHint': 'Bottom bar with terminal and browser tabs.',
      'settings.virtualGroups': 'Virtual groups',
      'settings.virtualGroupsHint': 'Group workspaces from groups.json.',
      'settings.splitPanes': 'Split panes',
      'settings.splitPanesHint': 'Allow two panes in the global bar.',
      'settings.reload': 'Reload the page to apply changes.',
      'pins.title': 'Model pins',
      'pins.hint': 'Pinned models sort first in their own provider group in the model picker. Nothing is sent to a provider.',
      'pins.search': 'Search models',
      'pins.loading': 'Loading models…',
      'pins.empty': 'No models match.',
      'pins.failed': 'Could not save pins. Try again.',
      'pins.pinned': 'Pinned',
      'settings.statusbar': 'Status bar',
      'settings.statusbarHint': 'Session status line above the global bar. Segments: config.json statusbarSegments.',
      'settings.rightbar': 'Enhance right sidebar',
      'settings.rightbarHint': 'Green focus ring around the right sidebar.',
      'settings.flow': 'Flow view',
      'settings.flowHint': 'Graph of the current turn in the conversation.',
      'statusbar.label': 'Session status',
      'statusbar.openPath': 'Open folder',
      'statusbar.noSession': 'No session',
      'statusbar.running': 'Running',
      'statusbar.runningCount': '{count} running',
      'statusbar.waiting': 'Waiting',
      'statusbar.done': 'Done',
      'statusbar.idle': 'Idle',
      'jobs.title': 'Background jobs',
      'jobs.count': 'Jobs {count}',
      'jobs.empty': 'No background jobs running',
      'jobs.closePanel': 'Close job list',
      'jobs.closeJob': 'Stop',
      'jobs.closeJobConfirm': 'Confirm stop',
      'jobs.closeJobTitle': 'Stop job: {label}',
      'jobs.closeFailed': 'Could not stop this job',
      'jobs.showOutput': 'Show output',
      'jobs.hideOutput': 'Hide output',
      'jobs.outputLabel': 'Output of {label}',
      'jobs.outputEmpty': 'No output yet',
      'jobs.outputGap': 'Earlier output was dropped',
      'jobs.status.running': 'Running',
      'jobs.status.stopping': 'Stopping',
      'jobs.status.completed': 'Completed',
      'jobs.status.killed': 'Closed',
      'jobs.status.failed': 'Failed',
      'browser.title': 'Workspaces',
      'browser.search': 'Search workspaces',
      'browser.newSession': 'New session',
      'browser.rename': 'Rename workspace',
      'browser.renamePrompt': 'Workspace name',
      'browser.delete': 'Delete workspace',
      'browser.deleteConfirm': 'Remove "{title}" from the sidebar? Files and sessions stay.',
      'browser.deleteSession': 'Delete session',
      'browser.deleteRunning': 'This session is running. Stop its work and remove it from the list?',
      'browser.clearSessions': 'Clear all sessions',
      'browser.clearSessionsConfirm': 'Clear {count} non-running sessions from the sidebar? Files and logs stay.',
      'browser.collapseAll': 'Collapse all (keep running)',
      'browser.focus': 'Focus',
      'browser.unfocus': 'Unfocus',
      'browser.more': 'More',
      'browser.changeIcon': 'Change icon',
      'browser.uploadLogo': 'Upload logo…',
      'browser.logoTooLarge': 'Pick an image under 2 MB.',
      'browser.logoEndpointMissing': 'Logo upload needs a DSH restart.',
      'browser.empty': 'No workspaces',
      'browser.newGroup': 'New group',
      'browser.groupName': 'Group name',
      'browser.renameGroup': 'Rename group',
      'browser.addFolder': 'Add folder…',
      'browser.deleteGroup': 'Delete group',
      'browser.deleteGroupConfirm': 'Delete group "{title}"? Its workspaces stay in the sidebar.',
      'browser.ungroupDrop': 'Drop here to remove from group',
      'header.back': 'Back to the previous panel',
      'header.project': 'Project',
      'header.rightbar': 'Toggle the right sidebar',
      'flow.title': 'Flow',
      'flow.turn': 'Turn {turn}',
      'flow.plan': 'Plan',
      'flow.planning': 'Planning',
      'flow.verify': 'Verify',
      'flow.work': 'Work',
      'flow.noPlan': 'No plan recorded',
      'flow.thinking': 'Thinking',
      'flow.response': 'Response',
      'flow.tool': 'Tool',
      'flow.user': 'You',
      'flow.steering': 'Steering',
      'flow.context': 'Context',
      'flow.error': 'Error',
      'flow.compaction': 'Compaction',
      'flow.command': 'Command',
      'flow.retry': 'Retry',
      'flow.running': 'Running',
      'flow.done': 'Done',
      'flow.failed': 'Failed',
      'flow.live': 'Live',
      'flow.waiting': 'Waiting for the turn',
      'flow.empty': 'No turn yet',
      'flow.emptyHint': 'Send a prompt. Thinking, plan, tool calls, and the response appear here as they happen.',
      'flow.unavailable': 'Trajectory data unavailable',
      'flow.unavailableHint': 'The built-in Trajectory view is not loaded in this profile.',
      'flow.controls': 'Graph controls',
      'flow.zoomIn': 'Zoom in',
      'flow.zoomOut': 'Zoom out',
      'flow.fitView': 'Fit graph',
      'flow.node': 'Turn event',
      'flow.edge': 'Event link',
      'flow.clarify': 'Clarify / verify',
      'flow.problem': 'Problem {label}',
      'flow.phase.capture': 'Capture',
      'flow.phase.thinking': 'Thinking',
      'flow.phase.verify': 'Verify',
      'flow.phase.planning': 'Planning',
      'flow.phase.coding': 'Coding',
      'flow.phase.testing': 'Testing',
      'flow.phase.response': 'Resolve',
      'flow.phase.tools': 'Tools',
      'flow.phase.other': 'Other',
      'flow.prompt': 'Prompt',
      'flow.noPrompt': 'No prompt recorded',
      'flow.noDetail': 'No detail recorded',
      'flow.noResult': 'No result recorded',
      'flow.pending': 'Pending',
      'flow.streaming': 'Streaming',
      'flow.interrupted': 'Interrupted',
      'flow.args': 'Arguments',
      'flow.result': 'Result',
      'flow.detail': 'Detail',
      'flow.summary': 'Open turn summary',
      'flow.close': 'Close detail',
      'flow.task': 'Task',
      'flow.selectTurn': 'Select turn',
      'flow.mock': 'Mock',
      'command.search': 'Search subcommands',
      'command.empty': 'No subcommands',
      'command.noResults': 'No matching subcommand',
      'command.groupOpen': 'Open',
      'command.groupHost': 'Host',
      'command.terminal': 'New terminal',
      'command.terminalDetail': 'Open a shell tab in the global bar',
      'command.status': 'Status',
      'command.statusDetail': 'Show ttyd, terminal, and editor availability',
      'command.config': 'Config',
      'command.configDetail': 'Show the plugin configuration',
      'command.noSession': 'This session is not ready yet.',
      'command.noCommand': 'The host does not offer /enhance.',
      'palette.title': 'Command palette',
      'palette.placeholder': 'Search sessions, workspaces, and commands…',
      'palette.close': 'Close command palette',
      'palette.empty': 'No matching command',
      'palette.groupActions': 'Actions',
      'palette.groupPanels': 'Panels',
      'palette.groupSessions': 'Sessions',
      'palette.groupWorkspaces': 'Workspaces',
      'palette.newChat': 'New chat',
      'palette.newChatDetail': 'Start a blank conversation',
      'palette.newTerminal': 'New terminal',
      'palette.newTerminalDetail': 'Open a shell tab in the global bar',
      'palette.toggleSidebar': 'Toggle workspace sidebar',
      'palette.toggleSidebarDetail': 'Show or hide the left sidebar',
      'palette.toggleRightbar': 'Toggle right sidebar',
      'palette.toggleRightbarDetail': 'Show or hide the right sidebar',
      'palette.focusAsk': 'Focus the composer',
      'palette.focusAskDetail': 'Return the keyboard to the message box',
      'palette.focusVoicing': 'Focus Voicing AI',
      'palette.focusVoicingDetail': 'Jump to the voice window input',
    }

    const zh = {
      'meta.title': '终端与工作区',
      'meta.description': '终端停靠栏、工作区浏览器，以及带编辑器标签的 Git 分栏视图。',
      'dock.new': '新建终端',
      'dock.close': '关闭终端',
      'dock.empty': '没有打开的终端',
      'dock.missingTtyd': '未安装 ttyd。请运行：brew install ttyd',
      'dock.title': '终端',
      'global.title': '全局',
      'global.collapse': '收起全局栏',
      'global.expand': '展开全局栏',
      'global.split': '拆分全局栏',
      'global.newTab': '新建标签',
      'global.closeTab': '关闭标签',
      'global.switch': '切换标签',
      'global.noTab': '没有标签。按 ⌘T 新建。',
      'global.noFocus': '请先聚焦全局栏。',
      'global.resize': '调整全局栏高度',
      'dock.tabDescription': '在对话旁边的常驻 shell 中运行命令。',
      'settings.title': 'dsh-enhance',
      'settings.loading': '加载中…',
      'settings.customLeftbar': '自定义工作区浏览器',
      'settings.customLeftbarHint': '替换内置的侧边栏浏览器。',
      'settings.globalBar': '全局栏',
      'settings.globalBarHint': '底部栏，包含终端和浏览器标签。',
      'settings.virtualGroups': '虚拟分组',
      'settings.virtualGroupsHint': '从 groups.json 分组工作区。',
      'settings.splitPanes': '分屏',
      'settings.splitPanesHint': '允许全局栏显示两个窗格。',
      'settings.reload': '重新加载页面以应用更改。',
      'pins.title': '模型置顶',
      'pins.hint': '置顶的模型会排在其服务商分组的最前面，便于在模型选择器中快速选中。不会向任何服务商发送数据。',
      'pins.search': '搜索模型',
      'pins.loading': '正在加载模型…',
      'pins.empty': '没有匹配的模型。',
      'pins.failed': '保存置顶失败，请重试。',
      'pins.pinned': '已置顶',
      'settings.statusbar': '状态栏',
      'settings.statusbarHint': '全局栏上方的会话状态行。分段配置见 config.json 的 statusbarSegments。',
      'settings.rightbar': '增强右侧栏',
      'settings.rightbarHint': '右侧栏获得键盘焦点时显示绿色边框。',
      'settings.flow': '流程视图',
      'settings.flowHint': '以图表显示当前轮次。',
      'statusbar.label': '会话状态',
      'statusbar.openPath': '打开文件夹',
      'statusbar.noSession': '没有会话',
      'statusbar.running': '运行中',
      'statusbar.runningCount': '{count} 个运行中',
      'statusbar.waiting': '等待中',
      'statusbar.done': '完成',
      'statusbar.idle': '空闲',
      'jobs.title': '后台任务',
      'jobs.count': '任务 {count}',
      'jobs.empty': '没有正在运行的后台任务',
      'jobs.closePanel': '关闭任务列表',
      'jobs.closeJob': '停止',
      'jobs.closeJobConfirm': '确认停止',
      'jobs.closeJobTitle': '停止任务：{label}',
      'jobs.closeFailed': '无法停止此任务',
      'jobs.showOutput': '显示输出',
      'jobs.hideOutput': '隐藏输出',
      'jobs.outputLabel': '{label} 的输出',
      'jobs.outputEmpty': '暂无输出',
      'jobs.outputGap': '更早的输出已丢弃',
      'jobs.status.running': '运行中',
      'jobs.status.stopping': '正在停止',
      'jobs.status.completed': '已完成',
      'jobs.status.killed': '已关闭',
      'jobs.status.failed': '失败',
      'browser.title': '工作区',
      'browser.search': '搜索工作区',
      'browser.newSession': '新建会话',
      'browser.rename': '重命名工作区',
      'browser.renamePrompt': '工作区名称',
      'browser.delete': '删除工作区',
      'browser.deleteConfirm': '从侧边栏移除“{title}”？文件和会话都会保留。',
      'browser.deleteSession': '删除会话',
      'browser.deleteRunning': '该会话正在运行。停止其工作并从列表中移除？',
      'browser.clearSessions': '清空全部会话',
      'browser.clearSessionsConfirm': '从侧边栏清空 {count} 个未运行的会话？文件和日志会保留。',
      'browser.collapseAll': '全部收起（保留运行中）',
      'browser.focus': '聚焦',
      'browser.unfocus': '取消聚焦',
      'browser.more': '更多',
      'browser.changeIcon': '更换图标',
      'browser.uploadLogo': '上传标志…',
      'browser.logoTooLarge': '请选择小于 2 MB 的图片。',
      'browser.logoEndpointMissing': '标志上传需要重启 DSH。',
      'browser.empty': '没有工作区',
      'browser.newGroup': '新建分组',
      'browser.groupName': '分组名称',
      'browser.renameGroup': '重命名分组',
      'browser.addFolder': '添加文件夹…',
      'browser.deleteGroup': '删除分组',
      'browser.deleteGroupConfirm': '删除分组“{title}”？其中的工作区会保留在侧边栏。',
      'browser.ungroupDrop': '拖到此处从分组中移除',
      'header.back': '返回上一个面板',
      'header.project': '项目',
      'header.rightbar': '显示或收起右侧栏',
      'flow.title': '流程',
      'flow.turn': '第 {turn} 轮',
      'flow.plan': '计划',
      'flow.planning': '计划',
      'flow.verify': '验证',
      'flow.work': '工作',
      'flow.noPlan': '没有记录计划',
      'flow.thinking': '思考',
      'flow.response': '回复',
      'flow.tool': '工具',
      'flow.user': '你',
      'flow.steering': '插话',
      'flow.context': '上下文',
      'flow.error': '错误',
      'flow.compaction': '压缩',
      'flow.command': '命令',
      'flow.retry': '重试',
      'flow.running': '运行中',
      'flow.done': '完成',
      'flow.failed': '失败',
      'flow.live': '实时',
      'flow.waiting': '等待本轮开始',
      'flow.empty': '还没有轮次',
      'flow.emptyHint': '发送提示后，思考、计划、工具调用和回复会实时出现在这里。',
      'flow.unavailable': '轨迹数据不可用',
      'flow.unavailableHint': '当前配置没有加载内置的轨迹视图。',
      'flow.controls': '图表控制',
      'flow.zoomIn': '放大',
      'flow.zoomOut': '缩小',
      'flow.fitView': '适应图表',
      'flow.node': '轮次事件',
      'flow.edge': '事件连线',
      'flow.clarify': '澄清 / 验证',
      'flow.problem': '问题 {label}',
      'flow.phase.capture': '捕获',
      'flow.phase.thinking': '思考',
      'flow.phase.verify': '验证',
      'flow.phase.planning': '计划',
      'flow.phase.coding': '编码',
      'flow.phase.testing': '测试',
      'flow.phase.response': '解决',
      'flow.phase.tools': '工具',
      'flow.phase.other': '其他',
      'flow.prompt': '提示',
      'flow.noPrompt': '没有记录提示',
      'flow.noDetail': '没有记录详情',
      'flow.noResult': '没有记录结果',
      'flow.pending': '待处理',
      'flow.streaming': '流式输出',
      'flow.interrupted': '已中断',
      'flow.args': '参数',
      'flow.result': '结果',
      'flow.detail': '详情',
      'flow.summary': '打开轮次摘要',
      'flow.close': '关闭详情',
      'flow.task': '任务',
      'flow.selectTurn': '选择轮次',
      'flow.mock': '模拟',
      'command.search': '搜索子命令',
      'command.empty': '没有子命令',
      'command.noResults': '没有匹配的子命令',
      'command.groupOpen': '打开',
      'command.groupHost': '主机',
      'command.terminal': '新建终端',
      'command.terminalDetail': '在全局栏中打开一个 shell 标签',
      'command.status': '状态',
      'command.statusDetail': '显示 ttyd、终端和编辑器的可用性',
      'command.config': '配置',
      'command.configDetail': '显示插件配置',
      'command.noSession': '该会话尚未就绪。',
      'command.noCommand': '主机未提供 /enhance。',
      'palette.title': '命令面板',
      'palette.placeholder': '搜索会话、工作区或命令…',
      'palette.close': '关闭命令面板',
      'palette.empty': '没有匹配的命令',
      'palette.groupActions': '操作',
      'palette.groupPanels': '面板',
      'palette.groupSessions': '会话',
      'palette.groupWorkspaces': '工作区',
      'palette.newChat': '新建对话',
      'palette.newChatDetail': '开始一个空白会话',
      'palette.newTerminal': '新建终端',
      'palette.newTerminalDetail': '在全局栏中打开一个 shell 标签',
      'palette.toggleSidebar': '显示或收起左侧栏',
      'palette.toggleSidebarDetail': '切换工作区侧边栏',
      'palette.toggleRightbar': '显示或收起右侧栏',
      'palette.toggleRightbarDetail': '切换右侧边栏',
      'palette.focusAsk': '聚焦输入框',
      'palette.focusAskDetail': '将键盘焦点移回消息输入框',
      'palette.focusVoicing': '聚焦语音助手',
      'palette.focusVoicingDetail': '跳到语音窗口的输入框',
    }

    const iconButtonStyle = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '26px',
      height: '26px',
      flex: 'none',
      border: '1px solid transparent',
      borderRadius: 'var(--dsw-radius-xs)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-secondary)',
      font: 'inherit',
      fontSize: '14px',
      lineHeight: '1',
      cursor: 'pointer',
    }

    const menuStyle = {
      position: 'absolute',
      right: '8px',
      top: '36px',
      zIndex: 10,
      minWidth: '140px',
      padding: '4px',
      border: '1px solid var(--dsw-alias-border-l2)',
      borderRadius: 'var(--dsw-radius-md)',
      background: 'var(--dsw-alias-bg-layer-2)',
      boxShadow: 'var(--dsw-shadow-lv3)',
      display: 'flex',
      flexDirection: 'column',
      gap: '2px',
    }

    const menuItemStyle = {
      display: 'flex',
      alignItems: 'center',
      height: '28px',
      padding: '0 8px',
      border: 'none',
      borderRadius: 'var(--dsw-radius-xs)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-primary)',
      font: 'inherit',
      fontSize: '12px',
      textAlign: 'left',
      cursor: 'pointer',
    }

    function readTheme() {
      if (typeof window === 'undefined') return undefined
      const style = getComputedStyle(document.body)
      const value = (name, fallback) => style.getPropertyValue(name).trim() || fallback
      return {
        background: value('--dsw-alias-bg-layer-1', '#17191d'),
        foreground: value('--dsw-alias-label-primary', '#d7dce5'),
        cursor: value('--dsw-alias-label-primary', '#d7dce5'),
        selectionBackground: value('--dsw-alias-bg-layer-3', '#2b3240'),
        black: value('--dsw-alias-bg-layer-1', '#17191d'),
        red: value('--dsw-alias-state-error-primary', '#f07178'),
        green: value('--dsw-alias-state-success-primary', '#7ee787'),
        yellow: value('--dsw-alias-state-warn-primary', '#ffd479'),
        blue: value('--dsw-alias-state-business-primary', '#79b8ff'),
        magenta: value('--dsw-alias-label-deep-diving', '#d2a8ff'),
        cyan: value('--dsw-alias-state-business-primary', '#76e3ea'),
        white: value('--dsw-alias-label-primary', '#d7dce5'),
        brightBlack: value('--dsw-alias-label-secondary', '#6b7280'),
        brightRed: value('--dsw-alias-state-error-primary', '#ff8b92'),
        brightGreen: value('--dsw-alias-state-success-primary', '#9ef0a5'),
        brightYellow: value('--dsw-alias-state-warn-primary', '#ffe3a3'),
        brightBlue: value('--dsw-alias-state-business-primary', '#a5d6ff'),
        brightMagenta: value('--dsw-alias-label-deep-diving', '#e2c5ff'),
        brightCyan: value('--dsw-alias-state-business-primary', '#a5f3f8'),
        brightWhite: '#ffffff',
      }
    }

    function decoratorCss(config) {
      const rules = []
      const add = (selector, value) => {
        if (typeof value !== 'string' || value === '') return
        rules.push(selector + '::before{content:' + JSON.stringify(value)
          + ';flex:none;margin-right:6px;color:var(--dsw-alias-label-secondary);'
          + 'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:24px;}')
      }
      const tools = config !== null && typeof config === 'object' && config.tools !== null && typeof config.tools === 'object' ? config.tools : {}
      const variants = config !== null && typeof config === 'object' && config.variants !== null && typeof config.variants === 'object' ? config.variants : {}
      for (const [tool, value] of Object.entries(tools)) add('[data-tool=' + JSON.stringify(tool) + '] > div', value)
      for (const [variant, value] of Object.entries(variants)) add('[data-variant=' + JSON.stringify(variant) + '] > div', value)
      return rules.join('\n')
    }

    const dockStore = (() => {
      let state: any = { active: null, terminals: [], shells: [], ttyd: true, error: null }
      const listeners = new Set<() => void>()
      const emit = () => { for (const listener of listeners) listener() }
      const set = (patch) => { state = { ...state, ...patch }; emit() }
      const refresh = async () => {
        try {
          const response = await fetch(API)
          const data = await response.json()
          const terminals = Array.isArray(data.terminals) ? data.terminals : []
          set({
            terminals,
            shells: Array.isArray(data.shells) ? data.shells : [],
            ttyd: data.ttyd !== false,
            error: null,
            active: state.active !== null && terminals.some((item) => item.id === state.active)
              ? state.active
              : terminals[0]?.id ?? null,
          })
        } catch (failure) {
          set({ error: String(failure) })
        }
      }
      const create = async (shell) => {
        try {
          const response = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ op: 'create', shell, theme: readTheme() }),
          })
          const data = await response.json()
          if (!response.ok) throw new Error(data.error ?? 'create failed')
          await refresh()
          set({ active: data.terminal.id })
          return data.terminal
        } catch (failure) {
          set({ error: String(failure) })
          return undefined
        }
      }
      const close = async (id) => {
        try {
          await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ op: 'close', id }),
          })
          await refresh()
        } catch (failure) {
          set({ error: String(failure) })
        }
      }
      return {
        get: () => state,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
        set,
        refresh,
        create,
        close,
      }
    })()

    const globalStore = (() => {
      let state: any = { expanded: true, height: 260, split: false, tabs: [], active: null, left: null, right: null }
      const listeners = new Set<() => void>()
      const emit = () => { for (const listener of listeners) listener() }
      const set = (patch) => { state = { ...state, ...patch }; emit() }
      return {
        get: () => state,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
        set,
      }
    })()

    const featureConfig = { splitPanes: true, globalBar: true, rightbar: true, flow: true }

    // Status line config is data, not code: segments are ids rendered in order.
    // Add a segment by extending `statusbarSegments` and `segmentNodes` below.
    const statusbarStore = (() => {
      let state: any = { enabled: true, left: ['session'], center: ['cwd'], right: ['status', 'running', 'jobs', 'time'] }
      const listeners = new Set<() => void>()
      const emit = () => { for (const listener of listeners) listener() }
      const set = (patch) => { state = { ...state, ...patch }; emit() }
      return {
        get: () => state,
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
        set,
      }
    })()

    const statusbarStyle = {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      height: '24px',
      flex: 'none',
      padding: '0 12px',
      borderTop: '1px solid var(--dsw-alias-border-l1)',
      background: 'var(--dsw-alias-bg-layer-2)',
      color: 'var(--dsw-alias-label-secondary)',
      font: 'inherit',
      fontSize: '11px',
      lineHeight: '16px',
      fontVariantNumeric: 'tabular-nums',
    }

    const statusbarSectionStyle = {
      flex: '1',
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    }

    const statusbarSeparatorStyle = { opacity: 0.5, padding: '0 6px' }

    const statusbarCss = `
      .dsh-enhance-statusbar-link {
        max-width: 100%;
        padding: 0;
        border: none;
        background: transparent;
        color: var(--dsw-alias-link);
        font: inherit;
        text-decoration: underline;
        text-underline-offset: 2px;
        cursor: pointer;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dsh-enhance-statusbar-link:hover { color: var(--dsw-alias-label-primary); }
      .dsh-enhance-statusbar-link:focus-visible {
        outline: 2px solid var(--dsw-alias-state-business-primary);
        outline-offset: 1px;
        border-radius: var(--dsw-radius-xs);
      }
    `

    const statusColor = (kind) => kind === 'running'
      ? 'var(--dsw-alias-state-business-primary)'
      : kind === 'waiting'
        ? 'var(--dsw-alias-state-warn-primary)'
        : kind === 'done'
          ? 'var(--dsw-alias-state-success-primary)'
          : 'var(--dsw-alias-label-secondary)'

    const EMPTY_WORKSPACES = { items: [] }

    /**
     * Uploaded project logo, parked left of the composer card. It is decorative
     * and must never cover the card or the transcript: the slot has no space of
     * its own, so it renders absolute and hides when the card is near the edge.
     */
    function WorkspaceAvatar() {
      const subscribeSessions = React.useCallback((listener: () => void) => {
        const store = sessionsService?.list
        return store === undefined ? () => {} : store.subscribe(listener)
      }, [])
      const getSessionId = React.useCallback(() => {
        const state = sessionsService?.list?.getSnapshot()
        if (state === null || typeof state !== 'object' || state.phase !== 'ready') return ''
        const current = (Object.values(state.byId ?? {}) as any[])
          .find((session) => (session?.retainedBy?.mainView ?? 0) > 0)
        return typeof current?.id === 'string' ? current.id : ''
      }, [])
      const sessionId = React.useSyncExternalStore(subscribeSessions, getSessionId)
      const subscribeWorkspaces = React.useCallback((listener: () => void) => {
        const store = workspacesService?.list
        return store === undefined ? () => {} : store.subscribe(listener)
      }, [])
      const getWorkspaces = React.useCallback(
        () => workspacesService?.list?.getSnapshot() ?? EMPTY_WORKSPACES,
        [],
      )
      const workspaceState = React.useSyncExternalStore(subscribeWorkspaces, getWorkspaces)
      const [badges, setBadges] = React.useState<any>(null)
      const cardRef = React.useRef<any>(null)
      const [room, setRoom] = React.useState(false)

      React.useEffect(() => {
        let live = true
        const load = () => {
          void fetch('/dsh-enhance/badges')
            .then((response) => response.json())
            .then((data) => {
              if (live) setBadges(data)
            })
            .catch(() => {})
        }
        load()
        window.addEventListener('dsh-enhance:badges', load)
        return () => {
          live = false
          window.removeEventListener('dsh-enhance:badges', load)
        }
      }, [])

      const workspace = (workspaceState.items ?? [])
        .find((item: any) => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
      const logo = workspace === undefined
        ? undefined
        : (badges?.workspaces?.[workspace.path]?.logo ?? badges?.workspaces?.[workspace.title]?.logo)

      React.useLayoutEffect(() => {
        const card = cardRef.current?.closest('[data-composer-card]')
        const seat = card?.closest('[data-composer-seat]')
        if (logo === undefined || card === null || card === undefined) {
          setRoom(false)
          return
        }
        // Stay inside the composer seat: outside it the avatar would cover the sidebar.
        const measure = () => {
          const cardRect = card.getBoundingClientRect()
          const seatRect = seat?.getBoundingClientRect()
          setRoom(cardRect.left - (seatRect?.left ?? cardRect.left) >= 100)
        }
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(card)
        if (seat !== null && seat !== undefined) observer.observe(seat)
        window.addEventListener('resize', measure)
        return () => {
          observer.disconnect()
          window.removeEventListener('resize', measure)
        }
      }, [logo])

      if (logo === undefined) return null
      return h('span', {
        ref: cardRef,
        style: {
          position: 'absolute',
          top: '8px',
          left: '-92px',
          display: room ? 'flex' : 'none',
          width: '80px',
          height: '80px',
          pointerEvents: 'none',
          zIndex: 1,
        },
      }, room
        ? h('img', {
            src: logo,
            alt: String(workspace.title || workspace.path),
            width: 80,
            height: 80,
            style: {
              display: 'block',
              width: '80px',
              height: '80px',
              objectFit: 'contain',
              borderRadius: 'var(--dsw-radius-md)',
            },
          })
        : null)
    }

    function StatusBar({ t, useSessions, usePanelInfo, useWorkspaces, useSessionStatus, openPath, useJobs, watchRows, observe, killJob }) {
      const config = React.useSyncExternalStore(statusbarStore.subscribe, statusbarStore.get)
      const panelActive = usePanelInfo((info) => info.activePanelId !== null)
      const sessions = useSessions((state) => state)
      const workspaces = useWorkspaces((state) => state.items)
      const statuses = useSessionStatus((state) => state)
      if (config.enabled === false) return null
      const currentId = panelActive
        ? undefined
        : (Object.values(sessions.byId) as any[]).find((session) => (session.retainedBy?.mainView ?? 0) > 0)?.id
      const summary = currentId === undefined ? undefined : sessions.byId[currentId]
      const workspace = currentId === undefined
        ? undefined
        : workspaces.find((item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(currentId))
      const kind = statusKind(statuses.get(currentId))
      const runningCount = (Object.values(sessions.byId) as any[])
        .filter((session) => statusKind(statuses.get(session.id)) === 'running').length
      const cwd = typeof summary?.cwd === 'string' && summary.cwd !== '' ? summary.cwd : ''
      const segmentNodes = {
        session: summary === undefined ? t('statusbar.noSession') : String(summary.displayTitle ?? currentId),
        workspace: workspace === undefined ? '' : String(workspace.title || workspace.path),
        cwd: cwd === ''
          ? ''
          : h('button', {
              type: 'button',
              className: 'dsh-enhance-statusbar-link',
              title: t('statusbar.openPath'),
              'aria-label': t('statusbar.openPath') + ': ' + cwd,
              onClick: () => {
                if (typeof openPath === 'function') void openPath(cwd)
              },
            }, cwd),
        status: currentId === undefined
          ? ''
          : h('span', { style: { color: statusColor(kind) } }, t('statusbar.' + kind)),
        running: h('span', {
          style: { color: runningCount > 0 ? statusColor('running') : undefined },
        }, t('statusbar.runningCount', { count: runningCount })),
        time: summary === undefined ? '' : relativeTime(summary.updatedAt),
        jobs: h(JobsButton, { t, useJobs, sessionIds: Object.keys(sessions.byId), watchRows, observe, killJob }),
      }
      const renderSection = (ids, align) => {
        const parts = (Array.isArray(ids) ? ids : [])
          .map((id) => ({ id, node: segmentNodes[id] }))
          .filter((part) => part.node !== undefined && part.node !== '')
        return h('span', { style: { ...statusbarSectionStyle, textAlign: align } },
          parts.map((part, index) => h(React.Fragment, { key: part.id + ':' + index },
            index === 0 ? null : h('span', { style: statusbarSeparatorStyle }, '│'),
            part.node,
          )))
      }
      return h('div', { style: statusbarStyle, role: 'status', 'aria-label': t('statusbar.label') },
        h('style', null, statusbarCss),
        renderSection(config.left, 'left'),
        renderSection(config.center, 'center'),
        renderSection(config.right, 'right'),
      )
    }

    function BottomBar(props) {
      return h(React.Fragment, null, h(StatusBar, props), h(GlobalBar, props))
    }

    /**
     * Global background-job indicator: watches the job roster of every known
     * session and shows the live count. Clicking opens a portaled popover
     * listing the running jobs across all sessions and workspaces; each row
     * can stop its job.
     */
    function JobsButton({ t, useJobs, sessionIds, watchRows, observe, killJob }) {
      const jobs = useJobs((state) => state)
      const [open, setOpen] = React.useState(false)
      const [now, setNow] = React.useState(() => Date.now())
      const [killState, setKillState] = React.useState(null)
      const [failure, setFailure] = React.useState(null)
      const [expandedKey, setExpandedKey] = React.useState(null)
      const rootRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const triggerRef = React.useRef(null)
      const [panelPlacement, setPanelPlacement] = React.useState(null)
      const ids = Array.isArray(sessionIds) ? sessionIds : []
      const idsKey = ids.join('\n')

      React.useEffect(() => {
        if (typeof watchRows !== 'function') return
        const releases = ids.map((id) => watchRows(id))
        return () => { for (const release of releases) release() }
      }, [idsKey, watchRows])

      React.useLayoutEffect(() => {
        if (!open) { setPanelPlacement(null); return }
        const place = () => {
          const rect = triggerRef.current?.getBoundingClientRect?.()
          if (rect === undefined) return
          setPanelPlacement(jobPanelPlacement(rect, { width: window.innerWidth, height: window.innerHeight }))
        }
        place()
        window.addEventListener('resize', place)
        window.addEventListener('scroll', place, true)
        return () => {
          window.removeEventListener('resize', place)
          window.removeEventListener('scroll', place, true)
        }
      }, [open])

      React.useEffect(() => {
        if (!open) return
        const onPointer = (event) => {
          const inside = rootRef.current?.contains(event.target)
            || panelRef.current?.contains(event.target)
          if (!inside) setOpen(false)
        }
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          setOpen(false)
          triggerRef.current?.focus?.()
        }
        document.addEventListener('pointerdown', onPointer)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('pointerdown', onPointer)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])

      const rows = React.useMemo(() => {
        const all = []
        for (const [sessionId, list] of Object.entries(jobs.rows ?? {})) {
          for (const job of Array.isArray(list) ? list : []) {
            if (job.status === 'running' || job.status === 'stopping') all.push({ sessionId, job })
          }
        }
        return all
      }, [jobs])

      const expandedRowKey = rows.find(({ sessionId, job }) => sessionId + ':' + String(job.id) === expandedKey)
      React.useEffect(() => {
        if (expandedKey === null) return
        if (expandedRowKey === undefined) { setExpandedKey(null); return }
        if (typeof observe !== 'function') return
        return observe(expandedRowKey.sessionId, expandedRowKey.job.id)
      }, [expandedKey, expandedRowKey?.sessionId, expandedRowKey?.job.id, observe])

      React.useEffect(() => {
        if (!open || rows.length === 0) return
        setNow(Date.now())
        const timer = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(timer)
      }, [open, rows.length])

      const runningCount = rows.length
      const title = t('jobs.title')
      const requestClose = (sessionId, job) => {
        setFailure(null)
        const key = sessionId + ':' + String(job.id)
        if (killState?.key !== key || killState?.phase !== 'armed') {
          setKillState({ key, phase: 'armed' })
          return
        }
        setKillState({ key, phase: 'pending' })
        Promise.resolve(killJob(sessionId, job.id)).then((ok) => {
          if (!ok) {
            setKillState({ key, phase: 'failed' })
            setFailure(key)
            return
          }
          setKillState(null)
        }, () => {
          setKillState({ key, phase: 'failed' })
          setFailure(key)
        })
      }

      const nowMs = now
      const rowNode = ({ sessionId, job }) => {
        const key = sessionId + ':' + String(job.id)
        const live = job.status === 'running' || job.status === 'stopping'
        const elapsed = Math.max(0, (live ? nowMs : job.finishedAt ?? job.startedAt) - job.startedAt)
        const seconds = Math.floor(elapsed / 1000)
        const elapsedText = seconds < 60 ? seconds + 's' : Math.floor(seconds / 60) + 'm' + (seconds % 60) + 's'
        const phase = killState?.key === key ? killState.phase : 'idle'
        const statusText = t('jobs.status.' + job.status)
        const expanded = expandedKey === key
        return h('li', { key, style: jobRowStyle },
          h('button', {
            type: 'button',
            className: 'dsh-enhance-jobs-disclosure',
            'aria-expanded': expanded,
            'aria-controls': 'dsh-enhance-jobs-output-' + key,
            title: expanded ? t('jobs.hideOutput') : t('jobs.showOutput'),
            'aria-label': (expanded ? t('jobs.hideOutput') : t('jobs.showOutput')) + ': ' + job.label,
            onClick: () => setExpandedKey(expanded ? null : key),
          }, h(WorkspaceIcon, { name: expanded ? 'chevron-down' : 'chevron-right', size: 12 })),
          h('span', { 'aria-hidden': true, style: { ...jobDotStyle, background: job.status === 'running' ? 'var(--dsw-alias-state-business-primary)' : 'var(--dsw-alias-state-warn-primary)' } }),
          h('div', { style: { flex: '1', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2px' } },
            h('span', { title: job.label, style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--dsw-alias-label-primary)' } }, job.label),
            h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', lineHeight: '16px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
              [job.kind, statusText, elapsedText, job.progress ?? job.detail].filter((part) => typeof part === 'string' && part !== '').join(' · '),
            ),
          ),
          live
            ? h('button', {
                type: 'button',
                className: 'dsh-enhance-jobs-close',
                disabled: phase === 'pending',
                title: t('jobs.closeJobTitle', { label: job.label }),
                'aria-label': t('jobs.closeJobTitle', { label: job.label }),
                'data-kill-state': phase,
                onClick: () => requestClose(sessionId, job),
              }, phase === 'armed' ? t('jobs.closeJobConfirm') : phase === 'failed' ? t('jobs.closeFailed') : t('jobs.closeJob'))
            : null,
        )
      }

      const panel = open && panelPlacement !== null
        ? createPortal(h('div', {
            ref: panelRef,
            className: 'dsh-enhance-jobs-panel',
            role: 'dialog',
            'aria-label': title,
            style: { right: panelPlacement.right + 'px', bottom: panelPlacement.bottom + 'px' },
          },
            h('div', { className: 'dsh-enhance-jobs-head' },
              h('span', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, title),
              h('button', {
                type: 'button',
                className: 'dsh-enhance-jobs-x',
                'aria-label': t('jobs.closePanel'),
                title: t('jobs.closePanel'),
                onClick: () => setOpen(false),
              }, '×'),
            ),
            rows.length === 0
              ? h('div', { className: 'dsh-enhance-jobs-empty' }, t('jobs.empty'))
              : h('ul', { style: { listStyle: 'none', margin: 0, padding: 0, maxHeight: '320px', overflowY: 'auto' } },
                  rows.map((row) => {
                    const key = row.sessionId + ':' + String(row.job.id)
                    const expanded = expandedKey === key
                    const observed = expanded ? jobs.observed?.[String(row.job.id)] : undefined
                    const outputId = 'dsh-enhance-jobs-output-' + key
                    return h(React.Fragment, { key },
                      rowNode(row),
                      expanded
                        ? h('li', { id: outputId, style: jobOutputStyle },
                            h('pre', { className: 'dsh-enhance-jobs-output', 'aria-label': t('jobs.outputLabel', { label: row.job.label }) },
                              observed?.text !== undefined && observed.text !== ''
                                ? (observed.gapBefore ? t('jobs.outputGap') + '\n' : '') + observed.text
                                : t('jobs.outputEmpty'),
                            ),
                          )
                        : null,
                    )
                  }),
                ),
            failure === null ? null : h('div', { className: 'dsh-enhance-jobs-error' }, t('jobs.closeFailed')),
          ), document.body)
        : null

      return h('span', { ref: rootRef, style: { position: 'relative', display: 'inline-flex' } },
        h('style', null, jobsCss),
        h('button', {
          type: 'button',
          className: 'dsh-enhance-jobs-trigger',
          'aria-expanded': open,
          'aria-haspopup': 'dialog',
          title: runningCount > 0 ? t('jobs.count', { count: runningCount }) : title,
          'aria-label': runningCount > 0 ? t('jobs.count', { count: runningCount }) : title,
          ref: triggerRef,
          onClick: () => setOpen((value) => !value),
        },
          h(WorkspaceIcon, { name: 'layers', size: 12 }),
          h('span', null, t('jobs.count', { count: runningCount })),
        ),
        panel,
      )
    }

    const jobsCss = `
      .dsh-enhance-jobs-trigger {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 20px;
        padding: 0 6px;
        border: 1px solid transparent;
        border-radius: var(--dsw-radius-xs);
        background: transparent;
        color: inherit;
        font: inherit;
        cursor: pointer;
      }
      .dsh-enhance-jobs-trigger:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsh-enhance-jobs-trigger:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
      .dsh-enhance-jobs-panel {
        position: fixed;
        z-index: 100;
        width: 360px;
        max-width: min(360px, calc(100vw - 24px));
        padding: 8px;
        border: 1px solid var(--dsw-alias-border-l1);
        border-radius: var(--dsw-radius-md);
        background: var(--dsw-alias-bg-layer-3);
        box-shadow: var(--dsw-elevation-panel);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .dsh-enhance-jobs-disclosure {
        flex: none; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center;
        border: none; border-radius: var(--dsw-radius-xs); background: transparent;
        color: var(--dsw-alias-label-secondary); font: inherit; cursor: pointer;
      }
      .dsh-enhance-jobs-disclosure:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsh-enhance-jobs-disclosure:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
      .dsh-enhance-jobs-output {
        margin: 0; padding: 8px; max-height: 240px; overflow: auto;
        border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm);
        background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px; line-height: 16px; white-space: pre-wrap; word-break: break-word;
      }
      .dsh-enhance-jobs-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .dsh-enhance-jobs-x {
        width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center;
        border: none; border-radius: var(--dsw-radius-xs); background: transparent;
        color: var(--dsw-alias-label-secondary); font: inherit; font-size: 16px; line-height: 1; cursor: pointer;
      }
      .dsh-enhance-jobs-x:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsh-enhance-jobs-empty { padding: 8px 4px; color: var(--dsw-alias-label-secondary); }
      .dsh-enhance-jobs-close {
        flex: none; height: 24px; padding: 0 8px;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-xs);
        background: transparent; color: var(--dsw-alias-label-primary);
        font: inherit; font-size: 11px; line-height: 16px; cursor: pointer;
      }
      .dsh-enhance-jobs-close:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .dsh-enhance-jobs-close:disabled { opacity: .6; cursor: default; }
      .dsh-enhance-jobs-error { color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 16px; }
    `

    const jobRowStyle = {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '6px 4px',
      borderTop: '1px solid var(--dsw-alias-border-l1)',
      fontSize: '12px',
      lineHeight: '18px',
    }

    const jobDotStyle = { width: '8px', height: '8px', flex: 'none', borderRadius: '50%' }

    const jobOutputStyle = { padding: '0 4px 8px 32px', borderTop: '1px solid var(--dsw-alias-border-l1)', listStyle: 'none' }

    const addGlobalTab = (tab) => {
      const state = globalStore.get()
      globalStore.set({ tabs: [...state.tabs, tab], active: tab.id, expanded: true })
    }

    const closeGlobalTab = (tab) => {
      if (tab.kind === 'terminal') void dockStore.close(tab.id)
      const state = globalStore.get()
      const tabs = state.tabs.filter((item) => item.id !== tab.id)
      globalStore.set({
        tabs,
        active: state.active === tab.id ? tabs[0]?.id ?? null : state.active,
        left: state.left === tab.id ? tabs[0]?.id ?? null : state.left,
        right: state.right === tab.id ? tabs[1]?.id ?? null : state.right,
      })
    }

    function GlobalBar({ t }) {
      const state = React.useSyncExternalStore(globalStore.subscribe, globalStore.get)
      const terminals = React.useSyncExternalStore(dockStore.subscribe, dockStore.get)
      const [switcher, setSwitcher] = React.useState(null)
      const drag = React.useRef(null)

      React.useEffect(() => { void dockStore.refresh() }, [])

      if (featureConfig.globalBar === false) return null

      const expanded = state.expanded
      const active = state.tabs.find((tab) => tab.id === state.active) ?? state.tabs[0]
      const left = state.tabs.find((tab) => tab.id === state.left) ?? state.tabs[0]
      const right = state.tabs.find((tab) => tab.id === state.right) ?? state.tabs[1]

      const startResize = (event) => {
        event.preventDefault()
        drag.current = { startY: event.clientY, start: state.height }
        const move = (moveEvent) => {
          if (drag.current === null) return
          const next = Math.max(120, Math.min(window.innerHeight * 0.7, drag.current.start + (drag.current.startY - moveEvent.clientY)))
          globalStore.set({ height: next })
        }
        const up = () => {
          drag.current = null
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }

      const addTab = (tab) => addGlobalTab(tab)

      const newTab = async () => {
        const shell = terminals.shells[0]?.path
        if (shell === undefined) return
        const created = await dockStore.create(shell)
        if (created !== undefined) addGlobalTab({ id: created.id, kind: 'terminal', title: created.title, url: created.url })
      }

      const closeTab = (tab) => closeGlobalTab(tab)

      const toggleSplit = () => {
        if (state.split) {
          globalStore.set({ split: false })
          return
        }
        const second = state.tabs.find((tab) => tab.id !== left?.id)
        globalStore.set({ split: true, right: second?.id ?? null })
      }

      const tabStyle = (isActive) => ({
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        height: '26px',
        padding: '0 8px',
        border: '1px solid ' + (isActive ? 'var(--dsw-alias-border-l2)' : 'transparent'),
        borderRadius: 'var(--dsw-radius-xs)',
        background: isActive ? 'var(--dsw-alias-bg-layer-1)' : 'transparent',
        color: isActive ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
        font: 'inherit',
        fontSize: '12px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        maxWidth: '160px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      })

      const renderTab = (tab) => {
        if (tab === undefined) {
          return h(
            'div',
            { style: { display: 'flex', flex: '1', alignItems: 'center', justifyContent: 'center', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } },
            t('global.noTab'),
          )
        }
        return h('iframe', { src: tab.url, title: tab.title, style: { flex: '1', width: '100%', border: 'none', background: '#17191d' } })
      }

      const switcherMenu = (side) => h(
        'div',
        {
          style: {
            position: 'absolute',
            right: '8px',
            bottom: '36px',
            zIndex: 4,
            minWidth: '140px',
            padding: '4px',
            border: '1px solid var(--dsw-alias-border-l2)',
            borderRadius: 'var(--dsw-radius-md)',
            background: 'var(--dsw-alias-bg-layer-2)',
            boxShadow: 'var(--dsw-shadow-lv3)',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          },
        },
        state.tabs.map((item) => h('button', {
          key: item.id,
          type: 'button',
          style: menuItemStyle,
          onClick: () => {
            globalStore.set(side === 'main' ? { active: item.id } : { [side]: item.id })
            setSwitcher(null)
          },
        }, item.title)),
      )

      const switcherButton = (side) => state.tabs.length > 1
        ? h('button', {
            type: 'button',
            style: {
              position: 'absolute',
              right: '8px',
              bottom: '8px',
              zIndex: 3,
              width: '24px',
              height: '24px',
              borderRadius: '50%',
              border: '1px solid var(--dsw-alias-border-l2)',
              background: 'var(--dsw-alias-bg-layer-2)',
              color: 'var(--dsw-alias-label-secondary)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              padding: 0,
            },
            title: t('global.switch'),
            'aria-label': t('global.switch'),
            onClick: () => setSwitcher(switcher === side ? null : side),
          }, '⌄')
        : null

      const pane = (tab, side) => h(
        'div',
        {
          style: {
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            flex: '1',
            minWidth: 0,
            minHeight: 0,
            borderLeft: side === 'right' ? '1px solid var(--dsw-alias-border-l2)' : 'none',
          },
        },
        renderTab(tab),
        switcherButton(side),
        switcher === side ? switcherMenu(side) : null,
      )

      return h(
        'section',
        {
          style: {
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            height: (expanded ? state.height : 36) + 'px',
            minHeight: 0,
            borderTop: '1px solid var(--dsw-alias-border-l2)',
            background: 'var(--dsw-alias-bg-layer-1)',
            color: 'var(--dsw-alias-label-primary)',
            font: 'inherit',
            overflow: 'hidden',
          },
          'data-dsh-enhance-global': '',
        },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: '4px', height: '36px', flex: 'none', padding: '0 8px', borderBottom: expanded ? '1px solid var(--dsw-alias-border-l2)' : 'none', background: 'var(--dsw-alias-bg-layer-2)' } },
          h('button', {
            type: 'button',
            style: { display: 'inline-flex', alignItems: 'center', gap: '6px', height: '26px', padding: '0 8px', border: 'none', borderRadius: 'var(--dsw-radius-xs)', background: 'transparent', color: 'var(--dsw-alias-label-primary)', font: 'inherit', fontSize: '11px', fontWeight: 600, letterSpacing: '0.02em', textTransform: 'uppercase', cursor: 'pointer' },
            title: expanded ? t('global.collapse') : t('global.expand'),
            onClick: () => globalStore.set({ expanded: !expanded }),
          }, expanded ? '▾' : '▸', ' ', t('global.title')),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: '2px', flex: '1', minWidth: 0, overflowX: 'auto' } },
            state.tabs.map((tab) => h('button', {
              key: tab.id,
              type: 'button',
              style: tabStyle(tab.id === active?.id),
              onClick: () => globalStore.set({ active: tab.id }),
            },
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, tab.title),
            h('span', {
              role: 'button',
              tabIndex: 0,
              'aria-label': t('global.closeTab'),
              style: { color: 'var(--dsw-alias-label-secondary)', padding: '0 2px' },
              onClick: (event) => {
                event.stopPropagation()
                closeTab(tab)
              },
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  event.stopPropagation()
                  closeTab(tab)
                }
              },
            }, '×'),
            )),
          ),
          featureConfig.splitPanes
            ? h('button', { type: 'button', style: iconButtonStyle, title: t('global.split'), 'aria-label': t('global.split'), onClick: toggleSplit }, '◫')
            : null,
          h('button', { type: 'button', style: iconButtonStyle, title: t('global.newTab'), 'aria-label': t('global.newTab'), onClick: newTab }, '+'),
          h('button', { type: 'button', style: iconButtonStyle, title: t('global.collapse'), 'aria-label': t('global.collapse'), onClick: () => globalStore.set({ expanded: false }) }, '×'),
        ),
        expanded
          ? state.split && featureConfig.splitPanes
            ? h('div', { style: { display: 'flex', flex: '1', minHeight: 0 } }, pane(left, 'left'), pane(right, 'right'))
            : h('div', { style: { position: 'relative', display: 'flex', flex: '1', minHeight: 0 } },
                renderTab(active),
                switcherButton('main'),
                switcher === 'main' ? switcherMenu('main') : null,
              )
          : null,
        expanded
          ? h('div', {
              style: { position: 'absolute', top: 0, left: 0, right: 0, height: '6px', cursor: 'ns-resize', zIndex: 2 },
              role: 'separator',
              'aria-label': t('global.resize'),
              onPointerDown: startResize,
            })
          : null,
      )
    }

    const LUCIDE = {
      folder: [['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }]],
      rocket: [
        ['path', { d: 'M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z' }],
        ['path', { d: 'm12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z' }],
        ['path', { d: 'M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0' }],
        ['path', { d: 'M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5' }],
      ],
      code: [['path', { d: 'm16 18 6-6-6-6' }], ['path', { d: 'm8 6-6 6 6 6' }]],
      terminal: [['path', { d: 'm4 17 6-6-6-6' }], ['path', { d: 'M12 19h8' }]],
      database: [
        ['ellipse', { cx: 12, cy: 5, rx: 9, ry: 3 }],
        ['path', { d: 'M3 5V19A9 3 0 0 0 21 19V5' }],
        ['path', { d: 'M3 12A9 3 0 0 0 21 12' }],
      ],
      globe: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['path', { d: 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20' }],
        ['path', { d: 'M2 12h20' }],
      ],
      package: [
        ['path', { d: 'm7.5 4.27 9 5.15' }],
        ['path', { d: 'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z' }],
        ['path', { d: 'm3.3 7 8.7 5 8.7-5' }],
        ['path', { d: 'M12 22V12' }],
      ],
      book: [['path', { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20' }]],
      briefcase: [
        ['rect', { width: 20, height: 14, x: 2, y: 7, rx: 2 }],
        ['path', { d: 'M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16' }],
      ],
      palette: [
        ['circle', { cx: 13.5, cy: 6.5, r: 0.5 }],
        ['circle', { cx: 17.5, cy: 10.5, r: 0.5 }],
        ['circle', { cx: 8.5, cy: 7.5, r: 0.5 }],
        ['circle', { cx: 6.5, cy: 12.5, r: 0.5 }],
        ['path', { d: 'M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z' }],
      ],
      wrench: [['path', { d: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z' }]],
      bug: [
        ['path', { d: 'm8 2 1.88 1.88' }],
        ['path', { d: 'M14.12 3.88 16 2' }],
        ['path', { d: 'M9 7.13v-1a3.003 3.003 0 1 1 6 0v1' }],
        ['path', { d: 'M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6' }],
        ['path', { d: 'M12 20v-9' }],
        ['path', { d: 'M6.53 9C4.6 8.8 3 7.1 3 5' }],
        ['path', { d: 'M6 13H2' }],
        ['path', { d: 'M3 21c0-2.1 1.7-3.9 3.8-4' }],
        ['path', { d: 'M20.97 5c0 2.1-1.6 3.8-3.5 4' }],
        ['path', { d: 'M22 13h-4' }],
        ['path', { d: 'M17.2 17c2.1.1 3.8 1.9 3.8 4' }],
      ],
      zap: [['path', { d: 'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z' }]],
      star: [['path', { d: 'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z' }]],
      heart: [['path', { d: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z' }]],
      home: [
        ['path', { d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' }],
        ['path', { d: 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
      ],
      layers: [
        ['path', { d: 'm12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z' }],
        ['path', { d: 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65' }],
        ['path', { d: 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65' }],
      ],
      'chevron-right': [['path', { d: 'm9 18 6-6-6-6' }]],
      'chevron-down': [['path', { d: 'm6 9 6 6 6-6' }]],
      box: [
        ['path', { d: 'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z' }],
        ['path', { d: 'm3.3 7 8.7 5 8.7-5' }],
        ['path', { d: 'M12 22V12' }],
      ],
      cpu: [
        ['rect', { width: 16, height: 16, x: 4, y: 4, rx: 2 }],
        ['rect', { width: 6, height: 6, x: 9, y: 9, rx: 1 }],
        ['path', { d: 'M15 2v2' }],
        ['path', { d: 'M15 20v2' }],
        ['path', { d: 'M2 15h2' }],
        ['path', { d: 'M2 9h2' }],
        ['path', { d: 'M20 15h2' }],
        ['path', { d: 'M20 9h2' }],
        ['path', { d: 'M9 2v2' }],
        ['path', { d: 'M9 20v2' }],
      ],
      cloud: [['path', { d: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z' }]],
      'git-branch': [
        ['line', { x1: 6, x2: 6, y1: 3, y2: 15 }],
        ['circle', { cx: 18, cy: 6, r: 3 }],
        ['circle', { cx: 6, cy: 18, r: 3 }],
        ['path', { d: 'M18 9a9 9 0 0 1-9 9' }],
      ],
      'file-code': [
        ['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }],
        ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }],
        ['path', { d: 'm10 13-2 2 2 2' }],
        ['path', { d: 'm14 17 2-2-2-2' }],
      ],
      'flask-conical': [
        ['path', { d: 'M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2' }],
        ['path', { d: 'M8.5 2h7' }],
        ['path', { d: 'M7 16h10' }],
      ],
      shield: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }]],
      sparkles: [
        ['path', { d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z' }],
        ['path', { d: 'M20 3v4' }],
        ['path', { d: 'M22 5h-4' }],
        ['path', { d: 'M4 17v2' }],
        ['path', { d: 'M5 18H3' }],
      ],
      target: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['circle', { cx: 12, cy: 12, r: 6 }],
        ['circle', { cx: 12, cy: 12, r: 2 }],
      ],
      trophy: [
        ['path', { d: 'M6 9H4.5a2.5 2.5 0 0 1 0-5H6' }],
        ['path', { d: 'M18 9h1.5a2.5 2.5 0 0 0 0-5H18' }],
        ['path', { d: 'M4 22h16' }],
        ['path', { d: 'M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22' }],
        ['path', { d: 'M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22' }],
        ['path', { d: 'M18 2H6v7a6 6 0 0 0 12 0V2Z' }],
      ],
      coffee: [
        ['path', { d: 'M10 2v2' }],
        ['path', { d: 'M14 2v2' }],
        ['path', { d: 'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1' }],
        ['path', { d: 'M6 2v2' }],
      ],
      music: [
        ['path', { d: 'M9 18V5l12-2v13' }],
        ['circle', { cx: 6, cy: 18, r: 3 }],
        ['circle', { cx: 18, cy: 16, r: 3 }],
      ],
      camera: [
        ['path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z' }],
        ['circle', { cx: 12, cy: 13, r: 3 }],
      ],
      image: [
        ['rect', { width: 18, height: 18, x: 3, y: 3, rx: 2 }],
        ['circle', { cx: 9, cy: 9, r: 2 }],
        ['path', { d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21' }],
      ],
      map: [
        ['path', { d: 'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z' }],
        ['path', { d: 'M15 5.764v15' }],
        ['path', { d: 'M9 3.236v15' }],
      ],
      compass: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['polygon', { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' }],
      ],
      key: [
        ['path', { d: 'M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z' }],
        ['circle', { cx: 16.5, cy: 7.5, r: 0.5 }],
      ],
      lock: [
        ['rect', { width: 18, height: 11, x: 3, y: 11, rx: 2 }],
        ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
      ],
      bell: [
        ['path', { d: 'M10.268 21a2 2 0 0 0 3.464 0' }],
        ['path', { d: 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326' }],
      ],
      calendar: [
        ['path', { d: 'M8 2v4' }],
        ['path', { d: 'M16 2v4' }],
        ['rect', { width: 18, height: 18, x: 3, y: 4, rx: 2 }],
        ['path', { d: 'M3 10h18' }],
      ],
      clock: [
        ['circle', { cx: 12, cy: 12, r: 10 }],
        ['polyline', { points: '12 6 12 12 16 14' }],
      ],
      mail: [
        ['rect', { width: 20, height: 16, x: 2, y: 4, rx: 2 }],
        ['path', { d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7' }],
      ],
      'message-square': [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
      users: [
        ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }],
        ['circle', { cx: 9, cy: 7, r: 4 }],
        ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }],
        ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }],
      ],
      user: [
        ['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' }],
        ['circle', { cx: 12, cy: 7, r: 4 }],
      ],
      settings: [
        ['path', { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' }],
        ['circle', { cx: 12, cy: 12, r: 3 }],
      ],
      hammer: [
        ['path', { d: 'm15 12-8.373 8.373a1 1 0 1 1-3-3L12 9' }],
        ['path', { d: 'm18 15 4-4' }],
        ['path', { d: 'm21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-2.26a6 6 0 0 0-4.202-1.756L9 2.96l.92.82A6.18 6.18 0 0 1 12 8.4V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5' }],
      ],
      'pen-tool': [
        ['path', { d: 'm12 19 7-7 3 3-7 7-3-3z' }],
        ['path', { d: 'm18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z' }],
        ['path', { d: 'm2 2 7.586 7.586' }],
        ['circle', { cx: 11, cy: 11, r: 2 }],
      ],
      brush: [
        ['path', { d: 'm9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08' }],
        ['path', { d: 'M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z' }],
      ],
      'graduation-cap': [
        ['path', { d: 'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z' }],
        ['path', { d: 'M22 10v6' }],
        ['path', { d: 'M6 12.5V16a6 3 0 0 0 12 0v-3.5' }],
      ],
      lightbulb: [
        ['path', { d: 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5' }],
        ['path', { d: 'M9 18h6' }],
        ['path', { d: 'M10 22h4' }],
      ],
      puzzle: [['path', { d: 'M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z' }]],
      'gamepad-2': [
        ['line', { x1: 6, x2: 10, y1: 11, y2: 11 }],
        ['line', { x1: 8, x2: 8, y1: 9, y2: 13 }],
        ['line', { x1: 15, x2: 15.01, y1: 12, y2: 12 }],
        ['line', { x1: 18, x2: 18.01, y1: 10, y2: 10 }],
        ['path', { d: 'M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z' }],
      ],
      car: [
        ['path', { d: 'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2' }],
        ['circle', { cx: 7, cy: 17, r: 2 }],
        ['path', { d: 'M9 17h6' }],
        ['circle', { cx: 17, cy: 17, r: 2 }],
      ],
      plane: [['path', { d: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z' }]],
      leaf: [
        ['path', { d: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z' }],
        ['path', { d: 'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12' }],
      ],
      sun: [
        ['circle', { cx: 12, cy: 12, r: 4 }],
        ['path', { d: 'M12 2v2' }],
        ['path', { d: 'M12 20v2' }],
        ['path', { d: 'm4.93 4.93 1.41 1.41' }],
        ['path', { d: 'm17.66 17.66 1.41 1.41' }],
        ['path', { d: 'M2 12h2' }],
        ['path', { d: 'M20 12h2' }],
        ['path', { d: 'm6.34 17.66-1.41 1.41' }],
        ['path', { d: 'm19.07 4.93-1.41 1.41' }],
      ],
      moon: [['path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }]],
      'trash-2': [
        ['path', { d: 'M3 6h18' }],
        ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
        ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ['path', { d: 'M10 11v6' }],
        ['path', { d: 'M14 11v6' }],
      ],
    }

    function WorkspaceIcon({ name, size }) {
      const shapes = LUCIDE[name]
      if (shapes === undefined) {
        return h('span', { style: { fontSize: size * 0.8, lineHeight: 1 } }, name ?? '📁')
      }
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        shapes.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })),
      )
    }

    function badgeOf(workspace, badges) {
      if (badges === null || typeof badges !== 'object') return undefined
      const byPath = badges[workspace.path]
      if (byPath !== undefined) return byPath
      return badges[workspace.title]
    }

    function relativeTime(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return ''
      const delta = Date.now() - value
      if (delta < 60_000) return 'now'
      if (delta < 3_600_000) return Math.round(delta / 60_000) + 'm'
      if (delta < 86_400_000) return Math.round(delta / 3_600_000) + 'h'
      return Math.round(delta / 86_400_000) + 'd'
    }

    const railStyle = {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: '36px',
    }

    const railButtonStyle = {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '36px',
      height: '36px',
      border: 'none',
      borderRadius: 'var(--dsw-radius-xs)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-secondary)',
      font: 'inherit',
      fontSize: '16px',
      cursor: 'pointer',
    }

    const browserRootStyle = {
      display: 'flex',
      flexDirection: 'column',
      minHeight: 0,
      height: '100%',
      color: 'var(--dsw-alias-label-primary)',
      font: 'inherit',
      fontSize: '12px',
    }

    const browserHeaderStyle = {
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      height: '36px',
      flex: 'none',
      padding: '0 8px',
    }

    const browserTitleStyle = {
      flex: '1',
      minWidth: 0,
      fontWeight: 600,
      fontSize: '11px',
      letterSpacing: '0.02em',
      textTransform: 'uppercase',
      color: 'var(--dsw-alias-label-secondary)',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    }

    const searchStyle = {
      width: 'calc(100% - 16px)',
      height: '26px',
      margin: '0 8px 6px',
      padding: '0 8px',
      border: '1px solid var(--dsw-alias-border-l2)',
      borderRadius: 'var(--dsw-radius-xs)',
      background: 'var(--dsw-alias-bg-layer-2)',
      color: 'var(--dsw-alias-label-primary)',
      font: 'inherit',
      fontSize: '12px',
      outline: 'none',
    }

    const browserListStyle = {
      flex: '1',
      minHeight: 0,
      overflowY: 'auto',
      padding: '0 4px 8px',
    }

    const groupStyle = {
      marginBottom: '6px',
      padding: '2px 4px 4px',
      border: '1px solid var(--dsw-alias-border-l2)',
      borderRadius: 'var(--dsw-radius-md)',
      background: 'var(--dsw-alias-bg-layer-2)',
      overflow: 'hidden',
    }

    const workspaceBlockStyle = {
      marginBottom: '4px',
    }

    const workspaceRowStyle = {
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      height: '32px',
      padding: '0 4px',
      borderRadius: 'var(--dsw-radius-xs)',
    }

    const iconStyle = {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '16px',
      height: '16px',
      flex: 'none',
      color: 'var(--dsw-alias-label-secondary)',
      fontSize: '12px',
      lineHeight: '16px',
    }

    const workspaceTitleStyle = {
      flex: '1',
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      fontWeight: 500,
      fontSize: '12px',
    }

    const badgeStyle = (color) => ({
      flex: 'none',
      maxWidth: '72px',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      padding: '0 5px',
      borderRadius: '999px',
      border: '1px solid ' + (color || 'var(--dsw-alias-border-l2)'),
      background: 'color-mix(in srgb, ' + (color || 'var(--dsw-alias-border-l2)') + ' 18%, transparent)',
      color: color || 'var(--dsw-alias-label-secondary)',
      fontSize: '10px',
      lineHeight: '16px',
    })

    const actionStyle = {
      width: '26px',
      height: '26px',
      flex: 'none',
      border: 'none',
      borderRadius: 'var(--dsw-radius-xs)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-secondary)',
      font: 'inherit',
      fontSize: '14px',
      lineHeight: '1',
      cursor: 'pointer',
      padding: 0,
    }

    const headerAddStyle = {
      ...actionStyle,
      width: '30px',
      height: '30px',
      fontSize: '16px',
    }

    const moreMenuStyle = {
      position: 'absolute',
      top: '100%',
      right: 0,
      zIndex: 30,
      minWidth: '150px',
      padding: '4px',
      border: '1px solid var(--dsw-alias-border-l2)',
      borderRadius: 'var(--dsw-radius-md)',
      background: 'var(--dsw-alias-bg-layer-2)',
      boxShadow: 'var(--dsw-shadow-lv3)',
      display: 'flex',
      flexDirection: 'column',
      gap: '2px',
    }

    const iconPopoverStyle = {
      position: 'absolute',
      top: '100%',
      right: 0,
      zIndex: 31,
      width: '280px',
      maxHeight: '240px',
      overflowY: 'auto',
      padding: '8px',
      border: '1px solid var(--dsw-alias-border-l2)',
      borderRadius: 'var(--dsw-radius-md)',
      background: 'var(--dsw-alias-bg-layer-2)',
      boxShadow: 'var(--dsw-shadow-lv3)',
      display: 'grid',
      gridTemplateColumns: 'repeat(8, 1fr)',
      gap: '4px',
    }

    const iconChoiceStyle = (active) => ({
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '28px',
      height: '28px',
      border: '1px solid ' + (active ? 'var(--dsw-alias-state-business-primary)' : 'transparent'),
      borderRadius: 'var(--dsw-radius-xs)',
      background: active ? 'var(--dsw-alias-bg-layer-3)' : 'transparent',
      color: 'var(--dsw-alias-label-primary)',
      cursor: 'pointer',
      padding: 0,
    })

    const uploadLogoStyle = {
      gridColumn: '1 / -1',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: '28px',
      border: '1px dashed var(--dsw-alias-border-l2)',
      borderRadius: 'var(--dsw-radius-xs)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-primary)',
      font: 'inherit',
      fontSize: '12px',
      cursor: 'pointer',
    }

    const sessionRowStyle = {
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      width: '100%',
      height: '26px',
      padding: '0 4px 0 12px',
      border: 'none',
      borderRadius: 'var(--dsw-radius-xs)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-primary)',
      font: 'inherit',
      fontSize: '12px',
      textAlign: 'left',
      cursor: 'pointer',
    }

    const sessionTitleStyle = {
      flex: '1',
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    }

    const timeStyle = {
      flex: 'none',
      color: 'var(--dsw-alias-label-secondary)',
      fontSize: '10px',
    }

    const sessionActionStyle = {
      flex: 'none',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '18px',
      height: '18px',
      borderRadius: 'var(--dsw-radius-xs)',
      color: 'var(--dsw-alias-label-secondary)',
      cursor: 'pointer',
    }

    const browserEmptyStyle = {
      padding: '16px 8px',
      color: 'var(--dsw-alias-label-secondary)',
      textAlign: 'center',
      fontSize: '12px',
    }

    class Boundary extends React.Component<any, any> {
      constructor(props: any) {
        super(props)
        this.state = { failed: false }
      }

      static getDerivedStateFromError() {
        return { failed: true }
      }

      componentDidCatch(error: any) {
        this.props.onCrash?.(error)
      }

      render() {
        return this.state.failed ? null : this.props.children
      }
    }

    function statusKind(status) {
      if (status === undefined) return 'idle'
      if (status.pendingInteraction !== undefined) return 'waiting'
      if (status.running === true) return 'running'
      if (status.completionUnread === true) return 'done'
      return 'idle'
    }

    function StatusDot({ kind }) {
      const base = { width: '8px', height: '8px', flex: 'none', borderRadius: '50%' }
      if (kind === 'running') {
        return h('span', {
          style: {
            ...base,
            border: '2px solid var(--dsw-alias-state-business-primary)',
            borderTopColor: 'transparent',
            animation: 'dsh-enhance-spin 0.8s linear infinite',
          },
          'aria-label': 'running',
        })
      }
      if (kind === 'waiting') {
        return h('span', { style: { ...base, background: 'var(--dsw-alias-state-warn-primary)' }, 'aria-label': 'waiting' })
      }
      if (kind === 'done') {
        return h('span', { style: { ...base, background: 'var(--dsw-alias-state-success-primary)' }, 'aria-label': 'done' })
      }
      return h('span', { style: { ...base, background: 'var(--dsw-alias-border-l3)' }, 'aria-hidden': true })
    }

    const browserCss = `
      @keyframes dsh-enhance-spin { to { transform: rotate(360deg); } }
      .dsh-enhance-row:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsh-enhance-group .dsh-enhance-row:hover { background: var(--dsw-alias-bg-layer-3); }
      .dsh-enhance-row:focus-visible { outline: 1px solid var(--dsw-alias-state-business-primary); outline-offset: -1px; }
      .dsh-enhance-session-action { opacity: 0; }
      .dsh-enhance-row:hover .dsh-enhance-session-action,
      .dsh-enhance-session-action:focus-visible { opacity: 1; }
      .dsh-enhance-session-action:hover { color: var(--dsw-alias-state-error-primary); }
      @media (hover: none) { .dsh-enhance-session-action { opacity: 1; } }
    `

    function ShadowBrowser(props) {
      const {
        wide, expandSidebar, useWorkspaces, useSessions, useSessionStatus, usePanelInfo, t,
        openSession, startSession, renameWorkspace, deleteWorkspace, createWorkspace, pickDirectory, archiveSession, badges, virtualGroups,
      } = props
      const workspaces = useWorkspaces((state) => state.items)
      const archived = useWorkspaces((state) => state.archivedSessionIds)
      const sessions = useSessions((state) => state)
      const statuses = useSessionStatus((state) => state)
      const panelActive = usePanelInfo((info) => info.activePanelId !== null)
      const currentId = panelActive
        ? undefined
        : (Object.values(sessions.byId) as any[]).find((session) => (session.retainedBy?.mainView ?? 0) > 0)?.id
      const currentWorkspaceId = currentId === undefined
        ? undefined
        : workspaces.find((workspace) => Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(currentId))?.workspaceId
      const [query, setQuery] = React.useState('')
      const [collapsed, setCollapsed] = React.useState({})
      const [badgeConfig, setBadgeConfig] = React.useState(badges)
      const [groups, setGroups] = React.useState([])
      const [dragPath, setDragPath] = React.useState(null)
      const [dropGroup, setDropGroup] = React.useState(null)
      const [menuFor, setMenuFor] = React.useState(null)
      const [creatingGroup, setCreatingGroup] = React.useState(false)
      const [groupDraft, setGroupDraft] = React.useState('')
      const [iconFor, setIconFor] = React.useState(null)
      const [renaming, setRenaming] = React.useState(null)
      const [renameDraft, setRenameDraft] = React.useState('')
      const [focusedWorkspaceId, setFocusedWorkspaceId] = React.useState(null)
      const focusSnapshot = React.useRef(null)
      const overlayOpen = menuFor !== null || iconFor !== null

      React.useEffect(() => {
        if (focusedWorkspaceId === null) return
        if (workspaces.some((workspace) => workspace.workspaceId === focusedWorkspaceId)) return
        const snapshot = focusSnapshot.current
        focusSnapshot.current = null
        setFocusedWorkspaceId(null)
        if (snapshot === null) return
        setCollapsed(snapshot.collapsed)
        setQuery(snapshot.query)
      }, [focusedWorkspaceId, workspaces])

      React.useEffect(() => {
        if (focusedWorkspaceId === null) return
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          setFocusedWorkspaceId(null)
          const snapshot = focusSnapshot.current
          focusSnapshot.current = null
          if (snapshot === null) return
          setCollapsed(snapshot.collapsed)
          setQuery(snapshot.query)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [focusedWorkspaceId])

      // Reveal the focused session even when its workspace or group was collapsed.
      React.useEffect(() => {
        if (currentWorkspaceId === undefined) return
        setCollapsed((previous) => {
          let next = previous
          const reveal = (key) => {
            if (next[key] !== true) return
            next = { ...next }
            delete next[key]
          }
          reveal(currentWorkspaceId)
          for (const group of groups) {
            if ((group.workspaces ?? []).includes(currentWorkspaceId)) reveal('group:' + group.id)
          }
          return next
        })
      }, [currentWorkspaceId, groups])

      React.useEffect(() => {
        void fetch('/dsh-enhance/groups')
          .then((response) => response.json())
          .then((data) => {
            if (data !== null && typeof data === 'object' && Array.isArray(data.groups)) setGroups(data.groups)
          })
          .catch(() => {})
      }, [])

      if (!wide) {
        return h('div', { style: railStyle },
          h('button', {
            type: 'button',
            style: railButtonStyle,
            title: t('browser.title'),
            'aria-label': t('browser.title'),
            onClick: expandSidebar,
          }, '▤'),
        )
      }

      const setIcon = (workspace, name) => {
        const next = {
          ...badgeConfig,
          [workspace.path]: { ...(badgeConfig[workspace.path] ?? {}), icon: name, logo: undefined },
        }
        setBadgeConfig(next)
        setIconFor(null)
        window.dispatchEvent(new Event('dsh-enhance:badges'))
        void fetch('/dsh-enhance/badges', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ shadowBrowser: true, workspaces: next }),
        }).catch(() => {})
      }

      const pickLogo = (key, onUploaded) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml'
        input.onchange = () => {
          const file = input.files?.[0]
          if (file === undefined) return
          if (file.size > 2 * 1024 * 1024) {
            window.alert(t('browser.logoTooLarge'))
            return
          }
          const reader = new FileReader()
          reader.onload = async () => {
            try {
              const response = await fetch('/dsh-enhance/logo', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ path: key, data: reader.result }),
              })
              // An old Host build has no route: 404 with an empty body, so never assume JSON.
              const text = await response.text()
              let data: any = {}
              try {
                data = text === '' ? {} : JSON.parse(text)
              } catch {
                // handled below by status
              }
              if (!response.ok) {
                throw new Error(data.error ?? (response.status === 404
                  ? t('browser.logoEndpointMissing')
                  : `upload failed (${response.status})`))
              }
              onUploaded(data.url)
              setIconFor(null)
            } catch (error) {
              window.alert(String(error instanceof Error ? error.message : error))
            }
          }
          reader.readAsDataURL(file)
        }
        input.click()
      }

      const uploadLogo = (workspace) => pickLogo(workspace.path, (url) => {
        const next = {
          ...badgeConfig,
          [workspace.path]: { ...(badgeConfig[workspace.path] ?? {}), logo: url },
        }
        setBadgeConfig(next)
        window.dispatchEvent(new Event('dsh-enhance:badges'))
        void fetch('/dsh-enhance/badges', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ shadowBrowser: true, workspaces: next }),
        }).catch(() => {})
      })

      const setGroupMark = (groupId, patch) => {
        const next = groups.map((group) => group.id === groupId ? { ...group, ...patch } : group)
        setGroups(next)
        setIconFor(null)
        void fetch('/dsh-enhance/groups', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ groups: next }),
        }).catch(() => {})
      }

      const moveToGroup = (path, groupId) => {
        const next = groups.map((group) => ({
          ...group,
          workspaces: (group.workspaces ?? []).filter((entry) => entry !== path),
        }))
        const target = next.find((group) => group.id === groupId)
        if (target === undefined) return
        target.workspaces.push(path)
        if (JSON.stringify(next) === JSON.stringify(groups)) return
        setGroups(next)
        void fetch('/dsh-enhance/groups', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ groups: next }),
        }).catch(() => {})
      }

      const removeFromGroup = (path) => {
        const next = groups.map((group) => ({
          ...group,
          workspaces: (group.workspaces ?? []).filter((entry) => entry !== path),
        }))
        if (JSON.stringify(next) === JSON.stringify(groups)) return
        setGroups(next)
        void fetch('/dsh-enhance/groups', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ groups: next }),
        }).catch(() => {})
      }

      const createGroup = () => {
        const name = groupDraft.trim()
        setCreatingGroup(false)
        setGroupDraft('')
        if (name === '') return
        const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'group'
        let id = base
        for (let n = 2; groups.some((group) => group.id === id); n += 1) id = base + '-' + n
        const next = [...groups, { id, title: name, workspaces: [] }]
        setGroups(next)
        void fetch('/dsh-enhance/groups', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ groups: next }),
        }).catch(() => {})
      }

      const deleteGroup = (groupId) => {
        const next = groups.filter((group) => group.id !== groupId)
        if (next.length === groups.length) return
        setGroups(next)
        void fetch('/dsh-enhance/groups', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ groups: next }),
        }).catch(() => {})
      }

      const renameGroup = (groupId, title) => {
        const next = groups.map((group) => group.id === groupId ? { ...group, title } : group)
        setGroups(next)
        void fetch('/dsh-enhance/groups', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ groups: next }),
        }).catch(() => {})
      }

      const addFolderToGroup = (groupId) => {
        void pickDirectory().then((path) => {
          if (path === null) return
          void createWorkspace(path).catch(() => {})
          moveToGroup(path, groupId)
        }).catch(() => {})
      }

      const setWorkspaceFocus = (workspaceId) => {
        setMenuFor(null)
        setIconFor(null)
        setCreatingGroup(false)
        setGroupDraft('')
        setDragPath(null)
        setDropGroup(null)
        if (workspaceId === null) {
          setFocusedWorkspaceId(null)
          const snapshot = focusSnapshot.current
          focusSnapshot.current = null
          if (snapshot !== null) {
            setCollapsed(snapshot.collapsed)
            setQuery(snapshot.query)
          }
          return
        }
        if (focusedWorkspaceId === null) {
          focusSnapshot.current = { collapsed, query }
        }
        setFocusedWorkspaceId(workspaceId)
        setQuery('')
        setCollapsed((previous) => {
          if (previous[workspaceId] !== true) return previous
          const next = { ...previous }
          delete next[workspaceId]
          return next
        })
      }

      const removeSession = (id) => {
        void archiveSession(id).catch(() => {
          if (window.confirm(t('browser.deleteRunning'))) void archiveSession(id, true).catch(() => {})
        })
      }

      const isRunningSession = (id) => {
        const status = statuses.get(id)
        return statusKind(status) === 'running' || status?.running === true
      }

      const clearSessions = (ids) => {
        setMenuFor(null)
        const clearable = ids.filter((id) => !archived.includes(id) && !isRunningSession(id))
        if (clearable.length === 0) return
        if (!window.confirm(t('browser.clearSessionsConfirm', { count: clearable.length }))) return
        for (const id of clearable) void archiveSession(id).catch(() => {})
      }

      const needle = query.trim().toLowerCase()
      const byPath = new Map(workspaces.map((workspace) => [workspace.path, workspace]))
      const groupedPaths = new Set()
      const activeGroups = virtualGroups === false ? [] : groups
      const focusedWorkspace = focusedWorkspaceId === null ? undefined : workspaces.find((workspace) => workspace.workspaceId === focusedWorkspaceId)
      const focusId = focusedWorkspace === undefined ? null : focusedWorkspaceId
      for (const group of activeGroups) {
        for (const path of group.workspaces ?? []) groupedPaths.add(path)
      }

      const renderSession = (id, indent) => {
        const status = statuses.get(id)
        const isCurrent = id === currentId
        return h('button', {
          key: id,
          type: 'button',
          className: 'dsh-enhance-row',
          'aria-current': isCurrent ? 'page' : undefined,
          style: {
            ...sessionRowStyle,
            paddingLeft: (indent ? 10 : 0) + 20 + 'px',
            ...(isCurrent
              ? {
                  background: 'var(--dsw-alias-bg-layer-3)',
                  boxShadow: 'inset 2px 0 0 var(--dsw-alias-state-business-primary)',
                }
              : {}),
          },
          onClick: () => openSession(id),
        },
        h('span', { style: { width: '12px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, h(StatusDot, { kind: statusKind(status) })),
        h('span', { style: sessionTitleStyle }, String(sessions.byId[id]?.displayTitle ?? id)),
        h('span', { style: timeStyle }, relativeTime(sessions.byId[id]?.updatedAt)),
        h('span', {
          role: 'button',
          tabIndex: 0,
          className: 'dsh-enhance-session-action',
          style: sessionActionStyle,
          title: t('browser.deleteSession'),
          'aria-label': t('browser.deleteSession'),
          onClick: (event) => {
            event.stopPropagation()
            removeSession(id)
          },
          onKeyDown: (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              event.stopPropagation()
              removeSession(id)
            }
          },
        }, h(WorkspaceIcon, { name: 'trash-2', size: 13 })),
        )
      }

      const uploadGroupLogo = (group) => pickLogo('group:' + group.id, (url) => {
        setGroupMark(group.id, { logo: url, icon: undefined })
      })

      const iconPicker = (label, current, onPick, onUpload) => h('div', {
        style: iconPopoverStyle,
        role: 'dialog',
        'aria-label': label,
      },
        h('button', { type: 'button', style: uploadLogoStyle, onClick: onUpload }, t('browser.uploadLogo')),
        Object.keys(LUCIDE).map((name) => h('button', {
          key: name,
          type: 'button',
          style: iconChoiceStyle(current === name),
          title: name,
          'aria-label': name,
          onClick: () => onPick(name),
        }, h(WorkspaceIcon, { name, size: 18 }))),
      )

      const renderWorkspace = (workspace, indent) => {
        const badge = badgeOf(workspace, badgeConfig)
        const title = workspace.title || workspace.path
        const sessionIds = workspace.sessionIds.filter((id) => !archived.includes(id))
        const clearableWorkspaceSessions = sessionIds.filter((id) => !isRunningSession(id))
        const visibleSessions = needle === ''
          ? sessionIds
          : sessionIds.filter((id) => String(sessions.byId[id]?.displayTitle ?? id).toLowerCase().includes(needle))
        const workspaceMatch = needle === ''
          || title.toLowerCase().includes(needle)
          || workspace.path.toLowerCase().includes(needle)
        if (!workspaceMatch && visibleSessions.length === 0) return null
        const menuOpen = menuFor === workspace.workspaceId
        const iconOpen = iconFor === workspace.workspaceId
        const isCollapsed = collapsed[workspace.workspaceId] === true
        const isCurrentWorkspace = workspace.workspaceId === currentWorkspaceId
        const kinds = sessionIds.map((id) => statusKind(statuses.get(id)))
        const workspaceStatus = kinds.includes('waiting') ? 'waiting'
          : kinds.includes('running') ? 'running'
            : kinds.includes('done') ? 'done'
              : 'idle'
        return h('div', {
          key: workspace.workspaceId,
          style: workspaceBlockStyle,
          draggable: true,
          onDragStart: (event) => {
            event.dataTransfer.setData('text/plain', workspace.path)
            event.dataTransfer.effectAllowed = 'move'
            setDragPath(workspace.path)
          },
          onDragEnd: () => {
            setDragPath(null)
            setDropGroup(null)
          },
        },
          h('div', {
            className: 'dsh-enhance-row',
            style: {
              ...workspaceRowStyle,
              paddingLeft: (indent ? 16 : 0) + 4 + 'px',
              position: 'relative',
              ...(isCurrentWorkspace ? { boxShadow: 'inset 2px 0 0 var(--dsw-alias-state-business-primary)' } : {}),
            },
          },
            h('button', {
              type: 'button',
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                flex: '1',
                minWidth: 0,
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                font: 'inherit',
                cursor: 'pointer',
                padding: 0,
                textAlign: 'left',
              },
              'aria-expanded': !isCollapsed,
              title: workspace.path,
              onClick: () => setCollapsed({ ...collapsed, [workspace.workspaceId]: !isCollapsed }),
            },
            h('span', {
              style: {
                ...iconStyle,
                color: isCollapsed ? 'var(--dsw-alias-label-secondary)' : 'var(--dsw-alias-state-success-primary)',
              },
            }, badge?.logo
              ? h('img', {
                  src: badge.logo,
                  alt: '',
                  width: 16,
                  height: 16,
                  style: { display: 'block', width: '16px', height: '16px', objectFit: 'contain', borderRadius: 'var(--dsw-radius-xs)' },
                })
              : h(WorkspaceIcon, { name: badge?.icon ?? 'folder', size: 16 })),
            h('span', { style: workspaceTitleStyle }, title),
            ),
            h('span', {
              style: {
                flex: 'none',
                fontSize: '10px',
                lineHeight: '16px',
                color: 'var(--dsw-alias-label-secondary)',
                fontVariantNumeric: 'tabular-nums',
              },
            }, String(sessionIds.length)),
            workspaceStatus === 'idle' ? null : h(StatusDot, { kind: workspaceStatus }),
            badge?.badge ? h('span', { style: badgeStyle(badge.color) }, badge.badge) : null,
            h('button', {
              type: 'button',
              style: actionStyle,
              title: t('browser.newSession'),
              'aria-label': t('browser.newSession'),
              onClick: () => startSession(workspace.workspaceId),
            }, '+'),
            h('button', {
              type: 'button',
              style: actionStyle,
              title: t('browser.more'),
              'aria-label': t('browser.more'),
              'aria-expanded': menuOpen,
              onClick: () => {
                setMenuFor(menuOpen ? null : workspace.workspaceId)
                setIconFor(null)
              },
            }, '⋯'),
            menuOpen
              ? h('div', { style: moreMenuStyle, role: 'menu' },
                  h('button', {
                    type: 'button',
                    role: 'menuitem',
                    style: menuItemStyle,
                    onClick: () => setWorkspaceFocus(focusId === workspace.workspaceId ? null : workspace.workspaceId),
                  }, t(focusId === workspace.workspaceId ? 'browser.unfocus' : 'browser.focus')),
                  h('button', {
                    type: 'button',
                    role: 'menuitem',
                    style: menuItemStyle,
                    onClick: () => {
                      setMenuFor(null)
                      setIconFor(workspace.workspaceId)
                    },
                  }, t('browser.changeIcon')),
                  h('button', {
                    type: 'button',
                    role: 'menuitem',
                    style: menuItemStyle,
                    onClick: () => {
                      setMenuFor(null)
                      setRenaming(workspace.workspaceId)
                      setRenameDraft(title)
                    },
                  }, t('browser.rename')),
                  clearableWorkspaceSessions.length === 0 ? null : h('button', {
                    type: 'button',
                    role: 'menuitem',
                    style: menuItemStyle,
                    onClick: () => clearSessions(sessionIds),
                  }, t('browser.clearSessions')),
                  h('button', {
                    type: 'button',
                    role: 'menuitem',
                    style: menuItemStyle,
                    onClick: () => {
                      setMenuFor(null)
                      if (window.confirm(t('browser.deleteConfirm', { title }))) void deleteWorkspace(workspace.workspaceId).catch(() => {})
                    },
                  }, t('browser.delete')),
                )
              : null,
            iconOpen
              ? iconPicker(t('browser.changeIcon'), badge?.icon, (name) => setIcon(workspace, name), () => uploadLogo(workspace))
              : null,
          ),
          renaming === workspace.workspaceId
            ? h('input', {
                style: searchStyle,
                value: renameDraft,
                autoFocus: true,
                'aria-label': t('browser.renamePrompt'),
                onChange: (event) => setRenameDraft(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Escape') {
                    setRenaming(null)
                    return
                  }
                  if (event.key !== 'Enter') return
                  const next = renameDraft.trim()
                  if (next === '') return
                  setRenaming(null)
                  void renameWorkspace(workspace.workspaceId, next).catch(() => {})
                },
                onBlur: () => setRenaming(null),
              })
            : null,
          isCollapsed ? null : visibleSessions.map((id) => renderSession(id, indent)),
        )
      }

      const ungrouped = focusedWorkspace === undefined
        ? workspaces.filter((workspace) => !groupedPaths.has(workspace.path))
        : [focusedWorkspace]
      const shownGroups = focusedWorkspace === undefined ? activeGroups : []
      const rows = []
      for (const group of shownGroups) {
        const members = (group.workspaces ?? []).map((path) => byPath.get(path)).filter((workspace) => workspace !== undefined)
        const groupSessionIds = members.flatMap((workspace) => workspace.sessionIds)
        const clearableGroupSessions = groupSessionIds.filter((id) => !archived.includes(id) && !isRunningSession(id))
        const groupMenuKey = 'group:' + group.id
        const groupMenuOpen = menuFor === groupMenuKey
        const groupCollapsed = collapsed[groupMenuKey] === true
        const groupOverlayOpen = groupMenuOpen
          || iconFor === groupMenuKey
          || members.some((workspace) => menuFor === workspace.workspaceId || iconFor === workspace.workspaceId)
        rows.push(h('div', {
          key: 'group:' + group.id,
          className: 'dsh-enhance-group',
          style: {
            ...groupStyle,
            ...(groupOverlayOpen ? { overflow: 'visible', position: 'relative', zIndex: 2 } : {}),
            ...(dropGroup === group.id
              ? { outline: '1px dashed var(--dsw-alias-state-success-primary)', outlineOffset: '-2px' }
              : {}),
          },
          onDragOver: (event) => {
            if (dragPath === null) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            if (dropGroup !== group.id) setDropGroup(group.id)
          },
          onDragLeave: (event) => {
            if (event.currentTarget.contains(event.relatedTarget)) return
            setDropGroup(null)
          },
          onDrop: (event) => {
            event.preventDefault()
            const path = event.dataTransfer.getData('text/plain') || dragPath
            setDragPath(null)
            setDropGroup(null)
            if (path !== null && path !== '') moveToGroup(path, group.id)
          },
        },
          h('div', { className: 'dsh-enhance-row', style: { ...workspaceRowStyle, paddingLeft: '8px', position: 'relative' } },
            h('button', {
              type: 'button',
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                flex: '1',
                minWidth: 0,
                border: 'none',
                background: 'transparent',
                color: 'inherit',
                font: 'inherit',
                cursor: 'pointer',
                padding: 0,
                textAlign: 'left',
              },
              'aria-expanded': !groupCollapsed,
              title: group.title,
              onClick: () => setCollapsed({ ...collapsed, [groupMenuKey]: !groupCollapsed }),
            },
            h('span', { style: iconStyle }, group.logo
              ? h('img', {
                  src: group.logo,
                  alt: '',
                  width: 16,
                  height: 16,
                  style: { display: 'block', width: '16px', height: '16px', objectFit: 'contain', borderRadius: 'var(--dsw-radius-xs)' },
                })
              : h(WorkspaceIcon, { name: group.icon ?? 'folder', size: 16 })),
            h('span', { style: workspaceTitleStyle }, group.title),
            h('span', { style: { flex: 'none', fontSize: '10px', color: 'var(--dsw-alias-label-secondary)' } }, String(members.length))),
            members.length === 0
              ? h('button', {
                  type: 'button',
                  style: actionStyle,
                  title: t('browser.deleteGroup'),
                  'aria-label': t('browser.deleteGroup'),
                  onClick: () => {
                    if (window.confirm(t('browser.deleteGroupConfirm', { title: group.title }))) deleteGroup(group.id)
                  },
                }, h(WorkspaceIcon, { name: 'trash-2', size: 13 }))
              : null,
            h('button', {
              type: 'button',
              style: actionStyle,
              title: t('browser.more'),
              'aria-label': t('browser.more'),
              'aria-expanded': groupMenuOpen,
              onClick: () => {
                setMenuFor(groupMenuOpen ? null : groupMenuKey)
                setIconFor(null)
              },
            }, '⋯'),
            groupMenuOpen
              ? h('div', { style: moreMenuStyle, role: 'menu' },
                  h('button', {
                    type: 'button',
                    role: 'menuitem',
                    style: menuItemStyle,
                    onClick: () => {
                      setMenuFor(null)
                      setIconFor(groupMenuKey)
                    },
                  }, t('browser.changeIcon')),
                  h('button', {
                    type: 'button',
                    role: 'menuitem',
                    style: menuItemStyle,
                    onClick: () => {
                      setMenuFor(null)
                      setRenaming(groupMenuKey)
                      setRenameDraft(group.title)
                    },
                  }, t('browser.renameGroup')),
                  clearableGroupSessions.length === 0 ? null : h('button', {
                    type: 'button',
                    role: 'menuitem',
                    style: menuItemStyle,
                    onClick: () => clearSessions(groupSessionIds),
                  }, t('browser.clearSessions')),
                )
              : null,
            iconFor === groupMenuKey
              ? iconPicker(
                  t('browser.changeIcon'),
                  group.icon,
                  (name) => setGroupMark(group.id, { icon: name, logo: undefined }),
                  () => uploadGroupLogo(group),
                )
              : null,
            h('button', {
              type: 'button',
              style: actionStyle,
              title: t('browser.addFolder'),
              'aria-label': t('browser.addFolder'),
              onClick: () => addFolderToGroup(group.id),
            }, '+'),
          ),
          renaming === groupMenuKey
            ? h('input', {
                style: searchStyle,
                value: renameDraft,
                autoFocus: true,
                'aria-label': t('browser.groupName'),
                onChange: (event) => setRenameDraft(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Escape') {
                    setRenaming(null)
                    return
                  }
                  if (event.key !== 'Enter') return
                  const next = renameDraft.trim()
                  if (next === '') return
                  setRenaming(null)
                  renameGroup(group.id, next)
                },
                onBlur: () => setRenaming(null),
              })
            : null,
          groupCollapsed ? null : members.map((workspace) => renderWorkspace(workspace, true)),
        ))
      }
      for (const workspace of ungrouped) {
        if (focusedWorkspace !== undefined) {
          const row = renderWorkspace(workspace, false)
          if (row !== null) rows.push(row)
          continue
        }
        const sessionIds = workspace.sessionIds.filter((id) => !archived.includes(id))
        if (sessionIds.length === 0) {
          const row = renderWorkspace(workspace, false)
          if (row !== null) rows.push(row)
          continue
        }
        const title = workspace.title || workspace.path
        const workspaceMatch = needle === ''
          || title.toLowerCase().includes(needle)
          || workspace.path.toLowerCase().includes(needle)
        const visible = workspaceMatch
          ? sessionIds
          : sessionIds.filter((id) => String(sessions.byId[id]?.displayTitle ?? id).toLowerCase().includes(needle))
        for (const id of visible) rows.push(renderSession(id, false))
      }
      if (dragPath !== null && focusId === null) {
        rows.push(h('div', {
          key: 'ungroup',
          onDragOver: (event) => {
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
          },
          onDrop: (event) => {
            event.preventDefault()
            const path = event.dataTransfer.getData('text/plain') || dragPath
            setDragPath(null)
            setDropGroup(null)
            if (path !== null && path !== '') removeFromGroup(path)
          },
          style: {
            margin: '2px 0 0',
            padding: '6px 8px',
            border: '1px dashed var(--dsw-alias-border-l2)',
            borderRadius: 'var(--dsw-radius-xs)',
            fontSize: '11px',
            textAlign: 'center',
            color: 'var(--dsw-alias-label-secondary)',
          },
        }, t('browser.ungroupDrop')))
      }

      return h('div', { style: browserRootStyle },
        h('style', null, browserCss),
        h('div', { style: browserHeaderStyle },
          h('span', { style: browserTitleStyle }, t('browser.title')),
          focusId === null ? null : h('button', {
            type: 'button',
            style: actionStyle,
            title: t('browser.unfocus'),
            'aria-label': t('browser.unfocus'),
            onClick: () => setWorkspaceFocus(null),
          }, '×'),
          h('button', {
            type: 'button',
            style: actionStyle,
            title: t('browser.collapseAll'),
            'aria-label': t('browser.collapseAll'),
            onClick: () => {
              const next = {}
              const runningPaths = new Set()
              for (const workspace of workspaces) {
                const running = workspace.sessionIds.some((id) => statusKind(statuses.get(id)) === 'running')
                if (running) runningPaths.add(workspace.path)
                else next[workspace.workspaceId] = true
              }
              for (const group of activeGroups) {
                const running = (group.workspaces ?? []).some((path) => runningPaths.has(path))
                if (!running) next['group:' + group.id] = true
              }
              setCollapsed(next)
            },
          }, '⊟'),
          h('button', {
            type: 'button',
            style: headerAddStyle,
            title: t('browser.newGroup'),
            'aria-label': t('browser.newGroup'),
            onClick: () => {
              setCreatingGroup(true)
              setGroupDraft('')
            },
          }, '+'),
        ),
        h('input', {
          style: searchStyle,
          type: 'search',
          value: query,
          placeholder: t('browser.search'),
          'aria-label': t('browser.search'),
          onChange: (event) => setQuery(event.target.value),
        }),
        h('div', { style: overlayOpen ? { ...browserListStyle, overflowY: 'visible' } : browserListStyle },
          creatingGroup
            ? h('input', {
                style: searchStyle,
                value: groupDraft,
                autoFocus: true,
                placeholder: t('browser.groupName'),
                'aria-label': t('browser.groupName'),
                onChange: (event) => setGroupDraft(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === 'Escape') {
                    setCreatingGroup(false)
                    setGroupDraft('')
                    return
                  }
                  if (event.key === 'Enter') createGroup()
                },
                onBlur: () => setCreatingGroup(false),
              })
            : null,
          rows.length === 0 && !creatingGroup ? h('div', { style: browserEmptyStyle }, t('browser.empty')) : rows,
        ),
      )
    }

    function ShadowBrowserBoundary(props) {
      return h(Boundary, { onCrash: props.onCrash }, h(ShadowBrowser, props))
    }


    const inject = ['slots', 'locale', 'uiWorkspace', 'workspaces', 'sessions', 'sidebarRight', 'shortcuts', 'layout', 'remote', 'remote.session', 'jobs']

    function DecoratorStyle() {
      const [decorators, setDecorators] = React.useState({ tools: {}, variants: {} })
      React.useEffect(() => {
        void fetch('/dsh-enhance/decorators')
          .then((response) => response.json())
          .then((data) => {
            if (data === null || typeof data !== 'object') return
            setDecorators({
              tools: data.tools !== null && typeof data.tools === 'object' ? data.tools : {},
              variants: data.variants !== null && typeof data.variants === 'object' ? data.variants : {},
            })
          })
          .catch(() => {})
      }, [])
      return h('style', { 'data-dsh-enhance-decorators': '' }, decoratorCss(decorators))
    }

    function SettingsPage({ t }) {
      const [config, setConfig] = React.useState(null)
      const [saving, setSaving] = React.useState(false)

      React.useEffect(() => {
        void fetch('/dsh-enhance/config')
          .then((response) => response.json())
          .then((data) => setConfig(data !== null && typeof data === 'object' ? data : {}))
          .catch(() => setConfig({}))
      }, [])

      const toggle = (key) => {
        const next = { ...config, [key]: config[key] !== true }
        setConfig(next)
        setSaving(true)
        void fetch('/dsh-enhance/config', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(next),
        }).finally(() => setSaving(false))
      }

      if (config === null) {
        return h('div', { style: { padding: '16px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, t('settings.loading'))
      }

      const rows = [
        ['customLeftbar', t('settings.customLeftbar'), t('settings.customLeftbarHint')],
        ['globalBar', t('settings.globalBar'), t('settings.globalBarHint')],
        ['statusbar', t('settings.statusbar'), t('settings.statusbarHint')],
        ['rightbar', t('settings.rightbar'), t('settings.rightbarHint')],
        ['flow', t('settings.flow'), t('settings.flowHint')],
        ['virtualGroups', t('settings.virtualGroups'), t('settings.virtualGroupsHint')],
        ['splitPanes', t('settings.splitPanes'), t('settings.splitPanesHint')],
      ]

      return h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: '4px', padding: '16px' } },
        h('h2', { style: { margin: '0 0 8px', fontSize: '16px', fontWeight: 600 } }, t('settings.title')),
        rows.map(([key, label, hint]) => h(
          'div',
          {
            key,
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '10px 0',
              borderBottom: '1px solid var(--dsw-alias-border-l2)',
            },
          },
          h(
            'div',
            { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { fontSize: '13px' } }, label),
            h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, hint),
          ),
          h(
            'button',
            {
              type: 'button',
              role: 'switch',
              'aria-checked': config[key] === true,
              'aria-label': label,
              disabled: saving,
              onClick: () => toggle(key),
              style: {
                position: 'relative',
                width: '36px',
                height: '20px',
                flex: 'none',
                border: 'none',
                borderRadius: '10px',
                background: config[key] === true ? 'var(--dsw-alias-state-business-primary)' : 'var(--dsw-alias-border-l3)',
                cursor: 'pointer',
                padding: 0,
              },
            },
            h('span', {
              style: {
                position: 'absolute',
                top: '2px',
                left: config[key] === true ? '18px' : '2px',
                width: '16px',
                height: '16px',
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.15s',
              },
            }),
          ),
        )),
        h('div', { style: { marginTop: '8px', fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, t('settings.reload')),
      )
    }

    const backCss = `
      .dsh-enhance-back { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin-right: 4px; border: none; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 16px; line-height: 1; }
      .dsh-enhance-back:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dsh-enhance-back:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
      .dsh-enhance-project { display: inline-flex; align-items: center; max-width: 200px; margin-right: 8px; padding: 2px 8px; border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    `

    // The host clears the selected panel when a Session opens, so remember the
    // last panel to offer a way back to it (e.g. the Linear board). The header
    // unmounts while a panel is shown, so the memory lives outside the component.
    let lastPanelId: any = null

    function ModelPinsPage({ t }) {
      const [data, setData] = React.useState(null)
      const [query, setQuery] = React.useState('')
      const [saving, setSaving] = React.useState(false)
      const [error, setError] = React.useState(null)

      React.useEffect(() => {
        void fetch('/dsh-enhance/model-pins')
          .then((response) => response.json())
          .then((payload) => {
            setData({
              pins: Array.isArray(payload?.pins) ? payload.pins : [],
              providers: Array.isArray(payload?.providers) ? payload.providers : [],
            })
          })
          .catch(() => {
            setData({ pins: [], providers: [] })
            setError(t('pins.failed'))
          })
      }, [])

      const toggle = (key) => {
        if (data === null) return
        const previous = data.pins
        const pins = previous.includes(key) ? previous.filter((pin) => pin !== key) : [...previous, key]
        setData({ ...data, pins })
        setSaving(true)
        setError(null)
        void fetch('/dsh-enhance/model-pins', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ pins }),
        })
          .then((response) => { if (!response.ok) throw new Error(String(response.status)) })
          .catch(() => {
            setData((current) => current === null ? current : { ...current, pins: previous })
            setError(t('pins.failed'))
          })
          .finally(() => setSaving(false))
      }

      const hint = { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', lineHeight: '16px' }
      if (data === null) {
        return h('div', { style: { padding: '16px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, t('pins.loading'))
      }
      const needle = query.trim().toLowerCase()
      const providers = data.providers
        .map((provider) => ({
          ...provider,
          models: provider.models.filter((model) => needle === ''
            || (model.name + ' ' + model.id + ' ' + provider.name).toLowerCase().includes(needle)),
        }))
        .filter((provider) => provider.models.length > 0)
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', padding: '16px', minHeight: 0 } },
        h('h2', { style: { margin: '0 0 8px', fontSize: '16px', fontWeight: 600 } }, t('pins.title')),
        h('div', { style: hint }, t('pins.hint')),
        h('input', {
          type: 'search',
          value: query,
          placeholder: t('pins.search'),
          'aria-label': t('pins.search'),
          onChange: (event) => setQuery(event.currentTarget.value),
          style: {
            height: '32px',
            padding: '0 8px',
            border: '1px solid var(--dsw-alias-border-l1)',
            borderRadius: 'var(--dsw-radius-sm)',
            background: 'var(--dsw-alias-bg-layer-1)',
            color: 'var(--dsw-alias-label-primary)',
            font: 'inherit',
            fontSize: '13px',
          },
        }),
        error === null ? null : h('div', { role: 'alert', style: { fontSize: '12px', color: 'var(--dsw-alias-state-error-primary)' } }, error),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px', overflow: 'auto', minHeight: 0 } },
          providers.length === 0
            ? h('div', { style: hint }, t('pins.empty'))
            : providers.map((provider) => h('section', { key: provider.id },
                h('div', {
                  style: {
                    marginBottom: '4px',
                    fontSize: '11px',
                    fontWeight: 600,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: 'var(--dsw-alias-label-secondary)',
                  },
                }, provider.name + ' · ' + provider.models.length),
                provider.models.map((model) => {
                  const key = provider.id + '/' + model.id
                  const pinned = data.pins.includes(key)
                  return h('label', {
                    key,
                    title: key,
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '4px 0',
                      borderBottom: '1px solid var(--dsw-alias-border-l2)',
                      cursor: saving ? 'default' : 'pointer',
                    },
                  },
                  h('input', { type: 'checkbox', checked: pinned, disabled: saving, onChange: () => toggle(key), 'aria-label': model.name }),
                  h('span', { style: { flex: 'none', fontSize: '13px' } }, model.name),
                  h('span', {
                    style: {
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      textAlign: 'right',
                      fontSize: '11px',
                      color: 'var(--dsw-alias-label-tertiary)',
                    },
                  }, model.id),
                  pinned ? h('span', { style: { flex: 'none', fontSize: '10px', fontWeight: 700, color: 'var(--dsw-alias-state-success-primary)' } }, t('pins.pinned')) : null)
                }))))
      )
    }

    function HeaderLeading({ usePanelInfo, useSessions, useWorkspaces, t }) {
      const panel = usePanelInfo((state) => state.activePanelId)
      const sessions = useSessions((state) => state)
      const workspaces = useWorkspaces((state) => state.items)
      const [failed, setFailed] = React.useState(false)
      React.useEffect(() => {
        if (panel !== null) setFailed(false)
      }, [panel])
      const currentId = (Object.values(sessions.byId) as any[]).find((session) => (session.retainedBy?.mainView ?? 0) > 0)?.id
      const summary = currentId === undefined ? undefined : sessions.byId[currentId]
      const workspace = currentId === undefined || !Array.isArray(workspaces)
        ? undefined
        : workspaces.find((item) => Array.isArray(item.sessionIds) && item.sessionIds.includes(currentId))
      const project = workspace !== undefined
        ? String(workspace.title || workspace.path)
        : typeof summary?.cwd === 'string' && summary.cwd !== ''
          ? summary.cwd.split(/[\\/]/).filter((part) => part !== '').at(-1) ?? ''
          : ''
      const projectPath = workspace !== undefined ? String(workspace.path || project) : summary?.cwd
      const back = panel === null && lastPanelId !== null && !failed
      if (project === '' && !back) return null
      return h(React.Fragment, null,
        h('style', null, backCss),
        project === ''
          ? null
          : h('span', {
              className: 'dsh-enhance-project',
              title: String(projectPath ?? project),
              'aria-label': t('header.project') + ': ' + project,
            }, project),
        back ? h('button', {
          type: 'button',
          className: 'dsh-enhance-back',
          title: t('header.back'),
          'aria-label': t('header.back'),
          onClick: () => {
            try {
              layoutService.selectPanel(lastPanelId)
            } catch {
              lastPanelId = null
              setFailed(true)
            }
          },
        }, '\u2190') : null)
    }

    let paletteReturnFocus: any = null
    let paletteRanAction = false

    const togglePalette = () => {
      const open = paletteStore.get()
      if (!open) paletteReturnFocus = document.activeElement
      paletteStore.set(!open)
    }

    const paletteStore = (() => {
      let open = false
      const listeners = new Set<() => void>()
      const emit = () => { for (const listener of listeners) listener() }
      return {
        get: () => open,
        subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
        set: (next) => { if (open === next) return; open = next; emit() },
      }
    })()

    const paletteStyle = `
      .dshEnhance-palette { position: fixed; inset: 0; z-index: 60; display: flex; align-items: flex-start; justify-content: center; padding: 12vh 16px 16px; background: var(--dsw-alias-bg-mask-1); }
      .dshEnhance-palette-panel { display: flex; flex-direction: column; width: min(560px, 100%); max-height: min(60vh, 520px); overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-3); box-shadow: var(--dsw-elevation-prominent); }
      .dshEnhance-palette-head { display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 16px; }
      .dshEnhance-palette-title { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border-width: 0; }
      .dshEnhance-palette-panel [cmdk-input] { flex: 1; min-width: 0; padding: 8px 0; border: 0; outline: 0; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 22px; }
      .dshEnhance-palette-panel [cmdk-input]::placeholder { color: var(--dsw-alias-label-tertiary); }
      .dshEnhance-palette-panel [cmdk-input]:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary); outline-offset: -2px; border-radius: var(--dsw-radius-xs); }
      .dshEnhance-palette-close { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--dsw-radius-xs); background: transparent; color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 16px; line-height: 16px; cursor: pointer; }
      .dshEnhance-palette-close:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .dshEnhance-palette-close:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
      .dshEnhance-palette-panel [cmdk-list] { overflow: auto; padding: 6px 6px 8px; border-top: 1px solid var(--dsw-alias-border-l1); }
      .dshEnhance-palette-panel [cmdk-group-heading] { padding: 6px 8px 2px; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; font-weight: 500; }
      .dshEnhance-palette-panel [cmdk-item] { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: var(--dsw-radius-sm); color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px; cursor: pointer; }
      .dshEnhance-palette-panel [cmdk-item][data-selected="true"] { background: var(--dsw-alias-interactive-bg-hover); box-shadow: inset 2px 0 0 var(--dsw-alias-state-success-primary); }
      .dshEnhance-palette-panel [cmdk-empty] { padding: 16px 14px; color: var(--dsw-alias-label-tertiary); font-size: 13px; line-height: 20px; }
      .dshEnhance-palette-label { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dshEnhance-palette-detail { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
      .dshEnhance-palette-hint { flex: none; margin-left: auto; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
      @media (prefers-reduced-motion: no-preference) {
        .dshEnhance-palette-panel { animation: dshEnhance-palette-in 180ms cubic-bezier(0.4, 0, 0.2, 1); }
        @keyframes dshEnhance-palette-in { from { opacity: 0; transform: translateY(-4px) scale(.98); } }
      }
    `

    const shortcutKeys = (id) => {
      try {
        const row = (shortcutsService?.catalog?.getSnapshot?.() ?? []).find((entry) => entry.id === id)
        return Array.isArray(row?.keys) ? row.keys.join('') : ''
      } catch {
        return ''
      }
    }

    const shortPath = (path) => {
      if (typeof path !== 'string' || path === '') return ''
      return path.split(/[\\/]/).filter((part) => part !== '').slice(-2).join('/')
    }

    const paletteCurrentSession = () => {
      const state: any = sessionsService?.list?.getSnapshot?.()
      return (Object.values(state?.byId ?? {}) as any[]).find((row) => (row?.retainedBy?.mainView ?? 0) > 0)
    }

    const paletteFocusComposer = () => {
      const row = paletteCurrentSession()
      if (row === undefined) return
      // Two host routes: the scoped service, then the binding's own context.
      try {
        const scoped = sessionsService.scope(row.id)
        scoped.conversation.input.for(scoped).focus()
        return
      } catch {
        // Fall through to the binding route.
      }
      try {
        const binding = sessionsService.binding(row.id)
        binding?.ctx?.get?.('conversation')?.input?.for(binding.ctx)?.focus?.()
      } catch {
        // No composer on screen; nothing to focus.
      }
    }

    // The voicing window has no public focus API; its stable class is the contract.
    const paletteVoicingMounted = () => document.querySelector('.dshv-window') !== null

    const paletteFocusVoicing = () => {
      const input = document.querySelector('.dshv-window input, .dshv-window textarea')
      if (input instanceof HTMLElement) input.focus()
    }

    const paletteOpenTerminal = () => {
      void dockStore.refresh().then(() => {
        const shell = dockStore.get().shells[0]?.path
        if (shell === undefined) return
        void dockStore.create(shell).then((created) => {
          if (created !== undefined) addGlobalTab({ id: created.id, kind: 'terminal', title: created.title, url: created.url })
        })
      })
    }

    const palettePanels = (ctx) => {
      try {
        return (ctx.slots.entries?.('sidebar.panellist') ?? [])
          .map((entry) => {
            const options = entry?.options ?? {}
            let label = options.label
            if (typeof label === 'function') label = label()
            if (typeof label === 'function') label = label()
            const id = typeof options.id === 'string' ? options.id : ''
            return { id, label: typeof label === 'string' && label !== '' ? label : id }
          })
          .filter((row) => row.id !== '')
      } catch {
        return []
      }
    }

    const paletteItem = (key, label, detail, hint, value, onSelect) => h(Command.Item, {
      key,
      value,
      onSelect,
      className: 'dshEnhance-palette-row',
    },
      h('span', { className: 'dshEnhance-palette-label' }, label),
      typeof detail === 'string' && detail !== '' ? h('span', { className: 'dshEnhance-palette-detail' }, detail) : null,
      typeof hint === 'string' && hint !== '' ? h('kbd', { className: 'dshEnhance-palette-hint' }, hint) : null,
    )

    // Stable store bindings: a detached call must not depend on `this`.
    const subscribeSessions = (listener) => sessionsService.list.subscribe(listener)
    const getSessions = () => sessionsService.list.getSnapshot()
    const subscribeWorkspaces = (listener) => workspacesService.list.subscribe(listener)
    const getWorkspaces = () => workspacesService.list.getSnapshot()

    function PaletteSurface({ t }) {
      const sessionState = React.useSyncExternalStore(subscribeSessions, getSessions)
      const workspaceState = React.useSyncExternalStore(subscribeWorkspaces, getWorkspaces)
      const panelRef = React.useRef(null)
      const panelRows = paletteContext === null ? [] : palettePanels(paletteContext)
      const [voicingMounted, setVoicingMounted] = React.useState(false)

      React.useEffect(() => {
        const previous = paletteReturnFocus
        setVoicingMounted(paletteVoicingMounted())
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          paletteStore.set(false)
        }
        const onFocusIn = (event) => {
          const panel = panelRef.current
          if (panel !== null && event.target instanceof Node && !panel.contains(event.target)) {
            const input = panel.querySelector('input')
            if (input instanceof HTMLElement) input.focus()
          }
        }
        window.addEventListener('keydown', onKeyDown, true)
        document.addEventListener('focusin', onFocusIn)
        return () => {
          window.removeEventListener('keydown', onKeyDown, true)
          document.removeEventListener('focusin', onFocusIn)
          // An action may move focus itself; only a plain dismissal restores the trigger.
          if (!paletteRanAction && previous instanceof HTMLElement && previous.isConnected) previous.focus()
          paletteRanAction = false
          paletteReturnFocus = null
        }
      }, [])

      const run = (action) => {
        paletteRanAction = true
        paletteStore.set(false)
        try {
          action()
        } catch {
          // A stale session or an absent service must not break the page.
        }
      }

      const workspaceSnapshot: any = workspaceState
      const archived = new Set(Array.isArray(workspaceSnapshot?.archivedSessionIds) ? workspaceSnapshot.archivedSessionIds : [])
      const sessions = (Object.values((sessionState as any)?.byId ?? {}) as any[])
        .filter((row) => row !== null && typeof row === 'object' && !archived.has(row.id))
        .sort((a, b) => Number(b.updatedAt ?? 0) - Number(a.updatedAt ?? 0))
      const workspaces = (Array.isArray(workspaceSnapshot?.items) ? workspaceSnapshot.items : [])
        .slice()
        .sort((a, b) => String(a.title ?? a.path ?? '').localeCompare(String(b.title ?? b.path ?? '')))

      const actions = [
        {
          id: 'new-chat',
          label: t('palette.newChat'),
          detail: t('palette.newChatDetail'),
          hint: shortcutKeys('session.new'),
          run: () => { try { uiWorkspaceService.startSession() } catch { /* no workspace */ } },
        },
        {
          id: 'new-terminal',
          label: t('palette.newTerminal'),
          detail: t('palette.newTerminalDetail'),
          hint: shortcutKeys('dsh-enhance.newTab'),
          run: paletteOpenTerminal,
        },
        {
          id: 'toggle-sidebar',
          label: t('palette.toggleSidebar'),
          detail: t('palette.toggleSidebarDetail'),
          hint: shortcutKeys('sidebar.left.toggle'),
          run: () => { try { layoutService.toggleSidebar() } catch { /* no layout */ } },
        },
        {
          id: 'toggle-rightbar',
          label: t('palette.toggleRightbar'),
          detail: t('palette.toggleRightbarDetail'),
          hint: shortcutKeys('sidebar.right.toggle'),
          run: () => { try { sidebarRight?.toggleExpanded() } catch { /* no surface yet */ } },
        },
        {
          id: 'focus-ask',
          label: t('palette.focusAsk'),
          detail: t('palette.focusAskDetail'),
          hint: '',
          run: paletteFocusComposer,
        },
      ]
      if (voicingMounted) {
        actions.push({
          id: 'focus-voicing',
          label: t('palette.focusVoicing'),
          detail: t('palette.focusVoicingDetail'),
          hint: '',
          run: paletteFocusVoicing,
        })
      }

      const titleId = React.useId()

      return h('div', {
        className: 'dshEnhance-palette',
        onMouseDown: (event) => { if (event.target === event.currentTarget) paletteStore.set(false) },
      },
        h('style', null, paletteStyle),
        // shortcut: background stays tabbable behind aria-modal, upgrade when the host exposes a dialog primitive.
        h('div', {
          className: 'dshEnhance-palette-panel',
          ref: panelRef,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
        },
          h('h2', { className: 'dshEnhance-palette-title', id: titleId }, t('palette.title')),
          h(Command, { label: t('palette.title'), loop: true },
            h('div', { className: 'dshEnhance-palette-head' },
              h(Command.Input, { autoFocus: true, placeholder: t('palette.placeholder') }),
              h('button', {
                type: 'button',
                className: 'dshEnhance-palette-close',
                'aria-label': t('palette.close'),
                title: t('palette.close'),
                onClick: () => paletteStore.set(false),
              }, '\u00d7'),
            ),
            h(Command.List, { label: t('palette.title') },
              h(Command.Empty, null, t('palette.empty')),
              h(Command.Group, { heading: t('palette.groupActions') },
                actions.map((action) => paletteItem(
                  action.id,
                  action.label,
                  action.detail,
                  action.hint,
                  action.label + ' ' + action.detail + ' ' + action.id,
                  () => run(action.run),
                ))),
              panelRows.length === 0 ? null : h(Command.Group, { heading: t('palette.groupPanels') },
                panelRows.map((row) => paletteItem(
                  'panel:' + row.id,
                  row.label,
                  '',
                  '',
                  row.label + ' ' + row.id,
                  () => run(() => { try { layoutService.selectPanel(row.id) } catch { /* not registered */ } }),
                ))),
              sessions.length === 0 ? null : h(Command.Group, { heading: t('palette.groupSessions') },
                sessions.map((row) => paletteItem(
                  'session:' + row.id,
                  String(row.displayTitle ?? row.title ?? row.id),
                  shortPath(row.cwd),
                  '',
                  String(row.displayTitle ?? row.title ?? row.id) + ' ' + String(row.cwd ?? '') + ' ' + row.id,
                  () => run(() => uiWorkspaceService.openSession(row.id)),
                ))),
              workspaces.length === 0 ? null : h(Command.Group, { heading: t('palette.groupWorkspaces') },
                workspaces.map((row) => paletteItem(
                  'workspace:' + row.workspaceId,
                  String(row.title ?? row.path ?? row.workspaceId),
                  shortPath(row.path),
                  '',
                  String(row.title ?? '') + ' ' + String(row.path ?? '') + ' ' + row.workspaceId,
                  () => run(() => { void Promise.resolve(uiWorkspaceService.openWorkspace(row.workspaceId)).catch(() => {}) }),
                ))),
            ),
          ),
        ),
      )
    }

    function CommandPalette(props) {
      const open = React.useSyncExternalStore(paletteStore.subscribe, paletteStore.get)
      return open ? h(PaletteSurface, props) : null
    }

    function apply(ctx) {
      sidebarRight = ctx.sidebarRight
      layoutService = ctx.layout
      shortcutsService = ctx.shortcuts
      sessionsService = ctx.sessions
      workspacesService = ctx.workspaces
      uiWorkspaceService = ctx.uiWorkspace
      paletteContext = ctx
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-enhance: dictionaries')
      const t = ctx.locale.bind(NS)

      ctx.effect(() => {
        const remember = () => {
          const id = ctx.layout.panelInfo.getSnapshot().activePanelId
          if (id !== null) lastPanelId = id
        }
        remember()
        return ctx.layout.panelInfo.subscribe(remember)
      }, 'dsh-enhance: remember last panel')

      ctx.effect(
        () => ctx.slots.inject('conversation.header.leading', () => ctx.slots.register({
          name: 'conversation.header.leading',
          locale: NS,
        }, HeaderLeading)),
        'dsh-enhance: header project name',
      )

      ctx.effect(
        () => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-enhance.decorators',
        }, DecoratorStyle)),
        'dsh-enhance: decorators',
      )
      ctx.effect(
        () => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'dsh-enhance.palette',
          locale: NS,
        }, CommandPalette)),
        'dsh-enhance: command palette',
      )
      ctx.effect(() => ctx.shortcuts.register({
        id: 'dsh-enhance.palette',
        label: () => t('palette.title'),
        aliases: ['command palette', 'cmd k'],
        // The host's Search sessions owns Mod+K; this profile rebinds both
        // through the device keybindings file.
        defaults: {
          'desktop:macos': { code: 'KeyP', modifiers: ['primary', 'shift'] },
          'desktop:windows': { code: 'KeyP', modifiers: ['primary', 'shift'] },
          'desktop:linux': { code: 'KeyP', modifiers: ['primary', 'shift'] },
          'web:macos': { code: 'KeyP', modifiers: ['primary', 'shift'] },
          'web:windows': { code: 'KeyP', modifiers: ['primary', 'shift'] },
        },
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve: () => ({ status: 'handled', run: togglePalette }),
      }), 'dsh-enhance: command palette shortcut')
      ctx.effect(
        () => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-enhance',
          order: 50,
          label: () => t('settings.title'),
          locale: NS,
        }, SettingsPage)),
        'dsh-enhance: settings',
      )
      ctx.effect(
        () => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'dsh-enhance-model-pins',
          order: 51,
          label: () => t('pins.title'),
          locale: NS,
        }, ModelPinsPage)),
        'dsh-enhance: model pins settings',
      )

      const inGlobal = (target) => target !== undefined && target !== null
        && typeof target.closest === 'function'
        && target.closest('[data-dsh-enhance-global]') !== null

      ctx.effect(() => ctx.shortcuts.register({
        id: 'dsh-enhance.newTab',
        label: () => t('global.newTab'),
        aliases: ['new global tab'],
        defaults: {
          'desktop:macos': { code: 'KeyT', modifiers: ['primary', 'shift'] },
          'desktop:windows': { code: 'KeyT', modifiers: ['primary', 'shift'] },
          'desktop:linux': { code: 'KeyT', modifiers: ['primary', 'shift'] },
          'web:macos': { code: 'KeyT', modifiers: ['primary', 'shift'] },
          'web:windows': { code: 'KeyT', modifiers: ['primary', 'shift'] },
        },
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve: () => {
          if (featureConfig.globalBar === false) return { status: 'blocked', reason: t('global.noFocus') }
          return {
            status: 'handled',
            run: () => {
              const shell = dockStore.get().shells[0]?.path
              if (shell === undefined) return
              void dockStore.create(shell).then((created) => {
                if (created !== undefined) addGlobalTab({ id: created.id, kind: 'terminal', title: created.title, url: created.url })
              })
            },
          }
        },
      }), 'dsh-enhance: new tab shortcut')

      ctx.effect(() => ctx.shortcuts.register({
        id: 'dsh-enhance.closeTab',
        label: () => t('global.closeTab'),
        aliases: ['close global tab'],
        defaults: {
          'desktop:macos': { code: 'KeyW', modifiers: ['primary', 'shift'] },
          'desktop:windows': { code: 'KeyW', modifiers: ['primary', 'shift'] },
          'desktop:linux': { code: 'KeyW', modifiers: ['primary', 'shift'] },
          'web:macos': { code: 'KeyW', modifiers: ['primary', 'shift'] },
          'web:windows': { code: 'KeyW', modifiers: ['primary', 'shift'] },
        },
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve: ({ target }) => {
          if (!inGlobal(target)) return { status: 'blocked', reason: t('global.noFocus') }
          const state = globalStore.get()
          const tab = state.tabs.find((item) => item.id === state.active) ?? state.tabs[0]
          if (tab === undefined) return { status: 'blocked', reason: t('global.noTab') }
          return { status: 'handled', run: () => closeGlobalTab(tab) }
        },
      }), 'dsh-enhance: close tab shortcut')

      ctx.effect(
        () => ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay',
          id: 'dsh-enhance.workspace-avatar',
          locale: NS,
        }, WorkspaceAvatar)),
        'dsh-enhance: composer workspace avatar',
      )

      ctx.effect(
        () => ctx.slots.inject('shell.bottom', () => ctx.slots.register({
          name: 'shell.bottom',
          id: 'dsh-enhance.global-bar',
          locale: NS,
          inject: () => ({
            openPath: (path) => {
              void ctx.remote.session.openWorkspacePath({ path, action: 'reveal' }).catch(() => {})
            },
            hooks: { jobs: ctx.jobs.state },
            watchRows: (sessionId) => ctx.jobs.watchRows(sessionId),
            observe: (sessionId, jobId) => ctx.jobs.observe(sessionId, jobId),
            killJob: (sessionId, jobId) => ctx.jobs.kill(sessionId, jobId).then((result) => result.ok),
          }),
        }, BottomBar)),
        'dsh-enhance: global bar',
      )

      // Bare `/enhance` opens the subcommand picker; a typed `/enhance <sub>`
      // never reaches this decoration and goes straight to the host handler.
      ctx.inject(['commandUi', 'sessions'], (scope) => {
        const commandUi = scope.commandUi
        const sessions = scope.sessions
        const submit = async (session, line) => {
          const live = sessions.binding(session.sessionId)?.session
          if (live === undefined) throw new Error(t('command.noSession'))
          const result = await live.command(line)
          if (!result.ok) throw new Error(result.error.message)
          if (!result.value.matched) throw new Error(t('command.noCommand'))
        }
        scope.effect(() => commandUi.decorate({
          name: 'enhance',
          available: () => true,
          ui: {
            kind: 'popupSelect',
            searchLabels: () => ({
              placeholder: t('command.search'),
              empty: t('command.empty'),
              noResults: t('command.noResults'),
            }),
            options: async () => [
              { id: 'terminal', label: t('command.terminal'), detail: t('command.terminalDetail'), group: { name: 'open', label: t('command.groupOpen') } },
              { id: 'status', label: t('command.status'), detail: t('command.statusDetail'), group: { name: 'host', label: t('command.groupHost') } },
              { id: 'config', label: t('command.config'), detail: t('command.configDetail'), group: { name: 'host', label: t('command.groupHost') } },
            ],
            onSelect: (option, session) => {
              if (option.id === 'terminal') {
                return (async () => {
                  await dockStore.refresh()
                  const shell = dockStore.get().shells[0]?.path
                  if (shell === undefined) throw new Error(t('dock.missingTtyd'))
                  const created = await dockStore.create(shell)
                  if (created !== undefined) addGlobalTab({ id: created.id, kind: 'terminal', title: created.title, url: created.url })
                })()
              }
              return submit(session, `/enhance ${option.id}`)
            },
          },
        }), 'dsh-enhance: /enhance decoration')
      })

      const registerBrowser = (settings) => {
        let disposeShadow = null
        void fetch('/dsh-enhance/badges')
          .then((response) => response.json())
          .then((config) => {
            if (config === null || typeof config !== 'object' || config.shadowBrowser !== true) return
            const badges = config.workspaces !== null && typeof config.workspaces === 'object' ? config.workspaces : {}
            disposeShadow = ctx.slots.inject('sidebar.workspaces', () => ctx.slots.register({
              name: 'sidebar.workspaces',
              id: 'dsh-enhance.browser',
              locale: NS,
              priority: -1,
              inject: () => ({
                openSession: (id) => ctx.uiWorkspace.openSession(id),
                startSession: (id) => ctx.uiWorkspace.startSession(id),
                renameWorkspace: (id, title) => ctx.workspaces.rename(id, title),
                deleteWorkspace: (id) => ctx.workspaces.delete(id),
                archiveSession: (id, stop) => ctx.workspaces.archiveSession(id, stop === true ? { stopActivity: true } : undefined),
                createWorkspace: (path) => ctx.workspaces.create({ path }),
                pickDirectory: () => ctx.uiWorkspace.pickDirectory(),
                badges,
                virtualGroups: settings.virtualGroups !== false,
                onCrash: () => {
                  try {
                    disposeShadow?.()
                  } catch {
                    // already disposed
                  }
                  disposeShadow = null
                },
              }),
            }, ShadowBrowserBoundary))
          })
          .catch(() => {})
      }

      const applySettings = (settings) => {
        if (ctx.fiber?.uid === null) return
        featureConfig.splitPanes = settings.splitPanes !== false
        featureConfig.globalBar = settings.globalBar !== false
        featureConfig.rightbar = settings.rightbar !== false
        featureConfig.flow = settings.flow !== false
        
        // The shell registers before the optional views: one failing view must
        // not take the statusbar and leftbar down with it.
        const segments = settings.statusbarSegments !== null && typeof settings.statusbarSegments === 'object'
          ? settings.statusbarSegments
          : {}
        statusbarStore.set({
          enabled: settings.statusbar !== false,
          left: Array.isArray(segments.left) ? segments.left : ['session'],
          center: Array.isArray(segments.center) ? segments.center : ['cwd'],
          right: Array.isArray(segments.right) ? segments.right : ['status', 'running', 'jobs', 'time'],
        })
        if (settings.customLeftbar !== false) registerBrowser(settings)

        if (featureConfig.rightbar) {
          ctx.effect(() => {
            const style = document.createElement('style')
            style.dataset.dshEnhance = 'rightbar-focus'
            style.textContent = '[data-sidebar-right-panel]:focus-within{box-shadow:inset 0 0 0 2px var(--dsw-alias-state-success-primary,#2ea043);}'
            document.head.appendChild(style)
            return () => style.remove()
          }, 'dsh-enhance: rightbar focus ring')
        }

        // The rightbar Start guide keeps Files only: hide the built-in browser and
        // terminal tiles plus the pin/More tools menu they feed.
        // shortcut: host markup is matched by data attribute, revisit after a DSH upgrade.
        ctx.effect(() => {
          const style = document.createElement('style')
          style.dataset.dshEnhance = 'rightbar-guide'
          style.textContent = [
            '[data-sidebar-right-guide] [data-sidebar-right-guide-entry="browser"],',
            '[data-sidebar-right-guide] [data-sidebar-right-guide-entry="terminal"] { display: none; }',
            '[data-sidebar-right-guide] > [class*="moreAnchor"],',
            '[data-sidebar-right-guide] > button[aria-haspopup="menu"] { display: none; }',
          ].join('\n')
          document.head.appendChild(style)
          return () => style.remove()
        }, 'dsh-enhance: rightbar guide filter')

        if (featureConfig.flow) {
          ctx.effect(
            () => ctx.slots.inject('conversation.view', () => ctx.slots.register({
              name: 'conversation.view',
              id: 'dsh-enhance.flow',
              order: 20,
              locale: NS,
              label: () => t('flow.title'),
            }, FlowView)),
            'dsh-enhance: flow view',
          )
        }

        // Own the conversation shell only while the focused Session sits in a
        // Git repository; shadowing at a lower priority restores it otherwise.
      }

      void fetch('/dsh-enhance/config')
        .then((response) => response.json())
        .catch(() => ({}))
        .then((config) => applySettings(config !== null && typeof config === 'object' ? config : {}))
    }

    export { apply, inject }
