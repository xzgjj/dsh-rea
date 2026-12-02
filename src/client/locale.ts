/**
 * Client dictionaries.
 *
 * `locale/*.json` carries the Plugin Manager display metadata and stays nested;
 * the locale service looks up flat dotted keys, so the bundled dictionaries are
 * flattened at module load. `locale.test.ts` keeps the JSON and the nested
 * source in sync.
 */

export const EN = {
  meta: {
    title: 'REA workbench',
    description:
      'Reverse-engineer binaries, applications and packages with REA: check engine readiness and run page-side analysis without leaving DeepSeek Harness.',
    detail: 'docs/DETAIL.md',
  },
  tab: { label: 'REA workbench' },
  tabs: {
    chat: 'Conversation',
    jobs: 'Recent jobs',
    engines: 'Engines & runtime',
    catalog: 'Tools',
    models: 'Model assistant',
  },
  status: {
    title: 'Status',
    connected: 'MCP connected',
    disconnected: 'MCP not connected',
    tools: '{count} tools',
    reaVersion: 'REA {version}',
    node: 'Node {version}',
    nodeIncompatible: 'Node version is not supported by REA',
    contractMismatch: 'Page contract {page} differs from host contract {host}',
    refresh: 'Refresh',
  },
  engine: {
    title: 'Engines and runtime',
    ready: 'Ready',
    missing: 'Not found',
    path: 'Path',
    ghidra: 'Ghidra',
    java: 'JDK',
    node: 'Node runtime',
    rea: 'REA package',
    recheck: 'Re-check',
    restart: 'Restart connection',
    unsupported: 'unsupported version',
  },
  analyze: {
    title: 'Analyze a target',
    target: 'Target path',
    targetPlaceholder: 'D:\\path\\to\\binary.exe',
    targetRequired: 'Target path is required.',
    browse: 'Browse',
    intentPlaceholder:
      'Describe what you want to find out, e.g. decompile D:\\samples\\app.exe and look for the license check.',
    intentHint:
      'After you start, the target and a suggested operation are filled from this text automatically.',
    selectorRequired: 'This operation needs a function name or address.',
    operation: 'Operation',
    selector: 'Function name or address',
    selectorPlaceholder: 'main or 0x1000',
    provider: 'Provider',
    run: 'Run',
    cancel: 'Cancel',
    running: 'Running…',
    empty: 'Results appear here.',
    duration: 'Finished in {duration}',
    truncated: 'Output truncated to {chars} characters.',
    canceled: 'Canceled.',
    states: {
      running: 'Running',
      succeeded: 'Succeeded',
      failed: 'Failed',
      canceled: 'Canceled',
    },
    kinds: {
      doctor: 'Doctor',
      analyze: 'Overview',
      function: 'Function dossier',
      decompile: 'Decompile',
      search: 'Search',
      instructions: 'Instructions',
    },
  },
  catalog: {
    title: 'Tool catalog',
    search: 'Filter tools',
    families: '{count} families',
    empty: 'No tools registered yet.',
    callable: 'These tools are also callable from any DSH conversation.',
  },
  chat: {
    title: 'Conversation',
    hint: 'Say what you want to find out; the model picks the target and operation.',
    welcomeTitle: 'What do you want to look into?',
    thinking: 'Understanding the goal…',
    empty: 'Ask a question to start, for example “decompile D:\\samples\\app.exe and look for the license check”.',
    example1: 'Decompile D:\\samples\\app.exe and find the license check',
    example2: 'Look at its network traffic and encryption',
    example3: 'Search strings for flag{',
    you: 'You',
    assistant: 'Assistant',
    placeholder: 'Keep asking, e.g. “where is this function called from?”',
    send: 'Send',
    keys: 'Enter sends · Shift+Enter newline',
    noReply: '(no reply)',
    error: 'Model call failed: {message}',
    stopped: 'Stopped.',
    addFile: 'File',
  },
  rail: {
    title: 'Analysis settings',
    foot: 'The model fills these fields from the conversation. Run starts a job with the values above.',
  },
  workspace: {
    title: 'Workspaces',
    toggle: 'Show or hide workspaces',
    new: 'New',
    pickFolder: 'Choose a workspace folder with the system dialog',
    newChat: 'New chat',
    current: 'Current folder',
    ungrouped: 'Ungrouped',
    empty: 'No conversations yet.',
  },
  model: {
    title: 'Model assistant',
    hint: 'Choose the model route used for this page. Default follows the Harness selection.',
    provider: 'Provider',
    model: 'Model',
    save: 'Use this model',
    useDefault: 'Follow Harness default',
    default: 'Default model',
    active: 'In use',
    unavailable: 'The Host did not return a model catalog.',
    saved: 'Saved for this browser.',
    followDefault: 'Following the Harness default.',
    pageHint: 'This route is sent with every message from this page; choose “Follow Harness default” to clear it.',
  },
  mention: {
    title: 'Reference a file',
    empty: 'No files in this folder. Type a path or browse.',
  },
  search: {
    placeholder: 'Search conversations or Git…',
    chat: 'Conversations',
    git: 'Git',
    searching: 'Searching…',
    empty: 'No conversation matches.',
    gitEmpty: 'No Git matches.',
    noWorkspace: 'Open a conversation filed under a folder before searching Git.',
  },
  picker: {
    title: 'Select a target file',
    path: 'Current directory',
    up: 'Up',
    switchRoot: 'Switch drive or desktop',
    close: 'Close',
    loading: 'Loading…',
    empty: 'No folders or analyzable files here.',
    fileHint: 'Use this file',
    failed: 'Cannot open directory: {message}',
  },
  history: {
    clear: 'Clear conversation',
  },
  menu: {
    file: 'File',
    fileDesc: 'Insert a file path',
    goal: 'Goal',
    goalDesc: 'Set the investigation goal',
    plan: 'Plan',
    planDesc: 'Only plan, do not run',
    toolDesc: 'Insert this REA operation',
    planPreview: 'Plan only: {kind} · {target} · selector {selector}',
    rename: 'Rename',
    pin: 'Pin',
    unpin: 'Unpin',
    archive: 'Archive',
    unarchive: 'Unarchive',
    delete: 'Delete',
    deleteWorkspace: 'Delete workspace',
    deleteConversation: 'Delete conversation',
    renameWorkspace: 'Rename workspace',
    renameConversation: 'Rename conversation',
    confirmDelete: 'Confirm delete',
    cancel: 'Cancel',
    save: 'Save',
    deleteWorkspaceHint: 'Remove “{name}” and all its conversations from this rail? The folder on disk is untouched.',
    deleteConversationHint: 'Delete “{title}” permanently? Its transcript cannot be recovered.',
  },
  errors: {
    title: 'Diagnostics',
    none: 'No errors',
    requestFailed: 'Request failed: {message}',
  },
  diagnostics: {
    title: 'Recent jobs',
    empty: 'No jobs yet.',
    refresh: 'Refresh',
  },
} as const

