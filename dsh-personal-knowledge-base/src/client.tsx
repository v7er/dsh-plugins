import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ApiError,
  createFolder,
  createNote,
  flattenFiles,
  getNote,
  getState,
  joinPath,
  localDate,
  noteDir,
  noteTitle,
  overwriteNote,
  removeEntry,
  renameEntry,
  saveNote,
  searchNotes,
  setVault,
  updateSettings,
  withExtension,
  type KbState,
  type NoteData,
  type SearchHit,
  type TreeFile,
} from './api.ts'
import { ConfirmDialog, PromptDialog, SettingsDialog } from './dialogs.tsx'
import { EditorPane, type EditorMode, type OpenTab } from './editor.tsx'
import { FEATURES, type VaultFeature } from './features.ts'
import { LocaleProvider, translate, type Translate } from './i18n.tsx'
import { Icon } from './icons.tsx'
import { VaultTree } from './tree.tsx'
import { CSS } from './styles.ts'

const NS = 'dshKnowledgeBase'

const en = {
  'panel': 'Notes',
  'topbar.newNote': 'New note',
  'topbar.newFolder': 'New folder',
  'topbar.settings': 'Vault settings',
  'topbar.toggleSidebar': 'Show notes',
  'topbar.write': 'Write',
  'topbar.split': 'Split',
  'topbar.preview': 'Preview',
  'topbar.viewMode': 'Editor view',
  'setup.title': 'Your notes, on disk.',
  'setup.copy': 'Choose a folder of Markdown files. This panel reads and writes it directly, with no import and no copy.',
  'setup.choose': 'Choose vault folder',
  'setup.hint': 'Plain Markdown. Nothing leaves your machine.',
  'setup.busy': 'Opening folder...',
  'welcome.title': 'Open a note.',
  'welcome.copy': 'Choose a file from the tree, start a new note, or open today\'s daily note.',
  'welcome.openToday': 'Open today\'s note',
  'welcome.newNote': 'New note',
  'welcome.hint': 'Changes save automatically. Files stay in your vault.',
  'empty.title': 'This folder is empty.',
  'empty.copy': 'Create the first Markdown note. The folder stays yours and works with other editors.',
  'empty.newNote': 'Create the first note',
  'empty.today': 'Open today\'s note',
  'loading.vault': 'Opening vault...',
  'loading.note': 'Opening note...',
  'sidebar.search': 'Search notes',
  'sidebar.searchPlaceholder': 'Search notes',
  'sidebar.notes': 'Notes',
  'sidebar.settings': 'Settings',
  'sidebar.refresh': 'Refresh',
  'search.minChars': 'Type at least two characters.',
  'search.searching': 'Searching...',
  'search.noResults': 'No notes match this search.',
  'search.results': '{count} results',
  'search.failed': 'Search failed: {error}',
  'search.clear': 'Clear search',
  'tree.label': 'Vault notes',
  'tree.actions': 'Note actions',
  'tree.actionsFor': 'Actions for {name}',
  'tree.rename': 'Rename or move',
  'tree.delete': 'Move to trash',
  'tree.empty': 'No Markdown notes yet.',
  'tree.emptyHint': 'Create a note, or choose a different folder in settings.',
  'tab.close': 'Close {name}',
  'tab.unsaved': 'Unsaved changes',
  'editor.h1': 'Heading 1',
  'editor.h2': 'Heading 2',
  'editor.bold': 'Bold',
  'editor.italic': 'Italic',
  'editor.link': 'Link',
  'editor.list': 'Bulleted list',
  'editor.quote': 'Quote',
  'editor.code': 'Code block',
  'editor.table': 'Table',
  'editor.diagram': 'Mermaid diagram',
  'editor.sampleText': 'text',
  'editor.sampleLink': 'link text',
  'editor.sampleCode': 'code',
  'editor.formatting': 'Markdown formatting',
  'editor.markdown': 'Markdown source',
  'editor.placeholder': 'Write in Markdown. Use # for a heading, [[note]] to link, or a Mermaid fence for a diagram.',
  'editor.emptyPreview': 'Nothing to preview yet.',
  'editor.diagramRendering': 'Drawing diagram...',
  'editor.diagramError': 'This diagram could not be drawn.',
  'editor.conflictTitle': 'This note changed on disk.',
  'editor.conflictBody': 'Reload from disk, or overwrite it. Overwrite keeps the other version in .dsh-kb-trash.',
  'editor.reload': 'Reload',
  'editor.overwrite': 'Overwrite',
  'editor.root': 'Vault',
  'editor.saving': 'Saving...',
  'editor.retrySave': 'Retry save',
  'editor.words': '{count} words',
  'editor.cursor': 'Ln {line}, Col {column}',
  'dialog.close': 'Close',
  'dialog.cancel': 'Cancel',
  'dialog.working': 'Working...',
  'dialog.saving': 'Saving...',
  'settings.title': 'Vault settings',
  'settings.description': 'Notes stay as plain Markdown files in the folder you choose.',
  'settings.save': 'Save settings',
  'settings.vaultFolder': 'Vault folder',
  'settings.noFolder': 'No folder chosen',
  'settings.chooseFolder': 'Choose folder',
  'settings.dailyFolder': 'Daily notes folder',
  'settings.dailyFolderPlaceholder': 'Daily',
  'settings.dailyFolderHint': 'Relative to the vault. The folder is created on the first daily note.',
  'settings.template': 'Daily note template',
  'settings.templateHint': 'Use {date} for the local date, and {title} for the same value.',
  'prompt.noteTitle': 'New note',
  'prompt.noteCopy': 'The path is relative to the open note\'s folder. A .md extension is added when missing.',
  'prompt.noteLabel': 'Note path',
  'prompt.notePlaceholder': 'Untitled',
  'prompt.createNote': 'Create note',
  'prompt.folderTitle': 'New folder',
  'prompt.folderCopy': 'The path is relative to the open note\'s folder.',
  'prompt.folderLabel': 'Folder path',
  'prompt.folderPlaceholder': 'Projects',
  'prompt.createFolder': 'Create folder',
  'prompt.renameTitle': 'Rename or move',
  'prompt.renameCopy': 'Enter a vault-relative path. The item must not already exist at that path.',
  'prompt.renameLabel': 'Vault path',
  'prompt.renamePlaceholder': 'Folder/Note.md',
  'prompt.rename': 'Rename',
  'confirm.deleteTitle': 'Move to trash?',
  'confirm.deleteMessage': '"{name}" moves to .dsh-kb-trash inside the vault. You can restore it there.',
  'confirm.delete': 'Move to trash',
  'toast.noteCreated': 'Note created.',
  'toast.folderCreated': 'Folder created.',
  'toast.renamed': 'Moved.',
  'toast.deleted': 'Moved to .dsh-kb-trash.',
  'toast.vaultChanged': 'Vault opened.',
  'toast.settingsSaved': 'Settings saved.',
  'toast.openFailed': 'Could not open the note: {error}',
  'toast.createFailed': 'Could not create the item: {error}',
  'toast.renameFailed': 'Could not rename the item: {error}',
  'toast.deleteFailed': 'Could not move the item to trash: {error}',
  'toast.saveFailed': 'Could not save the note: {error}',
  'toast.vaultFailed': 'Could not open the folder: {error}',
  'toast.settingsFailed': 'Could not save settings: {error}',
  'toast.conflict': 'This note changed on disk. Resolve the conflict first.',
  'toast.wikilinkMissing': 'No note matches "{target}".',
  'toast.closeConflict': 'Resolve the conflict before closing this tab.',
  'toast.closeSaveFailed': 'Could not save the note, so the tab stays open.',
  'toast.overwriteBackup': 'Overwritten. The other version is at {path}.',
  'feature.diary': 'Today\'s note',
  'feature.diaryHint': 'Open or create today\'s daily note',
  'error.retry': 'Try again',
  'error.vault': 'The vault could not be read.',
}

