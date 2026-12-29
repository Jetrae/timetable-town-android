# 课表小镇 · Timetable Town (Android 版)

> **把一周课表种成一座会长大的像素小镇，让每一节按时赴约的课都看得见成长。**

**课表小镇（Timetable Town）Android 版**是一款面向大学生日常使用的**完全离线、零外部 CDN、原生封装**像素风校园课表 App。基于 Capacitor 9 封装（包名 `com.timetabletown.app`，适配 Android 8.0+ / API 26+，已实测 Android 16），将多学期大学课表、自动作息同步、离线教务文档解析、像素小镇实时动画、图书馆正向专注、校园跑打卡与 15 枚 4 阶勋章融为一体。

- **当前版本**：`v2.2.4`（`versionCode: 20204`）
- **应用包名**：`com.timetabletown.app`
- **适用平台**：Android 8.0+（API 26+），同时支持在本地浏览器直接打开 `src/index.html` 快速调试

---

## 核心功能一览

- **多学期课表管理与无缝衔接（v2.1.0+）**：
  - 顶部标签按日常习惯排布为 **`周视图 | 今日 | 小镇`**，默认直接进入周视图。
  - 支持「大一上 – 大四下 / 大五 / 研一 – 研三」多学期独立存档：各学期独立保留课表、冬/夏令时作息时间与出勤记录；到达新学期开课区间自动无缝衔接，周视图首末周支持继续左右跟手滑屏跨学期切换，金币、装扮与勋章跨学期永久累计。
  - 周视图支持 Web Animations API 双向跟手滑屏翻周与边界橡皮筋回弹；点击左侧节次列或「更多 ▾ → ⏰ 节次作息时间」可随时自定义每节上下课时刻。
  - 全应用替换原生系统弹窗为 100% 统一风格的暖色像素风底部选择器（周次宫格、周一首日日历、节次/时间/单双周选择器）。
- **课程作业、记要与全局备注事项管理（v2.2.0+）**：
  - 今日视图课程打卡旁提供 **〈记一笔〉**（一键创建关联该课程的作业或记要），「`+ 今日加课`」旁提供与课程无关的重要通知 **〈备注〉**；未完成作业常驻今日课程下方并支持左侧勾选已完成☑️自动隐藏，记要与备注可自主开关「放于今日」。
  - 顶部右上角提供 **〈📋 事项〉** 管理面板（沿用 Q 弹三段滑块切换 `作业 | 记要 | 备注`），支持 `0–6` 颗星重要级、按截止/提醒时间（无提醒排末尾按星数与创建时间排序）、课程分类、星数、创建时间多维升降序排序及作业底部可折叠「已完成」归档。
  - 作业与记要随所属学期独立隔离，备注跨学期全局保存；集成独立分区原生通知渠道，支持作业截止前 24 小时提醒、超时提醒及记要/备注多时间点提醒。
- **零依赖离线教务课表导入与 `.ics` 导出**：
  - 纯客户端原生解析 **PDF (`.pdf`)**（支持 `UniGB/UniCNS-UCS2/UTF16`、每字体 `/ToUnicode` CMap、`/ObjStm` 对象流、跨页 7 列正方教务表拼合与作息自动提取）、**Word (`.docx`)**（软换行/`gridSpan`/`vMerge`）、**Excel (`.xlsx` / `.xls` / `.csv`)**（原生时间序列与分列时间）、自由文本与 `#TT1:...#` 分享口令。
  - 导入时自动识别学年学期与学校真实节次作息，一键同步左侧作息表并询问归属年级，绝不误覆盖正在上的当前学期。
  - 一键导出标准 **RFC 5545 `.ics`** 日历文件（含 `Asia/Shanghai` 时区、单双周 `RRULE`、课前 15 分钟 `VALARM` 与 UTF-8 75 字节安全折行）。
- **60fps 像素小镇、小人与成长体系**：
  - 同名课程聚合成教学楼（小屋 / 中楼 / 大楼），`<=11` 门采用 FNV-1a 稳定黄金地块，`>11` 门自动切换 Lv4 满级外框等比缩放布局（支持 65+ 门课与四角固定设施零重叠），支持双指捏合缩放与单指平移。
  - 像素小人采用连续亚像素 4 相位步态，按真实时刻在宿舍、教学楼、食堂、图书馆与操场之间寻路穿梭；支持清晨/白天/傍晚/夜晚四时段天空、星空亮窗与浮点斜雨滴 + 水花涟漪。
  - 课前 10 分钟至上课中按时打卡（+10）、当日补卡（+5），建筑可升至 Lv4（烟囱、花坛、荣誉旗）；配备 **15 枚 4 阶可升级校园勋章**（铜/银/金/璀璨 MAX，共 60 星）。
- **校园生活与装饰商店**：
  - **图书馆正向自习**：自由正向计时，专注中支持随时休息与恢复，每 5 分钟结算 1 金币（上限 `99999`）。
  - **操场校园跑**：记录本学期校园跑次数与累计公里数。
  - **10 种像素实景装饰商店（v2.1.1+）**：小树、花坛、路灯、长椅、橘猫、气球、彩旗、秋千、风车、喷泉均采用与小镇实景一致的整数缩放像素画预览图（所见即所放），支持空地摆放、移动与退币回收。
  - **食堂转盘 & 四周期小结**：「今天吃什么」自定义转盘；昨日 / 本周 / 本月 / 本学期四周期汇总；1080×1440 日/昏/夜三主题竖版周报海报一键直存系统相册。
