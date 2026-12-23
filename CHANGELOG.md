# Changelog

本项目变更记录遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 风格，记录 **课表小镇（Timetable Town）Android 独立版（v2.0.0 起）** 的全部演进历史。

> 记录课表小镇（Timetable Town）Android 独立版自 `v2.0.0` 起的完整演进历史。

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
