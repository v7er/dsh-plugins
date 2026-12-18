import { Component, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ErrorInfo, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import {
  ApiError,
  createFolder,
  createNote,
  flattenFiles,
  getBacklinks,
  getBrokenLinks,
  getTrash,
  getNote,
  getOrphans,
  getState,
  getTags,
  joinPath,
  localDate,
  noteDir,
  noteTitle,
  overwriteNote,
  purgeTrash,
  removeEntry,
  restoreTrash,
  renameEntry,
  saveNote,
  searchNotes,
  setVault,
  updateSettings,
  withExtension,
  type Backlink,
  type BrokenLink,
  type OrphanNote,
  type KbState,
  type TrashEntry,
  type NoteData,
  type SearchHit,
  type TagInfo,
  type TreeFile,
} from './api.ts'
import { BacklinksDialog, BrokenLinksDialog, CommandPalette, ConfirmDialog, DailyDialog, OrphansDialog, PromptDialog, SettingsDialog, TagsDialog, TrashDialog, type CommandItem } from './dialogs.tsx'
import { EditorPane, MilkdownPreview, type EditorMode, type OpenTab } from './editor.tsx'
import { FEATURES, dailyContentFor, dailyPathFor, type VaultFeature } from './features.ts'
import { LocaleProvider, translate, type Translate } from './i18n.tsx'
import { KaiChatPanel, KaiDialog, type KaiTab } from './kai.tsx'
import { setKaiToolsOpen } from './kai-context.ts'
import { Icon, type IconName } from './icons.tsx'
import { VaultTree } from './tree.tsx'
import { CSS } from './styles.ts'
import { CHATBAR_DEFAULT_WIDTH, CHATBAR_MAX_WIDTH, CHATBAR_MIN_WIDTH, clampChatbarWidth, storedChatbarWidth } from './chatbar-width.ts'
import { buildOpening, parseOpening } from './knowledge-persistence.ts'

const NS = 'dshKnowledgeBase'
const CHAT_WIDTH_KEY = 'dsh-kb:chat-width'
const CHAT_SEEN_KEY = 'dsh-kb:chat-auto-opened'

const en = {
  'panel': 'Knowledge',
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
  'tree.changeIcon': 'Change icon',
  'tree.iconDescription': 'Pick the icon shown before the "{name}" folder.',
  'tree.iconNone': 'Default folder icon',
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
  'editor.backlinks': 'Links ({count})',
  'editor.uploading': 'Uploading {count}...',
  'editor.outline': 'Outline',
  'editor.find': 'Find in note',
  'editor.findPlaceholder': 'Find in note',
  'editor.findCount': '{index} of {total}',
  'editor.findNext': 'Next match',
  'editor.findPrevious': 'Previous match',
  'editor.source': 'Markdown source',
  'editor.rich': 'Rich editor',
  'editor.richLoading': 'Starting editor...',
  'editor.vim': 'Vim keybindings',
  'linkPicker.title': 'Insert note link',
  'linkPicker.description': 'Pick a note to insert a wikilink at the cursor.',
  'linkPicker.placeholder': 'Search notes',
  'linkPicker.empty': 'No notes match.',
  'editor.noHeadings': 'No headings yet.',
  'toast.uploadFailed': 'Could not add the image: {error}',
  'editor.crashTitle': 'The editor hit an error.',
  'editor.crashBody': 'Your note is still on disk. Retry the editor, or reload the panel.',
  'editor.crashRetry': 'Retry editor',
  'editor.words': '{count} words',
  'editor.cursor': 'Ln {line}, Col {column}',
  'dialog.close': 'Close',
  'dialog.cancel': 'Cancel',
  'dialog.working': 'Working...',
  'dialog.saving': 'Saving...',
  'settings.title': 'Vault settings',
  'settings.description': 'Notes stay as plain Markdown files in the folder you choose.',
  'settings.save': 'Save settings',
  'settings.recent': 'Recent vaults',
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
  'toast.renamedLinks': 'Moved and updated {count} notes.',
  'toast.renameWarning': 'Links may be incomplete: {warning}',
  'toast.moveIntoSelf': 'A folder cannot move inside itself.',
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
  'toast.stateSaveFailed': 'Could not save the workspace state. Unsaved drafts may not survive navigation.',
  'toast.conflict': 'This note changed on disk. Resolve the conflict first.',
  'toast.wikilinkMissing': 'No note matches "{target}".',
  'toast.closeConflict': 'Resolve the conflict before closing this tab.',
  'toast.closeSaveFailed': 'Could not save the note, so the tab stays open.',
  'toast.overwriteBackup': 'Overwritten. The other version is at {path}.',
  'feature.diary': 'Today\'s note',
  'feature.diaryHint': 'Open or create today\'s daily note',
  'kai.open': 'Mr. Kai',
  'kai.openHint': 'Voice coach, practice, and deployment',
  'kai.openPanel': 'Mr. Kai tools',
  'kai.right.title': 'Mr. Kai Chat',
  'chat.resize': 'Resize Mr. Kai chat',
  'chat.resizeHint': 'Drag to resize. Use the Left and Right arrow keys.',
  'kai.right.description': 'Chat with Mr. Kai in the right sidebar while you edit notes.',
  'kai.chat.openFull': 'Open tools',
  'kai.chat.clear': 'Clear chat history',
  'kai.chat.clearTitle': 'Clear chat history?',
  'kai.chat.clearMessage': 'This removes the saved conversation for this vault. Notes and files are not changed.',
  'kai.chat.clearConfirm': 'Clear chat',
  'kai.chat.note': 'Note: {path}',
  'kai.chat.noNote': 'No active note',
  'kai.title': 'Mr. Kai',
  'kai.description': 'Talk to your vault, drill new language, and review progress.',
  'kai.loading': 'Loading Mr. Kai...',
  'kai.loadFailed': 'Could not load Mr. Kai.',
  'kai.tabs': 'Mr. Kai sections',
  'kai.tab.coach': 'Coach',
  'kai.tab.practice': 'Practice',
  'kai.tab.sources': 'Sources',
  'kai.tab.deployment': 'Deployment',
  'kai.tab.setup': 'Setup',
  'kai.voice.start': 'Talk to Mr. Kai',
  'kai.voice.stop': 'Stop listening',
  'kai.voice.replies': 'Speak replies',
  'kai.voice.interrupt': 'Interrupt',
  'kai.voice.language': 'Speech language',
  'kai.voice.languageHint': 'Auto uses Cohere detection and works best for full sentences. Choose a language for short clips under about 4 seconds.',
  'kai.voice.languageAuto': 'Auto',
  'kai.voice.languageVi': 'Tiếng Việt',
  'kai.voice.languageEn': 'English',
  'kai.voice.providerBuiltin': 'Cohere Transcribe 2 (built-in)',
  'kai.voice.providerCohere': 'Cohere Transcribe 2',
  'kai.voice.providerDsh': 'DSH Voice Input',
  'kai.voice.providerNone': 'Not configured',
  'kai.phase.idle': 'Ready',
  'kai.phase.listening': 'Listening',
  'kai.phase.recording': 'Recording',
  'kai.phase.transcribing': 'Transcribing',
  'kai.phase.thinking': 'Thinking',
  'kai.phase.speaking': 'Speaking',
  'kai.role.you': 'You',
  'kai.role.kai': 'Mr. Kai',
  'kai.coach.empty': 'Ask about a note, or say "quiz me on turn-taking".',
  'kai.coach.emptyHint': 'Vault changes always keep a history copy.',
  'kai.coach.placeholder': 'Ask Mr. Kai, or type a command',
  'kai.coach.send': 'Send',
  'kai.coach.credits': '{count} items deployed from this turn.',
  'kai.coach.setupHint': 'Add a Gemini key to start the coach.',
  'kai.coach.sttHint': 'Add a Cohere Transcribe endpoint to use voice. DSH Voice Input is the fallback.',
  'kai.coach.ttsHint': 'Download Kokoro or VieNeu in Setup to hear replies.',
  'kai.coach.openSetup': 'Open setup',
  'kai.error.noSpeech': 'No speech was recognized.',
  'kai.error.micUnsupported': 'This browser has no microphone access.',
  'kai.error.recorder': 'This browser cannot record audio.',
  'kai.error.audioContext': 'Audio input is unavailable.',
  'kai.error.playAudio': 'Could not play the reply audio.',
  'kai.error.ttsUnset': 'Download Kokoro or VieNeu in Setup to hear replies.',
  'kai.error.geminiUnset': 'Add a Gemini key first.',
  'kai.error.voiceUnset': 'Add the Gemini key and either a Cohere endpoint or DSH Voice Input to use voice.',
  'kai.practice.fromNote': 'Create a form from the open note',
  'kai.practice.noNote': 'Open a note first.',
  'kai.practice.create': 'Create form',
  'kai.practice.emptyList': 'No practice forms yet.',
  'kai.practice.empty': 'This form has no prompts.',
  'kai.practice.finished': 'Drill complete.',
  'kai.practice.restart': 'Start again',
  'kai.practice.forms': 'All forms',
  'kai.practice.answerRequired': 'Write or say an answer first.',
  'kai.practice.startFirst': 'Start a practice form before answering by voice.',
  'kai.practice.answer': 'Your answer',
  'kai.practice.check': 'Check answer',
  'kai.practice.checkFirst': 'Check an answer before marking it passed.',
  'kai.practice.pass': 'Mark passed',
  'kai.practice.progress': 'Prompt {index} of {total}',
  'kai.practice.target': 'Target: {item}',
  'kai.practice.created': 'Practice form ready: {path}',
  'kai.deployment.title': 'Language items',
  'kai.deployment.empty': 'Items appear here after a note becomes a practice form.',
  'kai.deployment.refresh': 'Refresh',
  'kai.deployment.advance': 'Advance',
  'kai.deployment.attempts': '({count} attempts)',
  'kai.stage.captured': 'Captured',
  'kai.stage.primed': 'Primed',
  'kai.stage.rehearsed': 'Rehearsed',
  'kai.stage.deployed': 'Deployed',
  'kai.stage.consolidated': 'Consolidated',
  'kai.sources.ingestTitle': 'Import a source',
  'kai.sources.ingestHint': 'Drop a PDF or image, or paste a YouTube link. The file stages in inbox-sources.',
  'kai.sources.chooseFile': 'Choose PDF or image',
  'kai.sources.uploading': 'Uploading...',
  'kai.sources.youtubeLabel': 'YouTube URL',
  'kai.sources.youtubePlaceholder': 'https://www.youtube.com/watch?v=...',
  'kai.sources.importYouTube': 'Import video',
  'kai.sources.youtubeRequired': 'Paste a YouTube URL.',
  'kai.sources.tooLarge': 'The file is larger than 16 MB.',
  'kai.sources.jobsTitle': 'Ingestion queue',
  'kai.sources.noJobs': 'No sources imported this session.',
  'kai.sources.openPractice': 'Open practice form',
  'kai.sources.syncTitle': 'Notebook sync',
  'kai.sources.syncReady': 'Folders: {folders}. Auto-sync every {minutes} minutes; 0 is off.',
  'kai.sources.syncMissing': 'Add the Notebook endpoint and notebook id in Setup.',
  'kai.sources.syncStats': 'Last sync: {synced} sent, {skipped} unchanged, {failed} failed ({at}).',
  'kai.sources.syncNow': 'Sync vault',
  'kai.sources.pull': 'Pull study guide',
  'kai.sources.synced': 'Sync done: {synced} sent, {skipped} unchanged, {failed} failed.',
  'kai.sources.pulled': 'Study guide saved to {path}.',
  'kai.sources.readyNotice': 'Source ready: {title}. Say start the drill when you are ready.',
  'kai.job.processing': 'Processing',
  'kai.job.ready': 'Ready',
  'kai.job.failed': 'Failed',
  'kai.setup.hint': 'Set the Gemini AI brain. Built-in Cohere Transcribe 2 handles speech input without a server; DSH Voice Input is the fallback. Speech output uses built-in Kokoro and VieNeu.',
  'kai.setup.asrTitle': 'Built-in Cohere input',
  'kai.setup.asrReady': 'Cohere Transcribe 2 is installed. First speech downloads the model (about 930 MB). No server is needed.',
  'kai.setup.asrMissing': 'Cohere Transcribe 2 is not installed. Install a DSH-managed Python runtime once (about 1 GB); the model downloads on first speech.',
  'kai.setup.asrInstall': 'Install Cohere input',
  'kai.setup.asrInstalled': 'Built-in Cohere input is installed.',
  'kai.setup.asrRestart': 'Restart DSH to load built-in Cohere input, then try again.',
  'kai.voice.title': 'Speaking voice',
  'kai.voice.hint': 'Download local voices and test them. DSH fallback uses the built-in local worker, never OS voices.',
  'kai.voice.installRuntime': 'Install local voice runtime',
  'kai.voice.runtimeInstalled': 'Local voice runtime installed.',
  'kai.voice.fallback': 'DSH fallback',
  'kai.voice.fallbackBadge': 'Fallback',
  'kai.voice.fallbackDesc': 'Built-in DSH worker. Used when no model is ready; it downloads a missing model on first use.',
  'kai.voice.kokoro': 'Kokoro-82M',
  'kai.voice.kokoroBadge': 'Default',
  'kai.voice.kokoroDesc': 'Local ONNX voice. About 136 MB. Supports English, Spanish, French, Italian, Japanese, Portuguese, Chinese.',
  'kai.voice.vieneu': 'VieNeu',
  'kai.voice.vieneuBadge': 'Vietnamese',
  'kai.voice.vieneuDesc': 'VieNeu-TTS v3 Turbo local voice for Vietnamese. About 580 MB.',
  'kai.voice.ready': 'Ready',
  'kai.voice.missing': 'Not downloaded',
  'kai.voice.download': 'Download',
  'kai.voice.downloaded': '{name} is ready.',
  'kai.voice.removed': '{name} removed.',
  'kai.voice.test': 'Test',
  'kai.voice.testKokoro': 'Hello from DSH. This is the Kokoro voice.',
  'kai.voice.testVieneu': 'Xin chào. Đây là giọng VieNeu trong DSH.',
  'kai.voice.testFallback': 'Hello from DSH. Xin chào từ DSH.',
  'kai.voice.remove': 'Remove',
  'kai.voice.removeName': 'Remove {name}',
  'kai.voice.confirmTitle': 'Remove {name}?',
  'kai.voice.confirmMessage': 'This deletes the downloaded {name} model. You can download it again later.',
  'kai.voice.confirmRemove': 'Remove model',
  'kai.audio.title': 'Audio devices',
  'kai.audio.hint': 'Choose the microphone and speaker Kai uses. Click Refresh devices to allow microphone access and show device names.',
  'kai.audio.refresh': 'Refresh devices',
  'kai.audio.input': 'Microphone',
  'kai.audio.output': 'Speaker',
  'kai.audio.default': 'System default',
  'kai.audio.microphone': 'Microphone {index}',
  'kai.audio.speaker': 'Speaker {index}',
  'kai.audio.unavailable': 'Unavailable device',
  'kai.audio.unsupported': 'Audio devices are unavailable in this browser.',
  'kai.setup.stt': 'Voice input: {provider}',
  'kai.setup.auto': 'Auto setup',
  'kai.setup.autoHint': 'Scans the environment and the plugin .env for GEMINI_API_KEY, GEMINI_MODEL, and GEMINI_BASE_URL.',
  'kai.setup.builtinTitle': 'Built-in TTS',
  'kai.setup.builtinReady': 'Kokoro and VieNeu are installed in DSH. Models download on first use.',
  'kai.setup.builtinMissing': 'Kokoro and VieNeu are not installed. Auto setup or the button below installs them inside DSH; no external server is needed.',
  'kai.setup.builtinInstall': 'Install built-in TTS',
  'kai.setup.builtinRepair': 'Repair built-in TTS',
  'kai.setup.builtinDone': 'Built-in TTS is installed.',
  'kai.setup.builtinRestart': 'Restart DSH to load built-in TTS, then try again.',
  'kai.setup.autoDone': 'Auto setup: {applied} fields set, {missing} still empty.',
  'kai.setup.autoResult': 'Auto setup result',
  'kai.setup.autoNothing': 'No new values were found.',
  'kai.setup.autoComplete': 'All core fields are set.',
  'kai.setup.autoMissing': 'Still empty: {fields}',
  'kai.setup.autoRestart': 'Restart DSH to load Auto setup, then try again.',
  'kai.setup.geminiKey': 'Gemini API key',
  'kai.setup.geminiModel': 'Gemini model',
  'kai.setup.geminiBase': 'Gemini base URL',
  'kai.setup.sttUrl': 'Cohere Transcribe endpoint',
  'kai.setup.sttModel': 'Transcribe model',
  'kai.setup.sttKey': 'Transcribe API key',
  'kai.setup.kokoroUrl': 'Kokoro endpoint',
  'kai.setup.kokoroVoice': 'Kokoro voice',
  'kai.setup.vieneuUrl': 'VieNeu endpoint',
  'kai.setup.vieneuVoice': 'VieNeu voice',
  'kai.setup.notebookUrl': 'Gemini Notebook base URL',
  'kai.setup.notebookId': 'Notebook id',
  'kai.setup.notebookKey': 'Notebook API key or token',
  'kai.setup.syncFolders': 'Sync folders',
  'kai.setup.syncFoldersHint': 'Comma separated, relative to the vault. Notes with notebook_sync: true are included too.',
  'kai.setup.syncMinutes': 'Auto-sync minutes',
  'kai.setup.syncMinutesHint': '0 turns the file watcher off.',
  'kai.setup.language': 'Target language',
  'kai.setup.helper': 'Helper language',
  'kai.setup.keySet': 'Configured. Leave blank to keep it.',
  'kai.setup.keyUnset': 'Not set',
  'kai.setup.save': 'Save Mr. Kai settings',
  'kai.setup.saved': 'Mr. Kai settings saved.',
  'palette.title': 'Command palette',
  'palette.description': 'Jump to a note or run an action.',
  'palette.placeholder': 'Type a command or note name',
  'palette.results': 'Commands',
  'palette.empty': 'Nothing matches.',
  'palette.actions': 'Actions',
  'palette.notes': 'Notes',
  'palette.writeView': 'Write view',
  'palette.splitView': 'Split view',
  'palette.previewView': 'Preview view',
  'links.title': 'Backlinks',
  'links.description': 'Notes that link to {path}.',
  'links.empty': 'No note links here yet.',
  'trash.title': 'Trash',
  'trash.description': 'Items here stay inside the vault and can be restored.',
  'trash.loading': 'Reading trash...',
  'trash.empty': 'Trash is empty.',
  'trash.restore': 'Restore',
  'trash.delete': 'Delete forever',
  'trash.unknownDate': 'Unknown time',
  'right.description': 'Browse and preview vault notes while you work.',
  'right.noVault': 'Choose a vault in the main Knowledge panel.',
  'right.pick': 'Pick a note to preview.',
  'right.openMain': 'Open in main',
  'right.openRight': 'Open in right sidebar',
  'tags.title': 'Tags',
  'tags.description': 'Tags from frontmatter and inline hashtags.',
  'tags.loading': 'Reading tags...',
  'tags.empty': 'No tags yet.',
  'daily.title': 'Daily note',
  'daily.description': 'Open or create the note for a day.',
  'daily.date': 'Date',
  'daily.open': 'Open note',
  'daily.other': 'Another day',
  'daily.archive': 'Daily archive',
  'broken.title': 'Broken links',
  'broken.description': 'Wikilinks and note links that point at a missing note.',
  'broken.loading': 'Checking links...',
  'broken.empty': 'No broken links.',
  'orphans.title': 'Orphan notes',
  'orphans.description': 'Notes with no incoming links.',
  'orphans.loading': 'Checking notes...',
  'orphans.empty': 'No orphan notes.',
  'toast.orphansFailed': 'Could not check orphans: {error}',
  'toast.brokenFailed': 'Could not check links: {error}',
  'toast.tagsFailed': 'Could not read tags: {error}',
  'trash.confirmTitle': 'Delete forever?',
  'trash.confirmMessage': '"{name}" will be removed from disk. This cannot be undone.',
  'toast.restored': 'Restored {path}.',
  'toast.purged': 'Deleted forever.',
  'toast.trashFailed': 'Could not read trash: {error}',
  'error.retry': 'Try again',
  'error.vault': 'The vault could not be read.',
}

const zh: Record<keyof typeof en, string> = {
  'panel': '知识库',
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
  'tree.changeIcon': '更改图标',
  'tree.iconDescription': '选择显示在“{name}”文件夹前的图标。',
  'tree.iconNone': '默认文件夹图标',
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
  'editor.backlinks': '链接（{count}）',
  'editor.uploading': '正在上传 {count} 张...',
  'editor.outline': '大纲',
  'editor.find': '在笔记中查找',
  'editor.findPlaceholder': '在笔记中查找',
  'editor.findCount': '第 {index} / {total} 个',
  'editor.findNext': '下一个匹配',
  'editor.findPrevious': '上一个匹配',
  'editor.source': 'Markdown 源码',
  'editor.rich': '富文本编辑器',
  'editor.richLoading': '正在启动编辑器...',
  'editor.vim': 'Vim 快捷键',
  'linkPicker.title': '插入笔记链接',
  'linkPicker.description': '选择一篇笔记，在光标处插入 wikilink。',
  'linkPicker.placeholder': '搜索笔记',
  'linkPicker.empty': '没有匹配的笔记。',
  'editor.noHeadings': '还没有标题。',
  'toast.uploadFailed': '无法添加图片：{error}',
  'editor.crashTitle': '编辑器遇到错误。',
  'editor.crashBody': '笔记仍在磁盘上。请重试编辑器，或重新载入面板。',
  'editor.crashRetry': '重试编辑器',
  'editor.words': '{count} 个词',
  'editor.cursor': '第 {line} 行，第 {column} 列',
  'dialog.close': '关闭',
  'dialog.cancel': '取消',
  'dialog.working': '处理中...',
  'dialog.saving': '正在保存...',
  'settings.title': '知识库设置',
  'settings.description': '笔记以纯 Markdown 文件保存在你选择的文件夹中。',
  'settings.save': '保存设置',
  'settings.recent': '最近的知识库',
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
  'toast.renamedLinks': '已移动并更新 {count} 篇笔记。',
  'toast.renameWarning': '链接可能未全部更新：{warning}',
  'toast.moveIntoSelf': '文件夹不能移动到自身内部。',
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
  'toast.stateSaveFailed': '无法保存工作区状态。未保存的草稿可能在导航后丢失。',
  'toast.conflict': '这篇笔记在磁盘上已修改。请先处理冲突。',
  'toast.wikilinkMissing': '没有匹配“{target}”的笔记。',
  'toast.closeConflict': '请先处理冲突，再关闭此标签页。',
  'toast.closeSaveFailed': '笔记未能保存，标签页保持打开。',
  'toast.overwriteBackup': '已覆盖。另一个版本保存在 {path}。',
  'feature.diary': '今天的笔记',
  'feature.diaryHint': '打开或创建今天的日记',
  'kai.open': 'Kai 老师',
  'kai.openHint': '语音教练、练习与掌握进度',
  'kai.openPanel': 'Kai 工具',
  'kai.right.title': 'Kai 对话',
  'chat.resize': '调整 Kai 对话宽度',
  'chat.resizeHint': '拖动调整宽度，或使用左右方向键。',
  'kai.right.description': '编辑笔记时在右侧栏与 Kai 老师对话。',
  'kai.chat.openFull': '打开工具',
  'kai.chat.clear': '清空聊天记录',
  'kai.chat.clearTitle': '清空聊天记录？',
  'kai.chat.clearMessage': '这会删除此知识库保存的对话。笔记和文件不受影响。',
  'kai.chat.clearConfirm': '清空聊天',
  'kai.chat.note': '当前笔记：{path}',
  'kai.chat.noNote': '未打开笔记',
  'kai.title': 'Kai 老师',
  'kai.description': '用语音操作知识库、练习语言，并查看学习进度。',
  'kai.loading': '正在加载 Kai 老师...',
  'kai.loadFailed': '无法加载 Kai 老师。',
  'kai.tabs': 'Kai 区域',
  'kai.tab.coach': '教练',
  'kai.tab.practice': '练习',
  'kai.tab.sources': '来源',
  'kai.tab.deployment': '掌握进度',
  'kai.tab.setup': '设置',
  'kai.voice.start': '和 Kai 老师说话',
  'kai.voice.stop': '停止监听',
  'kai.voice.replies': '朗读回复',
  'kai.voice.interrupt': '打断',
  'kai.voice.language': '语音语言',
  'kai.voice.languageHint': '自动模式使用 Cohere 检测，适合完整句子。约 4 秒以下的短语音请选择语言。',
  'kai.voice.languageAuto': '自动',
  'kai.voice.languageVi': '越南语',
  'kai.voice.languageEn': '英语',
  'kai.voice.providerBuiltin': 'Cohere Transcribe 2（内置）',
  'kai.voice.providerCohere': 'Cohere Transcribe 2',
  'kai.voice.providerDsh': 'DSH 语音输入',
  'kai.voice.providerNone': '未配置',
  'kai.phase.idle': '就绪',
  'kai.phase.listening': '正在听',
  'kai.phase.recording': '正在录音',
  'kai.phase.transcribing': '正在转写',
  'kai.phase.thinking': '正在思考',
  'kai.phase.speaking': '正在朗读',
  'kai.role.you': '你',
  'kai.role.kai': 'Kai 老师',
  'kai.coach.empty': '问一个笔记问题，或说“考我 turn-taking”。',
  'kai.coach.emptyHint': '语音改动都会保留历史副本。',
  'kai.coach.placeholder': '问 Kai 老师，或输入指令',
  'kai.coach.send': '发送',
  'kai.coach.credits': '本轮有 {count} 个条目进入 deployed。',
  'kai.coach.setupHint': '添加 Gemini 密钥后即可开始对话。',
  'kai.coach.sttHint': '添加 Cohere Transcribe 地址后才能使用语音；不可用时回退到 DSH Voice Input。',
  'kai.coach.ttsHint': '在设置中下载 Kokoro 或 VieNeu 后即可朗读回复。',
  'kai.coach.openSetup': '打开设置',
  'kai.error.noSpeech': '没有识别到语音内容。',
  'kai.error.micUnsupported': '当前浏览器无法使用麦克风。',
  'kai.error.recorder': '当前浏览器无法录制音频。',
  'kai.error.audioContext': '音频输入不可用。',
  'kai.error.playAudio': '无法播放回复音频。',
  'kai.error.ttsUnset': '在设置中下载 Kokoro 或 VieNeu 后即可朗读回复。',
  'kai.error.geminiUnset': '请先添加 Gemini 密钥。',
  'kai.error.voiceUnset': '请添加 Gemini 密钥，并配置 Cohere 地址或启用 DSH Voice Input 后使用语音。',
  'kai.practice.fromNote': '从当前笔记创建练习',
  'kai.practice.noNote': '请先打开一篇笔记。',
  'kai.practice.create': '创建练习',
  'kai.practice.emptyList': '还没有练习表。',
  'kai.practice.empty': '这个练习表没有题目。',
  'kai.practice.finished': '练习完成。',
  'kai.practice.restart': '重新开始',
  'kai.practice.forms': '全部练习',
  'kai.practice.answerRequired': '请先写出或说出答案。',
  'kai.practice.startFirst': '请先开始一个练习表，再语音作答。',
  'kai.practice.answer': '你的答案',
  'kai.practice.check': '检查答案',
  'kai.practice.checkFirst': '先检查答案，再标记通过。',
  'kai.practice.pass': '标记通过',
  'kai.practice.progress': '第 {index} 题，共 {total} 题',
  'kai.practice.target': '目标：{item}',
  'kai.practice.created': '练习表已生成：{path}',
  'kai.deployment.title': '语言条目',
  'kai.deployment.empty': '笔记生成练习表后，条目会出现在这里。',
  'kai.deployment.refresh': '刷新',
  'kai.deployment.advance': '推进',
  'kai.deployment.attempts': '（尝试 {count} 次）',
  'kai.stage.captured': '已收集',
  'kai.stage.primed': '已准备',
  'kai.stage.rehearsed': '已演练',
  'kai.stage.deployed': '已运用',
  'kai.stage.consolidated': '已巩固',
  'kai.sources.ingestTitle': '导入来源',
  'kai.sources.ingestHint': '拖入 PDF 或图片，或粘贴 YouTube 链接。文件先存入 inbox-sources。',
  'kai.sources.chooseFile': '选择 PDF 或图片',
  'kai.sources.uploading': '正在上传...',
  'kai.sources.youtubeLabel': 'YouTube 链接',
  'kai.sources.youtubePlaceholder': 'https://www.youtube.com/watch?v=...',
  'kai.sources.importYouTube': '导入视频',
  'kai.sources.youtubeRequired': '请粘贴 YouTube 链接。',
  'kai.sources.tooLarge': '文件超过 16 MB。',
  'kai.sources.jobsTitle': '导入队列',
  'kai.sources.noJobs': '本次会话还没有导入来源。',
  'kai.sources.openPractice': '打开练习表',
  'kai.sources.syncTitle': 'Notebook 同步',
  'kai.sources.syncReady': '文件夹：{folders}。每 {minutes} 分钟自动同步，0 为关闭。',
  'kai.sources.syncMissing': '请在设置中填写 Notebook 地址和 notebook id。',
  'kai.sources.syncStats': '上次同步：发送 {synced}，未变化 {skipped}，失败 {failed}（{at}）。',
  'kai.sources.syncNow': '同步知识库',
  'kai.sources.pull': '拉取学习指南',
  'kai.sources.synced': '同步完成：发送 {synced}，未变化 {skipped}，失败 {failed}。',
  'kai.sources.pulled': '学习指南已保存到 {path}。',
  'kai.sources.readyNotice': '来源已就绪：{title}。准备好后说开始练习。',
  'kai.job.processing': '处理中',
  'kai.job.ready': '就绪',
  'kai.job.failed': '失败',
  'kai.setup.hint': '只配置 Gemini AI 大脑。内置 Cohere Transcribe 2 直接处理语音输入，无需服务器；DSH Voice Input 作为后备；朗读使用内置 Kokoro 和 VieNeu。',
  'kai.setup.asrTitle': '内置 Cohere 语音输入',
  'kai.setup.asrReady': 'Cohere Transcribe 2 已安装。首次说话时下载模型（约 930 MB）。无需服务器。',
  'kai.setup.asrMissing': 'Cohere Transcribe 2 尚未安装。安装一次 DSH 管理的 Python 运行时（约 1 GB）；模型会在首次说话时下载。',
  'kai.setup.asrInstall': '安装 Cohere 语音输入',
  'kai.setup.asrInstalled': '内置 Cohere 语音输入已安装。',
  'kai.setup.asrRestart': '请重启 DSH 加载内置 Cohere 语音输入后重试。',
  'kai.voice.title': '朗读语音',
  'kai.voice.hint': '下载并测试本地语音。DSH 后备使用内置本地 worker，从不使用系统语音。',
  'kai.voice.installRuntime': '安装本地语音运行时',
  'kai.voice.runtimeInstalled': '本地语音运行时已安装。',
  'kai.voice.fallback': 'DSH 后备',
  'kai.voice.fallbackBadge': '后备',
  'kai.voice.fallbackDesc': '内置 DSH worker。没有可用模型时使用；首次使用会下载缺失模型。',
  'kai.voice.kokoro': 'Kokoro-82M',
  'kai.voice.kokoroBadge': '默认',
  'kai.voice.kokoroDesc': '本地 ONNX 语音。约 136 MB。支持英语、西班牙语、法语、意大利语、日语、葡萄牙语、中文。',
  'kai.voice.vieneu': 'VieNeu',
  'kai.voice.vieneuBadge': '越南语',
  'kai.voice.vieneuDesc': 'VieNeu-TTS v3 Turbo 越南语本地语音。约 580 MB。',
  'kai.voice.ready': '就绪',
  'kai.voice.missing': '未下载',
  'kai.voice.download': '下载',
  'kai.voice.downloaded': '{name} 已就绪。',
  'kai.voice.removed': '已移除 {name}。',
  'kai.voice.test': '测试',
  'kai.voice.testKokoro': 'Hello from DSH. This is the Kokoro voice.',
  'kai.voice.testVieneu': 'Xin chào. Đây là giọng VieNeu trong DSH.',
  'kai.voice.testFallback': 'Hello from DSH. Xin chào từ DSH.',
  'kai.voice.remove': '移除',
  'kai.voice.removeName': '移除 {name}',
  'kai.voice.confirmTitle': '移除 {name}？',
  'kai.voice.confirmMessage': '这会删除已下载的 {name} 模型。之后可以重新下载。',
  'kai.voice.confirmRemove': '移除模型',
  'kai.audio.title': '音频设备',
  'kai.audio.hint': '选择 Kai 使用的麦克风和扬声器。点击“刷新设备”以允许麦克风访问并显示设备名称。',
  'kai.audio.refresh': '刷新设备',
  'kai.audio.input': '麦克风',
  'kai.audio.output': '扬声器',
  'kai.audio.default': '系统默认',
  'kai.audio.microphone': '麦克风 {index}',
  'kai.audio.speaker': '扬声器 {index}',
  'kai.audio.unavailable': '设备不可用',
  'kai.audio.unsupported': '当前浏览器无法使用音频设备。',
  'kai.setup.stt': '语音输入：{provider}',
  'kai.setup.auto': '自动设置',
  'kai.setup.autoHint': '扫描环境变量和插件 .env 中的 GEMINI_API_KEY、GEMINI_MODEL 和 GEMINI_BASE_URL。',
  'kai.setup.builtinTitle': '内置语音',
  'kai.setup.builtinReady': 'Kokoro 和 VieNeu 已安装到 DSH。首次使用时下载模型。',
  'kai.setup.builtinMissing': 'Kokoro 和 VieNeu 尚未安装。自动设置或下方按钮会在 DSH 内安装，无需外部服务。',
  'kai.setup.builtinInstall': '安装内置语音',
  'kai.setup.builtinRepair': '修复内置语音',
  'kai.setup.builtinDone': '内置语音已安装。',
  'kai.setup.builtinRestart': '请重启 DSH 以加载内置语音，然后重试。',
  'kai.setup.autoDone': '自动设置：已填写 {applied} 项，仍有 {missing} 项为空。',
  'kai.setup.autoResult': '自动设置结果',
  'kai.setup.autoNothing': '没有发现新的值。',
  'kai.setup.autoComplete': '核心字段已全部填写。',
  'kai.setup.autoMissing': '仍为空：{fields}',
  'kai.setup.autoRestart': '请重启 DSH 以加载自动设置，然后重试。',
  'kai.setup.geminiKey': 'Gemini API 密钥',
  'kai.setup.geminiModel': 'Gemini 模型',
  'kai.setup.geminiBase': 'Gemini 地址',
  'kai.setup.sttUrl': 'Cohere Transcribe 地址',
  'kai.setup.sttModel': '转写模型',
  'kai.setup.sttKey': '转写 API 密钥',
  'kai.setup.kokoroUrl': 'Kokoro 地址',
  'kai.setup.kokoroVoice': 'Kokoro 语音',
  'kai.setup.vieneuUrl': 'VieNeu 地址',
  'kai.setup.vieneuVoice': 'VieNeu 语音',
  'kai.setup.notebookUrl': 'Gemini Notebook 地址',
  'kai.setup.notebookId': 'Notebook id',
  'kai.setup.notebookKey': 'Notebook API 密钥或令牌',
  'kai.setup.syncFolders': '同步文件夹',
  'kai.setup.syncFoldersHint': '用逗号分隔，相对于知识库。带 notebook_sync: true 的笔记也会同步。',
  'kai.setup.syncMinutes': '自动同步间隔',
  'kai.setup.syncMinutesHint': '0 表示关闭文件监听。',
  'kai.setup.language': '目标语言',
  'kai.setup.helper': '辅助语言',
  'kai.setup.keySet': '已配置。留空可保留。',
  'kai.setup.keyUnset': '未设置',
  'kai.setup.save': '保存 Kai 设置',
  'kai.setup.saved': 'Kai 设置已保存。',
  'palette.title': '命令面板',
  'palette.description': '跳转到笔记，或执行操作。',
  'palette.placeholder': '输入命令或笔记名称',
  'palette.results': '命令',
  'palette.empty': '没有匹配项。',
  'palette.actions': '操作',
  'palette.notes': '笔记',
  'palette.writeView': '编辑视图',
  'palette.splitView': '分栏视图',
  'palette.previewView': '预览视图',
  'links.title': '反向链接',
  'links.description': '链接到 {path} 的笔记。',
  'links.empty': '还没有笔记链接到这里。',
  'trash.title': '回收站',
  'trash.description': '这里的项目仍保存在知识库内，可以恢复。',
  'trash.loading': '正在读取回收站...',
  'trash.empty': '回收站为空。',
  'trash.restore': '恢复',
  'trash.delete': '永久删除',
  'trash.unknownDate': '未知时间',
  'right.description': '在工作时浏览并预览知识库笔记。',
  'right.noVault': '请先在主知识库面板中选择文件夹。',
  'right.pick': '选择一篇笔记进行预览。',
  'right.openMain': '在主面板打开',
  'right.openRight': '在右侧栏打开',
  'tags.title': '标签',
  'tags.description': '来自 frontmatter 和正文 #标签。',
  'tags.loading': '正在读取标签...',
  'tags.empty': '还没有标签。',
  'daily.title': '日记',
  'daily.description': '打开或创建某一天的笔记。',
  'daily.date': '日期',
  'daily.open': '打开笔记',
  'daily.other': '其他日期',
  'daily.archive': '日记归档',
  'broken.title': '失效链接',
  'broken.description': '指向不存在笔记的 wikilink 和笔记链接。',
  'broken.loading': '正在检查链接...',
  'broken.empty': '没有失效链接。',
  'orphans.title': '孤立笔记',
  'orphans.description': '没有任何入链的笔记。',
  'orphans.loading': '正在检查笔记...',
  'orphans.empty': '没有孤立笔记。',
  'toast.orphansFailed': '无法检查孤立笔记：{error}',
  'toast.brokenFailed': '无法检查链接：{error}',
  'toast.tagsFailed': '无法读取标签：{error}',
  'trash.confirmTitle': '永久删除？',
  'trash.confirmMessage': '“{name}”将从磁盘移除。此操作无法撤销。',
  'toast.restored': '已恢复 {path}。',
  'toast.purged': '已永久删除。',
  'toast.trashFailed': '无法读取回收站：{error}',
  'error.retry': '重试',
  'error.vault': '无法读取知识库。',
}

interface SlotProps {
  t: (key: string) => string
}

interface RightTabGuideEntry {
  id: string
  title: () => string
  description?: () => string
  icon?: (props: { size?: number }) => ReactNode
}

interface RightTabDefinition {
  id: string
  kind: string
  priority?: 'extension' | 'builtin' | 'fallback'
  multiple?: boolean
  keepMounted?: boolean
  title: (address: string) => string
  guide?: RightTabGuideEntry[]
}

interface RightTabScope {
  sidebarRightTabs: {
    register(definition: RightTabDefinition): () => void
  }
}

interface SidebarRightScope {
  sidebarRight: {
    openTab(kind: string, options?: Record<string, unknown>): void
  }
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
  layout: {
    selectPanel(id: string): void
  }
  inject<T>(services: string[], callback: (scope: T) => void): void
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


function RightKnowledge({ t, onOpenMain }: { t: Translate; onOpenMain: (path: string) => void }): ReactNode {
  const [state, setState] = useState<KbState | null>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('')
  const [note, setNote] = useState<NoteData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback((): (() => void) => {
    let live = true
    setLoading(true)
    setError('')
    getState()
      .then(next => { if (live) setState(next) })
      .catch(failure => { if (live) setError(errorText(failure)) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [])

  useEffect(() => load(), [load])
  useEffect(() => {
    const onFocus = (): void => { load() }
    window.addEventListener('focus', onFocus)
    window.addEventListener('dsh-kb:vault-changed', onFocus)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('dsh-kb:vault-changed', onFocus)
    }
  }, [load])

  const files = useMemo(() => flattenFiles(state?.tree ?? []), [state?.tree])
  useEffect(() => {
    if (active === '') { setNote(null); return }
    let live = true
    setNote(null)
    getNote(active)
      .then(found => { if (live) setNote(found) })
      .catch(failure => { if (live) setError(errorText(failure)) })
    return () => { live = false }
  }, [active])

  const needle = query.trim().toLocaleLowerCase()
  const matches = files.filter(file => needle === '' || file.path.toLocaleLowerCase().includes(needle)).slice(0, 80)
  const rightResolveAsset = useMemo(() => (source: string): string => {
    if (/^(https?:|data:)/i.test(source) || note === null) return source
    const path = resolveRelative(note.path, source)
    return path === '' ? source : `/dsh-kb/asset?path=${encodeURIComponent(path)}`
  }, [note?.path])

  const openRight = (path: string): void => { setActive(path) }
  const openWiki = (target: string): void => {
    if (note === null) return
    const clean = target.split('|')[0]?.split('#')[0]?.trim() ?? ''
    const wanted = withExtension(clean.replace(/^\/+/, ''))
    const found = files.find(file => file.path === wanted)
      ?? files.find(file => file.path.endsWith(`/${wanted}`))
      ?? files.find(file => noteTitle(file.path) === noteTitle(wanted))
    if (found !== undefined) openRight(found.path)
  }
  const openNote = (href: string): void => {
    if (note === null) return
    const path = resolveRelative(note.path, href)
    if (files.some(file => file.path === path)) openRight(path)
  }

  return (
    <div className="kb-right">
      <div className="kb-right-head">
        <div className="kb-search">
          <span className="kb-search-icon"><Icon name="search" size={14} /></span>
          <input
            className="kb-search-input"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder={t('sidebar.searchPlaceholder')}
            aria-label={t('sidebar.search')}
          />
        </div>
        <button type="button" className="kb-icon-button" aria-label={t('sidebar.refresh')} title={t('sidebar.refresh')} onClick={() => { load() }}>
          <Icon name="refresh" />
        </button>
      </div>
      {loading ? <div className="kb-right-empty">{t('loading.vault')}</div> : error !== '' ? (
        <div className="kb-right-empty" role="alert">{t('toast.openFailed', { error })}</div>
      ) : state === null || !state.configured ? (
        <div className="kb-right-empty">{t('right.noVault')}</div>
      ) : (
        <>
          <div className="kb-right-list" role="listbox" aria-label={t('panel')}>
            {matches.length === 0 ? <div className="kb-right-empty">{t('search.noResults')}</div> : matches.map(file => (
              <button
                key={file.path}
                type="button"
                role="option"
                aria-selected={file.path === active}
                className={file.path === active ? 'kb-right-note kb-right-note-active' : 'kb-right-note'}
                onClick={() => openRight(file.path)}
              >
                <Icon name="file-text" size={14} />
                <span>{noteTitle(file.path)}</span>
                <small>{file.path}</small>
              </button>
            ))}
          </div>
          <div className="kb-right-doc">
            {note === null ? (
              <div className="kb-right-empty">{t('right.pick')}</div>
            ) : (
              <>
                <div className="kb-right-doc-head">
                  <span>{noteTitle(note.path)}</span>
                  <button type="button" className="kb-button kb-button-sm" onClick={() => onOpenMain(note.path)}>
                    {t('right.openMain')}
                  </button>
                </div>
                <MilkdownPreview
                  key={note.path}
                  markdown={note.content}
                  notePath={note.path}
                  resolveAsset={rightResolveAsset}
                  onOpenWikilink={openWiki}
                  onOpenNoteLink={openNote}
                />
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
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

class EditorBoundary extends Component<{ t: Translate; children: ReactNode }, { error: string }> {
  state = { error: '' }

  static getDerivedStateFromError(error: unknown): { error: string } {
    return { error: error instanceof Error ? error.message : String(error) }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('knowledge base editor failed', error, info.componentStack)
  }

  render(): ReactNode {
    if (this.state.error === '') return this.props.children
    return (
      <div className="kb-editor kb-editor-crash" role="alert">
        <div className="kb-welcome-inner">
          <span className="kb-welcome-mark"><Icon name="alert-triangle" size={20} /></span>
          <h2 className="kb-welcome-title">{this.props.t('editor.crashTitle')}</h2>
          <p className="kb-welcome-copy">{this.props.t('editor.crashBody')}</p>
          <p className="kb-welcome-hint">{this.state.error}</p>
          <button type="button" className="kb-button kb-button-primary" onClick={() => this.setState({ error: '' })}>
            {this.props.t('editor.crashRetry')}
          </button>
        </div>
      </div>
    )
  }
}

function SidebarIcon({ size = 16 }: { size?: number }): ReactNode {
  return <Icon name="notebook" size={size} />
}

function KnowledgeGlyph({ size = 26 }: { size?: number }): ReactNode {
  return <Icon name="notebook" size={size} />
}

function KnowledgeBase({ t, pickDirectory, openRightPanel }: {
  t: Translate
  pickDirectory: () => Promise<string | null | undefined>
  openRightPanel: () => void
}): ReactNode {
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
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [linksOpen, setLinksOpen] = useState(false)
  const [trashOpen, setTrashOpen] = useState(false)
  const [trashEntries, setTrashEntries] = useState<TrashEntry[]>([])
  const [trashLoading, setTrashLoading] = useState(false)
  const [trashError, setTrashError] = useState('')
  const [trashConfirm, setTrashConfirm] = useState<TrashEntry | null>(null)
  const [tagsOpen, setTagsOpen] = useState(false)
  const [tags, setTags] = useState<TagInfo[]>([])
  const [tagsLoading, setTagsLoading] = useState(false)
  const [tagsError, setTagsError] = useState('')
  const [dailyOpen, setDailyOpen] = useState(false)
  const [brokenOpen, setBrokenOpen] = useState(false)
  const [brokenLinks, setBrokenLinks] = useState<BrokenLink[]>([])
  const [brokenLoading, setBrokenLoading] = useState(false)
  const [brokenError, setBrokenError] = useState('')
  const [orphansOpen, setOrphansOpen] = useState(false)
  const [orphans, setOrphans] = useState<OrphanNote[]>([])
  const [orphansLoading, setOrphansLoading] = useState(false)
  const [orphansError, setOrphansError] = useState('')
  const [backlinks, setBacklinks] = useState<Backlink[]>([])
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
  const [kaiOpen, setKaiOpen] = useState(false)
  const [kaiInitialTab, setKaiInitialTab] = useState<KaiTab>('practice')
  const [chatOpen, setChatOpen] = useState(false)
  const [chatWidth, setChatWidth] = useState(() => {
    try {
      return storedChatbarWidth(window.localStorage.getItem(CHAT_WIDTH_KEY))
    } catch {
      return CHATBAR_DEFAULT_WIDTH
    }
  })
  const [chatResizing, setChatResizing] = useState(false)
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
  const appRef = useRef<HTMLDivElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const chatbarRef = useRef<HTMLElement>(null)
  const chatDrag = useRef<{ startX: number; startWidth: number; shellWidth: number } | null>(null)
  const opening = useRef(new Set<string>())
  const closedWhileLoading = useRef(new Set<string>())
  const saving = useRef(new Set<string>())
  const lastVault = useRef<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(CHAT_WIDTH_KEY, String(chatWidth))
      } catch {
        // The width still applies for this session.
      }
    }, 150)
    return () => { window.clearTimeout(timer) }
  }, [chatWidth])

  const collapsedRef = useRef(collapsed)
  collapsedRef.current = collapsed
  const queryRef = useRef(query)
  queryRef.current = query
  const chatOpenRef = useRef(chatOpen)
  chatOpenRef.current = chatOpen
  const hydratedVault = useRef('')
  const [readyVault, setReadyVault] = useState('')
  const readyVaultRef = useRef('')
  readyVaultRef.current = readyVault
  const pendingOpenRef = useRef('')
  const stateSaveWarned = useRef(false)

  const persistKnowledgeState = useCallback((): boolean => {
    const current = stateRef.current
    if (current === null || !current.configured || current.vault === '' || hydratedVault.current !== current.vault) return true
    const snapshot = buildOpening({
      tabs: tabsRef.current,
      active: activeRef.current,
      collapsed: collapsedRef.current,
      query: queryRef.current,
      chatOpen: chatOpenRef.current,
    })
    try {
      window.localStorage.setItem(`dsh-kb:open:${current.vault}`, JSON.stringify(snapshot))
      stateSaveWarned.current = false
      return true
    } catch {
      // Leave the last complete snapshot alone. Dropping drafts here would
      // silently discard unsaved work, so the save effect reports the failure.
      return false
    }
  }, [])

  const active = tabs.find(tab => tab.path === activePath) ?? null
  const files = useMemo(() => flattenFiles(state?.tree ?? []), [state?.tree])
  const dirIcons = useMemo(() => {
    const icons: Record<string, string> = {}
    const vault = state?.vault ?? ''
    if (vault === '') return icons
    const prefix = vault.endsWith('/') ? vault : `${vault}/`
    for (const [path, icon] of Object.entries(state?.settings.dirIcons ?? {})) {
      if (path.startsWith(prefix)) icons[path.slice(prefix.length)] = icon
    }
    return icons
  }, [state])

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

  const setDirIcon = useCallback((path: string, icon: IconName | null) => {
    if (state === null) return
    const key = joinPath(state.vault, path)
    const dirIcons = { ...state.settings.dirIcons }
    if (icon === null) delete dirIcons[key]
    else dirIcons[key] = icon
    setState({ ...state, settings: { ...state.settings, dirIcons } })
    updateSettings({ dirIcons }).catch((error: unknown) => {
      notify(t('toast.settingsFailed', { error: errorText(error) }), true)
      void refresh(true)
    })
  }, [notify, refresh, state, t])

  useEffect(() => {
    if (state === null) return
    if (lastVault.current === null) {
      lastVault.current = state.vault
      return
    }
    if (lastVault.current !== state.vault) {
      lastVault.current = state.vault
      pendingOpenRef.current = ''
      setTabs([])
      setActivePath('')
      setCollapsed(new Set())
    }
  }, [state])

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      persistKnowledgeState()
      if (!tabsRef.current.some(tab => tab.content !== tab.savedContent || tab.conflict !== null)) return
      event.preventDefault()
      event.returnValue = ''
    }
    const onPageHide = (): void => { persistKnowledgeState() }
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') persistKnowledgeState()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('pagehide', onPageHide)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [persistKnowledgeState])

  useEffect(() => () => { persistKnowledgeState() }, [persistKnowledgeState])

  useEffect(() => {
    const onFocus = (): void => { void refresh(true) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  useEffect(() => {
    setKaiToolsOpen(kaiOpen)
    return () => { setKaiToolsOpen(false) }
  }, [kaiOpen])

  useEffect(() => {
    if (state === null || !state.configured || state.vault === '') return
    let cancelled = false
    const vault = state.vault
    const key = `dsh-kb:open:${vault}`
    const saved = parseOpening(window.localStorage.getItem(key))
    setCollapsed(new Set(saved.collapsed))
    setQuery(saved.query)
    setChatOpen(saved.chatOpen === true)
    const paths = saved.paths
    const drafts = saved.drafts
    if (paths.length === 0) {
      hydratedVault.current = vault
      setReadyVault(vault)
      return
    }
    void (async () => {
      const notes: NoteData[] = []
      for (const path of paths) {
        try {
          notes.push(await getNote(path))
        } catch {
          // A note removed since the last session is simply not restored.
        }
      }
      if (cancelled) return
      if (notes.length > 0) {
        setTabs(previous => {
          const existing = new Set(previous.map(tab => tab.path))
          return [
            ...previous,
            ...notes.filter(note => !existing.has(note.path)).map(note => {
              const base = toTab(note)
              const draft = drafts[note.path]
              if (draft === undefined || draft.content === note.content) return base
              return {
                ...base,
                content: draft.content,
                savedContent: draft.savedContent,
                conflict: draft.savedContent === note.content ? null : { current: note.content, mtime: note.mtime },
              }
            }),
          ]
        })
        if (activeRef.current === '') {
          const wanted = saved.active !== '' && notes.some(note => note.path === saved.active)
            ? saved.active
            : notes[notes.length - 1].path
          setActivePath(wanted)
          setCollapsed(previous => {
            const next = new Set(previous)
            const parts = wanted.split('/')
            for (let index = 1; index < parts.length; index += 1) next.delete(parts.slice(0, index).join('/'))
            return next
          })
        }
      }
      hydratedVault.current = vault
      setReadyVault(vault)
    })()
    return () => { cancelled = true }
  }, [state?.configured, state?.vault])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (persistKnowledgeState() || stateSaveWarned.current) return
      stateSaveWarned.current = true
      notify(t('toast.stateSaveFailed'), true)
    }, 250)
    return () => { window.clearTimeout(timer) }
  }, [activePath, chatOpen, collapsed, notify, persistKnowledgeState, query, state?.configured, state?.vault, t, tabs])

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


  useEffect(() => {
    if (active === null) {
      setBacklinks([])
      return
    }
    const controller = new AbortController()
    getBacklinks(active.path, controller.signal)
      .then(found => setBacklinks(found))
      .catch(() => setBacklinks([]))
    return () => controller.abort()
  }, [active?.path])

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

  /** Reload clean tabs after Mr. Kai edits the vault, leaving unsaved tabs alone. */
  const reloadOpenTabs = useCallback(async () => {
    const clean = tabsRef.current.filter(tab => (
      !tab.loading
      && !tab.saving
      && tab.conflict === null
      && tab.error === ''
      && tab.content === tab.savedContent
    ))
    if (clean.length === 0) return
    const loaded = new Map<string, NoteData>()
    for (const tab of clean) {
      try {
        loaded.set(tab.path, await getNote(tab.path))
      } catch {
        // A note removed by an external writer stays in its current tab.
      }
    }
    if (loaded.size === 0) return
    setTabs(previous => previous.map(tab => {
      const note = loaded.get(tab.path)
      if (note === undefined) return tab
      if (tab.loading || tab.saving || tab.conflict !== null || tab.error !== '' || tab.content !== tab.savedContent) return tab
      return toTab(note)
    }))
  }, [])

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

  useEffect(() => {
    const onOpen = (event: Event): void => {
      const path = (event as CustomEvent<{ path?: string }>).detail?.path
      try {
        window.localStorage.removeItem('dsh-kb:pending-open')
      } catch {
        // Storage can be unavailable.
      }
      if (typeof path !== 'string' || path === '') return
      if (stateRef.current !== null && readyVaultRef.current === stateRef.current.vault) {
        void openPath(path)
      } else {
        pendingOpenRef.current = path
      }
    }
    window.addEventListener('dsh-kb:open', onOpen)
    return () => window.removeEventListener('dsh-kb:open', onOpen)
  }, [openPath])

  useEffect(() => {
    if (state === null || readyVault !== state.vault) return
    let path = pendingOpenRef.current
    pendingOpenRef.current = ''
    if (path === '') {
      try {
        path = window.localStorage.getItem('dsh-kb:pending-open') ?? ''
        if (path !== '') window.localStorage.removeItem('dsh-kb:pending-open')
      } catch {
        path = ''
      }
    }
    if (path !== '') void openPath(path)
  }, [openPath, readyVault, state?.vault])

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
        if (stateRef.current !== null) setPaletteOpen(true)
        return
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === 'f') {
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
    const timer = setTimeout(() => { void saveTab(active.path) }, 400)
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

  const moveEntry = useCallback(async (from: string, toDir: string, isDir: boolean) => {
    if (isDir && isSameOrChild(toDir, from)) {
      notify(t('toast.moveIntoSelf'), true)
      return
    }
    const name = from.split('/').pop() ?? ''
    const target = joinPath(toDir, name)
    if (name === '' || target === from) return
    try {
      const result = await renameEntry(from, target, !isDir)
      retargetTabs(from, result.path, isDir)
      void refresh(true)
      notify(result.updated > 0 ? t('toast.renamedLinks', { count: result.updated }) : t('toast.renamed'))
      if (result.warning !== '') notify(t('toast.renameWarning', { warning: result.warning }), true)
    } catch (error) {
      notify(t('toast.renameFailed', { error: errorText(error) }), true)
    }
  }, [notify, refresh, retargetTabs, t])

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

  const switchVault = useCallback(async (path: string) => {
    if (path === '' || path === stateRef.current?.vault) return
    setVaultBusy(true)
    setSettingsError('')
    try {
      for (const tab of tabsRef.current) {
        if (tab.conflict !== null) throw new Error(t('toast.conflict'))
        if (tab.content === tab.savedContent) continue
        const saved = await saveTab(tab.path)
        if (!saved) throw new Error(t('toast.closeSaveFailed'))
      }
      await setVault(path)
      const next = await getState()
      setState(next)
      lastVault.current = next.vault
      setTabs([])
      setActivePath('')
      setCollapsed(new Set())
      window.dispatchEvent(new CustomEvent('dsh-kb:vault-changed'))
      notify(t('toast.vaultChanged'))
    } catch (error) {
      const message = t('toast.vaultFailed', { error: errorText(error) })
      setSettingsError(message)
      notify(message, true)
    } finally {
      setVaultBusy(false)
    }
  }, [notify, saveTab, t])

  const chooseFolder = useCallback(async () => {
    setSettingsError('')
    try {
      const chosen = await pickDirectory()
      if (chosen === null || chosen === undefined || chosen === '') return
      await switchVault(chosen)
    } catch (error) {
      const message = t('toast.vaultFailed', { error: errorText(error) })
      setSettingsError(message)
      notify(message, true)
    }
  }, [notify, pickDirectory, switchVault, t])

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
        const result = await renameEntry(prompt.from, target, prompt.isDir !== true)
        retargetTabs(prompt.from, result.path, prompt.isDir === true)
        setPrompt(null)
        void refresh(true)
        notify(result.updated > 0 ? t('toast.renamedLinks', { count: result.updated }) : t('toast.renamed'))
        if (result.warning !== '') notify(t('toast.renameWarning', { warning: result.warning }), true)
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



  const loadTrash = useCallback(async () => {
    setTrashLoading(true)
    setTrashError('')
    try {
      setTrashEntries(await getTrash())
    } catch (error) {
      setTrashError(t('toast.trashFailed', { error: errorText(error) }))
    } finally {
      setTrashLoading(false)
    }
  }, [t])

  const openTrash = useCallback(() => {
    setTrashOpen(true)
    void loadTrash()
  }, [loadTrash])

  const restoreEntry = useCallback(async (entry: TrashEntry) => {
    try {
      const result = await restoreTrash(entry.trash)
      await loadTrash()
      void refresh(true)
      notify(t('toast.restored', { path: result.path }))
    } catch (error) {
      notify(t('toast.deleteFailed', { error: errorText(error) }), true)
    }
  }, [loadTrash, notify, refresh, t])

  const purgeEntry = useCallback(async (entry: TrashEntry) => {
    try {
      await purgeTrash(entry.trash)
      setTrashConfirm(null)
      await loadTrash()
      notify(t('toast.purged'))
    } catch (error) {
      notify(t('toast.deleteFailed', { error: errorText(error) }), true)
    }
  }, [loadTrash, notify, t])


  const openTags = useCallback(() => {
    setTagsOpen(true)
    setTagsLoading(true)
    setTagsError('')
    getTags()
      .then(found => setTags(found))
      .catch(error => setTagsError(t('toast.tagsFailed', { error: errorText(error) })))
      .finally(() => setTagsLoading(false))
  }, [t])


  const openDaily = useCallback(async (date: string) => {
    if (stateRef.current === null || date === '') return
    setDailyOpen(false)
    await openOrCreate(dailyPathFor(stateRef.current.settings, date), dailyContentFor(stateRef.current.settings, date))
  }, [openOrCreate])


  const openBrokenLinks = useCallback(() => {
    setBrokenOpen(true)
    setBrokenLoading(true)
    setBrokenError('')
    getBrokenLinks()
      .then(found => setBrokenLinks(found))
      .catch(error => setBrokenError(t('toast.brokenFailed', { error: errorText(error) })))
      .finally(() => setBrokenLoading(false))
  }, [t])


  const openOrphans = useCallback(() => {
    setOrphansOpen(true)
    setOrphansLoading(true)
    setOrphansError('')
    getOrphans()
      .then(found => setOrphans(found))
      .catch(error => setOrphansError(t('toast.orphansFailed', { error: errorText(error) })))
      .finally(() => setOrphansLoading(false))
  }, [t])

  const openKaiChat = useCallback(() => {
    setChatOpen(true)
  }, [])

  const toggleKaiChat = useCallback(() => {
    setChatOpen(open => !open)
  }, [])

  const resizeChat = useCallback((width: number): void => {
    const shellWidth = shellRef.current?.clientWidth ?? window.innerWidth
    setChatWidth(clampChatbarWidth(width, shellWidth))
  }, [])

  const startChatResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || chatbarRef.current === null) return
    event.preventDefault()
    chatDrag.current = {
      startX: event.clientX,
      startWidth: chatbarRef.current.getBoundingClientRect().width,
      shellWidth: shellRef.current?.clientWidth ?? window.innerWidth,
    }
    setChatResizing(true)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveChatResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = chatDrag.current
    if (drag === null) return
    setChatWidth(clampChatbarWidth(drag.startWidth + drag.startX - event.clientX, drag.shellWidth))
  }

  const endChatResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (chatDrag.current === null) return
    chatDrag.current = null
    setChatResizing(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const onChatResizeKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 64 : 16
    let width = chatWidth
    if (event.key === 'ArrowLeft') width += step
    else if (event.key === 'ArrowRight') width -= step
    else if (event.key === 'Home') width = CHATBAR_MIN_WIDTH
    else if (event.key === 'End') width = CHATBAR_MAX_WIDTH
    else return
    event.preventDefault()
    resizeChat(width)
  }

  const paletteItems = useMemo<CommandItem[]>(() => {
    const actions: CommandItem[] = [
      {
        id: 'action-new-note',
        title: t('topbar.newNote'),
        group: t('palette.actions'),
        icon: 'plus',
        run: () => { setPaletteOpen(false); newNote() },
      },
      {
        id: 'action-new-folder',
        title: t('topbar.newFolder'),
        group: t('palette.actions'),
        icon: 'folder',
        run: () => { setPaletteOpen(false); newFolder() },
      },
      ...FEATURES.map(feature => ({
        id: `action-${feature.id}`,
        title: t(feature.labelKey),
        group: t('palette.actions'),
        icon: feature.icon,
        run: () => { setPaletteOpen(false); runFeature(feature) },
      })),
      {
        id: 'action-kai',
        title: t('kai.open'),
        group: t('palette.actions'),
        icon: 'microphone',
        run: () => { setPaletteOpen(false); openKaiChat() },
      },
      {
        id: 'action-kai-panel',
        title: t('kai.openPanel'),
        group: t('palette.actions'),
        icon: 'microphone',
        run: () => {
          setPaletteOpen(false)
          window.dispatchEvent(new CustomEvent('dsh-kb:kai-stop'))
          setKaiInitialTab('practice')
          setKaiOpen(true)
        },
      },
      {
        id: 'action-write',
        title: t('palette.writeView'),
        group: t('palette.actions'),
        icon: 'edit',
        run: () => { setPaletteOpen(false); setMode('write') },
      },
      {
        id: 'action-split',
        title: t('palette.splitView'),
        group: t('palette.actions'),
        icon: 'columns-3',
        run: () => { setPaletteOpen(false); setMode('split') },
      },
      {
        id: 'action-preview',
        title: t('palette.previewView'),
        group: t('palette.actions'),
        icon: 'eye',
        run: () => { setPaletteOpen(false); setMode('preview') },
      },
      {
        id: 'action-daily',
        title: t('daily.archive'),
        group: t('palette.actions'),
        icon: 'calendar',
        run: () => { setPaletteOpen(false); setDailyOpen(true) },
      },
      {
        id: 'action-broken',
        title: t('broken.title'),
        group: t('palette.actions'),
        icon: 'alert-triangle',
        run: () => { setPaletteOpen(false); openBrokenLinks() },
      },
      {
        id: 'action-orphans',
        title: t('orphans.title'),
        group: t('palette.actions'),
        icon: 'file-text',
        run: () => { setPaletteOpen(false); openOrphans() },
      },
      {
        id: 'action-tags',
        title: t('tags.title'),
        group: t('palette.actions'),
        icon: 'bookmark',
        run: () => { setPaletteOpen(false); openTags() },
      },
      {
        id: 'action-trash',
        title: t('trash.title'),
        group: t('palette.actions'),
        icon: 'trash',
        run: () => { setPaletteOpen(false); openTrash() },
      },
      {
        id: 'action-settings',
        title: t('topbar.settings'),
        group: t('palette.actions'),
        icon: 'settings',
        run: () => { setPaletteOpen(false); setSettingsError(''); setSettingsOpen(true) },
      },
      {
        id: 'action-refresh',
        title: t('sidebar.refresh'),
        group: t('palette.actions'),
        icon: 'refresh',
        run: () => { setPaletteOpen(false); void refresh(true) },
      },
    ]
    const notes: CommandItem[] = files.map(file => ({
      id: `note-${file.path}`,
      title: noteTitle(file.path),
      hint: file.path,
      group: t('palette.notes'),
      icon: 'file-text',
      run: () => { setPaletteOpen(false); void openPath(file.path) },
    }))
    return [...actions, ...notes]
  }, [files, newFolder, newNote, openBrokenLinks, openKaiChat, openOrphans, openPath, openTags, openTrash, refresh, runFeature, t])

  const configured = state?.configured === true
  const showSidebar = configured && state !== null
  const searchActive = query.trim() !== ''

  useEffect(() => {
    if (!configured) return undefined
    try {
      if (window.localStorage.getItem(CHAT_SEEN_KEY) === '1') return undefined
    } catch {
      // Storage can be unavailable; open the chat once for this mount.
    }
    const root = appRef.current
    if (root === null) return undefined
    const open = (): void => {
      try {
        window.localStorage.setItem(CHAT_SEEN_KEY, '1')
      } catch {
        // The chat still opens for this session.
      }
      setChatOpen(true)
    }
    if (typeof IntersectionObserver === 'undefined') {
      open()
      return undefined
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      open()
    })
    observer.observe(root)
    return () => { observer.disconnect() }
  }, [configured])

  return (
    <div ref={appRef} className={`kb-app${sidebarOpen ? ' kb-sidebar-open' : ''}${chatResizing ? ' kb-chat-resizing' : ''}`}>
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
          <button type="button" className="kb-icon-button" onClick={openRightPanel} title={t('right.openRight')} aria-label={t('right.openRight')} disabled={!configured}>
            <Icon name="bookmark" />
          </button>
          <button type="button" className="kb-icon-button" onClick={toggleKaiChat} title={t('kai.open')} aria-label={t('kai.open')} aria-expanded={chatOpen} aria-controls="kb-chatbar" disabled={!configured}>
            <Icon name="microphone" />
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
        <div ref={shellRef} className="kb-shell">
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
                    onKeyDown={event => {
                      if (event.key !== 'ArrowDown') return
                      const first = event.currentTarget.closest('.kb-sidebar')?.querySelector<HTMLElement>('.kb-result')
                      if (first !== null && first !== undefined) {
                        event.preventDefault()
                        first.focus()
                      }
                    }}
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
                  <button type="button" className="kb-quick-row" onClick={toggleKaiChat} title={t('kai.openHint')} aria-expanded={chatOpen} aria-controls="kb-chatbar">
                    <Icon name="microphone" size={15} />
                    <span>{t('kai.open')}</span>
                  </button>
                  <button type="button" className="kb-quick-row" onClick={openTags}>
                    <Icon name="bookmark" size={15} />
                    <span>{t('tags.title')}</span>
                  </button>
                  <button type="button" className="kb-quick-row" onClick={() => setDailyOpen(true)}>
                    <Icon name="calendar" size={15} />
                    <span>{t('daily.other')}</span>
                  </button>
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
                    <div
                      className="kb-results"
                      onKeyDown={event => {
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          searchInput.current?.focus()
                          return
                        }
                        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
                        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.kb-result'))
                        if (buttons.length === 0) return
                        event.preventDefault()
                        const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
                        const next = event.key === 'ArrowDown'
                          ? Math.min(buttons.length - 1, current + 1)
                          : Math.max(0, current - 1)
                        buttons[next].focus()
                      }}
                    >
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
                    dirIcons={dirIcons}
                    onToggle={path => setCollapsed(previous => {
                      const next = new Set(previous)
                      if (next.has(path)) next.delete(path)
                      else next.add(path)
                      return next
                    })}
                    onOpen={path => { void openPath(path) }}
                    onRename={(path, isDir) => { setPrompt({ kind: 'rename', from: path, isDir }); setPromptError('') }}
                    onDelete={(path, isDir) => setDeleteTarget({ path, isDir })}
                    onMove={(from, toDir, isDir) => { void moveEntry(from, toDir, isDir) }}
                    onSetIcon={setDirIcon}
                  />
                )}
              </div>
              <div className="kb-sidebar-foot">
                <span className="kb-vault-path" title={state?.vault}>{state?.name}</span>
                <button type="button" className="kb-icon-button" aria-label={t('trash.title')} title={t('trash.title')} onClick={openTrash}>
                  <Icon name="trash" />
                </button>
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
                active.loading ? <div className="kb-loading">{t('loading.note')}</div> : <EditorBoundary t={t}><EditorPane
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
                  backlinkCount={backlinks.length}
                  onOpenBacklinks={() => setLinksOpen(true)}
                  onUploadError={message => notify(message, true)}
                  notes={files.map(file => file.path)}
                /></EditorBoundary>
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

          {chatOpen && configured ? (
            <>
              <div
                className="kb-chat-resizer"
                role="separator"
                aria-orientation="vertical"
                aria-label={t('chat.resize')}
                aria-controls="kb-chatbar"
                aria-valuemin={CHATBAR_MIN_WIDTH}
                aria-valuemax={CHATBAR_MAX_WIDTH}
                aria-valuenow={chatWidth}
                title={t('chat.resizeHint')}
                tabIndex={0}
                data-resizing={chatResizing ? 'true' : undefined}
                onPointerDown={startChatResize}
                onPointerMove={moveChatResize}
                onPointerUp={endChatResize}
                onPointerCancel={endChatResize}
                onLostPointerCapture={endChatResize}
                onKeyDown={onChatResizeKeyDown}
              />
              <aside
                ref={chatbarRef}
                id="kb-chatbar"
                className="kb-chatbar"
                aria-label={t('kai.right.title')}
                style={{ '--kb-chatbar-width': `${chatWidth}px` } as CSSProperties}
              >
                <KaiChatPanel
                  key={state?.vault ?? ''}
                  storageKey={state?.vault ?? ''}
                  activePath={activePath}
                  activeSelection=""
                  onOpenNote={path => { setChatOpen(false); void openPath(path) }}
                  onRefresh={async () => { await refresh(true); await reloadOpenTabs() }}
                  onOpenFull={tab => { setKaiInitialTab(tab); setKaiOpen(true) }}
                  onCloseChat={() => { setChatOpen(false) }}
                />
              </aside>
            </>
          ) : null}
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

      {kaiOpen && state !== null ? (
        <KaiDialog
          kb={state}
          activePath={activePath}
          activeSelection=""
          onOpenNote={path => { setKaiOpen(false); void openPath(path) }}
          onRefresh={async () => { await refresh(true); await reloadOpenTabs() }}
          onClose={() => { setKaiOpen(false) }}
          initialTab={kaiInitialTab}
        />
      ) : null}

      {settingsOpen && state !== null ? (
        <SettingsDialog
          state={state}
          busy={settingsBusy || vaultBusy}
          error={settingsError}
          onChooseFolder={() => { void chooseFolder() }}
          onOpenVault={path => { void switchVault(path) }}
          onSave={(dailyDir, dailyTemplate) => { void saveSettings(dailyDir, dailyTemplate) }}
          onClose={() => { setSettingsOpen(false); setSettingsError('') }}
        />
      ) : null}

      {paletteOpen ? <CommandPalette items={paletteItems} onClose={() => setPaletteOpen(false)} /> : null}

      {dailyOpen ? (
        <DailyDialog initial={localDate()} onOpen={date => { void openDaily(date) }} onClose={() => setDailyOpen(false)} />
      ) : null}

      {brokenOpen ? (
        <BrokenLinksDialog
          links={brokenLinks}
          loading={brokenLoading}
          error={brokenError}
          onOpenNote={path => { void openPath(path) }}
          onClose={() => setBrokenOpen(false)}
        />
      ) : null}

      {orphansOpen ? (
        <OrphansDialog
          notes={orphans}
          loading={orphansLoading}
          error={orphansError}
          onOpenNote={path => { void openPath(path) }}
          onClose={() => setOrphansOpen(false)}
        />
      ) : null}

      {tagsOpen ? (
        <TagsDialog
          tags={tags}
          loading={tagsLoading}
          error={tagsError}
          onOpenNote={path => { void openPath(path) }}
          onClose={() => setTagsOpen(false)}
        />
      ) : null}

      {trashOpen ? (
        <TrashDialog
          entries={trashEntries}
          loading={trashLoading}
          error={trashError}
          onRestore={entry => { void restoreEntry(entry) }}
          onDelete={entry => setTrashConfirm(entry)}
          onClose={() => setTrashOpen(false)}
        />
      ) : null}

      {trashConfirm === null ? null : (
        <ConfirmDialog
          title={t('trash.confirmTitle')}
          message={t('trash.confirmMessage', { name: trashConfirm.original === '' ? trashConfirm.trash : trashConfirm.original })}
          confirmLabel={t('trash.delete')}
          onClose={() => setTrashConfirm(null)}
          onConfirm={() => { void purgeEntry(trashConfirm) }}
        />
      )}

      {linksOpen && active !== null ? (
        <BacklinksDialog
          path={active.path}
          backlinks={backlinks}
          onOpen={path => { setLinksOpen(false); void openPath(path) }}
          onClose={() => setLinksOpen(false)}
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

export const inject = ['slots', 'locale', 'uiWorkspace', 'layout']

export function apply(ctx: PluginScope): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'knowledge base: locales')
  ctx.effect(() => {
    let sent = 0
    const report = (message: string, stack: string, source: string): void => {
      if (sent >= 10) return
      sent += 1
      void fetch('/dsh-kb/client-error', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dsh-kb': '1' },
        body: JSON.stringify({ message, stack, source }),
      }).catch(() => {})
    }
    const onError = (event: ErrorEvent): void => {
      report(event.message, event.error instanceof Error ? (event.error.stack ?? '') : '', event.filename)
    }
    const onRejection = (event: PromiseRejectionEvent): void => {
      const reason = event.reason
      report(reason instanceof Error ? reason.message : String(reason), reason instanceof Error ? (reason.stack ?? '') : '', 'unhandledrejection')
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, 'knowledge base: client error reporter')

  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.dshKnowledgeBase = 'styles'
    style.textContent = CSS
    document.head.appendChild(style)
    return () => style.remove()
  }, 'knowledge base: styles')

  let openRightPanel: (() => void) | null = null
  ctx.inject<SidebarRightScope>(['sidebarRight'], (scope: SidebarRightScope) => {
    openRightPanel = (): void => {
      try {
        scope.sidebarRight.openTab('knowledge-base')
      } catch (error) {
        console.error('knowledge base: could not open right tab', error)
      }
    }
  })

  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: 'knowledge-base',
    locale: NS,
  }, (props: SlotProps) => {
    const t = useCallback<Translate>((key, replacements) => translate(props.t, key, replacements), [props.t])
    return (
      <LocaleProvider value={t}>
        <KnowledgeBase
          t={t}
          pickDirectory={() => ctx.uiWorkspace.pickDirectory()}
          openRightPanel={() => openRightPanel?.()}
        />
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

  const rightT = ctx.locale.bind(NS)
  const rightTranslate = (key: string, replacements?: Record<string, string | number>): string => translate(rightT, key, replacements)
  const openInMain = (path: string): void => {
    try {
      window.localStorage.setItem('dsh-kb:pending-open', path)
    } catch {
      // The event still carries the path.
    }
    try {
      ctx.layout.selectPanel('knowledge-base')
    } catch {
      // The panel may not be available in a reduced layout.
    }
    window.dispatchEvent(new CustomEvent('dsh-kb:open', { detail: { path } }))
  }

  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab',
    key: '@local/dsh-personal-knowledge-base/knowledge',
    locale: NS,
  }, () => {
    const t = useCallback<Translate>((key, replacements) => translate(ctx.locale.bind(NS), key, replacements), [])
    return (
      <LocaleProvider value={t}>
        <RightKnowledge t={t} onOpenMain={openInMain} />
      </LocaleProvider>
    )
  })), 'knowledge base: right tab view')

  ctx.inject(['sidebarRightTabs'], (scope: RightTabScope) => {
    ctx.effect(() => {
      try {
        return scope.sidebarRightTabs.register({
          id: '@local/dsh-personal-knowledge-base/knowledge',
          kind: 'knowledge-base',
          priority: 'extension',
          multiple: false,
          keepMounted: true,
          title: () => rightTranslate('panel'),
          guide: [{
            id: 'knowledge-base',
            title: () => rightTranslate('panel'),
            description: () => rightTranslate('right.description'),
            icon: KnowledgeGlyph,
          }],
        })
      } catch (error) {
        console.error('knowledge base: right tab type failed', error)
        return () => {}
      }
    }, 'knowledge base: right tab type')
  })

}

export { KnowledgeBase, firstFreeNote, resolveRelative }
