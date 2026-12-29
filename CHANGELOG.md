# Changelog

本项目变更记录遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格，记录 **课表小镇（Timetable Town）Android 独立版（v2.0.0 起）** 的全部演进历史。

> 记录课表小镇（Timetable Town）Android 独立版自 `v2.0.0` 起的完整演进历史。

## [v2.2.4] - 2026-12-29
### Changed
- **周视图课程卡片自适应行数与教室完整展示 (`src/js/timetable.js`、`src/css/style.css`、`src/js/app.js`)**：移除 `.course-block-name` 与 `.course-block-loc` 写死的固定 `-webkit-line-clamp`（含重叠分栏窄卡 `.is-narrow` 的单行 `white-space: nowrap` 截断），改用按需 `.is-clamped` + 单趟纯读/纯写动态行盒测量（`fitWeekCourseBlocks` / `measureTextLineBottoms` / `computeBlockClamp`），在剩余空间足够时完整展示教室与课程名，仅在真实超出卡片净高时按整行精准折叠，兼顾底部「单周/双周」与自定义时刻标签不被挤出；同步支持横竖屏 `resize` 与切回周视图时通过 `TT.timetable.refitWeekLayout` 自动重排，并修正手机端 `.is-single`/`.is-narrow` 样式优先级与紧凑间距。

## [v2.2.3] - 2026-12-28
### Fixed
- **周视图「本周」与「非本周」文字高度不一致与网格跳动 (`src/css/style.css`)**：为 `.week-nav-subrow` 增加 `min-height: 28px`，将 `.btn-week-back-inline` 锁定为精确 `height: 28px; padding: 0 10px; line-height: 1`，并为 `.week-nav-title-row` 防御性补充 `min-height: 26px`，彻底消除「回本周 / 回XX学期」按钮显隐导致第二行高度在 `28px` 与 `24px` 间塌缩所引发的日期/统计文字上移与下方课表网格 `4px` 上下跳动。

## [v2.2.2] - 2026-12-24
### Changed
- **数据层只读缓存、单趟成长统计与批量写入 (`src/js/store.js`、`src/js/growth.js`、`src/js/walker.js`、`src/js/campus.js`)**：新增单调版本号 `getStateVersion()`、只读缓存 `getStateRef()`、轻量化 `getTermMeta()`/`getActiveTermMeta()`/`getAdjacentTermMeta()`、可重入 `batch(fn)`、批量通知标记 `markHomeworksNotifiedBatch()` 及 `getNextHomeworkAlertMs()`，缓存 `semester.startDate` 消除频繁日期字符串解析；重构 `getAllBuildingGrowth` 为单趟计算并按 `(stateVersion, dateKey, passedSlotKey)` 记忆化，`getBadges` 改为直算去重并移除内层重复成长计算；优化 `walker.getStatus` 未来课次推算与早停；自习结算与装饰购买/回收改为 `batch` 单次落盘，食堂转盘改为离屏圆盘缓存逐帧旋转。
- **像素小镇 7Hz 离屏节流、按需海报编码与离线导入防 OOM (`src/js/town.js`、`src/js/share.js`、`src/js/io.js`)**：预计算建筑色板并导出 `getCachedLayout`，将 `320×240` 地表离屏缓存重绘节流至 ~7Hz（交互/升级/切换/海报直通），保持 HD 小人与双层斜雨滴原生帧率（以 `globalAlpha` 消除逐帧字符串分配），装饰缩略图改用共享离屏画布缓存 PNG Data URL；海报预览支持 `previewScale: 0.5`（`540×720`）异步绘制并在保存/分享时按需渲染 `1080×1440` + 异步 `canvasToBlob`；离线解析器新增 25MB 文件上限、ZIP 按需过滤解压与 20MB 膨胀上限、跳过 PDF 二进制图片/字体流、缓存 `/ToUnicode` CMap、按页让出主线程及异常表格跨行/跨列防爆夹紧。
- **Keep-Alive 三视图、零强制回流翻周与 GPU 合成动效 (`src/index.html`、`src/js/app.js`、`src/js/timetable.js`、`src/js/pickers.js`、`src/css/style.css`)**：将 11 个脚本改为 `<head>` 内按序 `defer` 并行加载，引入 `#tt-star` 内联 SVG 符号复用并将 `#poster-canvas` 初始尺寸设为 `0×0`；主内容区改为持久挂载的 `#pane-week`/`#pane-today`/`#pane-town` 三视图按需脏刷新；冷启动延后非关键通知排程与勋章基线并在首绘后立即隐藏启动屏；弹窗打开、离开小镇或 App 退后台时暂停小镇 `rAF` 与计时器并立即冲刷备份；周视图翻周复用持久网格外壳 + 单点委托 + `touchstart` 缓存几何尺寸 + `rAF` 合批位移，彻底消除帧 0 强制同步回流；今日视图支持 30 秒原地轻量刷新 `refreshTodayDynamic`；6 类像素选择器延迟挂载、日历复用 42 格并优化下拉关闭手感；进度条切换至 `transform: scaleX(...)`，桌面 `:hover` 统一包裹 `@media (hover: hover)`，补充 `contain: layout style`、`content-visibility: auto` 与 `overscroll-behavior`。
- **原生桥接防通知风暴、异步相册写入与 APK 资源瘦身 (`src/js/native.js`、`capacitor.config.json`、`android/app/src/main/java/com/timetabletown/app/MediaStorePlugin.java`、`android/app/build.gradle`、`android/app/src/main/res/raw/keep.xml`)**：本地通知通道会话缓存、双 FNV 签名持久化去重（`ttown.notif_sig.class` / `ttown.notif_sig.item`）与 250ms 串行队列防抖；`Preferences` 双写备份 350ms 合批去重并在退后台/`pagehide` 立即冲刷；触感 `selection` 映射为 `LIGHT` 震动 + 30ms 节流；`MediaStorePlugin` 将 Base64 解码与 `ContentResolver` 写入移至单线程 `ExecutorService` 后台执行并在出错时清理残留 `IS_PENDING` 记录；关闭未使用的 `CapacitorCookies`/`CapacitorHttp`；Release 构建启用 `shrinkResources true` 并通过 `keep.xml` 保护通知与启动屏 Drawable（正式包体积缩减至 1.18 MB）。

