/**
 * Fashlight browser half: a review-first work queue, its sidebar entry, and the
 * settings page for boards, projects, and workspaces.
 *
 * The Host owns the board, git, and every action; this module renders and posts.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-fashlight',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dshFashlight'
    const API = '/dsh-fashlight'
    const FALLBACK_POLL_MS = 30000
    let uiWorkspace = null
    let workspacesService = null
    let sessionsService = null
    const NO_WORKSPACES = { items: [] }

    const en = {
      'meta.title': 'Fashlight board',
      'meta.description': 'Projects, cycles, and issues on a local board; start an agent session per issue and review its commit before it lands.',
      'panel': 'Fashlight',
      'board.title': 'Fashlight board',
      'board.board': 'Board',
      'board.changeBoard': 'Change board',
      'board.settings': 'Settings',
      'board.setup': 'Set up Fashlight',
      'board.setupHint': 'Add a board with one or more git workspaces, then file issues against it.',
      'board.openSettings': 'Open settings',
      'board.noBoards': 'No boards yet.',
      'board.workspaceCount': '{count} workspaces',
      'board.add': 'Add',
      'board.remove': 'Remove',
      'board.save': 'Save',
      'board.saved': 'Saved.',
      'board.projects': 'Projects',
      'board.boardName': 'Board name',
      'board.addWorkspace': 'Add workspace',
      'board.browse': 'Browse…',
      'board.project': 'Project',
      'board.baseBranch': 'Base branch',
      'board.labels': 'Labels',
      'board.existingWorkspace': 'Existing workspace',
      'board.newWorkspace': 'New directory',
      'board.chooseWorkspace': 'Choose a workspace',
      'board.general': 'General',
      'board.boards': 'Boards',
      'board.newBoard': 'New board',
      'board.searchWorkspace': 'Search workspaces',
      'board.prompt': 'Prompt template',
      'board.promptHint': 'Placeholders: {identifier} {title} {description} {comments} {path}',
      'board.settingsTitle': 'dsh-fashlight settings',
      'board.boardAdded': 'Board added.',
      'board.boardRemoved': 'Board removed.',
      'board.workspaceAdded': 'Workspace added.',
      'board.workspaceRemoved': 'Workspace removed.',
      'board.settingsSaved': 'Settings saved.',
      'board.removeBoardConfirm': 'Remove {name} and its local issues?',
      'board.removeWorkspaceConfirm': 'Remove {name} from this board?',
      'board.noProjects': 'No projects yet. Add one in Settings.',
      'board.nameRequired': 'Enter a name.',
      'board.loading': 'Loading…',
      'board.retry': 'Retry',
      'board.error': 'The action failed.',
      'board.actionError': 'The action failed.',
      'board.newTask': 'New issue',
      'board.clearDone': 'Archive done',
      'board.clearDoneConfirm': 'Move {count} approved issues to the archive?',
      'board.cleared': 'Archived {count} issues.',
      'board.closed': 'Closed {id}.',
      'board.archive': 'Archive',
      'board.archiveConfirm': 'Archive {id}? It leaves the board.',
      'board.archived': 'Archived {id}.',
      'board.archiveTab': 'Archive',
      'board.archiveEmpty': 'Nothing archived.',
      'board.archiveHint': 'Archived issues stay local. Cancel one when it should not continue.',
      'board.cancelIssue': 'Cancel issue',
      'board.archivedAt': 'Archived {time}',
      'board.confirm': 'Confirm',
      'board.cancel': 'Cancel',
      'board.close': 'Close',
      'board.cycleFilter': 'Cycle',
      'board.allCycles': 'All cycles',
      'board.currentCycle': 'Current',
      'board.nextCycle': 'Next',
      'board.noCycle': 'No cycle',
      'board.cycleNumber': 'Cycle {number}',
      'board.cycleClose': 'Close cycle',
      'board.cycleMerge': 'Merge cycle',
      'board.cycleCloseConfirm': 'Close {name}? Tasks stay in history.',
      'board.cycleMergeConfirm': 'Merge {branch} into {base}?',
      'board.cycleState.idle': 'Not started',
      'board.cycleState.active': 'Active',
      'board.cycleState.closed': 'Closed',
      'board.cycleState.blocked': 'Blocked',
      'board.cycleState.unknown': 'Unknown',
      'board.cycleBranch': 'Branch',
      'board.cycleWorktree': 'Worktree',
      'board.cycleBase': 'Base',
      'board.cycleStarted': 'Started {time}',
      'board.cycleClosedNotice': 'Cycle closed.',
      'board.cycleMergedNotice': 'Cycle merged.',
      'board.cycleUpdated': 'Cycle updated.',
      'board.edit': 'Edit',
      'board.editCycle': 'Edit cycle',
      'board.editCycleTitle': 'Edit cycle',
      'board.cycleName': 'Cycle name',
      'board.cycleStarts': 'Start date',
      'board.cycleEnds': 'End date',
      'board.cycleNameRequired': 'Enter a cycle name.',
      'board.invalidDates': 'The end date must be on or after the start date.',
      'board.points': 'Points',
      'board.noPoints': 'No points',
      'board.taskUpdated': 'Task updated.',
      'board.noActiveCycle': 'No active cycle.',
      'board.activeCycle': 'Active cycle',
      'board.review': 'Review',
      'board.queue': 'Queue',
      'board.done': 'Done',
      'board.reviewEmpty': 'Nothing to review.',
      'board.queueEmpty': 'No issues waiting.',
      'board.doneEmpty': 'No approved issues.',
      'board.reviewHint': 'Approve or reject the agent’s work.',
      'board.reviewSections.approval': 'Approve to work',
      'board.reviewSections.work': 'Review AI work',
      'board.noApprovalTasks': 'No issues waiting for approval.',
      'board.noReviewTasks': 'No agent work waiting for review.',
      'board.approveToWork': 'Approve to work',
      'board.approvedToWork': 'Approved to work.',
      'board.markDone': 'Mark done',
      'board.markedDone': 'Marked done.',
      'board.needsApproval': 'Needs your approval',
      'board.sessionRunning': 'Session running',
      'board.queueStatus.pending_approval': 'Needs approval',
      'board.queueStatus.finished': 'Session finished',
      'board.queueHint': 'The agent picks the next issue in sequence.',
      'board.startWorking': 'Start working',
      'board.startWorkingHint': 'Add tasks to the turn, then start. One turn runs in one workspace.',
      'board.turnTasks': 'Issues in this turn',
      'board.addToTurn': 'Add to turn',
      'board.inTurn': 'In turn',
      'board.turnOneWorkspace': 'One turn runs in one workspace.',
      'board.turnTasksEmpty': 'Drag an issue here or press Add to turn.',
      'board.queueOutsideHint': 'Issues outside the turn border do not run in this turn.',
      'board.startedWorking': 'Turn started.',
      'board.turn': 'Turn {number}',
      'board.newTurn': 'New turn',
      'board.previousNote': 'Previous turn note',
      'board.turnNoteHint': 'Post-merge steps for this turn. The agent can update it too.',
      'board.turnNotePlaceholder': 'e.g. run migrations, bump version',
      'board.saveNote': 'Save note',
      'board.noteSaved': 'Turn note saved.',
      'board.pauseTurn': 'Pause turn',
      'board.resumeTurn': 'Resume turn',
      'board.turnPaused': 'Turn paused. The next queued task waits until you resume.',
      'board.pausedNotice': 'Turn paused.',
      'board.resumedNotice': 'Turn resumed.',
      'board.backToReview': 'Back to review',
      'board.movedToReview': 'Moved back to review.',
      'board.turnReview': 'Turn {number} ready on {branch}',
      'board.turnReviewHint': 'Branch is in the workspace repo, not merged. Review and merge on your side.',
      'board.turnPending': 'Review the previous turn before starting a new one.',
      'board.doneHint': 'Approved work. Archive it when you no longer need it.',
      'board.task': 'Task',
      'board.status': 'Status',
      'board.commit': 'Commit',
      'board.diff': 'Diff',
      'board.reviewed': 'Reviewed',
      'board.submittedAt': 'Submitted {time}',
      'board.reviewedAt': 'Reviewed {time}',
      'board.viewDiff': 'View diff',
      'board.moreActions': 'More actions',
      'board.moreFiles': '+{count} more files',
      'board.approve': 'Approve',
      'board.reject': 'Reject',
      'board.markReviewed': 'Mark reviewed',
      'board.unmarkReviewed': 'Unmark reviewed',
      'board.openSession': 'Open session',
      'board.transcript': 'Session',
      'board.noSession': 'No session',
      'board.transcriptHint': 'Read-only preview. Open the session to reply.',
      'board.transcriptEmpty': 'No messages yet.',
      'board.transcriptLoading': 'Loading session…',
      'board.rejectReason': 'Rejection reason',
      'board.rejectPlaceholder': 'What needs to change?',
      'board.sendBack': 'Send back',
      'board.rejectReasonRequired': 'Enter a reason.',
      'board.approved': 'Approved.',
      'board.rejected': 'Sent back for changes.',
      'board.markedReviewed': 'Marked reviewed.',
      'board.unmarkedReviewed': 'Unmarked reviewed.',
      'board.startedNotice': 'Issue started.',
      'board.noCommit': 'No commit',
      'board.noDiff': 'No diff yet.',
      'board.diffLoading': 'Loading diff…',
      'board.diffError': 'Could not load the diff.',
      'board.diffTruncated': 'Diff truncated.',
      'board.queueStatus.todo': 'Todo',
      'board.queueStatus.doing': 'Working',
      'board.queueStatus.in_review': 'In review',
      'board.queueStatus.blocked': 'Blocked',
      'board.queueStatus.done': 'Done',
      'board.queueStatus.canceled': 'Canceled',
      'board.queueStatus.backlog': 'Backlog',
      'board.queueStatus.unassigned': 'Unassigned',
      'board.start': 'Start',
      'board.assign': 'Assign',
      'board.choose': 'Choose workspace',
      'board.noProject': 'No project',
      'board.workspace': 'Workspace',
      'board.cycle': 'Cycle',
      'board.milestone': 'Milestone',
      'board.noMilestone': 'No milestone',
      'board.details': 'Details',
      'board.summary': 'Summary',
      'board.blockedReason': 'Blocked reason',
      'board.description': 'Description',
      'board.comments': 'Comments',
      'board.noDescription': 'No description.',
      'board.noComments': 'No comments.',
      'board.showMore': 'Show more',
      'board.showLess': 'Show less',
      'board.localTask': 'Local issue',
      'board.sourceLinearTitle': 'Imported',
      'board.sourceLocalTitle': 'Created in this plugin',
      'board.createTitle': 'New issue',
      'board.create': 'Create issue',
      'board.taskTitle': 'Title',
      'board.taskTitlePlaceholder': 'What needs doing?',
      'board.taskDescription': 'Description',
      'board.taskDescriptionPlaceholder': 'Add context for the agent…',
      'board.noWorkspaces': 'Link a workspace first.',
      'board.titleRequired': 'Enter an issue title.',
      'board.workspaceRequired': 'Choose a workspace.',
      'board.createError': 'Could not create the issue.',
      'board.boardsAndProjects': 'Boards & projects',
      'board.issueCount': '{count} issues',
      'board.newCycle': 'New cycle',
      'board.newProject': 'New project',
      'board.projectName': 'Project name',
      'board.projectDescription': 'Description',
      'board.projectNameRequired': 'Enter a project name.',
      'board.projectAdded': 'Project added.',
      'board.projectRemoved': 'Project removed.',
      'board.removeProjectConfirm': 'Remove project "{name}"? Its issues stay on the board.',
      'board.cancelIssue': 'Cancel issue',
      'board.cancelIssueConfirm': 'Cancel {id}? The archived row stays.',
      'board.canceledIssue': 'Canceled {id}.',
    }

    const zh = {
      'meta.title': 'Fashlight 看板',
      'meta.description': '本地看板上的项目、周期与任务：为每个任务启动代理会话，并在合并前审阅提交。',
      'panel': 'Fashlight',
      'board.title': 'Fashlight 看板',
      'board.board': '看板',
      'board.changeBoard': '切换看板',
      'board.settings': '设置',
      'board.setup': '设置 dsh-fashlight',
      'board.setupHint': '添加一个包含一个或多个 git 工作区的看板，然后在其下创建任务。',
      'board.openSettings': '打开设置',
      'board.noBoards': '还没有看板。',
      'board.workspaceCount': '{count} 个工作区',
      'board.add': '添加',
      'board.remove': '移除',
      'board.save': '保存',
      'board.saved': '已保存。',
      'board.projects': '项目',
      'board.boardName': '看板名称',
      'board.addWorkspace': '添加工作区',
      'board.browse': '浏览…',
      'board.project': '项目',
      'board.baseBranch': '基线分支',
      'board.labels': '标签',
      'board.existingWorkspace': '已有工作区',
      'board.newWorkspace': '新目录',
      'board.chooseWorkspace': '选择工作区',
      'board.general': '通用',
      'board.boards': '看板',
      'board.newBoard': '新建看板',
      'board.searchWorkspace': '搜索工作区',
      'board.prompt': '提示词模板',
      'board.promptHint': '占位符：{identifier} {title} {description} {comments} {url} {path}',
      'board.settingsTitle': 'dsh-fashlight 设置',
      'board.boardAdded': '看板已添加。',
      'board.boardRemoved': '看板已移除。',
      'board.workspaceAdded': '工作区已添加。',
      'board.workspaceRemoved': '工作区已移除。',
      'board.settingsSaved': '设置已保存。',
      'board.removeBoardConfirm': '删除 {name} 及其本地任务？',
      'board.removeWorkspaceConfirm': '从此看板移除 {name}？',
      'board.noProjects': '还没有项目。可在设置中添加。',
      'board.nameRequired': '请输入名称。',
      'board.loading': '加载中…',
      'board.retry': '重试',
      'board.error': '操作失败。',
      'board.actionError': '操作失败。',
      'board.newTask': '新建任务',
      'board.clearDone': '归档已完成',
      'board.clearDoneConfirm': '将 {count} 个已批准任务移到归档？',
      'board.cleared': '已归档 {count} 个任务。',
      'board.closed': '已关闭 {id}。',
      'board.archive': '归档',
      'board.archiveConfirm': '归档 {id}？它会离开看板。',
      'board.archived': '已归档 {id}。',
      'board.archiveTab': '归档',
      'board.archiveEmpty': '没有归档任务。',
      'board.archiveHint': '归档的任务保留在本地。若不应继续，请取消它。',
      'board.cancelIssue': '取消任务',
      'board.archivedAt': '归档于 {time}',
      'board.confirm': '确认',
      'board.cancel': '取消',
      'board.close': '关闭',
      'board.cycleFilter': '周期',
      'board.allCycles': '全部周期',
      'board.currentCycle': '当前',
      'board.nextCycle': '下一个',
      'board.noCycle': '无周期',
      'board.cycleNumber': '周期 {number}',
      'board.cycleClose': '关闭周期',
      'board.cycleMerge': '合并周期',
      'board.cycleCloseConfirm': '关闭 {name}？任务会保留在历史中。',
      'board.cycleMergeConfirm': '将 {branch} 合并到 {base}？',
      'board.cycleState.idle': '未开始',
      'board.cycleState.active': '进行中',
      'board.cycleState.closed': '已关闭',
      'board.cycleState.blocked': '已阻塞',
      'board.cycleState.unknown': '未知',
      'board.cycleBranch': '分支',
      'board.cycleWorktree': '工作树',
      'board.cycleBase': '基线',
      'board.cycleStarted': '开始于 {time}',
      'board.cycleClosedNotice': '周期已关闭。',
      'board.cycleMergedNotice': '周期已合并。',
      'board.cycleUpdated': '周期已更新。',
      'board.edit': '编辑',
      'board.editCycle': '编辑周期',
      'board.editCycleTitle': '编辑周期',
      'board.cycleName': '周期名称',
      'board.cycleStarts': '开始日期',
      'board.cycleEnds': '结束日期',
      'board.cycleNameRequired': '请输入周期名称。',
      'board.invalidDates': '结束日期不能早于开始日期。',
      'board.points': '点数',
      'board.noPoints': '无点数',
      'board.taskUpdated': '任务已更新。',
      'board.noActiveCycle': '没有进行中的周期。',
      'board.activeCycle': '进行中的周期',
      'board.review': '审查',
      'board.queue': '队列',
      'board.done': '已完成',
      'board.reviewEmpty': '没有待审查的任务。',
      'board.queueEmpty': '没有等待中的任务。',
      'board.doneEmpty': '还没有已批准的任务。',
      'board.reviewHint': '批准或拒绝智能体的工作。',
      'board.reviewSections.approval': '批准开始',
      'board.reviewSections.work': '审查 AI 工作',
      'board.noApprovalTasks': '没有等待批准的任务。',
      'board.noReviewTasks': '没有等待审查的 AI 工作。',
      'board.approveToWork': '批准开始',
      'board.approvedToWork': '已批准开始。',
      'board.markDone': '标记完成',
      'board.markedDone': '已标记完成。',
      'board.needsApproval': '需要你批准',
      'board.sessionRunning': '会话运行中',
      'board.queueStatus.pending_approval': '待批准',
      'board.queueStatus.finished': '会话已结束',
      'board.queueHint': '智能体会按顺序领取下一个任务。',
      'board.startWorking': '开始工作',
      'board.startWorkingHint': '将任务添加到回合后开始。一个回合只在一个工作区运行。',
      'board.turnTasks': '本回合任务',
      'board.addToTurn': '添加到回合',
      'board.inTurn': '已在回合',
      'board.turnOneWorkspace': '一个回合只在一个工作区运行。',
      'board.turnTasksEmpty': '将任务拖到这里，或点击“添加到回合”。',
      'board.queueOutsideHint': '回合边框外的任务不会在本回合运行。',
      'board.startedWorking': '回合已开始。',
      'board.turn': '回合 {number}',
      'board.newTurn': '新回合',
      'board.previousNote': '上一回合备注',
      'board.turnNoteHint': '合并后需要执行的步骤。智能体也可以更新。',
      'board.turnNotePlaceholder': '例如：运行迁移、升级版本',
      'board.saveNote': '保存备注',
      'board.noteSaved': '回合备注已保存。',
      'board.pauseTurn': '暂停回合',
      'board.resumeTurn': '继续回合',
      'board.turnPaused': '回合已暂停。下一个排队任务会等到你继续。',
      'board.pausedNotice': '回合已暂停。',
      'board.resumedNotice': '回合已继续。',
      'board.backToReview': '退回审查',
      'board.movedToReview': '已退回审查。',
      'board.turnReview': '回合 {number} 已就绪：{branch}',
      'board.turnReviewHint': '分支已在工作区仓库中，尚未合并。请自行审查并合并。',
      'board.turnPending': '开始新回合前，请先审查上一个回合。',
      'board.doneHint': '已批准的工作。不需要时可清除。',
      'board.task': '任务',
      'board.status': '状态',
      'board.commit': '提交',
      'board.diff': '差异',
      'board.reviewed': '已审查',
      'board.submittedAt': '提交于 {time}',
      'board.reviewedAt': '审查于 {time}',
      'board.viewDiff': '查看差异',
      'board.moreActions': '更多操作',
      'board.moreFiles': '+{count} 个文件',
      'board.approve': '批准',
      'board.reject': '拒绝',
      'board.markReviewed': '标记已审查',
      'board.unmarkReviewed': '取消已审查',
      'board.openSession': '打开会话',
      'board.transcript': '会话',
      'board.noSession': '无会话',
      'board.transcriptHint': '只读预览。打开会话以回复。',
      'board.transcriptEmpty': '还没有消息。',
      'board.transcriptLoading': '正在加载会话…',
      'board.rejectReason': '拒绝原因',
      'board.rejectPlaceholder': '需要修改什么？',
      'board.sendBack': '退回修改',
      'board.rejectReasonRequired': '请输入原因。',
      'board.approved': '已批准。',
      'board.rejected': '已退回修改。',
      'board.markedReviewed': '已标记为已审查。',
      'board.unmarkedReviewed': '已取消已审查。',
      'board.startedNotice': '任务已开始。',
      'board.noCommit': '无提交',
      'board.noDiff': '还没有差异。',
      'board.diffLoading': '正在加载差异…',
      'board.diffError': '无法加载差异。',
      'board.diffTruncated': '差异已截断。',
      'board.queueStatus.todo': '待办',
      'board.queueStatus.doing': '进行中',
      'board.queueStatus.in_review': '待审查',
      'board.queueStatus.blocked': '已阻塞',
      'board.queueStatus.done': '已完成',
      'board.queueStatus.canceled': '已取消',
      'board.queueStatus.backlog': '积压',
      'board.queueStatus.unassigned': '未分配',
      'board.start': '开始',
      'board.assign': '分配',
      'board.choose': '选择工作区',
      'board.noProject': '无项目',
      'board.workspace': '工作区',
      'board.cycle': '周期',
      'board.milestone': '里程碑',
      'board.noMilestone': '无里程碑',
      'board.details': '详情',
      'board.summary': '摘要',
      'board.blockedReason': '阻塞原因',
      'board.description': '描述',
      'board.comments': '评论',
      'board.noDescription': '没有描述。',
      'board.noComments': '没有评论。',
      'board.showMore': '展开',
      'board.showLess': '收起',
      'board.localTask': '本地任务',
      'board.sourceLinearTitle': '已导入',
      'board.sourceLocalTitle': '在插件中创建',
      'board.createTitle': '新建任务',
      'board.create': '创建任务',
      'board.taskTitle': '标题',
      'board.taskTitlePlaceholder': '要做什么？',
      'board.taskDescription': '描述',
      'board.taskDescriptionPlaceholder': '为智能体补充上下文…',
      'board.noWorkspaces': '请先关联工作区。',
      'board.titleRequired': '请输入任务标题。',
      'board.workspaceRequired': '请选择工作区。',
      'board.createError': '创建任务失败。',
      'board.boardsAndProjects': '看板与项目',
      'board.issueCount': '{count} 个任务',
      'board.newCycle': '新建周期',
      'board.newProject': '新建项目',
      'board.projectName': '项目名称',
      'board.projectDescription': '描述',
      'board.projectNameRequired': '请输入项目名称。',
      'board.projectAdded': '项目已添加。',
      'board.projectRemoved': '项目已删除。',
      'board.removeProjectConfirm': '删除项目“{name}”？其任务仍保留在看板上。',
      'board.cancelIssue': '取消任务',
      'board.cancelIssueConfirm': '取消 {id}？归档记录会保留。',
      'board.canceledIssue': '已取消 {id}。',
    }

    const CSS = `
.dshf-page { display: flex; flex-direction: column; height: 100%; min-height: 0; width: 100%; max-width: 1440px; margin: 0 auto; padding: 20px 24px; box-sizing: border-box; gap: 12px; overflow: hidden; }
.dshf-board { display: flex; flex-direction: column; flex: 1; min-height: 0; gap: 12px; }
.dshf-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.dshf-heading { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dshf-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dshf-subtitle { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dshf-meta { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshf-spacer { flex: 1; }
.dshf-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 28px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; white-space: nowrap; }
.dshf-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshf-btn:active { background: var(--dsw-alias-interactive-bg-active); }
.dshf-btn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dshf-btn.primary { background: var(--dsw-alias-state-success-primary); border-color: transparent; color: var(--dsw-alias-label-primary-inverted); }
.dshf-btn.primary:hover { opacity: .9; }
.dshf-btn.active { border-color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.dshf-btn.danger { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.dshf-btn.danger:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshf-btn:disabled { opacity: .5; cursor: default; }
.dshf-error { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); }
.dshf-note { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshf-ok { font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-success-primary); }
.dshf-toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.dshf-switcher { position: relative; min-width: 0; }
.dshf-identity { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; max-width: 320px; padding: 0 8px 0 4px; border: 1px solid transparent; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; cursor: pointer; }
.dshf-identity:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshf-identity:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dshf-avatar { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; flex: none; border-radius: var(--dsw-radius-xs); background: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-label-primary-inverted); font-size: 12px; line-height: 18px; font-weight: 600; }
.dshf-identity-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 600; }
.dshf-identity-caret { flex: none; color: var(--dsw-alias-label-tertiary); }
.dshf-head-cycle { display: inline-flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
.dshf-head-cycle-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshf-head-cycle-range { flex: none; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshf-menu { position: absolute; top: calc(100% + 4px); left: 0; z-index: 20; min-width: 220px; max-width: 320px; max-height: 320px; overflow-y: auto; padding: 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-specific-menu); box-shadow: var(--dsw-elevation-panel); }
.dshf-menu-item { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 0 8px; border: none; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; text-align: left; cursor: pointer; }
.dshf-menu-item:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshf-menu-item:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dshf-menu-item[aria-checked="true"] { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.dshf-menu-item.danger { color: var(--dsw-alias-state-error-primary); }
.dshf-row-menu { position: relative; display: inline-flex; }
.dshf-row-menu-pop { right: 0; left: auto; min-width: 180px; }
.dshf-icon-btn { width: 28px; padding: 0; font-size: 16px; line-height: 1; }
.dshf-menu-check { width: 14px; flex: none; color: var(--dsw-alias-state-success-primary); }
.dshf-filter-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dshf-filter-label { font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.dshf-filter-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9999px; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; }
.dshf-filter-chip:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshf-filter-chip:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dshf-filter-chip[aria-pressed="true"] { border-color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-weight: 600; }
.dshf-setup { display: flex; flex-direction: column; gap: 12px; max-width: 640px; padding: 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.dshf-settings-modal { width: min(980px, 100%); }
.dshf-settings-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshf-settings-card { display: flex; flex-direction: column; gap: 12px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); }
.dshf-settings-card-title { font-size: 13px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dshf-settings-list { display: flex; flex-direction: column; gap: 8px; }
.dshf-settings-group { display: flex; flex-direction: column; gap: 8px; }
.dshf-settings-group-head { display: flex; align-items: center; gap: 8px; }
.dshf-settings-group-title { margin: 0; flex: 1; font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.dshf-row-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
.dshf-row-card-head { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 10px; border: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.dshf-row-card-head:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshf-row-card-head:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dshf-row-card-main { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.dshf-row-card-title { font-size: 13px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshf-row-card-meta { display: inline-flex; align-items: center; gap: 6px; flex: none; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshf-row-card-caret { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.dshf-row-card-body { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dshf-workspace-name { flex: none; max-width: 140px; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshf-picker { display: flex; flex-direction: column; gap: 6px; }
.dshf-picker-list { display: flex; flex-direction: column; gap: 2px; }
.dshf-picker-row { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 0 8px; border: 1px solid transparent; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; text-align: left; cursor: pointer; }
.dshf-picker-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshf-picker-row.selected { border-color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-bg-layer-2); }
.dshf-picker-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dshf-picker-name { flex: none; font-weight: 600; }
.dshf-picker-path { flex: 1; min-width: 0; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshf-settings-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dshf-settings-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 700px) { .dshf-settings-grid { grid-template-columns: minmax(0, 1fr); } }
.dshf-settings-note { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.dshf-workspace-row { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); }
.dshf-workspace-row .dshf-meta { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshf-workspace-row .dshf-input { flex: 1; min-width: 0; }
.dshf-cycle-state { display: inline-flex; align-items: center; min-height: 20px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9999px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
.dshf-cycle-state.active { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
.dshf-cycle-state.closed { color: var(--dsw-alias-label-tertiary); }
.dshf-cycle-state.blocked { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
.dshf-cycle-state.idle { color: var(--dsw-alias-label-secondary); }
.dshf-cycle-meta { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.dshf-cycle-meta span { max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshf-tabs { display: flex; align-items: center; gap: 4px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshf-tab { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 10px; border: none; border-bottom: 2px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }
.dshf-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.dshf-tab.active { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-state-success-primary); }
.dshf-tab:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dshf-tab-count { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshf-review-layout { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 12px; }
@media (max-width: 1000px) { .dshf-review-layout { grid-template-columns: minmax(0, 1fr); overflow-y: auto; } .dshf-review-list { overflow-y: visible; min-height: auto; } }
.dshf-review-list { min-height: 0; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.dshf-review-section { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshf-review-section:last-child { border-bottom: none; }
.dshf-review-section .dshf-row { border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); }
.dshf-turn-panel { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); }
.dshf-turn-head { display: flex; align-items: center; gap: 8px; }
.dshf-turn-bundle { display: flex; flex-direction: column; gap: 8px; }
.dshf-turn-dropzone { display: flex; flex-direction: column; gap: 4px; padding: 8px; border: 1px dashed var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); }
.dshf-turn-dropzone.over { border-color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-bg-layer-1); }
.dshf-turn-task { display: flex; align-items: center; gap: 8px; padding: 4px 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); }
.dshf-turn-task-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 18px; }
.dshf-session-dot { display: inline-block; width: 8px; height: 8px; border-radius: 9999px; flex: none; }
.dshf-session-dot.pending { background: var(--dsw-alias-state-warn-primary); }
.dshf-session-dot.running { background: var(--dsw-alias-state-success-primary); }
.dshf-transcript { display: flex; flex-direction: column; gap: 12px; }
.dshf-turn { display: flex; flex-direction: column; min-width: 0; }
.dshf-turn.user { align-self: flex-end; max-width: 82%; padding: 8px 12px; border-radius: var(--dsw-radius-lg); background: var(--dsw-specific-bubble); }
.dshf-turn.assistant { align-self: stretch; }
.dshf-turn-text { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.dshf-transcript-footer { flex: none; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 12px 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dshf-transcript-note { margin: 0; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.dshf-empty-panel { display: flex; align-items: center; justify-content: center; padding: 24px; }
.dshf-row { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); cursor: pointer; }
.dshf-row:last-child { border-bottom: none; }
.dshf-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshf-row.selected { background: var(--dsw-alias-bg-layer-3); box-shadow: inset 2px 0 0 var(--dsw-alias-state-success-primary); }
.dshf-row:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: -2px; }
.dshf-row-top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.dshf-row-title { min-width: 0; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshf-row-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.dshf-row-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dshf-source { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; flex: none; color: var(--dsw-alias-label-tertiary); }
.dshf-source.local { color: var(--dsw-alias-state-success-primary); }
.dshf-card-id { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshf-chip { display: inline-flex; align-items: center; min-height: 18px; padding: 0 6px; border-radius: 9999px; background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 160px; }
.dshf-cycle-chip { gap: 4px; }
.dshf-cycle-chip svg { flex: none; }
.dshf-cycle-chip-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.dshf-badge { display: inline-flex; align-items: center; min-height: 18px; padding: 0 6px; border-radius: 9999px; font-size: 11px; line-height: 16px; }
.dshf-badge.review { color: var(--dsw-alias-state-warn-primary); background: var(--dsw-alias-bg-layer-3); }
.dshf-badge.done { color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-bg-layer-3); }
.dshf-badge.blocked { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-3); }
.dshf-badge.working { color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-bg-layer-3); }
.dshf-badge.idle { color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-3); }
.dshf-detail { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.dshf-detail-head { display: flex; align-items: flex-start; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshf-detail-heading { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dshf-detail-title { margin: 0; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.dshf-detail-body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; padding: 16px; }
.dshf-section { display: flex; flex-direction: column; gap: 8px; }
.dshf-section-title { margin: 0; font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
.dshf-prose { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
.dshf-clamped { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 8; overflow: hidden; }
.dshf-more { align-self: flex-start; padding: 0; border: none; background: transparent; color: var(--dsw-alias-link); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; }
.dshf-more:hover { text-decoration: underline; }
.dshf-more:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; border-radius: var(--dsw-radius-xs); }
.dshf-comment { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); }
.dshf-comment-head { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.dshf-details { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; }
.dshf-detail-row { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dshf-detail-label { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.dshf-detail-value { font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.dshf-inline-value { display: inline-flex; align-items: center; min-height: 20px; padding: 0; border: none; border-radius: var(--dsw-radius-xs); background: transparent; font: inherit; text-align: left; cursor: pointer; }
.dshf-inline-value:hover { color: var(--dsw-alias-link); }
.dshf-inline-value:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.dshf-inline-value:disabled { color: var(--dsw-alias-label-tertiary); cursor: default; }
.dshf-inline-control { width: 100%; height: 28px; min-height: 28px; font-size: 13px; line-height: 20px; }
.dshf-select.dshf-inline-control { font-size: 13px; line-height: 20px; }
.dshf-diff { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.dshf-diff-files { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); }
.dshf-diff-file { display: flex; align-items: center; gap: 8px; font-family: var(--ds-font-family-code); font-size: 12px; line-height: 18px; }
.dshf-diff-file-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary); }
.dshf-diff-file-bar { flex: none; display: inline-flex; width: 60px; height: 6px; border-radius: 9999px; overflow: hidden; background: var(--dsw-alias-bg-layer-1); }
.dshf-diff-file-bar .add { background: var(--dsw-alias-state-success-primary); }
.dshf-diff-file-bar .del { background: var(--dsw-alias-state-error-primary); }
.dshf-diff-file-count { flex: none; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dshf-diff-summary { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
.dshf-row-meta .dshf-diff-files { flex-basis: 100%; }
.dshf-diff-body { margin: 0; max-height: 420px; overflow: auto; padding: 8px 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); font-family: var(--ds-font-family-code); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-primary); }
.dshf-diff-line { display: flex; gap: 8px; padding: 0 10px; white-space: pre; }
.dshf-diff-line:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshf-diff-gutter { flex: none; display: inline-flex; gap: 6px; width: 64px; color: var(--dsw-alias-label-tertiary); user-select: none; }
.dshf-diff-gutter span { width: 28px; text-align: right; }
.dshf-diff-code { flex: 1; min-width: 0; white-space: pre; }
.dshf-diff-modal { width: min(1100px, 100%); max-height: min(88vh, 1000px); }
.dshf-diff-modal .dshf-diff-body { max-height: none; }
.dshf-diff-line.add { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }
.dshf-diff-line.del { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.dshf-diff-line.hunk { color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-bg-layer-1); }
.dshf-diff-line.meta { color: var(--dsw-alias-label-tertiary); }
.dshf-reject { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); }
.dshf-confirm { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 12px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-2); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-primary); }
.dshf-inline { display: flex; align-items: center; gap: 8px; }
.dshf-inline .dshf-input { flex: 1; min-width: 0; }
.dshf-form { display: flex; flex-direction: column; gap: 12px; }
.dshf-field { display: flex; flex-direction: column; gap: 4px; }
.dshf-label { font-size: 12px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary); }
.dshf-hint { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
.dshf-input { height: 32px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; padding: 0 8px; }
.dshf-input:focus-visible, .dshf-textarea:focus-visible, .dshf-select:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 1px; }
.dshf-textarea { min-height: 88px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; padding: 8px; resize: vertical; }
.dshf-select { height: 28px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 18px; padding: 0 6px; }
.dshf-modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 24px; background: var(--dsw-alias-bg-mask-1); }
.dshf-modal { display: flex; flex-direction: column; width: min(760px, 100%); max-height: min(82vh, 900px); border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-3); box-shadow: var(--dsw-elevation-prominent); overflow: hidden; }
.dshf-modal-head { flex: none; display: flex; align-items: flex-start; gap: 12px; padding: 16px 20px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dshf-modal-heading { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.dshf-modal-title { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.dshf-modal-body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 16px; }
.dshf-modal-actions { display: flex; align-items: center; gap: 8px; justify-content: flex-end; padding-top: 4px; }
.dshf-modes { display: flex; gap: 6px; }
`

    const post = async (body) => {
      const response = await fetch(`${API}/act`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      return response.json()
    }

    const useBoard = () => {
      const [data, setData] = React.useState(null)
      const [error, setError] = React.useState('')
      const refresh = React.useCallback(() => {
        fetch(`${API}/board`)
          .then(response => (response.ok ? response.json() : null))
          .then((payload) => {
            if (payload === null || typeof payload !== 'object') return
            setData(payload)
            setError('')
          })
          .catch(failure => setError(failure instanceof Error ? failure.message : String(failure)))
      }, [])
      React.useEffect(() => {
        refresh()
        const source = new EventSource(`${API}/events`)
        source.onmessage = () => refresh()
        // Fallback poll covers a dropped stream; SSE carries the live updates.
        const timer = setInterval(refresh, FALLBACK_POLL_MS)
        return () => {
          source.close()
          clearInterval(timer)
        }
      }, [refresh])
      return { data, error, setError, refresh }
    }

    const useDshWorkspaces = () => {
      const subscribe = React.useCallback((listener) => {
        const store = workspacesService?.list
        return store === undefined ? () => {} : store.subscribe(listener)
      }, [])
      const getSnapshot = React.useCallback(() => workspacesService?.list.getSnapshot() ?? NO_WORKSPACES, [])
      return React.useSyncExternalStore(subscribe, getSnapshot)
    }

    const formatDate = (value) => {
      if (typeof value !== 'string' || value === '') return ''
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? '' : date.toLocaleString()
    }

    /** YYYY-MM-DD in the browser's timezone, for a date input. */
    const dateInputValue = (value) => {
      if (typeof value !== 'string' || value === '') return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return value.slice(0, 10)
      return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    }

    const shortSha = (value) => typeof value === 'string' && value.length > 7 ? value.slice(0, 7) : value

    const cycleLabel = (cycle, t) => cycle.name
      || (cycle.number === '' ? cycle.id : t('board.cycleNumber').replace('{number}', cycle.number))

    const cycleTime = (value) => {
      const stamp = Date.parse(value)
      return Number.isNaN(stamp) ? 0 : stamp
    }

    /** The cycle in progress and the one after it; later cycles stay out of the board. */
    const cycleWindow = (cycles) => {
      const sorted = [...cycles].sort((left, right) => cycleTime(left.startsAt) - cycleTime(right.startsAt))
      const now = Date.now()
      const current = sorted.find(cycle => cycle.state === 'active')
        ?? sorted.find(cycle => cycleTime(cycle.startsAt) <= now && now < cycleTime(cycle.endsAt))
        ?? [...sorted].reverse().find(cycle => cycleTime(cycle.startsAt) <= now)
        ?? null
      if (current === null) return { current: null, next: sorted.find(cycle => cycleTime(cycle.startsAt) > now) ?? null }
      const after = current.startsAt === '' ? now : cycleTime(current.startsAt)
      return { current, next: sorted.find(cycle => cycleTime(cycle.startsAt) > after) ?? null }
    }

    const cycleRange = (cycle) => {
      const day = (value) => {
        const date = new Date(value)
        return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      }
      const start = day(cycle.startsAt)
      const end = day(cycle.endsAt)
      return start === '' ? '' : end === '' ? start : `${start} – ${end}`
    }

    const previewBranch = (cycle) => {
      const value = cycle.number === '' ? cycle.name || cycle.id : cycle.number
      const slug = String(value).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
      return `cycles-${slug === '' ? 'cycle' : slug}`
    }

    const statusLabel = (task, t) => t(`board.queueStatus.${task.status}`)

    const trapFocus = (event, container) => {
      if (event.key !== 'Tab') return
      const focusable = container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    function SourceIcon({ source, size = 14 }) {
      if (source === 'local') {
        return h('svg', {
          viewBox: '0 0 24 24', width: size, height: size, fill: 'currentColor', 'aria-hidden': true,
        },
        h('rect', { x: 4, y: 5, width: 4, height: 14, rx: 1.5 }),
        h('rect', { x: 10, y: 5, width: 4, height: 9, rx: 1.5 }),
        h('rect', { x: 16, y: 5, width: 4, height: 12, rx: 1.5 }))
      }
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': true,
      },
      h('rect', { x: 3.5, y: 3.5, width: 17, height: 17, rx: 5 }),
      h('path', { d: 'M7.5 15.5 15.5 7.5M7.5 11.5 11.5 7.5M11 17l6-6' }))
    }

    function SourceMark({ task, t }) {
      const local = task.source === 'local'
      return h('span', {
        className: `dshf-source ${local ? 'local' : 'linear'}`,
        role: 'img',
        'aria-label': local ? t('board.sourceLocalTitle') : t('board.sourceLinearTitle'),
        title: local ? t('board.sourceLocalTitle') : t('board.sourceLinearTitle'),
      }, h(SourceIcon, { source: task.source }))
    }

    function CycleIcon({ size = 12 }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M20 11a8 8 0 0 0-14.5-4.5L4 8' }),
      h('path', { d: 'M4 4v4h4' }),
      h('path', { d: 'M4 13a8 8 0 0 0 14.5 4.5L20 16' }),
      h('path', { d: 'M20 20v-4h-4' }))
    }

    const cycleNumberOf = task => task.cycle_number === undefined || task.cycle_number === null
      ? ''
      : String(task.cycle_number)

    function CycleChip({ task, t }) {
      if (!task.cycle_id && !task.cycle_name) return null
      const number = cycleNumberOf(task)
      const label = number !== ''
        ? `#${number}`
        : (task.cycle_name || t('board.cycle'))
      return h('span', {
        className: 'dshf-chip dshf-cycle-chip',
        title: task.cycle_name || label,
      },
      h(CycleIcon, { size: 12 }),
      h('span', { className: 'dshf-cycle-chip-label' }, label))
    }

    function SessionDot({ status, t }) {
      if (status === undefined) return null
      if (status.pendingInteraction !== undefined) {
        return h('span', {
          className: 'dshf-session-dot pending',
          role: 'img',
          'aria-label': t('board.needsApproval'),
          title: t('board.needsApproval'),
        })
      }
      if (status.running === true) {
        return h('span', {
          className: 'dshf-session-dot running',
          role: 'img',
          'aria-label': t('board.sessionRunning'),
          title: t('board.sessionRunning'),
        })
      }
      return null
    }

    const textOf = content => Array.isArray(content)
      ? content.filter(block => block?.type === 'text').map(block => block.text).join('\n')
      : ''

    const useSessionTranscript = (sessionId) => {
      const [state, setState] = React.useState({ entries: [], loading: false, error: '' })
      React.useEffect(() => {
        if (sessionId === null || sessionsService === null) {
          setState({ entries: [], loading: false, error: '' })
          return
        }
        let cancelled = false
        let reference
        try {
          reference = sessionsService.retain(sessionId, { source: 'dsh-fashlight' })
        } catch (failure) {
          setState({ entries: [], loading: false, error: failure instanceof Error ? failure.message : String(failure) })
          return
        }
        let source
        try {
          source = reference.binding.eventSource
        } catch (failure) {
          reference.release()
          setState({ entries: [], loading: false, error: failure instanceof Error ? failure.message : String(failure) })
          return
        }
        const update = () => {
          if (cancelled) return
          setState({ entries: source.getSnapshot().entries, loading: false, error: '' })
        }
        setState({ entries: source.getSnapshot().entries, loading: true, error: '' })
        const unsubscribe = source.subscribe(update)
        reference.ready.then(update).catch((failure) => {
          if (cancelled) return
          setState({ entries: [], loading: false, error: failure instanceof Error ? failure.message : String(failure) })
        })
        return () => {
          cancelled = true
          unsubscribe()
          reference.release()
        }
      }, [sessionId])
      return state
    }

    // One row per turn: the user prompt plus the turn's last assistant text.
    // Thinking, tool calls, and intermediate steps stay out of the transcript.
    const finalTranscript = entries => {
      const rows = []
      let lastAssistant = null
      for (const entry of entries) {
        if (entry.type !== 'event') continue
        const event = entry.event
        if (event.type === 'turn/start') {
          lastAssistant = null
          continue
        }
        if (event.type === 'turn/end') {
          if (lastAssistant !== null) rows.push(lastAssistant)
          lastAssistant = null
          continue
        }
        if (event.type === 'user/message') {
          if (event.data.source?.kind !== 'user') continue
          const text = textOf(event.data.content)
          if (text !== '') rows.push({ key: `u${event.seq}`, role: 'user', text })
          continue
        }
        if (event.type === 'assistant/message') {
          const text = textOf(event.data.message.content)
          if (text !== '') lastAssistant = { key: `a${event.seq}`, role: 'assistant', text }
        }
      }
      if (lastAssistant !== null) rows.push(lastAssistant)
      return rows
    }

    function SessionTranscript({ task, t, onClose, onOpenSession }) {
      const transcript = useSessionTranscript(task.session_id)
      const bodyRef = React.useRef(null)
      const stickRef = React.useRef(true)
      React.useEffect(() => { stickRef.current = true }, [task.session_id])
      React.useLayoutEffect(() => {
        const node = bodyRef.current
        if (node !== null && stickRef.current) node.scrollTop = node.scrollHeight
      }, [transcript.entries])
      const rows = finalTranscript(transcript.entries)
      const onScroll = () => {
        const node = bodyRef.current
        if (node !== null) stickRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32
      }
      return h('div', { className: 'dshf-detail' },
        h('div', { className: 'dshf-detail-head' },
          h('div', { className: 'dshf-detail-heading' },
            h('div', { className: 'dshf-row-top' },
              h(SourceMark, { task, t }),
              h('span', { className: 'dshf-card-id' }, task.identifier || t('board.localTask')),
              h('span', { className: 'dshf-badge review' }, t('board.transcript'))),
            h('h2', { className: 'dshf-detail-title' }, task.title),
            h('div', { className: 'dshf-row-meta' },
              task.session_id ? h('span', null, task.session_id) : h('span', null, t('board.noSession')))),
          h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('board.close'))),
        h('div', { className: 'dshf-detail-body', ref: bodyRef, onScroll },
          transcript.loading
            ? h('p', { className: 'dshf-note' }, t('board.transcriptLoading'))
            : transcript.error !== ''
              ? h('p', { className: 'dshf-error' }, transcript.error)
              : rows.length === 0
                ? h('p', { className: 'dshf-note' }, t('board.transcriptEmpty'))
                : h('div', { className: 'dshf-transcript' },
                  rows.map(row => h('div', { key: row.key, className: `dshf-turn ${row.role}` },
                    h('p', { className: 'dshf-turn-text' }, row.text))))),
        h('div', { className: 'dshf-transcript-footer' },
          h('span', { className: 'dshf-transcript-note' }, t('board.transcriptHint')),
          h('span', { className: 'dshf-spacer' }),
          task.session_id ? h('button', {
            type: 'button',
            className: 'dshf-btn primary',
            onClick: onOpenSession,
          }, t('board.openSession')) : null))
    }

    function CycleStateBadge({ cycle, t }) {
      const state = cycle.state || 'idle'
      return h('span', { className: `dshf-cycle-state ${state}` }, t(`board.cycleState.${state}`))
    }

    function parseDiffStat(stat) {
      const files = []
      let summary = ''
      for (const line of stat.split('\n')) {
        if (line.trim() === '') continue
        const match = line.match(/^\s*(.+?)\s+\|\s+(.+)$/)
        if (match === null) {
          summary = line.trim()
          continue
        }
        const rest = match[2].trim()
        const counted = rest.match(/^(\d+)\s*(.*)$/)
        const changes = counted === null ? rest : counted[1]
        const graph = counted === null ? '' : counted[2]
        files.push({
          path: match[1].trim(),
          changes,
          adds: (graph.match(/\+/g) ?? []).length,
          dels: (graph.match(/-/g) ?? []).length,
        })
      }
      return { files, summary }
    }

    function DiffStat({ stat, t, limit = 0 }) {
      if (stat === '') return null
      const { files, summary } = parseDiffStat(stat)
      if (files.length === 0) return summary === '' ? null : h('p', { className: 'dshf-diff-summary' }, summary)
      const shown = limit > 0 ? files.slice(0, limit) : files
      const hidden = files.length - shown.length
      return h('div', { className: 'dshf-diff-files' },
        shown.map(file => {
          const total = file.adds + file.dels
          return h('div', { key: file.path, className: 'dshf-diff-file' },
            h('span', { className: 'dshf-diff-file-path', title: file.path }, file.path),
            total === 0 ? null : h('span', { className: 'dshf-diff-file-bar', 'aria-hidden': true },
              h('span', { className: 'add', style: { width: `${Math.round((file.adds / total) * 100)}%` } }),
              h('span', { className: 'del', style: { width: `${Math.round((file.dels / total) * 100)}%` } })),
            h('span', { className: 'dshf-diff-file-count' },
              total === 0
                ? file.changes
                : `${file.adds === 0 ? '' : `+${file.adds}`}${file.adds > 0 && file.dels > 0 ? ' ' : ''}${file.dels === 0 ? '' : `−${file.dels}`}`))
        }),
        hidden > 0 ? h('p', { className: 'dshf-diff-summary' }, t('board.moreFiles').replace('{count}', String(hidden))) : null,
        summary === '' ? null : h('p', { className: 'dshf-diff-summary' }, summary))
    }

    function DiffViewer({ diff, t }) {
      if (diff === null) return null
      if (diff.loading) return h('p', { className: 'dshf-note' }, t('board.diffLoading'))
      if (diff.error) return h('p', { className: 'dshf-error' }, diff.error)
      if (diff.diff === '') return h('p', { className: 'dshf-note' }, t('board.noDiff'))
      const lines = diff.diff.split('\n')
      if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
      let oldLine = 0
      let newLine = 0
      const rows = lines.map((line, index) => {
        const cls = diffLineClass(line)
        let oldNo = ''
        let newNo = ''
        if (cls === 'hunk') {
          const match = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
          if (match !== null) {
            oldLine = Number(match[1])
            newLine = Number(match[2])
          }
        } else if (cls === 'add') {
          newNo = String(newLine)
          newLine += 1
        } else if (cls === 'del') {
          oldNo = String(oldLine)
          oldLine += 1
        } else if (cls !== 'meta') {
          oldNo = String(oldLine)
          newNo = String(newLine)
          oldLine += 1
          newLine += 1
        }
        return { line, cls, oldNo, newNo, index }
      })
      return h('div', { className: 'dshf-diff' },
        diff.stat === '' ? null : h(DiffStat, { stat: diff.stat, t }),
        h('div', { className: 'dshf-diff-body' },
          rows.map(row => h('div', { key: row.index, className: `dshf-diff-line ${row.cls}` },
            h('span', { className: 'dshf-diff-gutter', 'aria-hidden': true },
              h('span', null, row.oldNo),
              h('span', null, row.newNo)),
            h('span', { className: 'dshf-diff-code' }, row.line)))),
        diff.truncated ? h('p', { className: 'dshf-note' }, t('board.diffTruncated')) : null)
    }

    const diffLineClass = (line) => {
      if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff --git') || line.startsWith('index ') || line.startsWith('\\')) return 'meta'
      if (/^(new file mode|deleted file mode|old mode|new mode|similarity index|rename from|rename to|Binary files)/.test(line)) return 'meta'
      if (line.startsWith('@@')) return 'hunk'
      if (line.startsWith('+')) return 'add'
      if (line.startsWith('-')) return 'del'
      return ''
    }

    function DiffModal({ task, diff, t, onClose }) {
      return h('div', {
        className: 'dshf-modal-backdrop',
        role: 'presentation',
        onClick: onClose,
      },
      h('div', {
        className: 'dshf-modal dshf-diff-modal',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('board.viewDiff'),
        tabIndex: -1,
        autoFocus: true,
        onKeyDown: event => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
            return
          }
          trapFocus(event, event.currentTarget)
        },
        onClick: event => event.stopPropagation(),
      },
      h('div', { className: 'dshf-modal-head' },
        h('div', { className: 'dshf-modal-heading' },
          h('h2', { className: 'dshf-modal-title' }, `${task.identifier || task.id.slice(0, 8)} · ${task.title}`),
          h('span', { className: 'dshf-meta' }, task.commit_hash === '' ? '' : `${t('board.commit')}: ${shortSha(task.commit_hash)}`)),
        h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('board.close'))),
      h('div', { className: 'dshf-modal-body' },
        h(DiffViewer, { diff, t }))))
    }

    function RowMenu({ t, label, actions }) {
      const [open, setOpen] = React.useState(false)
      const [pos, setPos] = React.useState(null)
      const root = React.useRef(null)
      const trigger = React.useRef(null)
      React.useEffect(() => {
        if (!open) return
        const onPointer = (event) => {
          if (root.current !== null && !root.current.contains(event.target)) setOpen(false)
        }
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          setOpen(false)
          trigger.current?.focus()
        }
        const onScroll = () => setOpen(false)
        document.addEventListener('mousedown', onPointer)
        document.addEventListener('keydown', onKey)
        window.addEventListener('scroll', onScroll, true)
        window.addEventListener('resize', onScroll)
        return () => {
          document.removeEventListener('mousedown', onPointer)
          document.removeEventListener('keydown', onKey)
          window.removeEventListener('scroll', onScroll, true)
          window.removeEventListener('resize', onScroll)
        }
      }, [open])
      const toggle = (event) => {
        event.stopPropagation()
        if (open) {
          setOpen(false)
          return
        }
        const rect = trigger.current?.getBoundingClientRect()
        if (rect === undefined) return
        const width = 220
        const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
        const top = rect.bottom + 4 + 240 > window.innerHeight ? Math.max(8, rect.top - 244) : rect.bottom + 4
        setPos({ top, left })
        setOpen(true)
      }
      return h('div', { className: 'dshf-row-menu', ref: root },
        h('button', {
          type: 'button',
          ref: trigger,
          className: 'dshf-btn dshf-icon-btn',
          'aria-haspopup': 'menu',
          'aria-expanded': open ? 'true' : 'false',
          'aria-label': label,
          title: label,
          onClick: toggle,
        }, '⋯'),
        open && pos !== null ? h('div', {
          className: 'dshf-menu dshf-row-menu-pop',
          role: 'menu',
          'aria-label': label,
          style: { position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`, width: '220px' },
        },
        actions.map(action => h('button', {
          key: action.id,
          type: 'button',
          role: 'menuitem',
          className: `dshf-menu-item${action.danger ? ' danger' : ''}`,
          onClick: (event) => { event.stopPropagation(); setOpen(false); action.onSelect() },
        }, action.label))) : null)
    }

    function TaskRow({
      task, t, sessionStatus, selected = false, showCycle = true,
      badge, badgeClass = 'idle', showSequence = false,
      draggable = false, workspaces = null, onAssign = null,
      showCommit = true, showDiff = true, showSubmitted = false, showReviewed = false, showArchived = false,
      actions = null, onSelect,
    }) {
      const options = workspaces === null ? [] : workspaces.filter(workspace => workspace.projectId === task.project_id)
      const assignable = onAssign !== null && options.length > 0 && task.status !== 'unassigned'
      return h('div', {
        className: `dshf-row${selected ? ' selected' : ''}`,
        role: 'button',
        tabIndex: 0,
        draggable,
        'aria-label': `${t('board.task')}: ${task.title}`,
        onDragStart: event => {
          if (!draggable) return
          event.dataTransfer.setData('text/plain', task.id)
          event.dataTransfer.effectAllowed = 'move'
        },
        onClick: onSelect,
        onKeyDown: (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            onSelect()
          }
        },
      },
      h('div', { className: 'dshf-row-top' },
        showSequence ? h('span', { className: 'dshf-card-id' }, String(task.sequence || '')) : null,
        h(SourceMark, { task, t }),
        h('span', { className: 'dshf-card-id' }, task.identifier || t('board.localTask')),
        h('span', { className: 'dshf-row-title' }, task.title),
        h(SessionDot, { status: sessionStatus, t }),
        h('span', { className: `dshf-badge ${badgeClass}` }, badge)),
      h('div', { className: 'dshf-row-meta' },
        showCycle ? h(CycleChip, { task, t }) : null,
        assignable
          ? h('select', {
            className: 'dshf-select',
            'aria-label': t('board.workspace'),
            value: task.workspace_id || '',
            disabled: task.turn_id !== '',
            onClick: event => event.stopPropagation(),
            onChange: event => onAssign(event.target.value),
          },
          h('option', { value: '' }, t('board.queueStatus.unassigned')),
          options.map(workspace => h('option', { key: workspace.id, value: workspace.id }, workspace.name)))
          : (task.workspaceName ? h('span', null, task.workspaceName) : null),
        showCommit ? h('span', null, `${t('board.commit')}: ${task.commit_hash === '' ? t('board.noCommit') : shortSha(task.commit_hash)}`) : null,
        showDiff && task.diff_stat !== '' ? h(DiffStat, { stat: task.diff_stat, t, limit: 6 }) : null,
        showSubmitted && task.submitted_at !== '' ? h('span', null, t('board.submittedAt').replace('{time}', formatDate(task.submitted_at))) : null,
        showReviewed && task.reviewed_at !== '' ? h('span', { className: 'dshf-ok' }, t('board.reviewedAt').replace('{time}', formatDate(task.reviewed_at))) : null,
        showArchived && task.archived_at !== '' ? h('span', null, t('board.archivedAt').replace('{time}', formatDate(task.archived_at))) : null,
        task.last_error ? h('span', { className: 'dshf-error' }, task.last_error) : null),
      h('div', { className: 'dshf-row-actions' }, actions))
    }

    function ReviewRow({ task, selected, t, sessionStatus, onSelect, onApprove, onReject, onMarkReviewed, onOpenSession, onArchive, onViewDiff, showCycle = true }) {
      const pending = task.status === 'pending_approval'
      const reviewed = task.reviewed_at !== ''
      return h(TaskRow, {
        task, t, sessionStatus, selected, showCycle,
        badge: pending ? t('board.queueStatus.pending_approval') : t('board.queueStatus.in_review'),
        badgeClass: 'review',
        showCommit: !pending,
        showDiff: !pending,
        showSubmitted: !pending,
        showReviewed: !pending,
        onSelect,
        actions: [
          h('button', {
            key: 'approve',
            type: 'button',
            className: 'dshf-btn primary',
            onClick: (event) => { event.stopPropagation(); onApprove() },
          }, pending ? t('board.approveToWork') : t('board.approve')),
          pending ? null : h('button', {
            key: 'diff',
            type: 'button',
            className: 'dshf-btn',
            onClick: (event) => { event.stopPropagation(); onViewDiff() },
          }, t('board.viewDiff')),
          h(RowMenu, {
            key: 'menu',
            t,
            label: t('board.moreActions'),
            actions: [
              ...(pending ? [] : [
                { id: 'reject', label: t('board.reject'), onSelect: onReject },
                { id: 'reviewed', label: reviewed ? t('board.unmarkReviewed') : t('board.markReviewed'), onSelect: () => onMarkReviewed(!reviewed) },
              ]),
              ...(task.session_id ? [{ id: 'session', label: t('board.openSession'), onSelect: onOpenSession }] : []),
              { id: 'archive', label: t('board.archive'), onSelect: onArchive, danger: true },
            ],
          }),
        ],
      })
    }

    function QueueRow({ task, t, sessionStatus, onSelect, onStart, onMarkDone, onAssign, onAddToTurn, inTurn, canAddToTurn, onOpenSession, onBackToReview, onArchive, workspaces, canStart, showCycle = true }) {
      const draggable = task.status === 'todo' && task.turn_id === '' && canAddToTurn && !inTurn
      const options = workspaces.filter(workspace => workspace.projectId === task.project_id)
      const [choice, setChoice] = React.useState('')
      const running = sessionStatus === undefined ? task.session_id !== null : sessionStatus.running !== false
      const needsApproval = sessionStatus?.pendingInteraction !== undefined
      const finished = task.status === 'doing' && task.session_id !== null && !running
      const badgeClass = needsApproval ? 'review'
        : finished ? 'idle'
          : task.status === 'doing' ? 'working'
            : task.status === 'blocked' ? 'blocked'
              : task.status === 'in_review' ? 'review'
                : task.status === 'done' ? 'done' : 'idle'
      const label = needsApproval ? t('board.needsApproval') : finished ? t('board.queueStatus.finished') : statusLabel(task, t)
      const actions = task.status === 'unassigned'
        ? [
          options.length === 0
            ? h('span', { key: 'note', className: 'dshf-note' }, t('board.noProject'))
            : h('select', {
              key: 'workspace',
              className: 'dshf-select',
              'aria-label': t('board.choose'),
              value: choice,
              onClick: event => event.stopPropagation(),
              onChange: event => setChoice(event.target.value),
            },
            h('option', { value: '' }, t('board.choose')),
            options.map(workspace => h('option', { key: workspace.id, value: workspace.id }, workspace.name))),
          h('button', {
            key: 'assign',
            type: 'button',
            className: 'dshf-btn primary',
            disabled: choice === '',
            onClick: (event) => { event.stopPropagation(); onAssign(choice) },
          }, t('board.assign')),
        ]
        : [
          task.status === 'blocked' && canStart && task.cycle_id !== ''
            ? h('button', {
              key: 'start',
              type: 'button',
              className: 'dshf-btn primary',
              onClick: (event) => { event.stopPropagation(); onStart() },
            }, t('board.start'))
            : null,
          task.status === 'todo' && task.turn_id === ''
            ? h('button', {
              key: 'turn',
              type: 'button',
              className: inTurn ? 'dshf-btn' : 'dshf-btn primary',
              disabled: inTurn || !canAddToTurn,
              title: !canAddToTurn && !inTurn ? t('board.turnOneWorkspace') : undefined,
              onClick: (event) => { event.stopPropagation(); onAddToTurn() },
            }, inTurn ? t('board.inTurn') : t('board.addToTurn'))
            : null,
          (task.status === 'todo' && task.turn_id === '') || task.status === 'blocked'
            ? h('button', {
              key: 'review',
              type: 'button',
              className: 'dshf-btn',
              onClick: (event) => { event.stopPropagation(); onBackToReview() },
            }, t('board.backToReview'))
            : null,
          task.status === 'blocked'
            ? h('button', {
              key: 'archive',
              type: 'button',
              className: 'dshf-btn',
              onClick: (event) => { event.stopPropagation(); onArchive() },
            }, t('board.archive'))
            : null,
          finished && !needsApproval
            ? h('button', {
              key: 'done',
              type: 'button',
              className: 'dshf-btn primary',
              onClick: (event) => { event.stopPropagation(); onMarkDone() },
            }, t('board.markDone'))
            : null,
          task.session_id ? h('button', {
            key: 'session',
            type: 'button',
            className: 'dshf-btn',
            onClick: (event) => { event.stopPropagation(); onOpenSession() },
          }, t('board.openSession')) : null,
        ]
      return h(TaskRow, {
        task, t, sessionStatus, showCycle, draggable,
        badge: label, badgeClass, showSequence: true,
        workspaces, onAssign,
        showCommit: false, showDiff: false,
        onSelect,
        actions,
      })
    }

    function DoneRow({ task, t, sessionStatus, onSelect, onOpenSession, onClose, onViewDiff, showCycle = true }) {
      return h(TaskRow, {
        task, t, sessionStatus, showCycle,
        badge: t('board.queueStatus.done'), badgeClass: 'done',
        showReviewed: true,
        onSelect,
        actions: [
          h('button', {
            key: 'diff',
            type: 'button',
            className: 'dshf-btn',
            onClick: (event) => { event.stopPropagation(); onViewDiff() },
          }, t('board.viewDiff')),
          task.session_id ? h('button', {
            key: 'session',
            type: 'button',
            className: 'dshf-btn',
            onClick: (event) => { event.stopPropagation(); onOpenSession() },
          }, t('board.openSession')) : null,
          h('button', {
            key: 'close',
            type: 'button',
            className: 'dshf-btn',
            onClick: (event) => { event.stopPropagation(); onClose() },
          }, t('board.close')),
        ],
      })
    }

    function ArchiveRow({ task, t, sessionStatus, onSelect, onOpenSession, onCancel, showCycle = true }) {
      return h(TaskRow, {
        task, t, sessionStatus, showCycle,
        badge: statusLabel(task, t), badgeClass: 'idle',
        showCommit: false, showDiff: false, showArchived: true,
        onSelect,
        actions: [
          task.status !== 'canceled'
            ? h('button', {
              key: 'cancel',
              type: 'button',
              className: 'dshf-btn danger',
              onClick: (event) => { event.stopPropagation(); onCancel() },
            }, t('board.cancelIssue'))
            : null,
          task.session_id ? h('button', {
            key: 'session',
            type: 'button',
            className: 'dshf-btn',
            onClick: (event) => { event.stopPropagation(); onOpenSession() },
          }, t('board.openSession')) : null,
        ],
      })
    }

    function InlineDetail({ t, label, value, display, type, options, onSave, disabled }) {
      const [editing, setEditing] = React.useState(false)
      const [draft, setDraft] = React.useState(value)
      const cancelled = React.useRef(false)
      React.useEffect(() => { setDraft(value) }, [value])
      const commit = (next) => {
        setEditing(false)
        if (next !== value) onSave(next)
      }
      return h('div', { className: 'dshf-detail-row' },
        h('span', { className: 'dshf-detail-label' }, label),
        editing
          ? type === 'select'
            ? h('select', {
              className: 'dshf-select dshf-inline-control',
              value: draft,
              autoFocus: true,
              onChange: event => { setDraft(event.target.value); commit(event.target.value) },
              onBlur: () => setEditing(false),
              onKeyDown: event => { if (event.key === 'Escape') { setDraft(value); setEditing(false) } },
            }, options.map(option => h('option', { key: option.value, value: option.value }, option.label)))
            : h('input', {
              className: 'dshf-input dshf-inline-control',
              type: 'number',
              min: '0',
              step: '1',
              value: draft,
              autoFocus: true,
              onChange: event => { cancelled.current = false; setDraft(event.target.value) },
              onBlur: () => {
                if (cancelled.current) {
                  cancelled.current = false
                  return
                }
                commit(draft)
              },
              onKeyDown: event => {
                if (event.key === 'Enter') event.currentTarget.blur()
                if (event.key === 'Escape') {
                  cancelled.current = true
                  setDraft(value)
                  setEditing(false)
                }
              },
            })
          : h('button', {
            type: 'button',
            className: 'dshf-detail-value dshf-inline-value',
            title: t('board.edit'),
            'aria-label': `${t('board.edit')} ${label}`,
            disabled,
            onClick: () => { cancelled.current = false; setDraft(value); setEditing(true) },
          }, display))
    }

    /** Long issue text: clamp to 8 lines, expand on demand. */
    function ClampedProse({ text, t }) {
      const [open, setOpen] = React.useState(false)
      const [overflowing, setOverflowing] = React.useState(false)
      const ref = React.useRef(null)
      React.useEffect(() => { setOpen(false) }, [text])
      React.useEffect(() => {
        const node = ref.current
        if (node === null || open) return
        setOverflowing(node.scrollHeight > node.clientHeight + 1)
      }, [text, open])
      return h('div', { className: 'dshf-section' },
        h('p', { ref, className: `dshf-prose${open ? '' : ' dshf-clamped'}` }, text),
        overflowing ? h('button', {
          type: 'button',
          className: 'dshf-more',
          'aria-expanded': open,
          onClick: () => setOpen(value => !value),
        }, open ? t('board.showLess') : t('board.showMore')) : null)
    }

    function ReviewDetail({
      task, cycle, cycles, milestones, workspaces, diff, t, busy, rejecting, rejectReason, sessionStatus, showCycle = true,
      onRejectReason, onStartReject, onCancelReject, onReject, onApprove,
      onMarkReviewed, onOpenSession, onClose, onArchive, onBackToReview, onCancelIssue, onUpdateFields, onAssign, onViewDiff,
    }) {
      const comments = Array.isArray(task.comments) ? task.comments : []
      const pending = task.status === 'pending_approval'
      const archived = task.archived_at !== ''
      const reviewed = task.reviewed_at !== ''
      const badgeClass = task.status === 'done' ? 'done' : task.status === 'blocked' ? 'blocked' : 'review'
      const badgeLabel = pending ? t('board.queueStatus.pending_approval') : statusLabel(task, t)
      const detail = (label, value) => h('div', { className: 'dshf-detail-row' },
        h('span', { className: 'dshf-detail-label' }, label),
        h('span', { className: 'dshf-detail-value' }, value))
      const cycleOptions = [
        { value: '', label: t('board.noCycle') },
        ...cycles.map(candidate => ({ value: candidate.id, label: cycleLabel(candidate, t) })),
      ]
      const milestoneOptions = [
        { value: '', label: t('board.noMilestone') },
        ...milestones.map(candidate => ({ value: candidate.id, label: candidate.name })),
      ]
      return h('div', { className: 'dshf-detail' },
        h('div', { className: 'dshf-detail-head' },
          h('div', { className: 'dshf-detail-heading' },
            h('div', { className: 'dshf-row-top' },
              h(SourceMark, { task, t }),
              h('span', { className: 'dshf-card-id' }, task.identifier || t('board.localTask')),
              h(SessionDot, { status: sessionStatus, t }),
              h('span', { className: `dshf-badge ${badgeClass}` }, badgeLabel)),
            h('h2', { className: 'dshf-detail-title' }, task.title),
            h('div', { className: 'dshf-row-meta' },
              showCycle ? h(CycleChip, { task, t }) : null,
              task.workspaceName ? h('span', null, task.workspaceName) : null,
              task.submitted_at === '' ? null : h('span', null, t('board.submittedAt').replace('{time}', formatDate(task.submitted_at))),
              reviewed ? h('span', { className: 'dshf-ok' }, t('board.reviewed')) : null)),
          h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('board.close'))),
        h('div', { className: 'dshf-detail-body' },
          h('section', { className: 'dshf-section' },
            h('h3', { className: 'dshf-section-title' }, t('board.details')),
            h('div', { className: 'dshf-details' },
              detail(t('board.status'), badgeLabel),
              h(InlineDetail, {
                t,
                label: t('board.workspace'),
                value: task.workspace_id || '',
                display: task.workspaceName || t('board.queueStatus.unassigned'),
                type: 'select',
                options: workspaces
                  .filter(workspace => workspace.projectId === task.project_id)
                  .map(workspace => ({ value: workspace.id, label: workspace.name })),
                disabled: busy || task.turn_id !== '',
                onSave: value => onAssign(value),
              }),
              Array.isArray(task.labels) && task.labels.length > 0 ? detail(t('board.labels'), task.labels.join(', ')) : null,
              h(InlineDetail, {
                t,
                label: t('board.cycle'),
                value: task.cycle_id || '',
                display: cycleNumberOf(task) !== '' ? `#${cycleNumberOf(task)}${task.cycle_name === '' ? '' : ` · ${task.cycle_name}`}` : (task.cycle_name || t('board.noCycle')),
                type: 'select',
                options: cycleOptions,
                disabled: busy,
                onSave: value => onUpdateFields({ cycleId: value }),
              }),
              h(InlineDetail, {
                t,
                label: t('board.points'),
                value: task.estimate ? String(task.estimate) : '',
                display: task.estimate ? String(task.estimate) : t('board.noPoints'),
                type: 'number',
                disabled: busy,
                onSave: value => onUpdateFields({ estimate: Number(value) }),
              }),
              h(InlineDetail, {
                t,
                label: t('board.milestone'),
                value: task.milestone_id || '',
                display: task.milestone_name || t('board.noMilestone'),
                type: 'select',
                options: milestoneOptions,
                disabled: busy,
                onSave: value => onUpdateFields({ milestoneId: value }),
              }),
              pending ? null : detail(t('board.commit'), task.commit_hash === '' ? t('board.noCommit') : shortSha(task.commit_hash)),
              pending ? null : detail(t('board.cycleBranch'), cycle?.branch || '—'),
              pending ? null : detail(t('board.cycleBase'), cycle?.baseBranch || '—'),
              pending ? null : detail(t('board.cycleWorktree'), cycle?.worktreePath || '—'))),
          task.submit_summary === '' ? null : h('section', { className: 'dshf-section' },
            h('h3', { className: 'dshf-section-title' }, t('board.summary')),
            h('p', { className: 'dshf-prose' }, task.submit_summary)),
          task.review_reason === '' ? null : h('section', { className: 'dshf-section' },
            h('h3', { className: 'dshf-section-title' }, t('board.rejectReason')),
            h('p', { className: 'dshf-prose' }, task.review_reason)),
          task.last_error === '' ? null : h('section', { className: 'dshf-section' },
            h('h3', { className: 'dshf-section-title' }, t('board.blockedReason')),
            h('p', { className: 'dshf-error' }, task.last_error)),
          h('section', { className: 'dshf-section' },
            h('h3', { className: 'dshf-section-title' }, t('board.description')),
            h(ClampedProse, { text: task.description || t('board.noDescription'), t })),
          h('section', { className: 'dshf-section' },
            h('h3', { className: 'dshf-section-title' }, t('board.comments')),
            comments.length === 0
              ? h('p', { className: 'dshf-prose' }, t('board.noComments'))
              : comments.map(comment => h('div', { key: comment.id, className: 'dshf-comment' },
                h('span', { className: 'dshf-comment-head' },
                  [comment.author || 'Fashlight', comment.createdAt ? new Date(comment.createdAt).toLocaleString() : ''].filter(Boolean).join(' · ')),
                h(ClampedProse, { text: comment.body, t })))),
          pending ? null : h('section', { className: 'dshf-section' },
            h('div', { className: 'dshf-turn-head' },
              h('h3', { className: 'dshf-section-title' }, t('board.diff')),
              h('span', { className: 'dshf-spacer' }),
              h('button', { type: 'button', className: 'dshf-btn', onClick: onViewDiff }, t('board.viewDiff'))),
            h(DiffViewer, { diff, t })),
          archived
            ? h('div', { className: 'dshf-row-actions' },
              task.status !== 'canceled'
                ? h('button', { type: 'button', className: 'dshf-btn danger', disabled: busy, onClick: onCancelIssue }, t('board.cancelIssue'))
                : null,
              task.session_id ? h('button', {
                type: 'button',
                className: 'dshf-btn',
                onClick: onOpenSession,
              }, t('board.openSession')) : null)
            : pending
            ? h('div', { className: 'dshf-row-actions' },
              h('button', { type: 'button', className: 'dshf-btn primary', disabled: busy, onClick: onApprove }, t('board.approveToWork')),
              h('button', { type: 'button', className: 'dshf-btn', disabled: busy, onClick: onArchive }, t('board.archive')),
              task.session_id ? h('button', {
                type: 'button',
                className: 'dshf-btn',
                onClick: onOpenSession,
              }, t('board.openSession')) : null)
            : rejecting
              ? h('div', { className: 'dshf-reject' },
                h('label', { className: 'dshf-field' },
                  h('span', { className: 'dshf-label' }, t('board.rejectReason')),
                  h('textarea', {
                    className: 'dshf-textarea',
                    value: rejectReason,
                    autoFocus: true,
                    placeholder: t('board.rejectPlaceholder'),
                    onChange: event => onRejectReason(event.target.value),
                  })),
                h('div', { className: 'dshf-row-actions' },
                  h('button', { type: 'button', className: 'dshf-btn', disabled: busy, onClick: onReject }, t('board.sendBack')),
                  h('button', { type: 'button', className: 'dshf-btn', onClick: onCancelReject }, t('board.cancel'))))
              : h('div', { className: 'dshf-row-actions' },
                task.status === 'in_review'
                  ? h('button', { type: 'button', className: 'dshf-btn primary', disabled: busy, onClick: onApprove }, t('board.approve'))
                  : null,
                task.status === 'in_review'
                  ? h('button', { type: 'button', className: 'dshf-btn', disabled: busy, onClick: onStartReject }, t('board.reject'))
                  : null,
                task.status === 'in_review'
                  ? h('button', { type: 'button', className: 'dshf-btn', disabled: busy, onClick: onArchive }, t('board.archive'))
                  : null,
                task.status === 'blocked'
                  ? h('button', { type: 'button', className: 'dshf-btn', disabled: busy, onClick: onBackToReview }, t('board.backToReview'))
                  : null,
                task.status === 'blocked'
                  ? h('button', { type: 'button', className: 'dshf-btn', disabled: busy, onClick: onArchive }, t('board.archive'))
                  : null,
                h('button', {
                  type: 'button',
                  className: 'dshf-btn',
                  disabled: busy,
                  onClick: () => onMarkReviewed(!reviewed),
                }, reviewed ? t('board.unmarkReviewed') : t('board.markReviewed')),
                task.session_id ? h('button', {
                  type: 'button',
                  className: 'dshf-btn',
                  onClick: onOpenSession,
                }, t('board.openSession')) : null)))
    }

    /** One workspace per task. A board with more than two gets a searchable picker. */
    function WorkspacePicker({ t, workspaces, value, onChange }) {
      const [query, setQuery] = React.useState('')
      if (workspaces.length <= 2) {
        return h('select', {
          className: 'dshf-input',
          value,
          onChange: event => onChange(event.target.value),
        },
        workspaces.length === 0 ? h('option', { value: '' }, t('board.noWorkspaces')) : null,
        workspaces.map(workspace => h('option', { key: workspace.id, value: workspace.id }, workspace.name)))
      }
      const needle = query.trim().toLowerCase()
      const filtered = needle === '' ? workspaces : workspaces.filter(workspace =>
        `${workspace.name} ${workspace.path}`.toLowerCase().includes(needle))
      return h('div', { className: 'dshf-picker' },
        h('input', {
          className: 'dshf-input',
          value: query,
          placeholder: t('board.searchWorkspace'),
          'aria-label': t('board.searchWorkspace'),
          onChange: event => setQuery(event.target.value),
        }),
        h('div', { className: 'dshf-picker-list', role: 'radiogroup', 'aria-label': t('board.workspace') },
          filtered.length === 0 ? h('p', { className: 'dshf-settings-note' }, t('board.noWorkspaces')) : null,
          filtered.map(workspace => h('button', {
            key: workspace.id,
            type: 'button',
            role: 'radio',
            'aria-checked': value === workspace.id,
            className: `dshf-picker-row${value === workspace.id ? ' selected' : ''}`,
            onClick: () => onChange(workspace.id),
          },
          h('span', { className: 'dshf-picker-name' }, workspace.name),
          h('span', { className: 'dshf-picker-path' }, workspace.path)))))
    }

    function CreateTaskModal({ t, boardId, projects, cycles, milestones, workspaces, defaultCycleId, onClose, onCreated }) {
      const [title, setTitle] = React.useState('')
      const [description, setDescription] = React.useState('')
      const [workspaceId, setWorkspaceId] = React.useState(workspaces[0]?.id ?? '')
      const [projectId, setProjectId] = React.useState(projects[0]?.id ?? '')
      const [cycleId, setCycleId] = React.useState(defaultCycleId ?? '')
      const [milestoneId, setMilestoneId] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')

      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      const submit = async () => {
        if (title.trim() === '') {
          setError(t('board.titleRequired'))
          return
        }
        if (workspaceId === '') {
          setError(t('board.workspaceRequired'))
          return
        }
        setBusy(true)
        setError('')
        try {
          const cycle = cycles.find(candidate => candidate.id === cycleId)
          const milestone = milestones.find(candidate => candidate.id === milestoneId)
          const payload = await post({
            op: 'createTask',
            task: { boardId, title: title.trim(), description, projectId, workspaceId, cycle, milestone },
          })
          if (payload.ok !== true) {
            setError(payload.error || t('board.createError'))
            return
          }
          onCreated()
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setBusy(false)
        }
      }

      return h('div', {
        className: 'dshf-modal-backdrop',
        role: 'presentation',
        onClick: onClose,
      },
      h('div', {
        className: 'dshf-modal',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('board.createTitle'),
        tabIndex: -1,
        autoFocus: true,
        onKeyDown: event => trapFocus(event, event.currentTarget),
        onClick: event => event.stopPropagation(),
      },
      h('div', { className: 'dshf-modal-head' },
        h('div', { className: 'dshf-modal-heading' },
          h('h2', { className: 'dshf-modal-title' }, t('board.createTitle'))),
        h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('board.close'))),
      h('div', { className: 'dshf-modal-body' },
        h('div', { className: 'dshf-form' },
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.taskTitle')),
            h('input', {
              className: 'dshf-input',
              value: title,
              autoFocus: true,
              placeholder: t('board.taskTitlePlaceholder'),
              onChange: event => setTitle(event.target.value),
            })),
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.taskDescription')),
            h('textarea', {
              className: 'dshf-textarea',
              value: description,
              placeholder: t('board.taskDescriptionPlaceholder'),
              onChange: event => setDescription(event.target.value),
            })),
          h('div', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.workspace')),
            h(WorkspacePicker, { t, workspaces, value: workspaceId, onChange: setWorkspaceId })),
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.project')),
            h('select', {
              className: 'dshf-input',
              value: projectId,
              onChange: event => setProjectId(event.target.value),
            },
            h('option', { value: '' }, t('board.noProject')),
            projects.map(project => h('option', { key: project.id, value: project.id }, project.name)))),
          h('div', { className: 'dshf-inline' },
            h('label', { className: 'dshf-field' },
              h('span', { className: 'dshf-label' }, t('board.cycle')),
              h('select', {
                className: 'dshf-input',
                value: cycleId,
                onChange: event => setCycleId(event.target.value),
              },
              h('option', { value: '' }, t('board.noCycle')),
              cycles.map(cycle => h('option', { key: cycle.id, value: cycle.id }, cycleLabel(cycle, t))))),
            h('label', { className: 'dshf-field' },
              h('span', { className: 'dshf-label' }, t('board.milestone')),
              h('select', {
                className: 'dshf-input',
                value: milestoneId,
                onChange: event => setMilestoneId(event.target.value),
              },
              h('option', { value: '' }, t('board.noMilestone')),
              milestones.map(milestone => h('option', { key: milestone.id, value: milestone.id }, milestone.name))))),
          error !== '' ? h('p', { className: 'dshf-error' }, error) : null,
          h('div', { className: 'dshf-modal-actions' },
            h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('board.cancel')),
            h('button', { type: 'button', className: 'dshf-btn primary', disabled: busy, onClick: () => { void submit() } }, t('board.create')))))))
    }

    function CycleEditModal({ t, boardId, cycle, onClose, onSaved }) {
      const creating = cycle === null
      const [name, setName] = React.useState(cycle?.name ?? '')
      const [startsAt, setStartsAt] = React.useState(dateInputValue(cycle?.startsAt ?? ''))
      const [endsAt, setEndsAt] = React.useState(dateInputValue(cycle?.endsAt ?? ''))
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')

      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      const submit = async () => {
        if (name.trim() === '') {
          setError(t('board.cycleNameRequired'))
          return
        }
        if (startsAt !== '' && endsAt !== '' && endsAt < startsAt) {
          setError(t('board.invalidDates'))
          return
        }
        setBusy(true)
        setError('')
        try {
          const payload = await post({
            op: creating ? 'createCycle' : 'updateCycle',
            cycle: creating
              ? { boardId, name: name.trim(), startsAt, endsAt }
              : { id: cycle.id, name: name.trim(), startsAt, endsAt },
          })
          if (payload.ok !== true) {
            setError(payload.error || t('board.actionError'))
            return
          }
          onSaved()
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setBusy(false)
        }
      }

      return h('div', {
        className: 'dshf-modal-backdrop',
        role: 'presentation',
        onClick: onClose,
      },
      h('div', {
        className: 'dshf-modal',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': creating ? t('board.newCycle') : t('board.editCycleTitle'),
        tabIndex: -1,
        autoFocus: true,
        onKeyDown: event => trapFocus(event, event.currentTarget),
        onClick: event => event.stopPropagation(),
      },
      h('div', { className: 'dshf-modal-head' },
        h('div', { className: 'dshf-modal-heading' },
          h('h2', { className: 'dshf-modal-title' }, creating ? t('board.newCycle') : t('board.editCycleTitle'))),
        h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('board.close'))),
      h('div', { className: 'dshf-modal-body' },
        h('div', { className: 'dshf-form' },
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.cycleName')),
            h('input', {
              className: 'dshf-input',
              value: name,
              autoFocus: true,
              onChange: event => setName(event.target.value),
            })),
          h('div', { className: 'dshf-inline' },
            h('label', { className: 'dshf-field' },
              h('span', { className: 'dshf-label' }, t('board.cycleStarts')),
              h('input', {
                className: 'dshf-input',
                type: 'date',
                value: startsAt,
                onChange: event => setStartsAt(event.target.value),
              })),
            h('label', { className: 'dshf-field' },
              h('span', { className: 'dshf-label' }, t('board.cycleEnds')),
              h('input', {
                className: 'dshf-input',
                type: 'date',
                value: endsAt,
                onChange: event => setEndsAt(event.target.value),
              }))),
          error !== '' ? h('p', { className: 'dshf-error' }, error) : null,
          h('div', { className: 'dshf-modal-actions' },
            h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('board.cancel')),
            h('button', { type: 'button', className: 'dshf-btn primary', disabled: busy, onClick: () => { void submit() } }, t('board.save')))))))
    }

    function ProjectRow({ t, project, busy, onSave, onRemove }) {
      const [name, setName] = React.useState(project.name)
      const [description, setDescription] = React.useState(project.description ?? '')
      const dirty = name.trim() !== project.name || description !== (project.description ?? '')
      return h('div', { className: 'dshf-settings-card' },
        h('div', { className: 'dshf-settings-grid' },
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.projectName')),
            h('input', { className: 'dshf-input', value: name, onChange: event => setName(event.target.value) })),
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.projectDescription')),
            h('input', { className: 'dshf-input', value: description, onChange: event => setDescription(event.target.value) }))),
        h('div', { className: 'dshf-settings-actions' },
          h('button', {
            type: 'button',
            className: 'dshf-btn primary',
            disabled: busy || name.trim() === '' || !dirty,
            onClick: () => onSave({ id: project.id, name: name.trim(), description }),
          }, t('board.save')),
          h('span', { className: 'dshf-spacer' }),
          h('button', { type: 'button', className: 'dshf-btn danger', disabled: busy, onClick: onRemove }, t('board.remove'))))
    }

    function AddProjectForm({ t, busy, onAdd, onCancel }) {
      const [name, setName] = React.useState('')
      const [description, setDescription] = React.useState('')
      const [error, setError] = React.useState('')
      const submit = async () => {
        if (name.trim() === '') {
          setError(t('board.projectNameRequired'))
          return
        }
        const ok = await onAdd({ name: name.trim(), description: description.trim() })
        if (ok) {
          setName('')
          setDescription('')
        }
      }
      return h('div', { className: 'dshf-settings-card' },
        h('div', { className: 'dshf-settings-grid' },
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.projectName')),
            h('input', { className: 'dshf-input', value: name, onChange: event => setName(event.target.value) })),
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.projectDescription')),
            h('input', { className: 'dshf-input', value: description, onChange: event => setDescription(event.target.value) }))),
        error !== '' ? h('p', { className: 'dshf-error' }, error) : null,
        h('div', { className: 'dshf-settings-actions' },
          h('button', { type: 'button', className: 'dshf-btn primary', disabled: busy, onClick: () => { void submit() } }, t('board.add')),
          h('button', { type: 'button', className: 'dshf-btn', onClick: onCancel }, t('board.cancel'))))
    }

    function BoardRow({ t, board, dshWorkspaces, busy, onSave, onRemove, onAddWorkspace, onRemoveWorkspace }) {
      const [open, setOpen] = React.useState(false)
      const [adding, setAdding] = React.useState(false)
      const [name, setName] = React.useState(board.name)
      const [mode, setMode] = React.useState('new')
      const [path, setPath] = React.useState('')
      const [baseBranch, setBaseBranch] = React.useState('')
      const [workspaceId, setWorkspaceId] = React.useState('')
      const existing = (dshWorkspaces.items ?? []).filter(workspace =>
        !board.workspaces.some(link => link.path === workspace.path))
      const picked = existing.find(workspace => workspace.workspaceId === workspaceId)
      const addWorkspace = async () => {
        const chosenPath = mode === 'new' ? path.trim() : (picked?.path ?? '')
        if (chosenPath === '') return
        const ok = await onAddWorkspace({
          boardId: board.id,
          workspace: {
            name: mode === 'existing' ? (picked?.title || '') : '',
            path: chosenPath,
            baseBranch: baseBranch.trim(),
          },
        })
        if (!ok) return
        setPath('')
        setBaseBranch('')
        setWorkspaceId('')
        setAdding(false)
      }
      return h('div', { className: 'dshf-row-card' },
        h('button', {
          type: 'button',
          className: 'dshf-row-card-head',
          'aria-expanded': open,
          onClick: () => setOpen(value => !value),
        },
        h('span', { className: 'dshf-row-card-main' },
          h('span', { className: 'dshf-row-card-title' }, board.name),
          h('span', { className: 'dshf-row-card-meta' },
            t('board.workspaceCount').replace('{count}', String(board.workspaces.length)))),
        h('span', { className: 'dshf-row-card-caret', 'aria-hidden': true }, open ? '▴' : '▾')),
        open ? h('div', { className: 'dshf-row-card-body' },
          h('div', { className: 'dshf-settings-grid' },
            h('label', { className: 'dshf-field' },
              h('span', { className: 'dshf-label' }, t('board.boardName')),
              h('input', { className: 'dshf-input', value: name, onChange: event => setName(event.target.value) }))),
          h('div', { className: 'dshf-settings-actions' },
            h('button', {
              type: 'button',
              className: 'dshf-btn primary',
              disabled: busy || name.trim() === '' || name.trim() === board.name,
              onClick: () => onSave({ id: board.id, name: name.trim() }),
            }, t('board.save')),
            h('span', { className: 'dshf-spacer' }),
            h('button', { type: 'button', className: 'dshf-btn danger', disabled: busy, onClick: onRemove }, t('board.remove'))),
          h('div', { className: 'dshf-settings-list' },
            board.workspaces.length === 0 ? h('p', { className: 'dshf-settings-note' }, t('board.noWorkspaces')) : null,
            board.workspaces.map(workspace => h('div', { key: workspace.id, className: 'dshf-workspace-row' },
              h('span', { className: 'dshf-workspace-name' }, workspace.name),
              h('span', { className: 'dshf-meta' }, `${workspace.path}${workspace.baseBranch === '' ? '' : ` · ${workspace.baseBranch}`}`),
              h('button', {
                type: 'button',
                className: 'dshf-btn',
                disabled: busy,
                onClick: () => onRemoveWorkspace({ boardId: board.id, id: workspace.id }),
              }, t('board.remove'))))),
          adding
            ? h('div', { className: 'dshf-settings-card' },
              h('div', { className: 'dshf-modes', role: 'group', 'aria-label': t('board.addWorkspace') },
                h('button', {
                  type: 'button',
                  className: `dshf-btn${mode === 'new' ? ' active' : ''}`,
                  'aria-pressed': mode === 'new',
                  onClick: () => setMode('new'),
                }, t('board.newWorkspace')),
                h('button', {
                  type: 'button',
                  className: `dshf-btn${mode === 'existing' ? ' active' : ''}`,
                  'aria-pressed': mode === 'existing',
                  onClick: () => setMode('existing'),
                }, t('board.existingWorkspace'))),
              mode === 'new'
                ? h('div', { className: 'dshf-inline' },
                  h('input', {
                    className: 'dshf-input',
                    value: path,
                    placeholder: '/Users/me/project',
                    onChange: event => setPath(event.target.value),
                  }),
                  h('button', {
                    type: 'button',
                    className: 'dshf-btn',
                    onClick: async () => {
                      const chosen = await uiWorkspace?.pickDirectory()
                      if (typeof chosen === 'string') setPath(chosen)
                    },
                  }, t('board.browse')))
                : h('select', {
                  className: 'dshf-input',
                  value: workspaceId,
                  onChange: event => setWorkspaceId(event.target.value),
                },
                h('option', { value: '' }, t('board.chooseWorkspace')),
                existing.map(workspace => h('option', { key: workspace.workspaceId, value: workspace.workspaceId }, `${workspace.title} — ${workspace.path}`))),
              h('div', { className: 'dshf-inline' },
                h('label', { className: 'dshf-field' },
                  h('span', { className: 'dshf-label' }, t('board.baseBranch')),
                  h('input', { className: 'dshf-input', value: baseBranch, placeholder: 'main', onChange: event => setBaseBranch(event.target.value) }))),
              h('div', { className: 'dshf-settings-actions' },
                h('button', {
                  type: 'button',
                  className: 'dshf-btn primary',
                  disabled: busy || (mode === 'new' ? path.trim() === '' : picked === undefined),
                  onClick: () => { void addWorkspace() },
                }, t('board.add')),
                h('button', { type: 'button', className: 'dshf-btn', onClick: () => setAdding(false) }, t('board.cancel'))))
            : h('div', { className: 'dshf-settings-actions' },
              h('button', { type: 'button', className: 'dshf-btn', onClick: () => setAdding(true) }, t('board.addWorkspace')))) : null)
    }

    function AddBoardForm({ t, busy, onAdd, onCancel }) {
      const [name, setName] = React.useState('')
      const [error, setError] = React.useState('')
      const submit = async () => {
        if (name.trim() === '') {
          setError(t('board.nameRequired'))
          return
        }
        const ok = await onAdd({ name: name.trim() })
        if (ok) setName('')
      }
      return h('div', { className: 'dshf-settings-card' },
        h('div', { className: 'dshf-settings-grid' },
          h('label', { className: 'dshf-field' },
            h('span', { className: 'dshf-label' }, t('board.boardName')),
            h('input', { className: 'dshf-input', value: name, onChange: event => setName(event.target.value) }))),
        error !== '' ? h('p', { className: 'dshf-error' }, error) : null,
        h('div', { className: 'dshf-settings-actions' },
          h('button', { type: 'button', className: 'dshf-btn primary', disabled: busy, onClick: () => { void submit() } }, t('board.add')),
          h('button', { type: 'button', className: 'dshf-btn', onClick: onCancel }, t('board.cancel'))))
    }

    function GeneralForm({ t, config, busy, onSave }) {
      const [promptTemplate, setPromptTemplate] = React.useState(config.promptTemplate ?? '')
      return h('div', { className: 'dshf-settings-card' },
        h('label', { className: 'dshf-field' },
          h('span', { className: 'dshf-label' }, t('board.prompt')),
          h('span', { className: 'dshf-hint' }, t('board.promptHint')),
          h('textarea', {
            className: 'dshf-textarea',
            value: promptTemplate,
            onChange: event => setPromptTemplate(event.target.value),
          })),
        h('div', { className: 'dshf-settings-actions' },
          h('button', {
            type: 'button',
            className: 'dshf-btn primary',
            disabled: busy,
            onClick: () => onSave({ promptTemplate }),
          }, t('board.save'))))
    }

    function SettingsModal({ t, data, onClose, onChanged }) {
      const dshWorkspaces = useDshWorkspaces()
      const [tab, setTab] = React.useState('setup')
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState('')
      const [error, setError] = React.useState('')
      const [addingProject, setAddingProject] = React.useState(false)
      const [addingBoard, setAddingBoard] = React.useState(false)
      const [confirm, setConfirm] = React.useState(null)

      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])

      const boards = data?.boards ?? []
      const projects = data?.projects ?? []

      const run = async (body, message) => {
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const payload = await post(body)
          if (payload.ok !== true) {
            setError(payload.error || t('board.actionError'))
            return null
          }
          onChanged()
          if (message !== undefined) setNotice(message)
          return payload
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
          return null
        } finally {
          setBusy(false)
        }
      }

      const addProject = async input => {
        const payload = await run({ op: 'createProject', project: input }, t('board.projectAdded'))
        if (payload !== null) setAddingProject(false)
        return payload !== null
      }

      const addBoard = async input => {
        const payload = await run({ op: 'addBoard', board: input }, t('board.boardAdded'))
        if (payload !== null) setAddingBoard(false)
        return payload !== null
      }

      const ask = (message, action) => setConfirm({ message, action })

      const tabButton = (key, label) => h('button', {
        type: 'button',
        className: `dshf-tab${tab === key ? ' active' : ''}`,
        'aria-pressed': tab === key,
        onClick: () => setTab(key),
      }, label)

      const boardsSection = h('section', { className: 'dshf-settings-group' },
        h('div', { className: 'dshf-settings-group-head' },
          h('h3', { className: 'dshf-settings-group-title' }, t('board.boards')),
          h('button', {
            type: 'button',
            className: 'dshf-btn',
            onClick: () => setAddingBoard(value => !value),
          }, addingBoard ? t('board.cancel') : `+ ${t('board.newBoard')}`)),
        boards.length === 0 ? h('p', { className: 'dshf-settings-note' }, t('board.noBoards')) : null,
        boards.map(board => h(BoardRow, {
          key: board.id,
          t,
          board,
          dshWorkspaces,
          busy,
          onSave: input => { void run({ op: 'saveBoard', board: input }, t('board.saved')) },
          onRemove: () => ask(
            t('board.removeBoardConfirm').replace('{name}', board.name),
            () => { void run({ op: 'removeBoard', id: board.id }, t('board.boardRemoved')) },
          ),
          onAddWorkspace: input => run({ op: 'addWorkspace', ...input }, t('board.workspaceAdded')),
          onRemoveWorkspace: input => ask(
            t('board.removeWorkspaceConfirm').replace('{name}', board.name),
            () => { void run({ op: 'removeWorkspace', ...input }, t('board.workspaceRemoved')) },
          ),
        })),
        addingBoard ? h(AddBoardForm, {
          t,
          busy,
          onAdd: addBoard,
          onCancel: () => setAddingBoard(false),
        }) : null)

      const projectsSection = h('section', { className: 'dshf-settings-group' },
        h('div', { className: 'dshf-settings-group-head' },
          h('h3', { className: 'dshf-settings-group-title' }, t('board.projects')),
          h('button', {
            type: 'button',
            className: 'dshf-btn',
            onClick: () => setAddingProject(value => !value),
          }, addingProject ? t('board.cancel') : `+ ${t('board.newProject')}`)),
        projects.length === 0 ? h('p', { className: 'dshf-settings-note' }, t('board.noProjects')) : null,
        projects.map(project => h(ProjectRow, {
          key: project.id,
          t,
          project,
          busy,
          onSave: input => { void run({ op: 'updateProject', project: input }, t('board.saved')) },
          onRemove: () => ask(
            t('board.removeProjectConfirm').replace('{name}', project.name),
            () => { void run({ op: 'removeProject', id: project.id }, t('board.projectRemoved')) },
          ),
        })),
        addingProject ? h(AddProjectForm, {
          t,
          busy,
          onAdd: addProject,
          onCancel: () => setAddingProject(false),
        }) : null)

      return h('div', {
        className: 'dshf-modal-backdrop',
        role: 'presentation',
        onClick: onClose,
      },
      h('div', {
        className: 'dshf-modal dshf-settings-modal',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('board.settingsTitle'),
        tabIndex: -1,
        autoFocus: true,
        onKeyDown: event => trapFocus(event, event.currentTarget),
        onClick: event => event.stopPropagation(),
      },
      h('div', { className: 'dshf-modal-head' },
        h('div', { className: 'dshf-modal-heading' },
          h('h2', { className: 'dshf-modal-title' }, t('board.settingsTitle'))),
        h('button', { type: 'button', className: 'dshf-btn', onClick: onClose }, t('board.close'))),
      h('div', { className: 'dshf-modal-body' },
        h('div', { className: 'dshf-settings-tabs', role: 'group', 'aria-label': t('board.settingsTitle') },
          tabButton('setup', t('board.boardsAndProjects')),
          tabButton('general', t('board.general'))),
        error !== '' ? h('p', { className: 'dshf-error' }, error) : null,
        notice !== '' ? h('p', { className: 'dshf-ok' }, notice) : null,
        confirm !== null
          ? h('div', { className: 'dshf-confirm', role: 'alertdialog' },
            h('span', null, confirm.message),
            h('button', {
              type: 'button',
              className: 'dshf-btn danger',
              disabled: busy,
              onClick: () => {
                const action = confirm.action
                setConfirm(null)
                action()
              },
            }, t('board.confirm')),
            h('button', { type: 'button', className: 'dshf-btn', onClick: () => setConfirm(null) }, t('board.cancel')))
          : null,
        tab === 'setup'
          ? h('div', { className: 'dshf-settings-list' }, boardsSection, projectsSection)
          : h(GeneralForm, {
            t,
            config: data?.config ?? { promptTemplate: '' },
            busy,
            onSave: input => { void run({ op: 'saveConfig', config: input }, t('board.settingsSaved')) },
          }))))
    }

    function BoardSwitcher({ boards, selected, onSelect, t }) {
      const [open, setOpen] = React.useState(false)
      const root = React.useRef(null)
      const trigger = React.useRef(null)
      const menu = React.useRef(null)
      const items = () => Array.from(menu.current?.querySelectorAll('[role="menuitemradio"]') ?? [])
      React.useEffect(() => {
        if (!open) return
        const onPointer = (event) => {
          if (root.current !== null && !root.current.contains(event.target)) setOpen(false)
        }
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          setOpen(false)
          trigger.current?.focus()
        }
        document.addEventListener('mousedown', onPointer)
        document.addEventListener('keydown', onKey)
        const checked = items().find(item => item.getAttribute('aria-checked') === 'true')
        ;(checked ?? items()[0])?.focus()
        return () => {
          document.removeEventListener('mousedown', onPointer)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])
      const onMenuKey = (event) => {
        const list = items()
        if (list.length === 0) return
        const index = list.indexOf(document.activeElement)
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const step = event.key === 'ArrowDown' ? 1 : -1
          list[(index + step + list.length) % list.length]?.focus()
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          list[event.key === 'Home' ? 0 : list.length - 1]?.focus()
        }
      }
      const name = selected?.name ?? t('board.board')
      const initial = (Array.from(name.trim())[0] ?? '?').toUpperCase()
      return h('div', { className: 'dshf-switcher', ref: root },
        h('button', {
          type: 'button',
          ref: trigger,
          className: 'dshf-identity',
          'aria-haspopup': 'menu',
          'aria-expanded': open ? 'true' : 'false',
          title: t('board.changeBoard'),
          onClick: () => setOpen(value => !value),
        },
        h('span', { className: 'dshf-avatar', 'aria-hidden': true }, initial),
        h('span', { className: 'dshf-identity-name' }, name),
        h('svg', {
          className: 'dshf-identity-caret', viewBox: '0 0 12 12', width: 12, height: 12,
          fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', 'aria-hidden': true,
        }, h('path', { d: 'M3 4.5 6 7.5 9 4.5' }))),
        open ? h('div', { className: 'dshf-menu', role: 'menu', ref: menu, 'aria-label': t('board.board'), onKeyDown: onMenuKey },
          boards.map(board => h('button', {
            key: board.id,
            type: 'button',
            role: 'menuitemradio',
            'aria-checked': board.id === selected?.id ? 'true' : 'false',
            className: 'dshf-menu-item',
            onClick: () => { setOpen(false); trigger.current?.focus(); onSelect(board.id) },
          },
          h('span', { className: 'dshf-menu-check', 'aria-hidden': true }, board.id === selected?.id ? '✓' : ''),
          h('span', { className: 'dshf-identity-name' }, board.name)))) : null)
    }

    function Board({ t, useSessionStatus }) {
      const { data, error, setError, refresh } = useBoard()
      const [busy, setBusy] = React.useState(false)
      const [tab, setTab] = React.useState('review')
      const [cycleId, setCycleId] = React.useState('all')
      const [cycleTouched, setCycleTouched] = React.useState(false)
      const [selectedId, setSelectedId] = React.useState(null)
      const [diffModalTaskId, setDiffModalTaskId] = React.useState(null)
      const [sessionView, setSessionView] = React.useState(null)
      const [autoSelected, setAutoSelected] = React.useState(false)
      const [diff, setDiff] = React.useState(null)
      const [rejecting, setRejecting] = React.useState(null)
      const [rejectReason, setRejectReason] = React.useState('')
      const [confirm, setConfirm] = React.useState(null)
      const [creating, setCreating] = React.useState(false)
      const [creatingCycle, setCreatingCycle] = React.useState(false)
      const [editingCycle, setEditingCycle] = React.useState(false)
      const [notice, setNotice] = React.useState('')
      const [turnNote, setTurnNote] = React.useState('')
      const [turnNoteTouched, setTurnNoteTouched] = React.useState(false)
      const [turnTaskIds, setTurnTaskIds] = React.useState([])
      const [dragOverTurn, setDragOverTurn] = React.useState(false)
      const useStatus = useSessionStatus ?? (() => null)
      const statuses = useStatus(state => state)

      const tasks = data?.tasks ?? []
      const cycles = data?.cycles ?? []
      const turns = data?.turns ?? []
      const boards = data?.boards ?? []
      const [selectedBoardId, setSelectedBoardId] = React.useState(() => {
        try {
          return window.localStorage.getItem('dsh-fashlight:board') ?? ''
        } catch {
          return ''
        }
      })
      const [settingsOpen, setSettingsOpen] = React.useState(false)
      const selectedBoard = boards.find(board => board.id === selectedBoardId) ?? boards[0] ?? null
      const boardTasks = selectedBoard === null ? [] : tasks.filter(task => task.board_id === selectedBoard.id)
      const boardCycles = selectedBoard === null ? [] : cycles.filter(cycle => cycle.boardId === selectedBoard.id)
      const boardTurns = selectedBoard === null ? [] : turns.filter(turn => turn.boardId === selectedBoard.id)
      const workspaces = selectedBoard?.workspaces ?? []
      const selectedCycle = cycleId === 'all' ? null : (boardCycles.find(cycle => cycle.id === cycleId) ?? null)
      const activeCycle = boardCycles.find(cycle => cycle.state === 'active') ?? null
      const workingCycle = selectedCycle ?? activeCycle
      const cycleTurns = workingCycle === null ? boardTurns : boardTurns.filter(turn => turn.cycleId === workingCycle.id)
      const latestTurn = cycleTurns[0] ?? null
      React.useEffect(() => {
        setTurnTaskIds([])
      }, [workingCycle?.id])
      const turnActive = latestTurn !== null && (latestTurn.state === 'working' || latestTurn.state === 'blocked' || latestTurn.state === 'paused')
      const turnPaused = latestTurn !== null && latestTurn.state === 'paused'
      const { current: currentCycle, next: nextCycle } = cycleWindow(boardCycles)
      const headCycle = selectedCycle ?? activeCycle
      const filteredAll = cycleId === 'all' ? boardTasks : boardTasks.filter(task => task.cycle_id === cycleId)
      const filtered = filteredAll.filter(task => task.archived_at === '')
      const archiveTasks = filteredAll.filter(task => task.archived_at !== '')
      const approvalTasks = filtered.filter(task => task.status === 'pending_approval')
      const reviewTasks = filtered.filter(task => task.status === 'in_review')
      const queueTasks = filtered
        .filter(task => task.status === 'todo' || task.status === 'doing' || task.status === 'blocked' || task.status === 'unassigned' || task.status === 'backlog')
        .sort((left, right) => (left.sequence || 0) - (right.sequence || 0))
      const workingTasks = workingCycle === null ? filtered : filtered.filter(task => task.cycle_id === workingCycle.id)
      const todoTasks = workingTasks.filter(task => task.status === 'todo')
      const turnTasks = turnTaskIds
        .map(id => todoTasks.find(task => task.id === id))
        .filter(task => task !== undefined)
      const bundleWorkspaceId = turnTasks[0]?.workspace_id ?? ''
      const turnPending = workingTasks.some(task => task.status === 'doing' || task.status === 'in_review' || task.status === 'blocked')
      // A blocked turn with queued tasks resumes from Start working once the blocker is cleared.
      const canResumeBlocked = latestTurn !== null && latestTurn.state === 'blocked' && todoTasks.length > 0 && !turnPending
      const doneTasks = filtered.filter(task => task.status === 'done')
      const selected = selectedId === null ? null : (boardTasks.find(task => task.id === selectedId) ?? null)
      const diffModalTask = diffModalTaskId === null ? null : (boardTasks.find(task => task.id === diffModalTaskId) ?? null)
      const diffModalDiff = diffModalTask === null ? null : (diff !== null && diff.taskId === diffModalTask.id ? diff : { loading: true, diff: '', stat: '', truncated: false, error: '' })
      const transcriptTask = sessionView === null ? null : (boardTasks.find(task => task.id === sessionView) ?? null)
      const milestones = []
      const milestoneIds = new Set()
      for (const milestone of data?.milestones ?? []) {
        if (milestone.boardId !== selectedBoard?.id || milestoneIds.has(milestone.id)) continue
        milestoneIds.add(milestone.id)
        milestones.push(milestone)
      }
      for (const task of boardTasks) {
        if (task.milestone_id === '' || milestoneIds.has(task.milestone_id)) continue
        milestoneIds.add(task.milestone_id)
        milestones.push({ id: task.milestone_id, name: task.milestone_name, targetDate: task.milestone_target_date })
      }
      const needsSetup = data !== null && boards.length === 0
      const sessionStatusOf = task => task.session_id === null || statuses === null || statuses === undefined
        ? undefined
        : statuses.get(task.session_id)

      React.useEffect(() => {
        if (data === null || boards.length === 0) return
        if (!boards.some(board => board.id === selectedBoardId)) setSelectedBoardId(boards[0].id)
      }, [data, boards, selectedBoardId])

      React.useEffect(() => {
        if (selectedBoard === null) return
        try {
          window.localStorage.setItem('dsh-fashlight:board', selectedBoard.id)
        } catch {
          // Storage can be unavailable; the selection still works for this session.
        }
      }, [selectedBoard?.id])

      React.useEffect(() => {
        setCycleId('all')
        setCycleTouched(false)
        setSelectedId(null)
        setSessionView(null)
        setAutoSelected(false)
      }, [selectedBoard?.id])

      React.useEffect(() => {
        if (data === null || cycleTouched) return
        if (currentCycle !== null) setCycleId(currentCycle.id)
      }, [data, cycleTouched, currentCycle])

      React.useEffect(() => {
        const first = reviewTasks[0] ?? approvalTasks[0]
        if (autoSelected || tab !== 'review' || first === undefined) return
        setSelectedId(first.id)
        setAutoSelected(true)
      }, [autoSelected, tab, reviewTasks, approvalTasks])

      React.useEffect(() => {
        setTurnNoteTouched(false)
        setTurnNote(turnActive ? latestTurn.note : '')
      }, [latestTurn?.id, latestTurn?.state])

      React.useEffect(() => {
        if (!turnNoteTouched) setTurnNote(turnActive ? latestTurn.note : '')
      }, [latestTurn?.note, turnActive, turnNoteTouched])

      React.useEffect(() => {
        if (selected === null) {
          setDiff(null)
          return
        }
        if (selected.commit_hash === '' && selected.status !== 'in_review' && selected.status !== 'done') {
          setDiff(null)
          return
        }
        let cancelled = false
        setDiff({ taskId: selected.id, loading: true, diff: '', stat: '', truncated: false, error: '' })
        fetch(`${API}/diff?taskId=${encodeURIComponent(selected.id)}`)
          .then(response => (response.ok ? response.json() : Promise.reject(new Error(t('board.diffError')))))
          .then((payload) => {
            if (cancelled) return
            setDiff({
              taskId: selected.id,
              loading: false,
              diff: typeof payload.diff === 'string' ? payload.diff : '',
              stat: typeof payload.stat === 'string' ? payload.stat : '',
              truncated: payload.truncated === true,
              error: '',
            })
          })
          .catch((failure) => {
            if (cancelled) return
            setDiff({
              taskId: selected.id,
              loading: false,
              diff: '',
              stat: '',
              truncated: false,
              error: failure instanceof Error ? failure.message : String(failure),
            })
          })
        return () => { cancelled = true }
      }, [selected?.id, selected?.commit_hash])

      const act = async (body) => {
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const payload = await post(body)
          if (payload.ok !== true) setError(payload.error || t('board.actionError'))
          refresh()
          return payload
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
          return null
        } finally {
          setBusy(false)
        }
      }

      const updateFields = async (task, patch) => {
        let cycle
        if (patch.cycleId !== undefined) {
          cycle = patch.cycleId === ''
            ? { id: '', name: '', number: '', startsAt: '', endsAt: '' }
            : boardCycles.find(candidate => candidate.id === patch.cycleId)
        } else {
          cycle = boardCycles.find(candidate => candidate.id === task.cycle_id) ?? {
            id: task.cycle_id,
            name: task.cycle_name,
            number: task.cycle_number,
            startsAt: task.cycle_starts_at,
            endsAt: task.cycle_ends_at,
          }
        }
        let milestone
        if (patch.milestoneId !== undefined) {
          milestone = patch.milestoneId === ''
            ? { id: '', name: '', targetDate: '' }
            : milestones.find(candidate => candidate.id === patch.milestoneId)
        } else {
          milestone = {
            id: task.milestone_id,
            name: task.milestone_name,
            targetDate: task.milestone_target_date,
          }
        }
        const payload = await act({
          op: 'updateTaskFields',
          task: {
            id: task.id,
            estimate: patch.estimate !== undefined ? patch.estimate : task.estimate,
            milestone,
            cycle,
          },
        })
        if (payload?.ok === true) setNotice(t('board.taskUpdated'))
      }

      const askCycle = (kind) => {
        if (selectedCycle === null) return
        const name = cycleLabel(selectedCycle, t)
        const message = kind === 'close'
          ? t('board.cycleCloseConfirm').replace('{name}', name)
          : t('board.cycleMergeConfirm').replace('{branch}', selectedCycle.branch || previewBranch(selectedCycle)).replace('{base}', selectedCycle.baseBranch || 'main')
        setConfirm({ kind, cycleId: selectedCycle.id, message })
      }

      const askArchive = (task) => setConfirm({
        kind: 'archiveTask',
        taskId: task.id,
        message: t('board.archiveConfirm').replace('{id}', task.identifier || task.id.slice(0, 8)),
      })

      const runCycle = async (kind, id) => {
        const payload = await act({
          op: kind === 'close' ? 'closeCycle' : 'mergeCycle',
          cycleId: id,
        })
        if (payload?.ok === true) {
          setNotice(kind === 'close' ? t('board.cycleClosedNotice') : t('board.cycleMergedNotice'))
        }
      }

      const runConfirm = async () => {
        if (confirm === null) return
        if (confirm.kind === 'clearDone') {
          const payload = await act({ op: 'clearDone', boardId: selectedBoard?.id ?? '' })
          if (payload?.ok === true) setNotice(t('board.cleared').replace('{count}', String(payload.archived ?? 0)))
          setConfirm(null)
          return
        }
        if (confirm.kind === 'archiveTask') {
          const payload = await act({ op: 'archive', id: confirm.taskId })
          if (payload?.ok === true) {
            setNotice(t('board.archived').replace('{id}', payload.task?.identifier || confirm.taskId.slice(0, 8)))
          }
          setConfirm(null)
          return
        }
        if (confirm.kind === 'cancelTask') {
          const payload = await act({ op: 'cancel', id: confirm.taskId })
          if (payload?.ok === true) {
            setNotice(t('board.canceledIssue').replace('{id}', payload.task?.identifier || confirm.taskId.slice(0, 8)))
          }
          setConfirm(null)
          return
        }
        await runCycle(confirm.kind, confirm.cycleId)
        setConfirm(null)
      }

      const approve = async (id) => {
        const payload = await act({ op: 'approve', id })
        if (payload?.ok === true) {
          setNotice(payload.task?.status === 'doing'
            ? t('board.startedNotice')
            : payload.task?.status === 'todo' ? t('board.approvedToWork') : t('board.approved'))
        }
      }

      const reject = async (id) => {
        if (rejectReason.trim() === '') {
          setError(t('board.rejectReasonRequired'))
          return
        }
        const payload = await act({ op: 'reject', id, reason: rejectReason.trim() })
        if (payload?.ok === true) {
          setNotice(t('board.rejected'))
          setRejecting(null)
          setRejectReason('')
        }
      }

      const markReviewed = async (id, reviewed) => {
        const payload = await act({ op: 'markReviewed', id, reviewed })
        if (payload?.ok === true) setNotice(reviewed ? t('board.markedReviewed') : t('board.unmarkedReviewed'))
      }

      const closeTask = async (id) => {
        const payload = await act({ op: 'close', id })
        if (payload?.ok === true) {
          setNotice(t('board.closed').replace('{id}', payload.task?.identifier || id.slice(0, 8)))
        }
      }

      const startTask = async (id) => {
        const payload = await act({ op: 'start', id })
        if (payload?.ok === true) setNotice(t('board.startedNotice'))
      }

      const addTurnTask = (id) => {
        if (id === '') return
        setTurnTaskIds(ids => ids.includes(id) ? ids : [...ids, id])
      }

      const removeTurnTask = (id) => {
        setTurnTaskIds(ids => ids.filter(candidate => candidate !== id))
      }

      const turnTaskList = turnTasks.length === 0
        ? h('p', { className: 'dshf-note' }, t('board.turnTasksEmpty'))
        : turnTasks.map(task => h('div', { key: task.id, className: 'dshf-turn-task' },
          h('span', { className: 'dshf-turn-task-name' }, `${task.identifier || task.id.slice(0, 8)} · ${task.title}`),
          h('span', { className: 'dshf-meta' }, task.workspaceName || ''),
          h('button', {
            type: 'button',
            className: 'dshf-btn',
            onClick: () => removeTurnTask(task.id),
          }, t('board.remove'))))

      const startWorking = async () => {
        const payload = await act({
          op: 'startWorking',
          cycleId: workingCycle?.id ?? '',
          note: turnNote.trim(),
          taskIds: turnTasks.map(task => task.id),
        })
        if (payload?.ok === true) {
          setNotice(t('board.startedWorking'))
          setTurnNoteTouched(false)
          setTurnTaskIds([])
        }
      }

      const saveTurnNote = async () => {
        if (latestTurn === null) return
        const payload = await act({ op: 'saveTurnNote', turnId: latestTurn.id, note: turnNote })
        if (payload?.ok === true) {
          setNotice(t('board.noteSaved'))
          setTurnNoteTouched(false)
        }
      }

      const pauseTurn = async () => {
        if (latestTurn === null) return
        const payload = await act({ op: 'pauseTurn', turnId: latestTurn.id })
        if (payload?.ok === true) setNotice(t('board.pausedNotice'))
      }

      const resumeTurn = async () => {
        if (latestTurn === null) return
        const payload = await act({ op: 'resumeTurn', turnId: latestTurn.id })
        if (payload?.ok === true) setNotice(t('board.resumedNotice'))
      }

      const backToReview = async (id) => {
        const payload = await act({ op: 'unapprove', id })
        if (payload?.ok === true) setNotice(t('board.movedToReview'))
      }

      const markDone = async (id) => {
        const payload = await act({ op: 'move', id, status: 'done' })
        if (payload?.ok === true) setNotice(t('board.markedDone'))
      }

      const assignTask = async (id, workspaceId) => {
        await act({ op: 'assign', id, workspaceId })
      }

      const selectTask = (id) => {
        setSelectedId(id)
        setSessionView(null)
        setRejecting(null)
        setRejectReason('')
      }

      const openDiff = (id) => {
        setSelectedId(id)
        setDiffModalTaskId(id)
      }

      const tabButton = (key, label, count) => h('button', {
        type: 'button',
        className: `dshf-tab${tab === key ? ' active' : ''}`,
        'aria-pressed': tab === key,
        onClick: () => setTab(key),
      }, label, h('span', { className: 'dshf-tab-count' }, String(count)))

      const empty = (message, hint) => h('div', { className: 'dshf-empty-panel' },
        h('div', { className: 'dshf-section' },
          h('p', { className: 'dshf-note' }, message),
          h('p', { className: 'dshf-meta' }, hint)))

      const cycleChip = (id, label, title) => h('button', {
        key: id,
        type: 'button',
        className: 'dshf-filter-chip',
        title: title ?? label,
        'aria-pressed': cycleId === id ? 'true' : 'false',
        onClick: () => {
          setCycleTouched(true)
          setCycleId(id)
          setSelectedId(null)
        },
      }, label)

      return h('div', { className: 'dshf-page' },
        h('div', { className: 'dshf-head' },
          h('div', { className: 'dshf-heading' },
            h('h1', { className: 'dshf-title' }, t('board.title')),
            h('span', { className: 'dshf-meta' }, t('board.issueCount').replace('{count}', String(filtered.length)))),
          h('span', { className: 'dshf-spacer' }),
          h('button', {
            type: 'button',
            className: 'dshf-btn',
            onClick: () => setSettingsOpen(true),
          }, t('board.settings')),
          h('button', {
            type: 'button',
            className: 'dshf-btn',
            disabled: busy || data === null || needsSetup || workspaces.length === 0,
            onClick: () => setCreating(true),
          }, t('board.newTask')),
          h('button', {
            type: 'button',
            className: 'dshf-btn danger',
            disabled: busy || doneTasks.length === 0,
            onClick: () => setConfirm({
              kind: 'clearDone',
              message: t('board.clearDoneConfirm').replace('{count}', String(doneTasks.length)),
            }),
          }, t('board.clearDone'))),
        boards.length === 0 ? null : h('div', { className: 'dshf-toolbar' },
          h(BoardSwitcher, { boards, selected: selectedBoard, onSelect: setSelectedBoardId, t }),
          cycleId === 'all'
            ? h('span', { className: 'dshf-head-cycle' }, h('span', { className: 'dshf-head-cycle-name' }, t('board.allCycles')))
            : headCycle === null ? null : h('span', { className: 'dshf-head-cycle' },
              h('span', { 'aria-hidden': true }, '·'),
              h(CycleStateBadge, { cycle: headCycle, t }),
              h('span', { className: 'dshf-head-cycle-name', title: cycleLabel(headCycle, t) }, cycleLabel(headCycle, t)),
              cycleRange(headCycle) === '' ? null : h('span', { className: 'dshf-head-cycle-range' }, cycleRange(headCycle))),
          h('span', { className: 'dshf-spacer' }),
          h('button', {
            type: 'button',
            className: 'dshf-btn',
            disabled: busy || selectedBoard === null,
            onClick: () => setCreatingCycle(true),
          }, t('board.newCycle')),
          selectedCycle === null ? null : h('button', {
            type: 'button',
            className: 'dshf-btn',
            disabled: busy,
            onClick: () => setEditingCycle(true),
          }, t('board.editCycle')),
          selectedCycle === null || (selectedCycle.state !== 'active' && selectedCycle.state !== 'blocked') ? null : h('button', {
            type: 'button',
            className: 'dshf-btn',
            disabled: busy,
            onClick: () => askCycle('close'),
          }, t('board.cycleClose')),
          selectedCycle === null || selectedCycle.branch === '' ? null : h('button', {
            type: 'button',
            className: 'dshf-btn',
            disabled: busy,
            onClick: () => askCycle('merge'),
          }, t('board.cycleMerge'))),
        boards.length === 0 ? null : h('div', { className: 'dshf-filter-chips', role: 'group', 'aria-label': t('board.cycleFilter') },
          h('span', { className: 'dshf-filter-label' }, t('board.cycleFilter')),
          cycleChip('all', t('board.allCycles')),
          currentCycle === null ? null : cycleChip(currentCycle.id, `${t('board.currentCycle')} · ${cycleLabel(currentCycle, t)}`, cycleRange(currentCycle)),
          nextCycle === null ? null : cycleChip(nextCycle.id, `${t('board.nextCycle')} · ${cycleLabel(nextCycle, t)}`, cycleRange(nextCycle))),
        error !== '' ? h('p', { className: 'dshf-error' }, error) : null,
        data !== null && data.lastError ? h('p', { className: 'dshf-error' }, data.lastError) : null,
        notice !== '' ? h('p', { className: 'dshf-ok' }, notice) : null,
        selectedBoard !== null && workspaces.length === 0 ? h('p', { className: 'dshf-note' }, t('board.noWorkspaces')) : null,
        data === null
          ? h('div', { className: 'dshf-inline' },
            h('p', { className: 'dshf-note' }, error === '' ? t('board.loading') : t('board.error')),
            h('button', { type: 'button', className: 'dshf-btn', onClick: refresh }, t('board.retry')))
          : needsSetup
            ? h('div', { className: 'dshf-setup' },
              h('h2', { className: 'dshf-subtitle' }, t('board.setup')),
              h('p', { className: 'dshf-note' }, t('board.setupHint')),
              h('button', { type: 'button', className: 'dshf-btn primary', onClick: () => setSettingsOpen(true) }, t('board.openSettings')))
            : h('div', { className: 'dshf-board' },
              selectedCycle === null
                ? h('p', { className: 'dshf-note' }, activeCycle === null ? t('board.noActiveCycle') : `${t('board.activeCycle')}: ${cycleLabel(activeCycle, t)}`)
                : h('div', { className: 'dshf-cycle-meta' },
                  h('span', { title: selectedCycle.branch }, `${t('board.cycleBranch')}: ${selectedCycle.branch || '—'}`),
                  h('span', { title: selectedCycle.worktreePath }, `${t('board.cycleWorktree')}: ${selectedCycle.worktreePath || '—'}`),
                  h('span', null, `${t('board.cycleBase')}: ${selectedCycle.baseBranch || '—'}`),
                  selectedCycle.startedAt === '' ? null : h('span', null, t('board.cycleStarted').replace('{time}', formatDate(selectedCycle.startedAt))),
                  selectedCycle.lastError === '' ? null : h('span', { className: 'dshf-error' }, selectedCycle.lastError)),
              confirm !== null
                ? h('div', { className: 'dshf-confirm', role: 'alertdialog' },
                  h('span', null, confirm.message),
                  h('button', { type: 'button', className: 'dshf-btn danger', disabled: busy, onClick: () => { void runConfirm() } }, t('board.confirm')),
                  h('button', { type: 'button', className: 'dshf-btn', onClick: () => setConfirm(null) }, t('board.cancel')))
                : null,
              h('div', { className: 'dshf-tabs', role: 'group', 'aria-label': t('board.title') },
                tabButton('review', t('board.review'), approvalTasks.length + reviewTasks.length),
                tabButton('queue', t('board.queue'), queueTasks.length),
                tabButton('done', t('board.done'), doneTasks.length),
                tabButton('archive', t('board.archiveTab'), archiveTasks.length)),
              h('div', { className: 'dshf-review-layout' },
                h('div', { className: 'dshf-review-list' },
                  tab === 'review'
                    ? h('div', null,
                      h('section', { className: 'dshf-review-section' },
                        h('h3', { className: 'dshf-section-title' }, t('board.reviewSections.approval')),
                        approvalTasks.length === 0
                          ? h('p', { className: 'dshf-note' }, t('board.noApprovalTasks'))
                          : approvalTasks.map(task => h(ReviewRow, {
                            key: task.id,
                            task,
                            selected: selectedId === task.id,
                            t,
                            sessionStatus: sessionStatusOf(task),
                            onSelect: () => selectTask(task.id),
                            onApprove: () => { void approve(task.id) },
                            onReject: () => { selectTask(task.id); setRejecting(task.id) },
                            onMarkReviewed: reviewed => { void markReviewed(task.id, reviewed) },
                            onOpenSession: () => { selectTask(task.id); setSessionView(task.id) },
                            onArchive: () => askArchive(task),
                            onViewDiff: () => openDiff(task.id),
                            showCycle: cycleId === 'all',
                          }))),
                      h('section', { className: 'dshf-review-section' },
                        h('h3', { className: 'dshf-section-title' }, t('board.reviewSections.work')),
                        reviewTasks.length === 0
                          ? h('p', { className: 'dshf-note' }, t('board.noReviewTasks'))
                          : reviewTasks.map(task => h(ReviewRow, {
                            key: task.id,
                            task,
                            selected: selectedId === task.id,
                            t,
                            sessionStatus: sessionStatusOf(task),
                            onSelect: () => selectTask(task.id),
                            onApprove: () => { void approve(task.id) },
                            onReject: () => { selectTask(task.id); setRejecting(task.id) },
                            onMarkReviewed: reviewed => { void markReviewed(task.id, reviewed) },
                            onOpenSession: () => { selectTask(task.id); setSessionView(task.id) },
                            onArchive: () => askArchive(task),
                            onViewDiff: () => openDiff(task.id),
                            showCycle: cycleId === 'all',
                          }))))
                    : tab === 'queue'
                      ? h('div', null,
                        h('section', { className: 'dshf-turn-panel' },
                          h('div', { className: 'dshf-turn-head' },
                            h('h3', { className: 'dshf-section-title' }, latestTurn === null
                              ? t('board.newTurn')
                              : t('board.turn').replace('{number}', String(latestTurn.number))),
                            latestTurn === null ? null : h('span', { className: 'dshf-meta' }, latestTurn.branch)),
                          latestTurn?.state === 'review'
                            ? h('p', { className: 'dshf-ok' }, `${t('board.turnReview').replace('{number}', String(latestTurn.number)).replace('{branch}', latestTurn.branch)} · ${t('board.turnReviewHint')}`)
                            : null,
                          latestTurn !== null && !turnActive && latestTurn.note !== ''
                            ? h('p', { className: 'dshf-note' }, `${t('board.previousNote')}: ${latestTurn.note}`)
                            : null,
                          h('p', { className: 'dshf-hint' }, turnActive ? t('board.turnNoteHint') : t('board.startWorkingHint')),
                          turnPaused ? h('p', { className: 'dshf-note' }, t('board.turnPaused')) : null,
                          !turnActive ? h('div', { className: 'dshf-turn-bundle' },
                            h('span', { className: 'dshf-label' }, t('board.turnTasks')),
                            h('div', {
                              className: `dshf-turn-dropzone${dragOverTurn ? ' over' : ''}`,
                              onDragOver: event => { event.preventDefault(); setDragOverTurn(true) },
                              onDragLeave: () => setDragOverTurn(false),
                              onDrop: event => {
                                event.preventDefault()
                                setDragOverTurn(false)
                                const id = event.dataTransfer.getData('text/plain')
                                if (id !== '') addTurnTask(id)
                              },
                            }, turnTaskList)) : null,
                          h('textarea', {
                            className: 'dshf-textarea',
                            value: turnNote,
                            placeholder: t('board.turnNotePlaceholder'),
                            onChange: (event) => { setTurnNoteTouched(true); setTurnNote(event.target.value) },
                          }),
                          h('div', { className: 'dshf-row-actions' },
                            turnActive ? h('button', {
                              type: 'button',
                              className: 'dshf-btn',
                              disabled: busy,
                              onClick: () => { void saveTurnNote() },
                            }, t('board.saveNote')) : null,
                            latestTurn?.state === 'working' ? h('button', {
                              type: 'button',
                              className: 'dshf-btn',
                              disabled: busy,
                              onClick: () => { void pauseTurn() },
                            }, t('board.pauseTurn')) : null,
                            turnPaused ? h('button', {
                              type: 'button',
                              className: 'dshf-btn primary',
                              disabled: busy,
                              onClick: () => { void resumeTurn() },
                            }, t('board.resumeTurn')) : null,
                            h('button', {
                              type: 'button',
                              className: 'dshf-btn primary',
                              disabled: busy || (turnTasks.length === 0 && !canResumeBlocked) || turnPending || (turnActive && !canResumeBlocked) || workingCycle === null,
                              onClick: () => { void startWorking() },
                            }, t('board.startWorking')))),
                        turnPending ? h('p', { className: 'dshf-note' }, t('board.turnPending')) : null,
                        h('div', { className: 'dshf-turn-head' },
                          h('h3', { className: 'dshf-section-title' }, t('board.queue')),
                          h('span', { className: 'dshf-meta' }, t('board.queueOutsideHint'))),
                        queueTasks.length === 0
                          ? empty(t('board.queueEmpty'), t('board.queueHint'))
                          : queueTasks.map(task => h(QueueRow, {
                            key: task.id,
                            task,
                            t,
                            sessionStatus: sessionStatusOf(task),
                            onSelect: () => selectTask(task.id),
                            onStart: () => { void startTask(task.id) },
                            onMarkDone: () => { void markDone(task.id) },
                            onAssign: workspaceId => { void assignTask(task.id, workspaceId) },
                            onAddToTurn: () => addTurnTask(task.id),
                            inTurn: turnTasks.some(candidate => candidate.id === task.id),
                            canAddToTurn: bundleWorkspaceId === '' || task.workspace_id === bundleWorkspaceId,
                            onOpenSession: () => { selectTask(task.id); setSessionView(task.id) },
                            onBackToReview: () => { void backToReview(task.id) },
                            onArchive: () => askArchive(task),
                            workspaces,
                            canStart: boardCycles.find(cycle => cycle.id === task.cycle_id)?.state === 'active',
                            showCycle: cycleId === 'all',
                          })))
                      : tab === 'done'
                        ? (doneTasks.length === 0
                          ? empty(t('board.doneEmpty'), t('board.doneHint'))
                          : doneTasks.map(task => h(DoneRow, {
                            key: task.id,
                            task,
                            t,
                            sessionStatus: sessionStatusOf(task),
                            onSelect: () => selectTask(task.id),
                            onOpenSession: () => { selectTask(task.id); setSessionView(task.id) },
                            onClose: () => { void closeTask(task.id) },
                            onViewDiff: () => openDiff(task.id),
                            showCycle: cycleId === 'all',
                          })))
                        : (archiveTasks.length === 0
                          ? empty(t('board.archiveEmpty'), t('board.archiveHint'))
                          : archiveTasks.map(task => h(ArchiveRow, {
                            key: task.id,
                            task,
                            t,
                            sessionStatus: sessionStatusOf(task),
                            onSelect: () => selectTask(task.id),
                            onOpenSession: () => { selectTask(task.id); setSessionView(task.id) },
                            onCancel: () => setConfirm({
                              kind: 'cancelTask',
                              taskId: task.id,
                              message: t('board.cancelIssueConfirm').replace('{id}', task.identifier || task.id.slice(0, 8)),
                            }),
                            showCycle: cycleId === 'all',
                          })))),
                transcriptTask !== null
                  ? h(SessionTranscript, {
                    task: transcriptTask,
                    t,
                    onClose: () => setSessionView(null),
                    onOpenSession: () => { uiWorkspace?.openSession(transcriptTask.session_id) },
                  })
                  : selected === null
                    ? empty(t('board.reviewEmpty'), t('board.reviewHint'))
                    : h(ReviewDetail, {
                    task: selected,
                    cycle: selectedCycle ?? boardCycles.find(cycle => cycle.id === selected.cycle_id) ?? null,
                    cycles: boardCycles,
                    milestones,
                    workspaces,
                    diff,
                    t,
                    busy,
                    rejecting: rejecting === selected.id,
                    rejectReason,
                    sessionStatus: sessionStatusOf(selected),
                    showCycle: cycleId === 'all',
                    onRejectReason: setRejectReason,
                    onStartReject: () => setRejecting(selected.id),
                    onCancelReject: () => { setRejecting(null); setRejectReason('') },
                    onReject: () => { void reject(selected.id) },
                    onApprove: () => { void approve(selected.id) },
                    onMarkReviewed: reviewed => { void markReviewed(selected.id, reviewed) },
                    onOpenSession: () => { setSessionView(selected.id) },
                    onClose: () => setSelectedId(null),
                    onArchive: () => askArchive(selected),
                    onBackToReview: () => { void backToReview(selected.id) },
                    onCancelIssue: () => setConfirm({
                      kind: 'cancelTask',
                      taskId: selected.id,
                      message: t('board.cancelIssueConfirm').replace('{id}', selected.identifier || selected.id.slice(0, 8)),
                    }),
                    onUpdateFields: patch => { void updateFields(selected, patch) },
                    onAssign: workspaceId => { void assignTask(selected.id, workspaceId) },
                    onViewDiff: () => openDiff(selected.id),
                  }))),        creating
          ? h(CreateTaskModal, {
            t,
            boardId: selectedBoard?.id ?? '',
            projects: (data?.projects ?? []).filter(project => project.boardId === selectedBoard?.id),
            cycles: boardCycles,
            milestones,
            workspaces,
            defaultCycleId: selectedCycle?.id ?? currentCycle?.id ?? '',
            onClose: () => setCreating(false),
            onCreated: () => { setCreating(false); refresh() },
          })
          : null,
        creatingCycle && selectedBoard !== null
          ? h(CycleEditModal, {
            t,
            boardId: selectedBoard.id,
            cycle: null,
            onClose: () => setCreatingCycle(false),
            onSaved: () => { setCreatingCycle(false); setNotice(t('board.cycleUpdated')); refresh() },
          })
          : null,
        editingCycle && selectedCycle !== null
          ? h(CycleEditModal, {
            t,
            boardId: selectedBoard?.id ?? '',
            cycle: selectedCycle,
            onClose: () => setEditingCycle(false),
            onSaved: () => { setEditingCycle(false); setNotice(t('board.cycleUpdated')); refresh() },
          })
          : null,
        settingsOpen
          ? h(SettingsModal, {
            t,
            data,
            onClose: () => setSettingsOpen(false),
            onChanged: refresh,
          })
          : null,
        diffModalTask !== null
          ? h(DiffModal, {
            task: diffModalTask,
            diff: diffModalDiff,
            t,
            onClose: () => setDiffModalTaskId(null),
          })
          : null)
    }

    function BoardIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
        'aria-hidden': true,
      },
      h('rect', { x: 3, y: 4, width: 5, height: 16, rx: 1.5 }),
      h('rect', { x: 10, y: 4, width: 5, height: 10, rx: 1.5 }),
      h('rect', { x: 17, y: 4, width: 4, height: 13, rx: 1.5 }))
    }

    function apply(ctx) {
      uiWorkspace = ctx.uiWorkspace
      workspacesService = ctx.workspaces
      sessionsService = ctx.sessions
      ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'dsh-fashlight: dictionaries')
      ctx.effect(() => {
        const style = document.createElement('style')
        style.dataset.dshFashlight = 'board'
        style.textContent = CSS
        document.head.appendChild(style)
        return () => style.remove()
      }, 'dsh-fashlight: styles')

      ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: 'fashlight',
        locale: NS,
      }, Board)), 'dsh-fashlight: board panel')

      ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: 'fashlight',
        order: 20,
        locale: NS,
        label: () => ctx.locale.bind(NS)('panel'),
      }, BoardIcon)), 'dsh-fashlight: sidebar entry')

    }

    return { inject: ['slots', 'locale', 'uiWorkspace', 'workspaces', 'sessions'], apply, finalTranscript, cycleWindow, TaskRow }
  },
})