const zh: Record<keyof typeof en, string> = {
  'panel': '笔记',
  'topbar.newNote': '新建笔记',
  'topbar.newFolder': '新建文件夹',
  'topbar.settings': '知识库设置',
  'topbar.toggleSidebar': '显示笔记',
  'topbar.write': '编辑',
  'topbar.split': '分栏',
  'topbar.preview': '预览',
  'topbar.viewMode': '编辑器视图',
  'setup.title': '你的笔记，留在磁盘上。',
  'setup.copy': '选择任意 Markdown 文件夹。此面板直接读写该文件夹，不导入、不复制。',
  'setup.choose': '选择知识库文件夹',
  'setup.hint': '纯 Markdown。数据不会离开本机。',
  'setup.busy': '正在打开文件夹...',
  'welcome.title': '打开一篇笔记。',
  'welcome.copy': '从目录中选择文件，新建笔记，或打开今天的日记。',
  'welcome.openToday': '打开今天的笔记',
  'welcome.newNote': '新建笔记',
  'welcome.hint': '修改会自动保存。文件始终留在你的知识库中。',
  'empty.title': '这个文件夹还是空的。',
  'empty.copy': '创建第一篇 Markdown 笔记。文件夹仍归你所有，也可用其他编辑器打开。',
  'empty.newNote': '创建第一篇笔记',
  'empty.today': '打开今天的笔记',
  'loading.vault': '正在打开知识库...',
  'loading.note': '正在打开笔记...',
  'sidebar.search': '搜索笔记',
  'sidebar.searchPlaceholder': '搜索笔记',
  'sidebar.notes': '笔记',
  'sidebar.settings': '设置',
  'sidebar.refresh': '刷新',
  'search.minChars': '至少输入两个字符。',
  'search.searching': '正在搜索...',
  'search.noResults': '没有匹配的笔记。',
  'search.results': '{count} 条结果',
  'search.failed': '搜索失败：{error}',
  'search.clear': '清除搜索',
  'tree.label': '知识库笔记',
  'tree.actions': '笔记操作',
  'tree.actionsFor': '{name} 的操作',
  'tree.rename': '重命名或移动',
  'tree.delete': '移到回收站',
  'tree.empty': '还没有 Markdown 笔记。',
  'tree.emptyHint': '新建一篇笔记，或在设置中选择其他文件夹。',
  'tab.close': '关闭 {name}',
  'tab.unsaved': '未保存的修改',
  'editor.h1': '一级标题',
  'editor.h2': '二级标题',
  'editor.bold': '加粗',
  'editor.italic': '斜体',
  'editor.link': '链接',
  'editor.list': '无序列表',
  'editor.quote': '引用',
  'editor.code': '代码块',
  'editor.table': '表格',
  'editor.diagram': 'Mermaid 图表',
  'editor.sampleText': '文本',
  'editor.sampleLink': '链接文字',
  'editor.sampleCode': '代码',
  'editor.formatting': 'Markdown 格式',
  'editor.markdown': 'Markdown 源码',
  'editor.placeholder': '用 Markdown 书写。用 # 创建标题，用 [[笔记]] 建立链接，用 Mermaid 代码块绘制图表。',
  'editor.emptyPreview': '还没有可预览的内容。',
  'editor.diagramRendering': '正在绘制图表...',
  'editor.diagramError': '无法绘制此图表。',
  'editor.conflictTitle': '这篇笔记在磁盘上已被修改。',
  'editor.conflictBody': '从磁盘重新载入，或用这里的文本覆盖。覆盖前会把另一个版本保存到 .dsh-kb-trash。',
  'editor.reload': '重新载入',
  'editor.overwrite': '覆盖',
  'editor.root': '知识库',
  'editor.saving': '正在保存...',
  'editor.retrySave': '重试保存',
  'editor.words': '{count} 个词',
  'editor.cursor': '第 {line} 行，第 {column} 列',
  'dialog.close': '关闭',
  'dialog.cancel': '取消',
  'dialog.working': '处理中...',
  'dialog.saving': '正在保存...',
  'settings.title': '知识库设置',
  'settings.description': '笔记以纯 Markdown 文件保存在你选择的文件夹中。',
  'settings.save': '保存设置',
  'settings.vaultFolder': '知识库文件夹',
  'settings.noFolder': '尚未选择文件夹',
  'settings.chooseFolder': '选择文件夹',
  'settings.dailyFolder': '日记文件夹',
  'settings.dailyFolderPlaceholder': 'Daily',
  'settings.dailyFolderHint': '相对于知识库根目录。会在创建第一篇日记时自动建立。',
  'settings.template': '日记模板',
  'settings.templateHint': '使用 {date} 表示本地日期，{title} 表示相同内容。',
  'prompt.noteTitle': '新建笔记',
  'prompt.noteCopy': '路径相对于当前笔记所在文件夹。缺少 .md 扩展名时会自动补上。',
  'prompt.noteLabel': '笔记路径',
  'prompt.notePlaceholder': '未命名',
  'prompt.createNote': '创建笔记',
  'prompt.folderTitle': '新建文件夹',
  'prompt.folderCopy': '路径相对于当前笔记所在文件夹。',
  'prompt.folderLabel': '文件夹路径',
  'prompt.folderPlaceholder': 'Projects',
  'prompt.createFolder': '创建文件夹',
  'prompt.renameTitle': '重命名或移动',
  'prompt.renameCopy': '输入相对于知识库的路径。目标位置不能已存在同名项目。',
  'prompt.renameLabel': '知识库路径',
  'prompt.renamePlaceholder': '文件夹/笔记.md',
  'prompt.rename': '重命名',
  'confirm.deleteTitle': '移到回收站？',
  'confirm.deleteMessage': '“{name}”会移到知识库内的 .dsh-kb-trash。你可以从那里恢复。',
  'confirm.delete': '移到回收站',
  'toast.noteCreated': '笔记已创建。',
  'toast.folderCreated': '文件夹已创建。',
  'toast.renamed': '已移动。',
  'toast.deleted': '已移到 .dsh-kb-trash。',
  'toast.vaultChanged': '知识库已打开。',
  'toast.settingsSaved': '设置已保存。',
  'toast.openFailed': '无法打开笔记：{error}',
  'toast.createFailed': '无法创建项目：{error}',
  'toast.renameFailed': '无法重命名项目：{error}',
  'toast.deleteFailed': '无法移到回收站：{error}',
  'toast.saveFailed': '无法保存笔记：{error}',
  'toast.vaultFailed': '无法打开文件夹：{error}',
  'toast.settingsFailed': '无法保存设置：{error}',
  'toast.conflict': '这篇笔记在磁盘上已修改。请先处理冲突。',
  'toast.wikilinkMissing': '没有匹配“{target}”的笔记。',
  'toast.closeConflict': '请先处理冲突，再关闭此标签页。',
  'toast.closeSaveFailed': '笔记未能保存，标签页保持打开。',
  'toast.overwriteBackup': '已覆盖。另一个版本保存在 {path}。',
  'feature.diary': '今天的笔记',
  'feature.diaryHint': '打开或创建今天的日记',
  'error.retry': '重试',
  'error.vault': '无法读取知识库。',
}