- **Android 原生深度集成与全链路流畅度优化（Capacitor 9 / v2.2.2+）**：
  - 集成 9 个官方插件与自研无权限弹窗后台线程 `MediaStorePlugin.java`（相册直存 `Pictures/课表小镇/`）、系统原生分享、触感震动、状态栏明暗与 Edge-to-Edge 适配、日/夜间双套启动徽标与防系统反色主题、物理返回键弹窗栈拦截与双击退出、`Preferences` 防抖合批双写容灾备份及防风暴签名去重本地通知。
  - 全链路性能优化：Keep-Alive 三视图按需脏刷新、零深拷贝只读缓存与批量落盘、周视图翻周网格复用与零强制同步回流、7Hz 小镇离屏节流 + 原生刷新率 HD 小人与雨滴、离屏食堂转盘缓存、离线文档导入防 OOM 限流与 `shrinkResources` 安装包瘦身。

---

## 目录结构

```text
timetable-town-android/
├─ README.md                  # 本文件（Android 项目总览）
├─ CHANGELOG.md               # 版本变更日志（Keep a Changelog 格式）
├─ capacitor.config.json      # Capacitor 9 应用配置（com.timetabletown.app）
├─ package.json               # 依赖与构建脚本
├─ src/                       # 零打包器离线前端源码（window.TT 全局命名空间）
│  ├─ index.html              # 主页面与全部弹窗 DOM
│  ├─ css/style.css           # 浅/深色主题、暖色像素 UI 与安全区样式
│  └─ js/                     # 11 个原生经典脚本模块
│     ├─ native.js            # Capacitor 9 原生桥接（相册/分享/震动/通知/双写备份）
│     ├─ store.js             # 本地存储（ttown.v1, schemaVersion: 8 + 多学期存档与事项管理）
│     ├─ pickers.js           # 自定义暖色像素风周次/日历/时间/选项选择器
│     ├─ timetable.js         # 周视图跟手翻周、今日视图与多时段课程编辑器
│     ├─ walker.js            # 小人实时状态机与 4 相位亚像素寻路
│     ├─ growth.js            # 打卡/补卡、Lv1–Lv4 成长、天气与 15 枚 4 阶勋章
│     ├─ campus.js            # 图书馆正向自习、校园跑、10 种装饰商店、食堂转盘与小结
│     ├─ town.js              # 320×240 离屏缓存 60fps 像素小镇与装饰实景预览渲染器
│     ├─ share.js             # 1080×1440 三主题竖版海报渲染
│     ├─ io.js                # 离线 PDF/Word/Excel/CSV/口令解析与 .ics 导出
│     └─ app.js               # 全局交互协调、LIFO 弹窗栈与二次确认守卫
├─ android/                   # Capacitor 9 Android 原生工程
│  ├─ app/build.gradle        # 应用版本（versionCode / versionName）、R8/shrinkResources 与签名配置
│  ├─ app/proguard-rules.pro  # R8/ProGuard 插件反射保留规则
│  ├─ app/src/main/res/raw/keep.xml # shrinkResources 必留通知/启动屏 Drawable 清单
│  ├─ app/src/main/java/com/timetabletown/app/
│  │  ├─ MainActivity.java    # Edge-to-Edge、日夜窗口底色与 MediaStorePlugin 注册
│  │  └─ MediaStorePlugin.java# 无权限弹窗后台线程海报直存系统相册插件
│  ├─ keystore.properties     # [仅本地，已 gitignore] Release 签名配置
│  └─ timetable-town-release.jks # [仅本地，已 gitignore] 正式签名密钥库（切勿丢失！）
└─ dist/                      # [仅本地，已 gitignore] 归档签名 APK 输出目录
```

---

## 常用构建与真机调试命令（Windows `pwsh`）

```powershell
# 1. 安装依赖（首次拉取或依赖变更时）
npm ci

# 2. 静态语法与零调试语句检查
Get-ChildItem src\js\*.js | ForEach-Object { node --check $_.FullName }
Select-String -Path src\js\*.js -Pattern '\bconsole\.'

# 3. 单独同步前端代码至 Android 工程（下方 android:debug / android:release 均已内置自动同步）
npm run cap:sync

# 4. 构建 Debug APK（内置 cap sync）并覆盖安装到真机
npm run android:debug
npm run android:install

# 5. 构建正式签名 Release APK（内置 cap sync，依赖本地 android/keystore.properties 与 .jks）
npm run android:release

# 6. 校验签名、归档至 dist/ 并无损覆盖安装至真机
$apksigner = Get-ChildItem "$env:ANDROID_HOME\build-tools\*\apksigner.bat" | Sort-Object FullName -Descending | Select-Object -First 1
& $apksigner.FullName verify --verbose --print-certs android\app\build\outputs\apk\release\app-release.apk
Copy-Item android\app\build\outputs\apk\release\app-release.apk dist\timetable-town-vX.Y.Z.apk -Force
adb install -r dist\timetable-town-vX.Y.Z.apk
```

---

## 版本记录与安装包下载

- **版本变更日志**：[CHANGELOG.md](CHANGELOG.md)
- **正式签名 APK 下载**：前往 [GitHub Releases](https://github.com/Jetrae/timetable-town-android/releases) 获取最新安装包。
