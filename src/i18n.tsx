import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { SnappedShapeKind } from './types';

export type Locale = 'zh' | 'en';

const STORAGE_KEY = 'qingzhi-locale';

function detectInitialLocale(): Locale {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('lang')?.toLowerCase();
      if (q === 'en' || q === 'zh') return q;
    } catch {
      // ignore URL parse issues
    }
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') return saved;
    } catch {
      // ignore storage issues
    }
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }
  }
  return 'zh';
}

let activeLocaleGlobal: Locale = detectInitialLocale();

export function getCurrentLocale(): Locale {
  return activeLocaleGlobal;
}

export const STRINGS = {
  zh: {
    appName: '轻纸本',
    appTitle: '轻纸本 · 平板随手笔记',
    appTagline: '免费好用 · 无订阅',
    switchLangShort: 'EN',
    switchLangLabel: 'Switch to English',
    switchLangMenu: '切换为英文版（English）',

    // Offline / Global banners
    offlineSignedIn:
      '当前已断网 · 你写下的笔记和白板会直接离线保存在平板里，恢复联网后自动同步',
    offlineGuest:
      '当前已断网 · 请在有网时登录一次账号，以后断网就能随时离线保存',
    syncingBack: '正在把离线写好的笔记同步回云端…',
    openInNewWindow: '在新窗口打开并登录',
    closeNotice: '关闭提示',

    // App CRUD & sync errors
    errReadFolders: '读取文件夹列表时遇到问题，请刷新重试。',
    errReadNotebooks: '读取笔记本列表时遇到问题，请刷新重试。',
    errReadNotes: '读取笔记列表时遇到问题，请刷新重试。',
    errSyncSave: '联网同步时遇到问题，请刷新后重试保存。',
    errSaveNote: '保存笔记时没成功，请检查网络后再点一次保存。',
    errSyncDeleteNote: '联网同步删除时遇到问题，请刷新重试。',
    errDeleteNote: '删除笔记没有成功，请再试一次。',
    errSyncCreateFolder: '联网同步新建文件夹时遇到问题，请刷新重试。',
    errCreateFolder: '新建文件夹时没成功，请再试一次。',
    errSyncRenameFolder: '联网同步文件夹改名时遇到问题，请刷新重试。',
    errRenameFolder: '修改文件夹名字没成功，请再试一次。',
    errSyncDeleteFolder: '联网同步删除文件夹时遇到问题，请刷新重试。',
    errDeleteFolder: '删除文件夹时遇到问题，请再试一次。',
    errSyncCreateNotebook: '联网同步新建笔记本时遇到问题，请刷新重试。',
    errCreateNotebook: '新建笔记本时没成功，请再试一次。',
    errSyncRenameNotebook: '联网同步笔记本改名时遇到问题，请刷新重试。',
    errRenameNotebook: '修改笔记本名字没成功，请再试一次。',
    errSyncMoveNotebook: '联网同步移动笔记本时遇到问题，请刷新重试。',
    errMoveNotebook: '移动笔记本没成功，请再试一次。',
    errSyncDeleteNotebook: '联网同步删除笔记本时遇到问题，请刷新重试。',
    errDeleteNotebook: '删除笔记本时遇到问题，请再试一次。',

    // Auth messages
    authOfflineError:
      '现在平板没有联网，首次登录需要连一下网；登录过一次后，以后断网也能正常离线保存。',
    authDomainPropagating:
      '登录服务刚开通，请稍等半分钟后刷新页面，或点下方按钮在新窗口打开登录。',
    authPopupBlocked: '当前窗口拦住了登录弹窗，请点下方按钮在新窗口打开后登录。',
    authFailed: '登录没有完成，请再试一次。',

    // Headings & Sidebar
    sidebarAria: '文件夹与笔记本导航',
    quickFiltersAria: '快捷分类',
    allNotes: '全部笔记',
    pinnedNotes: '置顶收藏',
    quickNotes: '随手记',
    folderFallback: '文件夹',
    notebookFallback: '笔记本',
    foldersAndNotebooks: '文件夹与笔记本',
    newFolderBtn: '文件夹',
    newFolderTitle: '新建文件夹',
    newNotebookBtn: '本子',
    newNotebookTitle: '新建笔记本',
    folderNamePlaceholder: '文件夹名，如：学习资料、工作项目',
    notebookNamePlaceholder: '本子名，如：高数笔记、会议纪要',
    parentFolderAria: '上级文件夹',
    targetFolderAria: '归属文件夹',
    topLevelOption: '放在最外层',
    topLevelNoFolder: '最外层（不放文件夹）',
    placeInPrefix: '放在：',
    moveIntoPrefix: '放进：',
    chooseFolderColor: '选择文件夹颜色',
    chooseColor: '选择颜色',
    chooseIcon: '选择图标',
    cancel: '取消',
    creating: '创建中…',
    createFolderSubmit: '建好文件夹',
    createNotebookSubmit: '建好本子',
    emptySidebarTip: '点上方「文件夹」或「本子」，把不同科目的笔记和讲义分门别类收整齐。',
    emptyFolderHint: '空文件夹，点右侧 + 可放本子',
    saveNewName: '保存新名字',
    saveFolderName: '保存文件夹名称',
    cancelRename: '取消改名',
    deleteShort: '删',
    cancelDelete: '取消删除',
    moveToFolder: '移到其他文件夹',
    rename: '改名字',
    deleteNotebookTitle: '删除笔记本（里面的笔记会保留）',
    deleteNotebookAria: '删除笔记本',
    chooseTargetFolder: '选择目标文件夹',
    closeMove: '关闭移动',
    collapseFolder: '折叠文件夹',
    expandFolder: '展开文件夹',
    newNotebookInFolderTitle: '在这个文件夹里新建笔记本',
    newNotebookInFolderAria: '在此新建笔记本',
    newSubfolder: '新建子文件夹',
    renameFolder: '重命名文件夹',
    deleteFolderTitle: '删除文件夹（里面的笔记本和笔记都会安全保留）',
    deleteFolderAria: '删除文件夹',
    themeAria: '界面外观',
    themeLight: '冷白',
    themeWarm: '护眼',
    themeDark: '夜间',
    icloudBackupBtn: 'iCloud 备份与恢复',
    addToIpadBtn: '放到平板桌面',
    defaultAvatarChar: '我',
    defaultAccountName: '我的笔记账号',
    cloudSyncActive: '已自动云端同步',
    signOut: '退出登录',
    guestSignInTip: '登录后，写下的每一页都会安全存好，断网也能离线写。',
    signInWithGoogle: '使用 Google 账号登录',

    // NoteList
    noteListAria: '笔记列表',
    openSidebarAria: '打开笔记本列表',
    newNote: '新建笔记',
    searchPlaceholder: '搜标题或写过的内容…',
    guestEmptyTitle: '可以直接在右边写字或导入讲义',
    guestEmptySub: '写完点右上角“登录并保存”，你的所有笔记和批注就会整齐排在这里。',
    searchEmptyTitle: '没找到相关笔记',
    listEmptyTitle: '这里还是空的',
    searchEmptySub: '换个词搜搜看，或者清空搜索框。',
    listEmptySub: '点上面的“新建笔记”，马上开始记第一页吧。',
    untitledNote: '未命名笔记',
    previewWhiteboardStrokes: (n: number) => `无限白板 · 共 ${n} 笔`,
    previewWhiteboardBlank: '空白无限白板',
    previewPdfPages: (n: number) => `已导入讲义/图片，共 ${n} 页`,
    previewInkPages: (n: number) => `含手写笔迹，共 ${n} 页`,
    previewChecklist: (text: string) => `待办清单：${text}`,
    previewEmpty: '空白笔记',
    tagWhiteboard: '白板',
    tagPdf: '讲义',
    tagPages: (n: number) => `${n}页`,
    tagInk: '手写',

    // Relative time
    timeJustNow: '刚刚',
    timeMinsAgo: (m: number) => `${m} 分钟前`,
    timeToday: (hhmm: string) => `今天 ${hhmm}`,
    timeYesterday: (hhmm: string) => `昨天 ${hhmm}`,
    timeDate: (month: number, day: number) => `${month}月${day}日`,

    // NoteEditor
    editorAria: '笔记编辑区',
    backToList: '返回笔记列表',
    showSidebar: '显示侧边栏',
    focusWriting: '全屏专注书写',
    selectNotebookAria: '选择所属笔记本',
    writingModeAria: '书写模式',
    modeMixed: '文字+手写',
    modeText: '专注打字',
    modeDraw: '分页手写',
    modeWhiteboard: '无限白板',
    paperTemplateBtn: '纸张模板',
    paperTemplateTitle: '切换康奈尔、横线、方格、纸色或导入自定义纸张模板',
    paperPopoverAria: '纸张模板与底色',
    choosePaperTemplate: '选择纸张模板',
    tplLined: '横线纸',
    tplLinedDesc: '经典横线',
    tplGrid: '方格纸',
    tplGridDesc: '画图对齐',
    tplDotted: '点阵纸',
    tplDottedDesc: '清爽手账',
    tplCornell: '康奈尔纸',
    tplCornellDesc: '学习总结',
    tplBlank: '空白纸',
    tplBlankDesc: '自由涂画',
    choosePaperColor: '选择纸张底色',
    paperColorAuto: '跟随主题',
    paperColorPure: '纯净冷白',
    paperColorSnow: '柔和冰白',
    paperColorCream: '护眼米黄',
    paperColorKraft: '复古牛皮',
    paperColorBlush: '樱花淡粉',
    paperColorPeach: '柔光蜜桃',
    paperColorSage: '淡青绿',
    paperColorMist: '云朵浅蓝',
    paperColorLavender: '雾感浅紫',
    paperColorSlate: '深夜石板',
    paperColorChalkboard: '黑板深绿',
    importCustomTplTitle: '导入自己的纸张图片模板',
    uploadImage: '上传图片',
    customTplFallback: '自选模板',
    exportPdfBtn: '导出文档',
    exportPdfTitle: '把所有页面和手写批注一起导出为电子文档',
    moreActionsTitle: '更多操作（置顶、导出文字、打印、切换语言、删除）',
    moreActionsAria: '更多操作',
    unpinNote: '取消置顶',
    pinNote: '置顶这篇笔记',
    exportPlainText: '导出纯文字稿',
    printPage: '打印本页',
    confirmDeleteNote: '再次点击确认删除',
    deleteNote: '删除这篇笔记',
    saving: '保存中',
    signInAndSave: '登录并保存',
    savedOffline: '已离线存好',
    saved: '已保存',
    save: '保存',
    gotIt: '知道了',
    whiteboardTitlePlaceholder: '给这张无限白板起个名字…',
    noteTitlePlaceholder: '给这一本笔记起个标题…',
    pinnedBadge: '已置顶',
    bodyPlaceholder: '想到什么就写下来，哪怕只有几个零碎词也没关系…',
    pageBarAria: '多页翻页与导入工具栏',
    prevPage: '上一页',
    nextPage: '下一页',
    pageCounter: (cur: number, total: number) => `第 ${cur} / ${total} 页`,
    pageJumpAria: '快速跳页',
    pagePill: (n: number) => `第 ${n} 页`,
    importPdfBtn: '导入讲义',
    importPdfTitle: '导入平板或云盘里的电子讲义直接批注',
    addPhotoBtn: '插图页',
    addPhotoTitle: '插入一张图片，在图片上圈画批注',
    addPageBtn: '加一页',
    addPageTitle: '在当前页后面插入一张新纸',
    confirmDeletePage: '确认删这页',
    deletePageTitle: '删掉当前这一页',
    deletePageAria: '删掉当前页',

    // Editor busy & notice messages
    busyMakingTemplate: '正在制作你的专属纸张模板…',
    noticeTemplateApplied: '已换上你的自选纸张模板，以后新建页面也能直接套用！',
    noticeTemplateFailed: '导入模板图片失败，请换一张图再试。',
    noticeMaxPages: (max: number) => `一本笔记最多放 ${max} 页，可以新建一本继续写哦。`,
    noticeMaxPagesImport: (max: number) =>
      `这本笔记已经满 ${max} 页啦，请先新建一本再导入新讲义。`,
    noticeMaxPagesPhoto: (max: number) =>
      `这本笔记已经满 ${max} 页啦，可以新建一本继续放。`,
    busyOpeningPdf: '正在打开电子讲义…',
    busyImportingPdfPage: (cur: number, total: number) =>
      `正在导入讲义第 ${cur} / ${total} 页…`,
    noticePdfTruncated: (imported: number, total: number) =>
      `已导入前 ${imported} 页（原文档共 ${total} 页），可以直接拿笔在上面画重点和批注啦！`,
    noticePdfImported: (imported: number) =>
      `已成功导入 ${imported} 页讲义！可以直接拿笔批注，写完点顶部导出就能带走。`,
    noticePdfFailedPrefix: (msg: string) => `导入文档时遇到问题：${msg}`,
    noticePdfFailedGeneric: '没能打开这个文档，请确认文件没有加密损坏。',
    busyInsertingPhoto: '正在插入图片页…',
    noticePhotoInserted: '图片页已插好，现在可以直接在图片上圈画和写字啦！',
    noticePhotoFailed: '插入图片失败，请再试一次。',
    busyRelinkingPdf: '正在重新对齐讲义底图…',
    busyRelinkingPage: (cur: number, total: number) => `正在对齐第 ${cur} / ${total} 页…`,
    noticeRelinkSuccess: '讲义底图已经重新对齐回来啦！',
    noticeRelinkFailed: '对齐原讲义没有成功，请确认选的是原来那份文件。',
    busyExportingPdf: '正在生成带批注的整本电子文档…',
    busyExportingPage: (cur: number, total: number) => `正在整理第 ${cur} / ${total} 页…`,
    defaultPdfName: '轻纸本笔记',
    noticePdfShared:
      '已打开平板分享窗口，选“存储到文件 → iCloud 云盘”就能永久保存啦！',
    noticePdfDownloaded: '整本带批注的电子文档已经下载好啦！',
    noticePdfExportFailed: '导出电子文档时遇到一点小问题，请再试一次。',

    // Checklist
    addChecklistBtn: '加一条待办清单',
    checklistTitle: '待办清单',
    checklistProgress: (done: number, total: number) => `已完成 ${done} / ${total}`,
    unmarkDone: '取消完成',
    markDone: '标记完成',
    checklistItemPlaceholder: '待办事项…',
    deleteItemAria: '删除这一项',
    checklistNewPlaceholder: '写一条要做的事，按回车添加…',
    addBtn: '添加',

    // HandwritingCanvas
    canvasAriaInfinite: '无限大白板',
    canvasAriaPage: '手写批注区',
    brushesAria: '笔刷与工具选择',
    brushFountain: '钢笔',
    brushFountainTitle: '钢笔：带笔锋粗细变化',
    brushBallpoint: '圆珠笔',
    brushBallpointTitle: '圆珠笔：粗细均匀利落',
    brushPencil: '铅笔',
    brushPencilTitle: '铅笔：柔和纸张铅芯质感',
    brushHighlighter: '荧光笔',
    brushHighlighterTitle: '荧光笔：半透明不盖黑字',
    toolEraser: '橡皮',
    toolEraserTitle: '橡皮擦',
    toolLasso: '圈选',
    toolLassoTitle: '用笔圈起来整体挪动、缩放或换颜色',
    toolPan: '拖画布',
    toolPanTitle: '鼠标按住拖动画布（平板上直接用一根手指拖就行）',
    colorsAria: '颜色选择',
    inkColors: [
      '墨黑',
      '石板灰',
      '朱红',
      '玫粉',
      '橘橙',
      '焦糖棕',
      '青松绿',
      '草木绿',
      '孔雀青',
      '钴蓝',
      '鸢尾紫',
      '粉笔白',
    ],
    highlighterColors: [
      '柠檬黄',
      '蜜桃橙',
      '珊瑚粉',
      '樱花粉紫',
      '薰衣草紫',
      '晴空蓝',
      '薄荷青',
      '嫩芽绿',
    ],
    hexCustomSection: '输入 6 位色号（Hex）添加颜色',
    hexSavedSection: '我添加的颜色',
    hexPresetSection: '精选色板',
    hexInputPlaceholder: '输入 6 位色号，如 F7EEDB',
    hexPenPlaceholder: '输入 6 位色号，如 2563EB',
    hexAddBtn: '添加',
    hexAddAndUseBtn: '添加并使用',
    hexInvalidHint: '请输入 6 位色号（数字 0-9 或字母 A-F，如 FF6B6B）',
    hexColorWheelAria: '从色盘选色',
    hexRemoveColorAria: '删掉这个自选颜色',
    moreColorsBtnTitle: '更多颜色 · 输入 6 位色号（Hex）',
    moreColorsPopoverAria: '更多画笔颜色与自定义色号',
    toastCustomColorAdded: (hex: string) => `已添加颜色 ${hex}`,
    sizesAria: '粗细选择',
    sizeLabels: ['细', '中', '粗'],
    lineStyleAria: '线条样式',
    lineSolid: '实线',
    lineDashed: '虚线',
    lineDotted: '点线',
    handDragOn: '手拖·笔写',
    handDragOff: '手指也能写',
    handDragTitle: '开启后，手指滑动/双指缩放画布，只有手写笔（或鼠标）写字',
    toastHandDragInfinite: '已开启“手拖·笔写”：单指任意拖白板、双指缩放，笔直接画',
    toastHandDragPage: '已开启“手拖·笔写”：手指滑屏缩放，笔直接写',
    toastFingerDraw: '已切为“手指也能写”：手指和笔都能直接画',
    autoShapeOn: '停顿变规整',
    autoShapeOff: '纯自由画',
    autoShapeTitle: '画直线、圆、方框或箭头时，收笔停顿半秒自动变规整',
    zoomAria: '缩放与白板定位',
    zoomOut: '缩小',
    zoomIn: '放大',
    zoomResetTitle: '点一下恢复 100% 并回原点',
    fitAll: '适配全图',
    fitAllTitle: '一键把白板上所有画过的内容居中显示',
    centerView: '回中心',
    centerViewTitle: '回到白板中心原点',
    undoTitle: '撤销上一笔（平板也支持双指轻点）',
    undoAria: '撤销',
    redoTitle: '恢复上一笔（平板也支持三指轻点）',
    redoAria: '重做',
    clearCanvas: '清空画布',
    exportImgInfiniteTitle: '把整张白板内容存成高清图片',
    exportImgPageTitle: '把这一页存成图片',
    exportImgAria: '存为图片',
    eraserBarAria: '橡皮擦设置',
    eraserModeLabel: '橡皮擦模式：',
    eraseAll: '擦全部笔迹',
    eraseHighlighterOnly: '只擦荧光笔（保留黑字）',
    eraserAutoReturnOn: (brushName: string) => `擦完自动切回${brushName}`,
    eraserAutoReturnOff: '保持橡皮不自动切回',
    lassoBarAria: '圈选操作栏',
    lassoEmptyHint:
      '用笔把想挪动的字或图形画一圈围起来，就能一起拖动挪位、拉右下角蓝点缩放、改颜色或复制。',
    lassoSelectedCount: (n: number) => `已选中 ${n} 笔：`,
    recolorTo: (colorLabel: string) => `改成${colorLabel}`,
    duplicateBtn: '复制一份',
    deleteSelectedBtn: '删掉选中',
    clearSelection: '取消选中',
    toastNoUndo: '已经退到最前面啦',
    toastGestureUndo: '双指轻点 · 已撤销',
    toastNoRedo: '没有可恢复的笔迹啦',
    toastGestureRedo: '三指轻点 · 已恢复',
    toastShapeSnapped: (shapeName: string) => `已规整为${shapeName}（拖动可调大小）`,
    toastLassoCaptured: (n: number) =>
      `已圈选 ${n} 笔（可拖动挪位、拉右下角缩放或改色）`,
    toastAutoReturnBrush: (brushName: string) => `擦完啦 · 已自动切回${brushName}`,
    capacityFullWrite: '这本笔记的手写笔迹快存满啦，建议新建一本笔记继续写。',
    capacityFullDuplicate: '这本笔记的手写容量快满啦，没法再复制更多笔迹了。',
    toastRecolored: '已修改选中笔迹颜色',
    toastDuplicated: '已复制一份，拖着就能摆去别处',
    toastDeletedSelection: '已删除选中的笔迹',
    toastBoardCentered: '已回到白板中心',
    toastBoardFitted: '已居中显示全部白板内容',
    toastBoardEmptyExport: '白板还是空的，画几笔再导出吧',
    toastBoardExported: '已导出整张白板高清图',
    exportBoardFilenamePrefix: '轻纸本-白板全图',
    exportPageFilenamePrefix: '轻纸本-手写页',
    relinkBannerMain:
      '这一页的讲义底图保存在你之前那台设备上（批注笔迹都已完好同步）。',
    relinkBannerPdf: '重新选一下原讲义文件，底图就能立刻对齐回来。',
    relinkBannerIcloud: '通过 iCloud 完整备份恢复即可带回底图。',
    relinkPdfBtn: '重新关联原讲义',
    placeholderInfinite:
      '无限大白板 · 手写笔随处画脑图、方框和箭头 · 单指自由拖画布 · 双指缩放',
    placeholderPageHandDrag:
      '手写笔直接写字（画线/圆停顿半秒自动变规整）· 手指拖动纸张 · 双指轻点撤销',
    placeholderPageFinger:
      '用手指或手写笔写字（画线/圆停顿半秒自动变规整）· 双指轻点撤销',

    // Shapes
    shapes: {
      line: '直线',
      arrow: '箭头',
      rect: '方框',
      ellipse: '圆形',
    } as Record<SnappedShapeKind, string>,

    // Cornell canvas labels
    cornellTopic: '主题',
    cornellDate: '日期',
    cornellCues: '关键词 / 疑问',
    cornellNotes: '课堂 / 阅读笔记',
    cornellSummary: '本页总结',

    // iPad Install Modal
    installTitle: '放到平板桌面，像普通软件一样点开',
    installClose: '关闭',
    installDesc:
      '不用去商店花钱买，也不用包月订阅。在平板上只需要点三下，桌面上就会多出一个「轻纸本」图标，点开直接全屏记笔记：',
    installStep1Title: '第一步：点屏幕顶部的“分享”按钮',
    installStep1Desc:
      '用平板自带浏览器打开本页后，点地址栏旁边那个“方框带向上箭头”的小图标。',
    installStep2Title: '第二步：选择“添加到主屏幕”',
    installStep2Desc: '在弹出的菜单里往下滑一点，找到带加号的“添加到主屏幕”点一下。',
    installStep3Title: '第三步：点右上角“添加”就完成啦',
    installStep3Desc:
      '回到平板桌面就能看到「轻纸本」图标，以后点它直接全屏打开，干干净净没有多余按钮。',
    installConfirm: '我知道啦',

    // iCloud Backup Modal
    backupTitle: 'iCloud 云盘备份与恢复',
    backupDesc:
      '平时记的笔记都会自动保存；如果想在自己的苹果 iCloud 云盘里再留一份底，或者换新平板时整套搬过去，直接用下面两个按钮就行，完全免费。',
    backupStep1Title: '第一步：存进 iCloud 云盘',
    backupStep1Desc: (nbs: number, notes: number) =>
      `会把当前 ${nbs} 个笔记本、${notes} 篇笔记（连同待办清单和手写笔迹）全部原样打成一个备份包。`,
    backupPacking: '正在打包…',
    backupNoNotes: '还没有笔记可备份',
    backupExportBtn: '一键打包存进 iCloud',
    backupPlainTextLink: '或者只导出纯文字方便直接看',
    backupMicroTip:
      '在平板上点完后，选弹出来的“存储到文件 → iCloud 云盘 → 存储”就行。',
    backupStep2Title: '第二步：从 iCloud 云盘导回',
    backupStep2Desc:
      '打开平板“文件 → iCloud 云盘”选中之前存好的备份包，所有文字和手写笔迹都会原样回来，不会覆盖你现有的笔记。',
    backupRestoring: '正在恢复笔记和手写笔迹…',
    backupRestoreBtn: '从 iCloud 云盘选文件恢复',
    backupSharedMsg:
      '备份包已经交给系统分享窗口啦，选“存储到文件 → iCloud 云盘”就稳妥存好了！',
    backupDownloadedMsg:
      '完整备份包已经下载好啦！在平板“文件 → 下载项”里长按它，选“移动 → iCloud 云盘”就能存进苹果云盘。',
    backupExportErr: '打包备份时遇到一点小问题，请再试一次。',
    backupRestoreSuccess: (nbs: number, notes: number, skipped: number) => {
      const parts: string[] = [];
      if (nbs > 0) parts.push(`${nbs} 个笔记本`);
      parts.push(`${notes} 篇笔记`);
      const skip =
        skipped > 0 ? `（已自动跳过 ${skipped} 篇原本就有的重复笔记）` : '';
      return `恢复完成！已导回 ${parts.join('、')}${skip}。`;
    },
    backupRestoreErr: '读取备份文件没成功，请换个文件再试。',
    backupEmptyPkgErr: '这个备份包里面没有可恢复的笔记内容。',

    // Export plain text / Backup utils / PDF utils
    txtUncategorized: '未分类',
    txtNoteHeader: (idx: number, title: string) => `===== 第 ${idx} 篇：${title} =====`,
    txtNotebookLine: (name: string, pinned: boolean) =>
      `所属本子：${name}${pinned ? '（已置顶）' : ''}`,
    txtNoBody: '（无正文文字）',
    txtChecklistHeader: '待办清单：',
    txtDoneTag: '[已完成]',
    txtTodoTag: '[未完成]',
    txtStrokesSummary: (pages: number, strokes: number) =>
      `（共 ${pages} 页手写/批注，合计 ${strokes} 笔）`,
    txtExportBanner: (count: number, dateStr: string) =>
      `轻纸本 · 全部笔记备份（共 ${count} 篇）\n导出日期：${dateStr}`,
    txtExportFilenamePrefix: '轻纸本备份',
    backupFilePrefix: '轻纸本完整备份',
    backupShareTitle: '轻纸本完整备份',
    backupErrNotJson:
      '这个文件不是轻纸本的备份包，请确认选的是之前导出的完整备份文件。',
    backupErrInvalidFormat: '备份文件格式不对，请换一个正确的轻纸本备份文件。',
    backupErrNoNotes: '没在文件里找到轻纸本的笔记内容，请确认没有选错文件。',
    backupDefaultFolder: (idx: number) => `导入的文件夹 ${idx}`,
    backupDefaultNotebook: (idx: number) => `导入的笔记本 ${idx}`,
    pdfPageLabel: (num: number) => `第 ${num} 页`,
    imgReadErr: '无法读取这张图片，请换一张再试。',
    imgDefaultTplName: '自定义模板',
    canvasExportErr: '导出页面图像失败',

    // Bookshelf / Library cover view
    libraryAria: '我的书架封面主页',
    shelfTabAll: '书架',
    shelfTabPdfs: 'PDF 讲义',
    shelfTabPinned: '置顶收藏',
    shelfRootTitle: '我的书架',
    shelfSearchPlaceholder: '搜文件夹、本子、笔记或讲义…',
    shelfBack: '返回',
    shelfBackTo: (name: string) => `返回${name}`,
    shelfNewFolder: '新建文件夹',
    shelfNewNotebook: '新建本子',
    shelfNewNote: '新建笔记',
    shelfNewWhiteboard: '无限白板',
    shelfImportPdf: '导入 PDF',
    shelfSectionFolders: '文件夹',
    shelfSectionNotebooks: '笔记本',
    shelfSectionDocs: 'PDF 讲义与随手笔记',
    shelfSectionNotesInNb: '本子里的笔记与讲义',
    shelfSectionSearchResults: '搜索结果',
    shelfEmptyFolderBadge: '空文件夹',
    shelfFolderMeta: (subCount: number, nbCount: number, noteCount: number) => {
      const parts: string[] = [];
      if (subCount > 0) parts.push(`${subCount} 个子文件夹`);
      if (nbCount > 0) parts.push(`${nbCount} 个本子`);
      if (noteCount > 0) parts.push(`${noteCount} 篇`);
      return parts.length > 0 ? parts.join(' · ') : '空文件夹';
    },
    shelfNotebookCount: (n: number) => (n === 0 ? '空白本子' : `${n} 篇笔记`),
    shelfCardMoreAria: '更多选项',
    shelfOpen: '打开',
    shelfMoveToNotebook: '放进笔记本',
    shelfMoveNoteTitle: '把这篇笔记放进哪个本子？',
    shelfNoNotebookOption: '放在书架外层（随手记）',
    shelfMoveNotebookTitle: '把这个本子放进哪个文件夹？',
    shelfRenameTitle: '修改名称',
    shelfSaveBtn: '保存',
    shelfDraftBadge: '未保存草稿',
    shelfDraftSub: '点开继续写，登录后自动保存',
    shelfWelcomeTitle: '欢迎打开轻纸本',
    shelfWelcomeSub:
      '像整理书桌一样，用文件夹、笔记本和讲义封面收好你的每一页。直接点下面卡片就能开始写，完全免费无订阅。',
    shelfQuickStartNoteSub: '打字、手写、待办清单随手记',
    shelfQuickStartPdfSub: '导入讲义直接拿笔划重点批注',
    shelfQuickStartBoardSub: '360° 无限大画布画脑图',
    shelfQuickStartNotebookSub: '建一本带封面的专属笔记本',
    shelfQuickStartFolderSub: '按学科或项目归类收纳本子',
    shelfEmptyPdfsTitle: '还没有导入过 PDF 讲义',
    shelfEmptyPdfsSub: '点上方“导入 PDF”，就能把平板或云盘里的讲义变成封面直接批注。',
    shelfEmptyPinnedTitle: '还没有置顶收藏的笔记',
    shelfEmptyPinnedSub: '打开任意笔记点右上角“··· → 置顶”，常用笔记就会固定在这里。',
    shelfEmptyNotebookTitle: '这本笔记还是空的',
    shelfEmptyNotebookSub: '点上方“新建笔记”或“导入 PDF”，记下这本的第一页吧。',
    shelfEmptyFolderTitle: '这个文件夹还是空的',
    shelfEmptyFolderSub: '点上方“新建本子”或“新建文件夹”，把相关内容装进来。',
    shelfEmptySearchTitle: '没找到匹配的内容',
    shelfEmptySearchSub: '换个关键词试试，或者清空搜索框回到书架。',
    shelfConfirmDeleteShort: '确认删除',
    shelfThemeCycleTitle: '切换外观主题（冷白 / 护眼 / 夜间）',
    shelfIcloudShort: 'iCloud',
    shelfIpadShort: '平板桌面',
    shelfSignInShort: '登录',
    shelfAccountAria: '账号与同步状态',
    shelfCoverPreviewLabel: '封面预览',
    shelfPdfCoverHint: 'PDF 讲义',
    shelfMoveNoteDone: '已移动到选中的本子',
    errMoveNote: '移动笔记没有成功，请再试一次。',
    errSyncMoveNote: '联网同步移动笔记时遇到问题，请刷新重试。',
    errTogglePin: '更新置顶状态失败，请再试一次。',
    errSyncTogglePin: '联网同步置顶状态时遇到问题，请刷新重试。',
    shelfSortAria: '排序方式',
    shelfSortRecent: '按最近',
    shelfSortName: '按名称',
    shelfViewAria: '切换显示方式',
    shelfViewGrid: '封面网格',
    shelfViewList: '清单列表',
    swipePrevReady: '松手翻到上一页',
    swipeNextReady: '松手翻到下一页',
    swipeAddPull: '继续滑动加新页',
    swipeAddReady: '松手添加新的一页 +',
    swipePullUpHint: '继续上拉加新页',
    swipeAddedPageToast: (n: number) => `已自动加出第 ${n} 页`,
    swipeBottomAddHint: '最后一页 · 左滑或上拉自动加新页（也可轻点这里加一页）',
    swipeBottomAddHintVertical: '最后一页 · 底部继续上拉自动加新页（也可轻点这里加一页）',
    scrollDirAria: '翻页方向',
    scrollVertical: '竖滑翻页',
    scrollHorizontal: '横滑翻页',
    scrollVerticalTitle: '上下连续滑动翻页（推荐）',
    scrollHorizontalTitle: '左右滑动单页翻页',
    renameNoteMenu: '修改名称',
    renameNotePlaceholder: '输入新的名称…',
    errRenameNote: '修改名称没有成功，请再试一次。',
    errSyncRenameNote: '联网同步修改名称时遇到问题，请刷新重试。',
    verticalPageBadge: (cur: number, total: number, label?: string) =>
      label ? `第 ${cur} / ${total} 页 · ${label}` : `第 ${cur} / ${total} 页`,
  },

  en: {
    appName: 'LightPaper',
    appTitle: 'LightPaper · iPad Notes & Whiteboard',
    appTagline: 'Free Forever · No Subscriptions',
    switchLangShort: '中文',
    switchLangLabel: '切换为中文',
    switchLangMenu: '切换为中文（Chinese）',

    // Offline / Global banners
    offlineSignedIn:
      'Offline mode · Your notes and whiteboards are saved locally and will sync automatically when back online',
    offlineGuest:
      'Offline mode · Sign in once while online to enable seamless offline saving anytime',
    syncingBack: 'Syncing your offline notes to the cloud…',
    openInNewWindow: 'Open in New Window & Sign In',
    closeNotice: 'Dismiss notice',

    // App CRUD & sync errors
    errReadFolders: 'Could not load folders. Please refresh and try again.',
    errReadNotebooks: 'Could not load notebooks. Please refresh and try again.',
    errReadNotes: 'Could not load notes. Please refresh and try again.',
    errSyncSave: 'Sync failed when reconnecting. Please refresh and save again.',
    errSaveNote: 'Could not save this note. Please check your connection and try again.',
    errSyncDeleteNote: 'Could not sync note deletion. Please refresh and try again.',
    errDeleteNote: 'Could not delete this note. Please try again.',
    errSyncCreateFolder: 'Could not sync new folder. Please refresh and try again.',
    errCreateFolder: 'Could not create folder. Please try again.',
    errSyncRenameFolder: 'Could not sync folder rename. Please refresh and try again.',
    errRenameFolder: 'Could not rename folder. Please try again.',
    errSyncDeleteFolder: 'Could not sync folder deletion. Please refresh and try again.',
    errDeleteFolder: 'Could not delete folder. Please try again.',
    errSyncCreateNotebook: 'Could not sync new notebook. Please refresh and try again.',
    errCreateNotebook: 'Could not create notebook. Please try again.',
    errSyncRenameNotebook: 'Could not sync notebook rename. Please refresh and try again.',
    errRenameNotebook: 'Could not rename notebook. Please try again.',
    errSyncMoveNotebook: 'Could not sync moving notebook. Please refresh and try again.',
    errMoveNotebook: 'Could not move notebook. Please try again.',
    errSyncDeleteNotebook: 'Could not sync notebook deletion. Please refresh and try again.',
    errDeleteNotebook: 'Could not delete notebook. Please try again.',

    // Auth messages
    authOfflineError:
      'Your device is offline. Connect to the internet once to sign in — after that, offline saving works anytime.',
    authDomainPropagating:
      'Sign-in is still finishing setup. Wait 30 seconds and refresh, or open in a new window below.',
    authPopupBlocked:
      'This window blocked the sign-in popup. Tap below to open in a new window and sign in.',
    authFailed: 'Sign-in did not complete. Please try again.',

    // Headings & Sidebar
    sidebarAria: 'Folders and notebooks',
    quickFiltersAria: 'Quick filters',
    allNotes: 'All Notes',
    pinnedNotes: 'Pinned',
    quickNotes: 'Quick Notes',
    folderFallback: 'Folder',
    notebookFallback: 'Notebook',
    foldersAndNotebooks: 'Folders & Notebooks',
    newFolderBtn: 'Folder',
    newFolderTitle: 'New folder',
    newNotebookBtn: 'Notebook',
    newNotebookTitle: 'New notebook',
    folderNamePlaceholder: 'Folder name, e.g. Study, Work',
    notebookNamePlaceholder: 'Notebook name, e.g. Calculus, Meetings',
    parentFolderAria: 'Parent folder',
    targetFolderAria: 'Folder',
    topLevelOption: 'Top level',
    topLevelNoFolder: 'Top level (no folder)',
    placeInPrefix: 'Inside: ',
    moveIntoPrefix: 'Move to: ',
    chooseFolderColor: 'Choose folder color',
    chooseColor: 'Choose color',
    chooseIcon: 'Choose icon',
    cancel: 'Cancel',
    creating: 'Creating…',
    createFolderSubmit: 'Create Folder',
    createNotebookSubmit: 'Create Notebook',
    emptySidebarTip:
      'Tap Folder or Notebook above to organize your notes and PDF handouts neatly.',
    emptyFolderHint: 'Empty folder — tap + to add a notebook',
    saveNewName: 'Save name',
    saveFolderName: 'Save folder name',
    cancelRename: 'Cancel rename',
    deleteShort: 'Del',
    cancelDelete: 'Cancel delete',
    moveToFolder: 'Move to another folder',
    rename: 'Rename',
    deleteNotebookTitle: 'Delete notebook (notes inside are kept safely)',
    deleteNotebookAria: 'Delete notebook',
    chooseTargetFolder: 'Choose destination folder',
    closeMove: 'Close move',
    collapseFolder: 'Collapse folder',
    expandFolder: 'Expand folder',
    newNotebookInFolderTitle: 'New notebook in this folder',
    newNotebookInFolderAria: 'New notebook here',
    newSubfolder: 'New subfolder',
    renameFolder: 'Rename folder',
    deleteFolderTitle: 'Delete folder (notebooks and notes inside are kept safely)',
    deleteFolderAria: 'Delete folder',
    themeAria: 'Appearance',
    themeLight: 'Light',
    themeWarm: 'Warm',
    themeDark: 'Dark',
    icloudBackupBtn: 'iCloud Backup & Restore',
    addToIpadBtn: 'Add to iPad Home Screen',
    defaultAvatarChar: 'M',
    defaultAccountName: 'My Account',
    cloudSyncActive: 'Cloud sync active',
    signOut: 'Sign out',
    guestSignInTip:
      'Sign in to keep every page safely synced and edit offline anytime.',
    signInWithGoogle: 'Sign in with Google',

    // NoteList
    noteListAria: 'Notes list',
    openSidebarAria: 'Open sidebar',
    newNote: 'New Note',
    searchPlaceholder: 'Search titles or content…',
    guestEmptyTitle: 'Start writing or import a PDF on the right',
    guestEmptySub:
      'Tap "Sign In & Save" at the top right to keep all your notes and annotations here.',
    searchEmptyTitle: 'No matching notes',
    listEmptyTitle: 'Nothing here yet',
    searchEmptySub: 'Try another keyword or clear your search.',
    listEmptySub: 'Tap "New Note" above to start your first page.',
    untitledNote: 'Untitled Note',
    previewWhiteboardStrokes: (n: number) => `Whiteboard · ${n} strokes`,
    previewWhiteboardBlank: 'Blank infinite whiteboard',
    previewPdfPages: (n: number) => `PDF / image · ${n} ${n === 1 ? 'page' : 'pages'}`,
    previewInkPages: (n: number) => `Handwriting · ${n} ${n === 1 ? 'page' : 'pages'}`,
    previewChecklist: (text: string) => `Checklist: ${text}`,
    previewEmpty: 'Empty note',
    tagWhiteboard: 'Board',
    tagPdf: 'PDF',
    tagPages: (n: number) => `${n}p`,
    tagInk: 'Ink',

    // Relative time
    timeJustNow: 'Just now',
    timeMinsAgo: (m: number) => `${m}m ago`,
    timeToday: (hhmm: string) => `Today ${hhmm}`,
    timeYesterday: (hhmm: string) => `Yesterday ${hhmm}`,
    timeDate: (month: number, day: number) => {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${months[Math.max(0, Math.min(11, month - 1))]} ${day}`;
    },

    // NoteEditor
    editorAria: 'Note editor',
    backToList: 'Back to notes',
    showSidebar: 'Show sidebar',
    focusWriting: 'Focus mode',
    selectNotebookAria: 'Select notebook',
    writingModeAria: 'Writing mode',
    modeMixed: 'Mixed',
    modeText: 'Text',
    modeDraw: 'Pages',
    modeWhiteboard: 'Board',
    paperTemplateBtn: 'Paper',
    paperTemplateTitle: 'Switch paper style, tint, or upload a custom template',
    paperPopoverAria: 'Paper template and tint',
    choosePaperTemplate: 'Paper Template',
    tplLined: 'Lined',
    tplLinedDesc: 'Classic ruled',
    tplGrid: 'Grid',
    tplGridDesc: 'Clean squares',
    tplDotted: 'Dotted',
    tplDottedDesc: 'Bullet grid',
    tplCornell: 'Cornell',
    tplCornellDesc: 'Study notes',
    tplBlank: 'Blank',
    tplBlankDesc: 'Free canvas',
    choosePaperColor: 'Paper Tint',
    paperColorAuto: 'Auto',
    paperColorPure: 'Pure White',
    paperColorSnow: 'Cool Snow',
    paperColorCream: 'Warm Cream',
    paperColorKraft: 'Vintage Kraft',
    paperColorBlush: 'Sakura Blush',
    paperColorPeach: 'Soft Peach',
    paperColorSage: 'Soft Sage',
    paperColorMist: 'Cloud Mist',
    paperColorLavender: 'Mist Lavender',
    paperColorSlate: 'Midnight Slate',
    paperColorChalkboard: 'Chalkboard Green',
    importCustomTplTitle: 'Custom Image Template',
    uploadImage: 'Upload',
    customTplFallback: 'Custom Template',
    exportPdfBtn: 'Export PDF',
    exportPdfTitle: 'Export all pages and handwriting as a PDF document',
    moreActionsTitle: 'More actions (pin, export text, print, language, delete)',
    moreActionsAria: 'More actions',
    unpinNote: 'Unpin Note',
    pinNote: 'Pin Note',
    exportPlainText: 'Export Plain Text',
    printPage: 'Print Page',
    confirmDeleteNote: 'Tap Again to Delete',
    deleteNote: 'Delete Note',
    saving: 'Saving',
    signInAndSave: 'Sign In & Save',
    savedOffline: 'Saved Offline',
    saved: 'Saved',
    save: 'Save',
    gotIt: 'Got it',
    whiteboardTitlePlaceholder: 'Name this whiteboard…',
    noteTitlePlaceholder: 'Note title…',
    pinnedBadge: 'Pinned',
    bodyPlaceholder: 'Write anything on your mind — even a few rough ideas…',
    pageBarAria: 'Page navigation and import toolbar',
    prevPage: 'Prev',
    nextPage: 'Next',
    pageCounter: (cur: number, total: number) => `Page ${cur} / ${total}`,
    pageJumpAria: 'Jump to page',
    pagePill: (n: number) => `P.${n}`,
    importPdfBtn: 'Import PDF',
    importPdfTitle: 'Import a PDF document from your iPad or iCloud Drive to annotate',
    addPhotoBtn: 'Add Photo',
    addPhotoTitle: 'Insert an image page and annotate directly on top',
    addPageBtn: 'Add Page',
    addPageTitle: 'Insert a new blank page after this page',
    confirmDeletePage: 'Delete Page',
    deletePageTitle: 'Delete current page',
    deletePageAria: 'Delete current page',

    // Editor busy & notice messages
    busyMakingTemplate: 'Creating your custom paper template…',
    noticeTemplateApplied: 'Custom paper template applied! You can reuse it on any new page.',
    noticeTemplateFailed: 'Could not import that template image. Please try another image.',
    noticeMaxPages: (max: number) =>
      `Each note supports up to ${max} pages. Create a new note to keep writing.`,
    noticeMaxPagesImport: (max: number) =>
      `This note has reached ${max} pages. Create a new note to import another PDF.`,
    noticeMaxPagesPhoto: (max: number) =>
      `This note has reached ${max} pages. Create a new note to add more photos.`,
    busyOpeningPdf: 'Opening PDF…',
    busyImportingPdfPage: (cur: number, total: number) =>
      `Importing page ${cur} / ${total}…`,
    noticePdfTruncated: (imported: number, total: number) =>
      `Imported the first ${imported} pages (of ${total}). You can annotate directly with your pencil!`,
    noticePdfImported: (imported: number) =>
      `Imported ${imported} ${imported === 1 ? 'page' : 'pages'}! Annotate freely and export as PDF anytime.`,
    noticePdfFailedPrefix: (msg: string) => `Could not import PDF: ${msg}`,
    noticePdfFailedGeneric: 'Could not open this PDF. Make sure it is not encrypted or corrupted.',
    busyInsertingPhoto: 'Inserting photo page…',
    noticePhotoInserted: 'Photo page added! You can now sketch and annotate right on top.',
    noticePhotoFailed: 'Could not insert image. Please try again.',
    busyRelinkingPdf: 'Relinking original PDF pages…',
    busyRelinkingPage: (cur: number, total: number) => `Aligning page ${cur} / ${total}…`,
    noticeRelinkSuccess: 'Original PDF pages are back in place!',
    noticeRelinkFailed: 'Could not relink PDF. Please select the original file.',
    busyExportingPdf: 'Generating annotated PDF…',
    busyExportingPage: (cur: number, total: number) => `Rendering page ${cur} / ${total}…`,
    defaultPdfName: 'LightPaper-Note',
    noticePdfShared:
      'Share sheet opened — choose "Save to Files → iCloud Drive" to keep it forever!',
    noticePdfDownloaded: 'Annotated PDF downloaded!',
    noticePdfExportFailed: 'Could not export PDF. Please try again.',

    // Checklist
    addChecklistBtn: 'Add Checklist',
    checklistTitle: 'Checklist',
    checklistProgress: (done: number, total: number) => `${done} / ${total} done`,
    unmarkDone: 'Mark incomplete',
    markDone: 'Mark complete',
    checklistItemPlaceholder: 'To-do item…',
    deleteItemAria: 'Remove item',
    checklistNewPlaceholder: 'Add a task and press Enter…',
    addBtn: 'Add',

    // HandwritingCanvas
    canvasAriaInfinite: 'Infinite whiteboard',
    canvasAriaPage: 'Handwriting canvas',
    brushesAria: 'Brushes and tools',
    brushFountain: 'Fountain',
    brushFountainTitle: 'Fountain pen: pressure-sensitive strokes',
    brushBallpoint: 'Ballpoint',
    brushBallpointTitle: 'Ballpoint pen: crisp uniform strokes',
    brushPencil: 'Pencil',
    brushPencilTitle: 'Pencil: soft graphite texture',
    brushHighlighter: 'Highlighter',
    brushHighlighterTitle: 'Highlighter: translucent underlay marker',
    toolEraser: 'Eraser',
    toolEraserTitle: 'Eraser',
    toolLasso: 'Lasso',
    toolLassoTitle: 'Circle strokes to move, resize, recolor, or duplicate',
    toolPan: 'Pan',
    toolPanTitle: 'Drag canvas with mouse (on iPad, just drag with one finger)',
    colorsAria: 'Colors',
    inkColors: [
      'Ink Black',
      'Slate Gray',
      'Crimson',
      'Rose Pink',
      'Tangerine',
      'Caramel',
      'Pine Green',
      'Emerald',
      'Teal',
      'Royal Blue',
      'Iris Purple',
      'Chalk White',
    ],
    highlighterColors: [
      'Lemon',
      'Peach',
      'Coral Pink',
      'Orchid',
      'Lavender',
      'Sky Blue',
      'Mint Teal',
      'Lime Green',
    ],
    hexCustomSection: 'Add Custom 6-Digit Hex Color',
    hexSavedSection: 'Saved Custom Colors',
    hexPresetSection: 'Curated Palette',
    hexInputPlaceholder: '6-digit hex, e.g. F7EEDB',
    hexPenPlaceholder: '6-digit hex, e.g. 2563EB',
    hexAddBtn: 'Add',
    hexAddAndUseBtn: 'Add & Use',
    hexInvalidHint: 'Enter 6 hex digits (0-9, A-F), e.g. FF6B6B',
    hexColorWheelAria: 'Pick color from color wheel',
    hexRemoveColorAria: 'Remove custom color',
    moreColorsBtnTitle: 'More colors & 6-digit Hex',
    moreColorsPopoverAria: 'Brush color palette & custom hex',
    toastCustomColorAdded: (hex: string) => `Added color ${hex}`,
    sizesAria: 'Stroke width',
    sizeLabels: ['S', 'M', 'L'],
    lineStyleAria: 'Line style',
    lineSolid: 'Solid',
    lineDashed: 'Dashed',
    lineDotted: 'Dotted',
    handDragOn: 'Hand Pan · Pencil',
    handDragOff: 'Finger Draw',
    handDragTitle: 'When on, fingers pan & zoom while Apple Pencil (or mouse) writes',
    toastHandDragInfinite: 'Hand Pan · Pencil ON: 1-finger pan, 2-finger zoom, Pencil draws',
    toastHandDragPage: 'Hand Pan · Pencil ON: fingers scroll & zoom, Pencil writes',
    toastFingerDraw: 'Finger Draw ON: both finger and Pencil can draw',
    autoShapeOn: 'Auto-Shape',
    autoShapeOff: 'Freehand',
    autoShapeTitle: 'Hold at the end of a stroke to snap into a line, arrow, box, or circle',
    zoomAria: 'Zoom and canvas view',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    zoomResetTitle: 'Reset zoom to 100%',
    fitAll: 'Fit All',
    fitAllTitle: 'Center and fit all whiteboard strokes in view',
    centerView: 'Center',
    centerViewTitle: 'Return to whiteboard center',
    undoTitle: 'Undo (or 2-finger tap on iPad)',
    undoAria: 'Undo',
    redoTitle: 'Redo (or 3-finger tap on iPad)',
    redoAria: 'Redo',
    clearCanvas: 'Clear canvas',
    exportImgInfiniteTitle: 'Save full whiteboard as high-res PNG',
    exportImgPageTitle: 'Save this page as PNG',
    exportImgAria: 'Save as image',
    eraserBarAria: 'Eraser options',
    eraserModeLabel: 'Eraser:',
    eraseAll: 'All Strokes',
    eraseHighlighterOnly: 'Highlighter Only',
    eraserAutoReturnOn: (brushName: string) => `Auto-return to ${brushName}`,
    eraserAutoReturnOff: 'Stay on Eraser',
    lassoBarAria: 'Lasso actions',
    lassoEmptyHint:
      'Circle strokes to move them together, drag the blue corner dot to resize, recolor, or duplicate.',
    lassoSelectedCount: (n: number) => `${n} selected:`,
    recolorTo: (colorLabel: string) => `Recolor to ${colorLabel}`,
    duplicateBtn: 'Duplicate',
    deleteSelectedBtn: 'Delete',
    clearSelection: 'Clear selection',
    toastNoUndo: 'Nothing left to undo',
    toastGestureUndo: '2-finger tap · Undone',
    toastNoRedo: 'Nothing left to redo',
    toastGestureRedo: '3-finger tap · Redone',
    toastShapeSnapped: (shapeName: string) => `Snapped to ${shapeName} (drag to resize)`,
    toastLassoCaptured: (n: number) =>
      `Selected ${n} ${n === 1 ? 'stroke' : 'strokes'} — drag to move, resize, or recolor`,
    toastAutoReturnBrush: (brushName: string) => `Done erasing · Back to ${brushName}`,
    capacityFullWrite: 'This note is nearly full of handwriting. Start a new note to continue.',
    capacityFullDuplicate: 'Handwriting storage for this note is nearly full.',
    toastRecolored: 'Updated selected stroke color',
    toastDuplicated: 'Duplicated — drag anywhere on canvas',
    toastDeletedSelection: 'Deleted selected strokes',
    toastBoardCentered: 'Returned to whiteboard center',
    toastBoardFitted: 'Centered all whiteboard content',
    toastBoardEmptyExport: 'Whiteboard is empty — draw something first',
    toastBoardExported: 'Exported whiteboard as PNG',
    exportBoardFilenamePrefix: 'LightPaper-Whiteboard',
    exportPageFilenamePrefix: 'LightPaper-Page',
    relinkBannerMain:
      'This page’s PDF background lives on your other device (your annotations are synced safely).',
    relinkBannerPdf: 'Select the original PDF to restore the background instantly.',
    relinkBannerIcloud: 'Restore your full iCloud backup package to bring back the image.',
    relinkPdfBtn: 'Relink Original PDF',
    placeholderInfinite:
      'Infinite Whiteboard · Sketch mind maps, boxes & arrows with Pencil · 1-finger pan · 2-finger zoom',
    placeholderPageHandDrag:
      'Write with Apple Pencil (hold to snap shapes) · Pan with finger · 2-finger tap to undo',
    placeholderPageFinger:
      'Draw with finger or Pencil (hold to snap shapes) · 2-finger tap to undo',

    // Shapes
    shapes: {
      line: 'Line',
      arrow: 'Arrow',
      rect: 'Rectangle',
      ellipse: 'Circle',
    } as Record<SnappedShapeKind, string>,

    // Cornell canvas labels
    cornellTopic: 'Topic',
    cornellDate: 'Date',
    cornellCues: 'Cues / Questions',
    cornellNotes: 'Notes',
    cornellSummary: 'Summary',

    // iPad Install Modal
    installTitle: 'Add to iPad Home Screen like a Native App',
    installClose: 'Close',
    installDesc:
      'No App Store fees and no monthly subscriptions. Just 3 taps on your iPad adds a LightPaper icon to your Home Screen for full-screen offline note-taking:',
    installStep1Title: 'Step 1: Tap the Share button at the top',
    installStep1Desc:
      'Open this page in Safari on your iPad, then tap the Share icon (square with an upward arrow) beside the address bar.',
    installStep2Title: 'Step 2: Choose "Add to Home Screen"',
    installStep2Desc: 'Scroll down slightly in the menu and tap "Add to Home Screen".',
    installStep3Title: 'Step 3: Tap "Add" at the top right',
    installStep3Desc:
      'You’ll see the LightPaper icon on your Home Screen — open it anytime full-screen with zero browser clutter.',
    installConfirm: 'Got it',

    // iCloud Backup Modal
    backupTitle: 'iCloud Drive Backup & Restore',
    backupDesc:
      'Your notes save automatically. Use these two buttons anytime to keep an extra copy in your Apple iCloud Drive or move everything to a new iPad — 100% free.',
    backupStep1Title: 'Step 1: Save to iCloud Drive',
    backupStep1Desc: (nbs: number, notes: number) =>
      `Packages your ${nbs} ${nbs === 1 ? 'notebook' : 'notebooks'} and ${notes} ${notes === 1 ? 'note' : 'notes'} (including checklists, drawings & images) into one backup file.`,
    backupPacking: 'Packaging…',
    backupNoNotes: 'No notes to back up yet',
    backupExportBtn: 'Save Full Backup to iCloud',
    backupPlainTextLink: 'Or export readable plain text (.txt)',
    backupMicroTip:
      'On iPad, pick "Save to Files → iCloud Drive → Save" from the share sheet.',
    backupStep2Title: 'Step 2: Restore from iCloud Drive',
    backupStep2Desc:
      'Choose a backup file from Files → iCloud Drive to bring back your folders, notebooks, text, and handwriting without overwriting existing notes.',
    backupRestoring: 'Restoring notes and handwriting…',
    backupRestoreBtn: 'Choose Backup from iCloud Drive',
    backupSharedMsg:
      'Share sheet opened — pick "Save to Files → iCloud Drive" to store your backup safely!',
    backupDownloadedMsg:
      'Full backup downloaded! On iPad, open Files → Downloads, long-press the file, and choose Move → iCloud Drive.',
    backupExportErr: 'Could not create backup file. Please try again.',
    backupRestoreSuccess: (nbs: number, notes: number, skipped: number) => {
      const parts: string[] = [];
      if (nbs > 0) parts.push(`${nbs} ${nbs === 1 ? 'notebook' : 'notebooks'}`);
      parts.push(`${notes} ${notes === 1 ? 'note' : 'notes'}`);
      const skip =
        skipped > 0 ? ` (${skipped} existing ${skipped === 1 ? 'duplicate' : 'duplicates'} skipped)` : '';
      return `Restore complete! Imported ${parts.join(' and ')}${skip}.`;
    },
    backupRestoreErr: 'Could not read that backup file. Please choose another file.',
    backupEmptyPkgErr: 'This backup file does not contain any notes to restore.',

    // Export plain text / Backup utils / PDF utils
    txtUncategorized: 'Uncategorized',
    txtNoteHeader: (idx: number, title: string) => `===== Note #${idx}: ${title} =====`,
    txtNotebookLine: (name: string, pinned: boolean) =>
      `Notebook: ${name}${pinned ? ' (Pinned)' : ''}`,
    txtNoBody: '(No body text)',
    txtChecklistHeader: 'Checklist:',
    txtDoneTag: '[Done]',
    txtTodoTag: '[Todo]',
    txtStrokesSummary: (pages: number, strokes: number) =>
      `(${pages} ${pages === 1 ? 'page' : 'pages'} of handwriting/annotations, ${strokes} strokes)`,
    txtExportBanner: (count: number, dateStr: string) =>
      `LightPaper · All Notes Backup (${count} ${count === 1 ? 'note' : 'notes'})\nExported: ${dateStr}`,
    txtExportFilenamePrefix: 'LightPaper-Backup',
    backupFilePrefix: 'LightPaper-FullBackup',
    backupShareTitle: 'LightPaper Full Backup',
    backupErrNotJson:
      'This file is not a LightPaper backup package. Please select a previously exported backup file.',
    backupErrInvalidFormat: 'Invalid backup format. Please choose a valid LightPaper backup file.',
    backupErrNoNotes: 'No LightPaper notes were found in this file. Please double-check your file.',
    backupDefaultFolder: (idx: number) => `Imported Folder ${idx}`,
    backupDefaultNotebook: (idx: number) => `Imported Notebook ${idx}`,
    pdfPageLabel: (num: number) => `Page ${num}`,
    imgReadErr: 'Could not read that image. Please try another file.',
    imgDefaultTplName: 'Custom Template',
    canvasExportErr: 'Failed to export page image',

    // Bookshelf / Library cover view
    libraryAria: 'My Library Bookshelf',
    shelfTabAll: 'Library',
    shelfTabPdfs: 'PDFs',
    shelfTabPinned: 'Pinned',
    shelfRootTitle: 'My Library',
    shelfSearchPlaceholder: 'Search folders, notebooks, notes, or PDFs…',
    shelfBack: 'Back',
    shelfBackTo: (name: string) => `Back to ${name}`,
    shelfNewFolder: 'New Folder',
    shelfNewNotebook: 'New Notebook',
    shelfNewNote: 'New Note',
    shelfNewWhiteboard: 'Whiteboard',
    shelfImportPdf: 'Import PDF',
    shelfSectionFolders: 'Folders',
    shelfSectionNotebooks: 'Notebooks',
    shelfSectionDocs: 'PDFs & Quick Notes',
    shelfSectionNotesInNb: 'Notes & PDFs',
    shelfSectionSearchResults: 'Search Results',
    shelfEmptyFolderBadge: 'Empty folder',
    shelfFolderMeta: (subCount: number, nbCount: number, noteCount: number) => {
      const parts: string[] = [];
      if (subCount > 0) parts.push(`${subCount} ${subCount === 1 ? 'subfolder' : 'subfolders'}`);
      if (nbCount > 0) parts.push(`${nbCount} ${nbCount === 1 ? 'notebook' : 'notebooks'}`);
      if (noteCount > 0) parts.push(`${noteCount} ${noteCount === 1 ? 'note' : 'notes'}`);
      return parts.length > 0 ? parts.join(' · ') : 'Empty folder';
    },
    shelfNotebookCount: (n: number) =>
      n === 0 ? 'Empty notebook' : `${n} ${n === 1 ? 'note' : 'notes'}`,
    shelfCardMoreAria: 'More options',
    shelfOpen: 'Open',
    shelfMoveToNotebook: 'Move to Notebook',
    shelfMoveNoteTitle: 'Move this note to which notebook?',
    shelfNoNotebookOption: 'Top level (Quick Notes)',
    shelfMoveNotebookTitle: 'Move this notebook to which folder?',
    shelfRenameTitle: 'Rename',
    shelfSaveBtn: 'Save',
    shelfDraftBadge: 'Unsaved Draft',
    shelfDraftSub: 'Tap to resume — sign in to save',
    shelfWelcomeTitle: 'Welcome to LightPaper',
    shelfWelcomeSub:
      'Organize every page with tactile folders, notebook covers, and PDFs. Tap any card below to start right away — free forever, no subscriptions.',
    shelfQuickStartNoteSub: 'Type, handwrite, and check off tasks',
    shelfQuickStartPdfSub: 'Import PDFs and annotate with Apple Pencil',
    shelfQuickStartBoardSub: '360° infinite whiteboard for mind maps',
    shelfQuickStartNotebookSub: 'Create a custom notebook with cover & icon',
    shelfQuickStartFolderSub: 'Group notebooks by subject or project',
    shelfEmptyPdfsTitle: 'No PDFs imported yet',
    shelfEmptyPdfsSub: 'Tap "Import PDF" above to turn any PDF into an annotatable cover.',
    shelfEmptyPinnedTitle: 'No pinned notes yet',
    shelfEmptyPinnedSub: 'Open any note and tap "··· → Pin Note" to keep favorites here.',
    shelfEmptyNotebookTitle: 'This notebook is empty',
    shelfEmptyNotebookSub: 'Tap "New Note" or "Import PDF" above to add your first page.',
    shelfEmptyFolderTitle: 'This folder is empty',
    shelfEmptyFolderSub: 'Tap "New Notebook" or "New Folder" above to add items inside.',
    shelfEmptySearchTitle: 'No matching items',
    shelfEmptySearchSub: 'Try another keyword or clear the search box to return to your library.',
    shelfConfirmDeleteShort: 'Confirm Delete',
    shelfThemeCycleTitle: 'Switch appearance (Light / Warm / Dark)',
    shelfIcloudShort: 'iCloud',
    shelfIpadShort: 'iPad App',
    shelfSignInShort: 'Sign In',
    shelfAccountAria: 'Account and sync status',
    shelfCoverPreviewLabel: 'Cover preview',
    shelfPdfCoverHint: 'PDF Document',
    shelfMoveNoteDone: 'Moved to selected notebook',
    errMoveNote: 'Could not move this note. Please try again.',
    errSyncMoveNote: 'Could not sync moving this note. Please refresh and try again.',
    errTogglePin: 'Could not update pin state. Please try again.',
    errSyncTogglePin: 'Could not sync pin state. Please refresh and try again.',
    shelfSortAria: 'Sort order',
    shelfSortRecent: 'Recent',
    shelfSortName: 'Name',
    shelfViewAria: 'Display layout',
    shelfViewGrid: 'Cover Grid',
    shelfViewList: 'Compact List',
    swipePrevReady: 'Release for Previous Page',
    swipeNextReady: 'Release for Next Page',
    swipeAddPull: 'Keep swiping to add page',
    swipeAddReady: 'Release to add new page +',
    swipePullUpHint: 'Keep pulling up to add page',
    swipeAddedPageToast: (n: number) => `Added Page ${n}`,
    swipeBottomAddHint: 'Last page · Swipe left or pull up to add a new page (or tap here)',
    swipeBottomAddHintVertical: 'Last page · Pull up at the bottom to add a new page (or tap here)',
    scrollDirAria: 'Scroll direction',
    scrollVertical: 'Vertical',
    scrollHorizontal: 'Horizontal',
    scrollVerticalTitle: 'Scroll vertically through all pages (Recommended)',
    scrollHorizontalTitle: 'Swipe horizontally page by page',
    renameNoteMenu: 'Rename',
    renameNotePlaceholder: 'Enter a new name…',
    errRenameNote: 'Could not rename note. Please try again.',
    errSyncRenameNote: 'Could not sync note rename. Please refresh and try again.',
    verticalPageBadge: (cur: number, total: number, label?: string) =>
      label ? `Page ${cur} / ${total} · ${label}` : `Page ${cur} / ${total}`,
  },
} as const;

export type TranslationStrings = (typeof STRINGS)[Locale];

export function getStrings(locale: Locale = activeLocaleGlobal): TranslationStrings {
  return STRINGS[locale];
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: TranslationStrings;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'zh',
  setLocale: () => undefined,
  toggleLocale: () => undefined,
  t: STRINGS.zh,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>(() => activeLocaleGlobal);

  const setLocale = useCallback((next: Locale) => {
    activeLocaleGlobal = next;
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage quota/privacy issues
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(activeLocaleGlobal === 'zh' ? 'en' : 'zh');
  }, [setLocale]);

  useEffect(() => {
    activeLocaleGlobal = locale;
    const strings = STRINGS[locale];
    document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
    document.title = strings.appTitle;
    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) {
      appleTitle.setAttribute('content', strings.appName);
    }
  }, [locale]);

  return (
    <I18nContext.Provider
      value={{
        locale,
        setLocale,
        toggleLocale,
        t: STRINGS[locale],
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