### Fixed
- **事项弹窗快捷时间胶囊误操作操场输入 (`src/js/app.js`)**：将 `dom.runChipBtns` 选择器收窄至 `#playground-modal .run-chip-btn`，修复点击作业/记要/备注弹窗时间快捷胶囊时误清空并聚焦隐藏 `#run-km-input` 的问题。
- **建筑详情弹窗未声明变量 `visiting` 隐患 (`src/js/app.js`)**：移除 `openBuildingModal` 中残留的未声明 `visiting` 条件分支，避免触发 `ReferenceError` 并维持小镇建筑卡只读约束。

### Removed
- **清理废弃历史样式与重复暗色媒体块 (`src/css/style.css`)**：移除已下线演示与旧控件的残留样式（`.sim-time-*`、`.visit-banner*`、`.demo-town*`、`.onboarding-*`、`.story-*`、`.duration-btn`、`.form-select*` 等），并将 3 处 `@media (prefers-color-scheme: dark)` 合并为 1 处（净减约 400 行）。

## [v2.2.1] - 2026-12-23
### Fixed
- **同日同名不同时段/教室课程打卡串态与只加一次积分 (`src/js/store.js`、`src/js/growth.js`、`src/js/app.js`)**：将同日打卡去重与状态查询由按课程名合并改为严格按排课时段 `courseId` 精准匹配，修复同日同名两节课（如理论课与不同教室实验课）点一节打卡导致两节同时显示已打卡的问题；解除 `getBuildingGrowth` 同日同名仅计一次分的限制，确保各时段打卡均独立累加成长值（`+10`/`+5`）与到课数，并同步统一周天气、全勤周、连续缺勤判定及连堂课前 10 分钟状态栏自动衔接。