interface SlotProps {
  t: (key: string) => string
}

interface PluginScope {
  slots: {
    inject(owner: string, register: () => () => void): () => void
    register(definition: Record<string, unknown>, component: (props: SlotProps & { size?: number }) => ReactNode): () => void
  }
  locale: {
    register(namespace: string, dictionaries: { en: Record<string, string>; zh: Record<string, string> }): () => void
    bind(namespace: string): (key: string) => string
  }
  uiWorkspace: {
    pickDirectory(): Promise<string | null | undefined>
  }
  effect(fn: () => () => void, label?: string): void
}

function toTab(note: NoteData): OpenTab {
  return {
    path: note.path,
    content: note.content,
    savedContent: note.content,
    mtime: note.mtime,
    size: note.size,
    saving: false,
    loading: false,
    error: '',
    conflict: null,
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function resolveRelative(baseNote: string, href: string): string {
  const raw = href.split('#')[0] ?? ''
  if (/^https?:/i.test(raw)) return ''
  const base = raw.startsWith('/') ? '' : noteDir(baseNote)
  const parts = `${base}/${raw.replace(/^\/+/, '')}`.split('/')
  const normalized: string[] = []
  for (const part of parts) {
    const decoded = (() => {
      try {
        return decodeURIComponent(part)
      } catch {
        return part
      }
    })()
    if (decoded === '' || decoded === '.') continue
    if (decoded === '..') normalized.pop()
    else normalized.push(decoded)
  }
  return normalized.join('/')
}

function isSameOrChild(path: string, parent: string): boolean {
  return path === parent || path.startsWith(`${parent}/`)
}

function replacePrefix(path: string, from: string, to: string): string {
  return path === from ? to : `${to}${path.slice(from.length)}`
}

function firstFreeNote(files: TreeFile[], dir: string): string {
  const used = new Set(files.map(file => file.path))
  let index = 1
  while (true) {
    const name = index === 1 ? 'Untitled' : `Untitled ${index}`
    const path = joinPath(dir, `${name}.md`)
    if (!used.has(path)) return path
    index += 1
  }
}

function Welcome({
  configured,
  empty,
  busy,
  error,
  onChoose,
  onNewNote,
  onFeature,
  t,
}: {
  configured: boolean
  empty: boolean
  busy: boolean
  error: string
  onChoose: () => void
  onNewNote: () => void
  onFeature: (feature: VaultFeature) => void
  t: Translate
}): ReactNode {
  const feature = FEATURES[0]
  if (!configured) {
    return (
      <div className="kb-welcome">
        <div className="kb-welcome-inner">
          <span className="kb-welcome-mark"><Icon name="notebook" size={20} /></span>
          <h1 className="kb-welcome-title">{t('setup.title')}</h1>
          <p className="kb-welcome-copy">{t('setup.copy')}</p>
          <div className="kb-welcome-actions">
            <button type="button" className="kb-button kb-button-primary" onClick={onChoose} disabled={busy}>
              {busy ? t('setup.busy') : t('setup.choose')}
            </button>
          </div>
          {error === '' ? <p className="kb-welcome-hint">{t('setup.hint')}</p> : <p className="kb-welcome-error" role="alert">{error}</p>}
        </div>
      </div>
    )
  }
  if (empty) {
    return (
      <div className="kb-welcome">
        <div className="kb-welcome-inner">
          <span className="kb-welcome-mark"><Icon name="file-text" size={20} /></span>
          <h1 className="kb-welcome-title">{t('empty.title')}</h1>
          <p className="kb-welcome-copy">{t('empty.copy')}</p>
          <div className="kb-welcome-actions">
            <button type="button" className="kb-button kb-button-primary" onClick={onNewNote}>{t('empty.newNote')}</button>
            {feature === undefined ? null : (
              <button type="button" className="kb-button" onClick={() => onFeature(feature)}>
                <Icon name={feature.icon} />
                {t('empty.today')}
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="kb-welcome">
      <div className="kb-welcome-inner">
        <span className="kb-welcome-mark"><Icon name="file-text" size={20} /></span>
        <h1 className="kb-welcome-title">{t('welcome.title')}</h1>
        <p className="kb-welcome-copy">{t('welcome.copy')}</p>
        <div className="kb-welcome-actions">
          <button type="button" className="kb-button kb-button-primary" onClick={onNewNote}>{t('welcome.newNote')}</button>
          {feature === undefined ? null : (
            <button type="button" className="kb-button" onClick={() => onFeature(feature)}>
              <Icon name={feature.icon} />
              {t('welcome.openToday')}
            </button>
          )}
        </div>
        <p className="kb-welcome-hint">{t('welcome.hint')}</p>
      </div>
    </div>
  )
}

function SidebarIcon({ size = 16 }: { size?: number }): ReactNode {
  return <Icon name="notebook" size={size} />
}

function KnowledgeBase({ t, pickDirectory }: { t: Translate; pickDirectory: () => Promise<string | null | undefined> }): ReactNode {
  const [state, setState] = useState<KbState | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [tabs, setTabs] = useState<OpenTab[]>([])
  const [activePath, setActivePath] = useState('')
  const [mode, setMode] = useState<EditorMode>(() => {
    try {
      const saved = window.localStorage.getItem('dsh-kb:mode')
      return saved === 'write' || saved === 'preview' || saved === 'split' ? saved : 'split'
    } catch {
      return 'split'
    }
  })
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [prompt, setPrompt] = useState<null | { kind: 'note' | 'folder' | 'rename'; from?: string; isDir?: boolean }>(null)
  const [promptError, setPromptError] = useState('')
  const [promptBusy, setPromptBusy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<null | { path: string; isDir: boolean }>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [toast, setToast] = useState<null | { message: string; error: boolean }>(null)
  const [vaultBusy, setVaultBusy] = useState(false)

  const tabsRef = useRef<OpenTab[]>([])
  tabsRef.current = tabs
  const activeRef = useRef(activePath)
  activeRef.current = activePath
  const stateRef = useRef<KbState | null>(null)
  stateRef.current = state
  const searchInput = useRef<HTMLInputElement>(null)
  const opening = useRef(new Set<string>())
  const closedWhileLoading = useRef(new Set<string>())
  const saving = useRef(new Set<string>())
  const lastVault = useRef<string | null>(null)

  const active = tabs.find(tab => tab.path === activePath) ?? null
  const files = useMemo(() => flattenFiles(state?.tree ?? []), [state?.tree])

  const notify = useCallback((message: string, error = false) => {
    setToast({ message, error })
  }, [])

  useEffect(() => {
    if (toast === null) return
    const timer = setTimeout(() => setToast(null), toast.error ? 6000 : 3200)
    return () => clearTimeout(timer)
  }, [toast])

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      const next = await getState()
      setState(next)
      setLoadError('')
    } catch (error) {
      setLoadError(errorText(error))
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (state === null) return
    if (lastVault.current === null) {
      lastVault.current = state.vault
      return
    }
    if (lastVault.current !== state.vault) {
      lastVault.current = state.vault
      setTabs([])
      setActivePath('')
      setCollapsed(new Set())
    }
  }, [state])

  useEffect(() => {
    const onFocus = (): void => { void refresh(true) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  useEffect(() => {
    const text = query.trim()
    if (text.length < 2) {
      setHits([])
      setSearchError('')
      setSearching(false)
      return
    }
    const controller = new AbortController()
    let live = true
    setSearching(true)
    const timer = setTimeout(() => {
      searchNotes(text, controller.signal)
        .then(found => {
          if (!live) return
          setHits(found)
          setSearchError('')
        })
        .catch((error: unknown) => {
          if (!live || (error instanceof DOMException && error.name === 'AbortError')) return
          setSearchError(errorText(error))
          setHits([])
        })
        .finally(() => {
          if (live) setSearching(false)
        })
    }, 220)
    return () => {
      live = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  useEffect(() => {
    const media = window.matchMedia('(max-width: 720px)')
    const apply = (): void => {
      if (media.matches) setMode(current => current === 'split' ? 'write' : current)
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem('dsh-kb:mode', mode)
    } catch {
      // Storage can be unavailable; the choice still works for this session.
    }
  }, [mode])

  const patchTab = useCallback((path: string, patch: Partial<OpenTab>) => {
    setTabs(previous => previous.map(tab => tab.path === path ? { ...tab, ...patch } : tab))
  }, [])

  const expandAncestors = useCallback((path: string) => {
    const parts = path.split('/')
    if (parts.length < 2) return
    setCollapsed(previous => {
      const next = new Set(previous)
      for (let index = 1; index < parts.length; index += 1) {
        next.delete(parts.slice(0, index).join('/'))
      }
      return next
    })
  }, [])

  const addLoadedTab = useCallback((note: NoteData) => {
    if (closedWhileLoading.current.has(note.path)) {
      closedWhileLoading.current.delete(note.path)
      return
    }
    setTabs(previous => {
      if (previous.some(tab => tab.path === note.path)) {
        return previous.map(tab => tab.path === note.path ? toTab(note) : tab)
      }
      return [...previous, toTab(note)]
    })
    setActivePath(note.path)
    expandAncestors(note.path)
  }, [expandAncestors])

  const openPath = useCallback(async (path: string) => {
    setSidebarOpen(false)
    setActivePath(path)
    expandAncestors(path)
    closedWhileLoading.current.delete(path)
    if (tabsRef.current.some(tab => tab.path === path) || opening.current.has(path)) return
    opening.current.add(path)
    setTabs(previous => [...previous, {
      path,
      content: '',
      savedContent: '',
      mtime: null,
      size: 0,
      saving: false,
      loading: true,
      error: '',
      conflict: null,
    }])
    try {
      const note = await getNote(path)
      addLoadedTab(note)
    } catch (error) {
      if (closedWhileLoading.current.has(path)) {
        closedWhileLoading.current.delete(path)
        return
      }
      setTabs(previous => previous.filter(tab => tab.path !== path))
      setActivePath(current => current === path ? (tabsRef.current.find(tab => tab.path !== path)?.path ?? '') : current)
      notify(t('toast.openFailed', { error: errorText(error) }), true)
    } finally {
      opening.current.delete(path)
    }
  }, [addLoadedTab, expandAncestors, notify, t])

  const saveTab = useCallback(async (path: string): Promise<boolean> => {
    const tab = tabsRef.current.find(candidate => candidate.path === path)
    if (tab === undefined || tab.loading || tab.conflict !== null) return false
    if (tab.content === tab.savedContent) return true
    if (saving.current.has(path)) return false
    const content = tab.content
    saving.current.add(path)
    patchTab(path, { saving: true, error: '' })
    try {
      const result = await saveNote(path, content, tab.mtime)
      setTabs(previous => previous.map(candidate => {
        if (candidate.path !== path) return candidate
        const unchanged = candidate.content === content
        return {
          ...candidate,
          saving: false,
          mtime: result.mtime,
          size: new Blob([candidate.content]).size,
          savedContent: unchanged ? content : candidate.savedContent,
          error: '',
        }
      }))
      return true
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && error.current !== null && error.mtime !== null) {
        patchTab(path, { saving: false, conflict: { current: error.current, mtime: error.mtime }, error: '' })
      } else {
        patchTab(path, { saving: false, error: errorText(error) })
        notify(t('toast.saveFailed', { error: errorText(error) }), true)
      }
      return false
    } finally {
      saving.current.delete(path)
    }
  }, [notify, patchTab, t])

  const saveTabRef = useRef(saveTab)
  saveTabRef.current = saveTab

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const mod = event.metaKey || event.ctrlKey
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSidebarOpen(true)
        window.requestAnimationFrame(() => searchInput.current?.focus())
        return
      }
      if (mod && event.key.toLowerCase() === 's' && !event.defaultPrevented && activeRef.current !== '') {
        event.preventDefault()
        void saveTabRef.current(activeRef.current)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (active === null || active.loading || active.saving || active.conflict !== null || active.error !== '') return
    if (active.content === active.savedContent) return
    const timer = setTimeout(() => { void saveTab(active.path) }, 700)
    return () => clearTimeout(timer)
  }, [active, saveTab])

  const previousActive = useRef('')
  useEffect(() => {
    const previous = previousActive.current
    previousActive.current = activePath
    if (previous !== '' && previous !== activePath) void saveTab(previous)
  }, [activePath, saveTab])

  const retargetTabs = useCallback((from: string, to: string, isDir: boolean) => {
    setTabs(previous => previous.map(tab => {
      if (!(isDir ? isSameOrChild(tab.path, from) : tab.path === from)) return tab
      return { ...tab, path: replacePrefix(tab.path, from, to) }
    }))
    setActivePath(current => {
      if (!(isDir ? isSameOrChild(current, from) : current === from)) return current
      return replacePrefix(current, from, to)
    })
  }, [])

  const closeTab = useCallback(async (path: string) => {
    const tab = tabsRef.current.find(candidate => candidate.path === path)
    if (tab === undefined) return
    if (tab.loading) {
      closedWhileLoading.current.add(path)
      setTabs(previous => previous.filter(candidate => candidate.path !== path))
      if (activeRef.current === path) setActivePath(tabsRef.current.find(candidate => candidate.path !== path)?.path ?? '')
      return
    }
    if (tab.conflict !== null) {
      notify(t('toast.closeConflict'), true)
      return
    }
    if (tab.content !== tab.savedContent) {
      const saved = await saveTab(path)
      if (!saved) {
        notify(t('toast.closeSaveFailed'), true)
        return
      }
    }
    const remaining = tabsRef.current.filter(candidate => candidate.path !== path)
    setTabs(remaining)
    if (activeRef.current === path) setActivePath(remaining[remaining.length - 1]?.path ?? '')
  }, [notify, saveTab, t])

  const openOrCreate = useCallback(async (path: string, content: string) => {
    const existing = tabsRef.current.find(tab => tab.path === path)
    if (existing !== undefined) {
      setActivePath(path)
      setSidebarOpen(false)
      return
    }
    try {
      const note = await getNote(path)
      addLoadedTab(note)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) {
        notify(t('toast.openFailed', { error: errorText(error) }), true)
        return
      }
      try {
        const created = await createNote(path, content)
        const note: NoteData = { path: created.path, content, mtime: created.mtime, size: new Blob([content]).size }
        addLoadedTab(note)
        void refresh(true)
      } catch (createError) {
        // A concurrent create means the note now exists; open it instead of failing.
        if (/already exists/i.test(errorText(createError))) {
          try {
            addLoadedTab(await getNote(path))
            return
          } catch {
            // Fall through to the visible failure.
          }
        }
        notify(t('toast.createFailed', { error: errorText(createError) }), true)
      }
    }
  }, [addLoadedTab, notify, refresh, t])

  const runFeature = useCallback((feature: VaultFeature) => {
    if (stateRef.current === null) return
    setSidebarOpen(false)
    void feature.run({
      t,
      settings: stateRef.current.settings,
      today: localDate(),
      openOrCreate,
    })
  }, [openOrCreate, t])

  const chooseFolder = useCallback(async () => {
    setVaultBusy(true)
    setSettingsError('')
    try {
      const chosen = await pickDirectory()
      if (chosen === null || chosen === undefined || chosen === '') return
      for (const tab of tabsRef.current) {
        if (tab.conflict !== null) throw new Error(t('toast.conflict'))
        if (tab.content === tab.savedContent) continue
        const saved = await saveTab(tab.path)
        if (!saved) throw new Error(t('toast.closeSaveFailed'))
      }
      await setVault(chosen)
      const next = await getState()
      setState(next)
      lastVault.current = next.vault
      setTabs([])
      setActivePath('')
      setCollapsed(new Set())
      notify(t('toast.vaultChanged'))
    } catch (error) {
      const message = t('toast.vaultFailed', { error: errorText(error) })
      setSettingsError(message)
      notify(message, true)
    } finally {
      setVaultBusy(false)
    }
  }, [notify, pickDirectory, saveTab, t])

  const submitPrompt = useCallback(async (value: string) => {
    if (prompt === null) return
    setPromptBusy(true)
    setPromptError('')
    try {
      if (prompt.kind === 'note') {
        const dir = activePath === '' ? '' : noteDir(activePath)
        const relative = value.startsWith('/') ? value.slice(1) : joinPath(dir, value)
        const path = withExtension(relative)
        const result = await createNote(path, '')
        setPrompt(null)
        void refresh(true)
        await openPath(result.path)
        notify(t('toast.noteCreated'))
      } else if (prompt.kind === 'folder') {
        const dir = activePath === '' ? '' : noteDir(activePath)
        const path = value.startsWith('/') ? value.slice(1) : joinPath(dir, value)
        await createFolder(path)
        setPrompt(null)
        void refresh(true)
        notify(t('toast.folderCreated'))
      } else if (prompt.kind === 'rename' && prompt.from !== undefined) {
        const target = prompt.isDir === true ? value : withExtension(value)
        const result = await renameEntry(prompt.from, target)
        retargetTabs(prompt.from, result.path, prompt.isDir === true)
        setPrompt(null)
        void refresh(true)
        notify(t('toast.renamed'))
      }
    } catch (error) {
      const key = prompt.kind === 'rename' ? 'toast.renameFailed' : 'toast.createFailed'
      setPromptError(t(key, { error: errorText(error) }))
    } finally {
      setPromptBusy(false)
    }
  }, [activePath, notify, openPath, prompt, refresh, retargetTabs, t])

  const confirmDelete = useCallback(async () => {
    if (deleteTarget === null) return
    setDeleteBusy(true)
    try {
      await removeEntry(deleteTarget.path)
      const removed = tabsRef.current.filter(tab => deleteTarget.isDir ? isSameOrChild(tab.path, deleteTarget.path) : tab.path === deleteTarget.path)
      setTabs(previous => previous.filter(tab => !removed.some(item => item.path === tab.path)))
      if (removed.some(tab => tab.path === activeRef.current)) {
        setActivePath(tabsRef.current.find(tab => !removed.some(item => item.path === tab.path))?.path ?? '')
      }
      setDeleteTarget(null)
      void refresh(true)
      notify(t('toast.deleted'))
    } catch (error) {
      notify(t('toast.deleteFailed', { error: errorText(error) }), true)
    } finally {
      setDeleteBusy(false)
    }
  }, [deleteTarget, notify, refresh, t])

  const saveSettings = useCallback(async (dailyDir: string, dailyTemplate: string) => {
    setSettingsBusy(true)
    setSettingsError('')
    try {
      await updateSettings({ dailyDir, dailyTemplate })
      await refresh(true)
      setSettingsOpen(false)
      notify(t('toast.settingsSaved'))
    } catch (error) {
      setSettingsError(t('toast.settingsFailed', { error: errorText(error) }))
    } finally {
      setSettingsBusy(false)
    }
  }, [notify, refresh, t])

  const openWikilink = useCallback((target: string) => {
    const clean = target.split('|')[0]?.split('#')[0]?.trim() ?? ''
    if (clean === '') return
    const wanted = withExtension(clean.replace(/^\/+/, ''))
    const exact = files.find(file => file.path === wanted)
    const suffix = files.find(file => file.path.endsWith(`/${wanted}`))
    const byName = files.find(file => noteTitle(file.path) === noteTitle(wanted))
    const found = exact ?? suffix ?? byName
    if (found === undefined) {
      notify(t('toast.wikilinkMissing', { target: clean }), true)
      return
    }
    void openPath(found.path)
  }, [files, notify, openPath, t])

  const resolveAsset = useCallback((source: string): string => {
    if (/^(https?:|data:)/i.test(source)) return source
    if (active === null) return source
    const path = resolveRelative(active.path, source)
    return path === '' ? source : `/dsh-kb/asset?path=${encodeURIComponent(path)}`
  }, [active])

  const openNoteLink = useCallback((href: string) => {
    if (active === null) return
    const path = resolveRelative(active.path, href)
    if (path === '') return
    void openPath(path)
  }, [active, openPath])

  const newNote = useCallback(() => {
    if (stateRef.current === null) {
      void chooseFolder()
      return
    }
    setPrompt({ kind: 'note' })
    setPromptError('')
  }, [chooseFolder])

  const newFolder = useCallback(() => {
    if (stateRef.current === null) return
    setPrompt({ kind: 'folder' })
    setPromptError('')
  }, [])

  const promptInitial = prompt === null
    ? ''
    : prompt.kind === 'rename'
      ? prompt.from ?? ''
      : prompt.kind === 'note'
        ? firstFreeNote(files, activePath === '' ? '' : noteDir(activePath)).split('/').pop()?.replace(/\.md$/i, '') ?? ''
        : ''

  const promptTitle = prompt === null
    ? ''
    : prompt.kind === 'note'
      ? t('prompt.noteTitle')
      : prompt.kind === 'folder'
        ? t('prompt.folderTitle')
        : t('prompt.renameTitle')

  const promptCopy = prompt === null
    ? ''
    : prompt.kind === 'note'
      ? t('prompt.noteCopy')
      : prompt.kind === 'folder'
        ? t('prompt.folderCopy')
        : t('prompt.renameCopy')

  const promptLabel = prompt === null
    ? ''
    : prompt.kind === 'note'
      ? t('prompt.noteLabel')
      : prompt.kind === 'folder'
        ? t('prompt.folderLabel')
        : t('prompt.renameLabel')

  const promptSubmit = prompt === null
    ? ''
    : prompt.kind === 'rename'
      ? t('prompt.rename')
      : prompt.kind === 'note'
        ? t('prompt.createNote')
        : t('prompt.createFolder')

  const configured = state?.configured === true
  const showSidebar = configured && state !== null
  const searchActive = query.trim() !== ''

  return (
    <div className={sidebarOpen ? 'kb-app kb-sidebar-open' : 'kb-app'}>
      <header className="kb-topbar">
        <div className="kb-topbar-left">
          {showSidebar ? (
            <button type="button" className="kb-icon-button kb-menu-toggle" aria-label={t('topbar.toggleSidebar')} onClick={() => setSidebarOpen(open => !open)}>
              <Icon name="menu-2" />
            </button>
          ) : null}
          <div className="kb-vault-name">
            <Icon name="notebook" size={15} />
            <span>{state?.name === '' || state?.name === undefined ? t('panel') : state.name}</span>
          </div>
        </div>
        <div className="kb-topbar-actions">
          {active === null ? null : (
            <div className="kb-mode-switch" role="group" aria-label={t('topbar.viewMode')}>
              <button type="button" className="kb-mode-button" aria-pressed={mode === 'write'} aria-label={t('topbar.write')} onClick={() => setMode('write')} title={t('topbar.write')}>
                <Icon name="edit" size={14} /><span>{t('topbar.write')}</span>
              </button>
              <button type="button" className="kb-mode-button kb-mode-split-button" aria-pressed={mode === 'split'} aria-label={t('topbar.split')} onClick={() => setMode('split')} title={t('topbar.split')}>
                <Icon name="columns-3" size={14} /><span>{t('topbar.split')}</span>
              </button>
              <button type="button" className="kb-mode-button" aria-pressed={mode === 'preview'} aria-label={t('topbar.preview')} onClick={() => setMode('preview')} title={t('topbar.preview')}>
                <Icon name="eye" size={14} /><span>{t('topbar.preview')}</span>
              </button>
            </div>
          )}
          <div className="kb-topbar-divider" aria-hidden="true" />
          <button type="button" className="kb-button kb-button-primary" aria-label={t('topbar.newNote')} onClick={newNote} disabled={!configured || vaultBusy}>
            <Icon name="plus" />
            <span>{t('topbar.newNote')}</span>
          </button>
          <button type="button" className="kb-icon-button" onClick={newFolder} disabled={!configured} title={t('topbar.newFolder')} aria-label={t('topbar.newFolder')}>
            <Icon name="folder" />
          </button>
          <button type="button" className="kb-icon-button" onClick={() => { setSettingsError(''); setSettingsOpen(true) }} title={t('topbar.settings')} aria-label={t('topbar.settings')} disabled={!configured}>
            <Icon name="settings" />
          </button>
        </div>
      </header>

      {state !== null && state.error !== '' ? (
        <div className="kb-banner" role="alert">
          <Icon name="alert-triangle" />
          <span>{state.error}</span>
          <button type="button" className="kb-button kb-button-sm" onClick={() => { void refresh(true) }}>{t('error.retry')}</button>
        </div>
      ) : null}
      {loadError !== '' ? (
        <div className="kb-banner" role="alert">
          <Icon name="alert-triangle" />
          <span>{t('error.vault')} {loadError}</span>
          <button type="button" className="kb-button kb-button-sm" onClick={() => { void refresh() }}>{t('error.retry')}</button>
        </div>
      ) : null}

      {loading && state === null ? (
        <div className="kb-loading">{t('loading.vault')}</div>
      ) : (
        <div className="kb-shell">
          <div className="kb-sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-hidden="true" />
          {showSidebar ? (
            <aside className="kb-sidebar" aria-label={t('panel')}>
              <div className="kb-sidebar-head">
                <div className="kb-search">
                  <span className="kb-search-icon"><Icon name="search" size={14} /></span>
                  <input
                    ref={searchInput}
                    className="kb-search-input"
                    type="search"
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    placeholder={t('sidebar.searchPlaceholder')}
                    aria-label={t('sidebar.search')}
                  />
                  {query === '' ? null : (
                    <button type="button" className="kb-icon-button kb-search-clear" aria-label={t('search.clear')} onClick={() => setQuery('')}>
                      <Icon name="x" size={13} />
                    </button>
                  )}
                </div>
                <div className="kb-quick">
                  {FEATURES.map(feature => (
                    <button key={feature.id} type="button" className="kb-quick-row" onClick={() => runFeature(feature)} title={t(feature.hintKey)}>
                      <Icon name={feature.icon} size={15} />
                      <span>{t(feature.labelKey)}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="kb-sidebar-section">
                <h2 className="kb-sidebar-section-title">{searchActive ? t('sidebar.search') : t('sidebar.notes')}</h2>
                {searchActive ? null : (
                  <div className="kb-sidebar-actions">
                    <button type="button" className="kb-icon-button" aria-label={t('topbar.newNote')} title={t('topbar.newNote')} onClick={newNote}>
                      <Icon name="plus" />
                    </button>
                    <button type="button" className="kb-icon-button" aria-label={t('topbar.newFolder')} title={t('topbar.newFolder')} onClick={newFolder}>
                      <Icon name="folder" />
                    </button>
                  </div>
                )}
              </div>
              <div className="kb-tree-wrap">
                {searchActive ? (
                  query.trim().length < 2 ? (
                    <div className="kb-search-empty">{t('search.minChars')}</div>
                  ) : searching ? (
                    <div className="kb-search-empty">{t('search.searching')}</div>
                  ) : searchError !== '' ? (
                    <div className="kb-search-empty" role="alert">{t('search.failed', { error: searchError })}</div>
                  ) : hits.length === 0 ? (
                    <div className="kb-search-empty">{t('search.noResults')}</div>
                  ) : (
                    <div className="kb-results">
                      <div className="kb-search-count">{t('search.results', { count: hits.length })}</div>
                      {hits.map(hit => (
                        <button key={hit.path} type="button" className="kb-result" onClick={() => { setQuery(''); void openPath(hit.path) }}>
                          <span className="kb-result-title">{hit.title}</span>
                          <span className="kb-result-excerpt">{hit.excerpt}</span>
                          <span className="kb-result-path">{hit.path}</span>
                        </button>
                      ))}
                    </div>
                  )
                ) : (
                  <VaultTree
                    nodes={state?.tree ?? []}
                    activePath={activePath}
                    collapsed={collapsed}
                    onToggle={path => setCollapsed(previous => {
                      const next = new Set(previous)
                      if (next.has(path)) next.delete(path)
                      else next.add(path)
                      return next
                    })}
                    onOpen={path => { void openPath(path) }}
                    onRename={(path, isDir) => { setPrompt({ kind: 'rename', from: path, isDir }); setPromptError('') }}
                    onDelete={(path, isDir) => setDeleteTarget({ path, isDir })}
                  />
                )}
              </div>
              <div className="kb-sidebar-foot">
                <span className="kb-vault-path" title={state?.vault}>{state?.name}</span>
                <button type="button" className="kb-icon-button" aria-label={t('sidebar.refresh')} title={t('sidebar.refresh')} onClick={() => { void refresh(true) }}>
                  <Icon name="refresh" />
                </button>
                <button type="button" className="kb-icon-button" aria-label={t('sidebar.settings')} title={t('sidebar.settings')} onClick={() => { setSettingsError(''); setSettingsOpen(true) }}>
                  <Icon name="settings" />
                </button>
              </div>
            </aside>
          ) : null}

          <main className="kb-main">
            {configured && tabs.length > 0 ? (
              <div className="kb-tabstrip" aria-label={t('panel')}>
                {tabs.map(tab => {
                  const dirty = tab.content !== tab.savedContent
                  const selected = tab.path === activePath
                  return (
                    <div key={tab.path} className={selected ? 'kb-tab kb-tab-active' : 'kb-tab'}>
                      <button type="button" className="kb-tab-label" onClick={() => setActivePath(tab.path)} title={tab.path}>
                        {dirty ? <span className="kb-tab-dirty" aria-hidden="true" /> : null}
                        <span>{noteTitle(tab.path)}</span>
                        {dirty ? <span className="kb-sr-only">{t('tab.unsaved')}</span> : null}
                      </button>
                      <button type="button" className="kb-tab-close" aria-label={t('tab.close', { name: noteTitle(tab.path) })} onClick={() => { void closeTab(tab.path) }}>
                        <Icon name="x" size={12} />
                      </button>
                    </div>
                  )
                })}
              </div>
            ) : null}
            <div className="kb-workspace">
              {!configured ? (
                <Welcome
                  configured={false}
                  empty={false}
                  busy={vaultBusy}
                  error={settingsError}
                  onChoose={() => { void chooseFolder() }}
                  onNewNote={() => {}}
                  onFeature={() => {}}
                  t={t}
                />
              ) : active !== null ? (
                active.loading ? <div className="kb-loading">{t('loading.note')}</div> : <EditorPane
                  tab={active}
                  mode={mode}
                  resolveAsset={resolveAsset}
                  onChange={content => patchTab(active.path, { content, error: '' })}
                  onSave={() => { void saveTab(active.path) }}
                  onReloadConflict={() => {
                    const conflict = active.conflict
                    if (conflict === null) return
                    patchTab(active.path, {
                      content: conflict.current,
                      savedContent: conflict.current,
                      mtime: conflict.mtime,
                      size: new Blob([conflict.current]).size,
                      conflict: null,
                      error: '',
                    })
                  }}
                  onOverwriteConflict={() => {
                    const conflict = active.conflict
                    const content = active.content
                    if (conflict === null || saving.current.has(active.path)) return
                    saving.current.add(active.path)
                    patchTab(active.path, { conflict: null, error: '', saving: true })
                    void overwriteNote(active.path, content, conflict.mtime)
                      .then(result => {
                        patchTab(active.path, { savedContent: content, mtime: result.mtime, saving: false })
                        notify(t('toast.overwriteBackup', { path: result.backup }))
                      })
                      .catch(error => {
                        if (error instanceof ApiError && error.status === 409 && error.current !== null && error.mtime !== null) {
                          patchTab(active.path, { saving: false, conflict: { current: error.current, mtime: error.mtime }, error: '' })
                        } else {
                          patchTab(active.path, { error: errorText(error), saving: false })
                          notify(t('toast.saveFailed', { error: errorText(error) }), true)
                        }
                      })
                      .finally(() => saving.current.delete(active.path))
                  }}
                  onOpenWikilink={openWikilink}
                  onOpenNoteLink={openNoteLink}
                />
              ) : (
                <Welcome
                  configured
                  empty={state?.error === '' && state?.tree.length === 0}
                  busy={vaultBusy}
                  error=""
                  onChoose={() => { void chooseFolder() }}
                  onNewNote={newNote}
                  onFeature={runFeature}
                  t={t}
                />
              )}
            </div>
          </main>
        </div>
      )}

      {prompt === null ? null : (
        <PromptDialog
          title={promptTitle}
          description={promptCopy}
          label={promptLabel}
          initial={promptInitial}
          placeholder={prompt.kind === 'note' ? t('prompt.notePlaceholder') : prompt.kind === 'folder' ? t('prompt.folderPlaceholder') : t('prompt.renamePlaceholder')}
          submitLabel={promptSubmit}
          busy={promptBusy}
          error={promptError}
          selectStem={prompt.kind === 'rename'}
          onClose={() => { setPrompt(null); setPromptError('') }}
          onSubmit={value => { void submitPrompt(value) }}
        />
      )}

      {deleteTarget === null ? null : (
        <ConfirmDialog
          title={t('confirm.deleteTitle')}
          message={t('confirm.deleteMessage', { name: deleteTarget.path })}
          confirmLabel={t('confirm.delete')}
          busy={deleteBusy}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => { void confirmDelete() }}
        />
      )}

      {settingsOpen && state !== null ? (
        <SettingsDialog
          state={state}
          busy={settingsBusy || vaultBusy}
          error={settingsError}
          onChooseFolder={() => { void chooseFolder() }}
          onSave={(dailyDir, dailyTemplate) => { void saveSettings(dailyDir, dailyTemplate) }}
          onClose={() => { setSettingsOpen(false); setSettingsError('') }}
        />
      ) : null}

      {toast === null ? null : (
        <div className={toast.error ? 'kb-toast kb-toast-error' : 'kb-toast'} role={toast.error ? 'alert' : 'status'}>
          {toast.error ? <Icon name="alert-triangle" size={15} /> : <Icon name="check" size={15} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  )
}

export function apply(ctx: PluginScope): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'knowledge base: locales')
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.dshKnowledgeBase = 'styles'
    style.textContent = CSS
    document.head.appendChild(style)
    return () => style.remove()
  }, 'knowledge base: styles')

  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: 'knowledge-base',
    locale: NS,
  }, (props: SlotProps) => {
    const t = useCallback<Translate>((key, replacements) => translate(props.t, key, replacements), [props.t])
    return (
      <LocaleProvider value={t}>
        <KnowledgeBase t={t} pickDirectory={() => ctx.uiWorkspace.pickDirectory()} />
      </LocaleProvider>
    )
  })), 'knowledge base: main view')

  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: 'knowledge-base',
    order: 21,
    locale: NS,
    label: () => ctx.locale.bind(NS)('panel'),
  }, SidebarIcon)), 'knowledge base: sidebar entry')
}

export { KnowledgeBase, firstFreeNote, resolveRelative }