export const ZH = {
  meta: {
    title: 'REA 工作台',
    description:
      '用 REA 逆向二进制、应用与安装包：在 DeepSeek Harness 里检查引擎就绪状态，并直接在工作台内做分析。',
    detail: 'docs/DETAIL.md',
  },
  tab: { label: 'REA 工作台' },
  tabs: {
    chat: '对话',
    jobs: '最近任务',
    engines: '引擎与运行时',
    catalog: '工具目录',
    models: '模型助手',
  },
  status: {
    title: '状态',
    connected: 'MCP 已连接',
    disconnected: 'MCP 未连接',
    tools: '{count} 个工具',
    reaVersion: 'REA {version}',
    node: 'Node {version}',
    nodeIncompatible: 'Node 版本不被 REA 支持',
    contractMismatch: '页面契约 {page} 与宿主契约 {host} 不一致',
    refresh: '刷新',
  },
  engine: {
    title: '引擎与运行时',
    ready: '就绪',
    missing: '未找到',
    path: '路径',
    ghidra: 'Ghidra',
    java: 'JDK',
    node: 'Node 运行时',
    rea: 'REA 包',
    recheck: '重新检查',
    restart: '重启连接',
    unsupported: '版本不支持',
  },
  analyze: {
    title: '分析目标',
    target: '目标路径',
    targetPlaceholder: 'D:\\path\\to\\binary.exe',
    targetRequired: '需要目标路径。',
    browse: '选择',
    intentPlaceholder: '用一句话描述你想查什么，例如：反编译 D:\\samples\\app.exe，看看授权校验在哪。',
    intentHint: '开始后会自动从这段话里识别目标路径，并给出建议操作。',
    selectorRequired: '这个操作需要函数名或地址。',
    operation: '操作',
    selector: '函数名或地址',
    selectorPlaceholder: 'main 或 0x1000',
    provider: '分析引擎',
    run: '运行',
    cancel: '取消',
    running: '运行中…',
    empty: '结果会显示在这里。',
    duration: '耗时 {duration}',
    truncated: '输出已截断到 {chars} 字符。',
    canceled: '已取消。',
    states: {
      running: '运行中',
      succeeded: '已完成',
      failed: '失败',
      canceled: '已取消',
    },
    kinds: {
      doctor: '环境自检',
      analyze: '概览',
      function: '函数档案',
      decompile: '反编译',
      search: '搜索',
      instructions: '汇编',
    },
  },
  catalog: {
    title: '工具目录',
    search: '筛选工具',
    families: '{count} 个族',
    empty: '暂无已注册工具。',
    callable: '这些工具在任意 DSH 对话里也可以直接调用。',
  },
  chat: {
    title: '对话',
    hint: '直接说你想查什么，模型会自动识别目标与操作。',
    welcomeTitle: '想查点什么？',
    thinking: '正在理解目标…',
    empty: '直接说你要查什么，例如“反编译 D:\\samples\\app.exe，找授权校验”。',
    example1: '反编译 D:\\samples\\app.exe，找授权校验',
    example2: '看它的网络通信和加密',
    example3: '搜索字符串 flag{',
    you: '你',
    assistant: '助手',
    placeholder: '继续问，例如“这个函数从哪里被调用？”',
    send: '发送',
    keys: 'Enter 发送 · Shift+Enter 换行',
    noReply: '（没有回复）',
    error: '模型调用失败：{message}',
    stopped: '已停止。',
    addFile: '文件',
  },
  rail: {
    title: '分析设置',
    foot: '模型会从对话里自动填好这些字段；「运行」按上面的值直接起任务。',
  },
  workspace: {
    title: '工作区',
    toggle: '展开或折叠工作区',
    new: '新建',
    pickFolder: '选择工作区文件夹（调用系统目录选择器）',
    newChat: '新对话',
    current: '当前目录',
    ungrouped: '未分组',
    empty: '还没有对话。',
  },
  model: {
    title: '模型助手',
    hint: '选择本页对话使用的模型路由；默认跟随 Harness 的当前选择。',
    provider: '提供方',
    model: '模型',
    save: '使用该模型',
    useDefault: '跟随 Harness 默认',
    default: '默认模型',
    active: '当前使用',
    unavailable: 'Host 没有返回模型目录。',
    saved: '已保存到当前浏览器。',
    followDefault: '已跟随 Harness 默认。',
    pageHint: '本页发送的每条消息都会带上这个路由；点「跟随 Harness 默认」可清除。',
  },
  mention: {
    title: '引用文件',
    empty: '这个目录没有可选文件，可直接输入路径或浏览。',
  },
  search: {
    placeholder: '搜索对话或 Git…',
    chat: '对话',
    git: 'Git',
    searching: '搜索中…',
    empty: '没有匹配的对话。',
    gitEmpty: '没有匹配的 Git 结果。',
    noWorkspace: '先在归档到文件夹的对话里进入，才能搜索 Git。',
  },
  picker: {
    title: '选择目标文件',
    path: '当前目录',
    up: '上一级',
    switchRoot: '切换盘符或桌面',
    close: '关闭',
    loading: '加载中…',
    empty: '这个目录里没有可分析的文件夹或文件。',
    fileHint: '选它',
    failed: '打不开目录：{message}',
  },
  history: {
    clear: '清空对话',
  },
  menu: {
    file: '文件',
    fileDesc: '插入文件路径',
    goal: '目标',
    goalDesc: '设置本次调查目标',
    plan: '计划',
    planDesc: '只生成计划，不执行',
    toolDesc: '插入该 REA 操作',
    planPreview: '仅计划：{kind} · {target} · 选择器 {selector}',
    rename: '重命名',
    pin: '置顶',
    unpin: '取消置顶',
    archive: '归档',
    unarchive: '取消归档',
    delete: '删除',
    deleteWorkspace: '删除工作区',
    deleteConversation: '删除对话',
    renameWorkspace: '重命名工作区',
    renameConversation: '重命名对话',
    confirmDelete: '确认删除',
    cancel: '取消',
    save: '保存',
    deleteWorkspaceHint: '从工作区栏移除「{name}」及其全部对话？磁盘上的文件夹不会删除。',
    deleteConversationHint: '永久删除「{title}」？对话记录无法恢复。',
  },
  errors: {
    title: '诊断',
    none: '没有错误',
    requestFailed: '请求失败：{message}',
  },
  diagnostics: {
    title: '最近任务',
    empty: '暂无任务。',
    refresh: '刷新',
  },
} as const

/**
 * Flatten a nested dictionary into dotted keys.
 *
 * @param value - nested dictionary node.
 * @param prefix - current key prefix.
 * @param out - accumulator.
 * @returns flat key → string map.
 */
export function flattenDict(
  value: unknown,
  prefix = '',
  out: Record<string, string> = {},
): Record<string, string> {
  if (typeof value === 'string') {
    if (prefix !== '') out[prefix] = value
    return out
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      flattenDict(child, prefix === '' ? key : `${prefix}.${key}`, out)
    }
  }
  return out
}

/** Flat English dictionary for the locale service. */
export const EN_FLAT = flattenDict(EN)

/** Flat Chinese dictionary for the locale service. */
export const ZH_FLAT = flattenDict(ZH)