## [v2.2.0] - 2026-12-21
### Added
- **今日「记一笔」（作业 / 记要）与顶部「备注」(`src/js/timetable.js`、`src/index.html`、`src/js/app.js`、`src/js/pickers.js`)**：在今日视图课程打卡旁新增「记一笔」（可选作业或记要并自动关联当前课程），在「+ 今日加课」旁新增与课程无关的重要通知「备注」；作业支持自定义截止时间（24h 内与超时原生通知提醒）、0–6 颗空星点击选级、自动常驻今日课程下方并支持左侧勾选已完成☑️自动隐藏；记要与备注支持多定时提醒、0–6 颗星与自定义是否放于「今日」。
- **右上角〈事项〉管理中心与多维排序 (`src/index.html`、`src/js/app.js`、`src/js/store.js`、`src/css/style.css`)**：移除右上角「+ 加课」并替换为〈事项〉按钮（带未完成作业数角标），内设沿用 Q 弹滑块动画的「作业 / 记要 / 备注」三段标签；作业支持截止时间/课程分类/星数/创建时间排序与底部可折叠「已完成作业」区；记要支持提醒时间（无提醒默认最后→星数→创建时间）/课程分类/星数/创建时间排序；备注支持提醒时间（同规则）/创建时间/星数排序。
- **数据契约 `schemaVersion: 8` 与分区本地通知 (`src/js/store.js`、`src/js/native.js`)**：作业与记要按学期独立隔离存档、备注跨学期全局保留并完全兼容 v7 无损迁移；新增独立通知渠道 `ttown_item_reminder` 与分区通知 ID（与课前 15 分钟提醒互不覆盖），支持提前申请通知权限、作业进入 24 小时/已超时提醒及记要/备注多时间到点提醒。

## [v2.1.1] - 2026-12-21
### Fixed
- **装饰商店图案与文字不匹配 (`src/js/town.js`、`src/js/campus.js`、`src/js/app.js`、`src/css/style.css`)**：精修全部 10 种小镇装饰像素画造型并新增 `TT.town.drawDecorationPreview` 实景缩略图渲染器，将商店卡片、已放置装饰详情弹窗与草地放置横幅中的不匹配 Emoji（路灯/长椅/秋千/风车/花坛等）全部替换为与小镇实景一致的像素画预览图，实现「所见即所放」并适配日/夜间样式。

## [v2.1.0] - 2026-12-21
### Added
- **多学期独立存档与导入年级询问 (`src/js/store.js`、`src/js/io.js`、`src/js/pickers.js`、`src/js/app.js`、`src/index.html`、`src/css/style.css`)**：导入课表时明确询问对应年级与学期（大一上至大四下、大五及研一至研三），自动从文件名与表头识别学年学期并推算新学期开学周一；导入不同学期时自动独立存档，完整保留当前正在使用的学期课表、作息时间与打卡记录，彻底避免后半学期导入下学期课表冲毁本学期课表。
- **跨学期自动无缝衔接与滑屏切换 (`src/js/store.js`、`src/js/timetable.js`、`src/js/app.js`、`src/js/growth.js`、`src/js/campus.js`、`src/js/native.js`)**：本学期结课或进入新学期日期后启动自动衔接至下学期；周视图新增「🎓 学期切换」胶囊，并支持在学期首末周继续左右滑动或点按翻周箭头无缝衔接至上/下学期；金币、小镇装饰、自习、校园跑与 15 枚 4 阶勋章进度跨学期累计保留，课前 15 分钟本地通知自动跨学期排程。

## [v2.0.1] - 2026-12-18
### Added
- **自定义「⏰ 节次作息时间」编辑器 (`src/index.html`、`src/js/app.js`、`src/js/timetable.js`、`src/css/style.css`、`src/js/store.js`)**：新增「更多 ▾ → ⏰ 节次作息时间」入口及周视图左侧节次列直击编辑，按上午/下午/晚上分组展示，支持像素风自定义时间选择器调整每节上下课时刻、顺次防重叠校验与一键「恢复默认」，保存后同步刷新周视图、今日视图、小人赶课、课前 15 分钟通知与 `.ics` 日历导出。

### Fixed
- **左侧节次时间随导入课表自动变化 (`src/js/store.js`、`src/js/io.js`、`src/js/app.js`、`src/js/timetable.js`)**：PDF / Word / Excel / CSV / 文本与 `#TT1:...#` 分享口令导入时自动提取真实学校节次作息表并在导入预览默认勾选同步（同时支持对 v2.0.0 已导入存量课表一次性自动校准左侧时间）；已与节次表对齐的课程自动隐藏卡片内重复截断的时间文字与多余 `(自定义)` 标识。

## [v2.0.0] - 2026-12-18
### Added
- **Android 原生 App 封装与正式签名 APK (`package.json`、`capacitor.config.json`、`android/`、`src/js/native.js`)**：基于 Capacitor 9 打包为 Android 手机端专用 App（`com.timetabletown.app`，`versionCode: 20000`），自研无权限弹窗 `MediaStorePlugin.java` 支持海报直存系统相册 `Pictures/课表小镇/`，接入系统分享、触感震动、状态栏明暗同步、返回键弹窗栈拦截、本地 `Preferences` 双写容灾备份及课前 15 分钟本地通知提醒；定制像素小屋自适应图标、暖色启动屏与 ProGuard 保护规则，输出签名版 `dist/timetable-town-v2.0.0.apk`。
- **全应用暖色像素风自定义选择器 (`src/js/pickers.js`、`src/css/style.css`)**：全面替换所有浏览器/系统原生 `<select>`、`<input type="date">` 与 `<input type="time">` 弹窗（覆盖 4 列周次宫格、周一首日暖色日历、自定义节次与时刻选择器）。
- **15 枚 4 阶可升级校园勋章墙 (`src/js/growth.js`、`src/js/store.js`、`src/index.html`、`src/css/style.css`)**：由 5 枚扩充至 15 枚可升级勋章（铜牌 Lv1 / 银牌 Lv2 / 金牌 Lv3 / 璀璨 MAX，共 60 星），支持「全部 / 已解锁 / 未解锁」筛选与食堂转盘次数统计。
- **周视图双向跟手翻周动画 (`src/js/timetable.js`、`src/js/app.js`、`src/css/style.css`)**：支持手指左右拖拽实时跟手、首末周边界橡皮筋回弹，以及基于 Web Animations API 合成线程加速的双向滑出/滑入翻周过渡动画。

### Changed
- **回归日常手机端使用体验 (`src/index.html`、`src/js/app.js`、`src/js/timetable.js`、`src/css/style.css`)**：顶部标签重排为「周视图 / 今日 / 小镇」并默认进入周视图；「回本周」移至「本周 x 门 · x 时段」右侧并居中 `< 第 x 周 ▾ >`；「清空数据」升级为含数据摘要与防误触延迟的二次确认流程；分享功能统一收纳进「更多 ▾」菜单。
- **60fps 小镇渲染与雨天/走路流畅度升级 (`src/js/town.js`、`src/js/walker.js`、`src/js/app.js`)**：引入静态地表与高 DPR 名牌离屏缓存（DPR 封顶 2.5）、浮点抗锯齿双层斜雨滴与水花涟漪、连续 4 相位亚像素小人步态及双指捏合缩放/平移。
- **纯离线教务 PDF 课表解析引擎重构 (`src/js/io.js`)**：完整支持 `UniGB/UniCNS-UCS2/UTF16` 双字节解码、每字体独立 `/ToUnicode` CMap、PDF 1.5+ `/ObjStm` 对象流、矩阵坐标与旋转还原、跨页 7 列课表自动续接拼合及真实学校作息时间提取，彻底解决正方等教务系统 PDF 乱码与导入失败问题。

### Removed
- **清理参赛演示冗余功能 (`src/index.html`、`src/js/app.js`、`src/js/timetable.js`)**：移除新手引导、模拟时间条、载入示例课表、看看别人的小镇与只读串门链接模式。

### Fixed
- **分享弹窗窄屏文字溢出与暗色模式细节 (`src/index.html`、`src/css/style.css`、`android/`、`capacitor.config.json`)**：分享口令与导出日历按钮改为 2 列等宽网格（第 3 项铺满整行），消除 360px 屏文字超出按钮边框问题；补齐暗色模式下导入文件拖放区 `:hover` 样式防止白底白字；新增日间/夜间双套 PNG 启动徽标与 `values-night` / `forceDarkAllowed=false` 主题配置，修复深色模式下系统启动页矢量反色变黑及状态栏白字/米白底条错配问题。
