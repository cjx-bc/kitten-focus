# 应用内更新

2026-12-01 已发布 0.3.3 / versionCode 28：全栈稳定性修复、原生保护加固与功耗性能优化版（`#48` / `#49`–`#56`）——对齐学霸模式应用限制字段（`restrict`）、修复精准防关闭拉回标识（`anti_close`）与 Android 14+ OEM 包可见性；解决壁纸选择器进程被杀后的永久卡死，并将免打扰规则指纹改为公开字段序列化；为拦截浮窗与前台应用监测补充代次/停止同步与墙钟回拨自愈，支持专注/锁机时钟跳变重排结束闹钟；拆分 `LocalStore` 主数据文档与 `records` 规避 2MB 上限，并加固白噪音错误释放、日程提醒异常隔离、弹窗生命周期与更新容错；收敛空载与息屏轮询并将通知监听与拦截页 I/O 移出主线程；同步修复前端 IndexedDB 连接泄漏、队列竞态、同级弹窗防嵌套、高频操作防连点、跨午夜好感刷新、农场抽样保底、帮助页锚点滚动、Toast 安全区，以及更新服务 Nginx 安全头/健康检查/下载脚本回退。43 个宿主测试文件的 311 项单元测试、TypeScript/Vite 生产构建、Capacitor 同步、Android Debug APK 构建（6,903,690 字节，SHA-256 `4a0cfa4b8ad82429bdd5077410c297fb6d3ea337aed3819b6215a7b2f1006897`）、29 个 Android JVM 测试文件的 120 项单元测试、仪器测试 Java 编译检查及 `prepare-update.py` 包名、版本与签名校验均已通过。未运行浏览器 E2E、模拟器回归、物理真机覆盖升级测试或自动化真机仪器测试套件。详见 [0.3.3 发布说明](../releases/release-0.3.3.md)。

2026-11-29 已发布 0.3.2 / versionCode 27：暖纸墨绘风（路线 A）全端视觉升级版（`#41`–`#46`）——全局切换暖米白宣纸底（`#FAF8F4`）、二级暖纸底（`#F3EFE8`）、纯白纸片卡（`#FFFFFF`）、炭墨主色（`#1E1D1B`）与克制朱红强调（`#E84D38`），接入 5 栏手绘导航与 5 路白噪音水墨图标；12 只百兽图鉴、多毛色皮肤、监工/庆祝/融化墨汁/茶杯休息与笔记本空态全部升级为统一透明 WebP 水墨手绘；专注待机首屏重排顶栏并放大中央上阵动物配刻度滑尺；一周农场重构为 3:4 全幅暖纸草坡散步舞台并支持所见即所得的高清周打卡 PNG 导出；时间轴与统计页切换纯白纸片卡、柔和提前结束虚线卡、墨灰朱红环形图、不遮挡动物头的右上角均值标签及暖灰—朱红—炭墨 365 热力图；Android 桌面图标、单段启动屏、系统栏与原生防分心遮罩同步暖纸化并保持原有业务边界、Schema-1 备份与内测签名兼容（官网下载页改版与实机截图更新 `#47` 暂缓）。38 个宿主测试文件的 292 项单元测试、6 个 E2E 文件的 39 项浏览器与 UX 门禁检查（含三视口暖纸色板与 Input Scheme A）、TypeScript/Vite 生产构建、Capacitor 同步、Android Debug APK 构建（6,892,866 字节，含 41 枚 WebP 且无原始大图/QA 图泄漏）、17 个 Android JVM 测试文件的 83 项单元测试（`ExampleUnitTest` 1、`AntiCloseWindowOemTest` 3、`AppUsageGuardTest` 3、`BackgroundKeepAliveTest` 4、`BusinessBackupDataPetTest` 7、`FocusEngineRegretWindowTest` 6、`FocusNotificationActionsTest` 3、`FocusNotificationListenerRebindTest` 7、`FocusOverlayAndNavPolicyTest` 16、`KeepScreenOnPolicyTest` 2、`LeaveAppWatcherTest` 11、`OemKeepAliveRouterTest` 4、`RemindersCopyTest` 3、`RestEngineCustomDurationTest` 2、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3、`WhiteNoisePolicyTest` 4）、仪器测试 Java 编译检查及 `prepare-update.py` 包名、版本与签名校验均已通过。未运行模拟器回归、物理真机覆盖升级测试或自动化真机仪器测试套件。详见 [0.3.2 发布说明](../releases/release-0.3.2.md)。

2026-11-28 已发布 0.3.1 / versionCode 26：稳定性修复与 Android 16 实机优化版——修复日历四色图/一周农场 PNG 原生 SAF 导出 `TransactionTooLargeException` 闪退及设置导出弹窗收起时序；修复白噪音永久失焦循环抢焦点、API 36 开机 `mediaPlayback` 前台服务异常与状态通知前 10 秒延迟展示；修复原生专注覆盖层 `Nunito` 字重、白噪音面板裁剪与正计时/倒计时 `<10s` 撤回边界；拆分 `FocusControl.observeSessionState()` 并缓存 `appLabel()` 消除多秒锁竞争；修复 `LeaveAppWatcher` 异步竞态与豁免、按 `GLOSSARY.md` / `ADR 0005` 对齐手动补录不计入次数口径、修复跨天时间轴与 365 热力图闰年边界等问题。36 个宿主测试文件的 270 项单元测试、6 个 E2E 文件的 38 项浏览器与 UX 门禁检查、TypeScript/Vite 生产构建、Capacitor 同步、Android Debug APK 构建、17 个 Android JVM 测试文件的 82 项单元测试（`ExampleUnitTest` 1、`AntiCloseWindowOemTest` 3、`AppUsageGuardTest` 3、`BackgroundKeepAliveTest` 4、`BusinessBackupDataPetTest` 7、`FocusEngineRegretWindowTest` 6、`FocusNotificationActionsTest` 3、`FocusNotificationListenerRebindTest` 7、`FocusOverlayAndNavPolicyTest` 15、`KeepScreenOnPolicyTest` 2、`LeaveAppWatcherTest` 11、`OemKeepAliveRouterTest` 4、`RemindersCopyTest` 3、`RestEngineCustomDurationTest` 2、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3、`WhiteNoisePolicyTest` 4）、仪器测试 Java 编译检查、`prepare-update.py` 校验，以及 `emulator-5580`（Android 16 / API 36）实机专项验证均已通过。未运行物理真机升级测试或自动化真机仪器测试套件。详见 [0.3.1 发布说明](../releases/release-0.3.1.md)。

2026-11-28 已发布 0.3.0 / versionCode 25：完成《小猫专注》v2 P0 核心版（`#30`–`#39`）——上线专注待机首屏、滑动调时与小黑猫三阶段孵育（10 秒撤回与左滑放弃）、12 只百兽双轨图鉴与多毛色皮肤、自定义休息与番茄循环、常驻通知暂停/结束操控、零权限「离开应用 10 秒看护」与三档防分心融合、5 路离线 `.wav` 白噪音与锁屏续播、自然周农场与周打卡图导出、时间轴卡片与防刷分手动补录及一周 24 小时四色图导出、多维统计 4 件套与 365 热力图，并保持 Schema-1 备份、原有待办与日程课表无损兼容。36 个宿主测试文件的 268 项单元测试、6 个 E2E 文件的 38 项浏览器与 UX 门禁检查、TypeScript/Vite 生产构建、Capacitor 同步、Android Debug APK 构建、75 项 Android JVM 单元测试（`ExampleUnitTest` 1、`AntiCloseWindowOemTest` 2、`AppUsageGuardTest` 3、`BackgroundKeepAliveTest` 3、`BusinessBackupDataPetTest` 7、`FocusEngineRegretWindowTest` 6、`FocusNotificationActionsTest` 2、`FocusNotificationListenerRebindTest` 7、`FocusOverlayAndNavPolicyTest` 13、`KeepScreenOnPolicyTest` 2、`LeaveAppWatcherTest` 9、`OemKeepAliveRouterTest` 4、`RemindersCopyTest` 3、`RestEngineCustomDurationTest` 2、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3、`WhiteNoisePolicyTest` 4）、仪器测试 Java 编译检查及 `prepare-update.py` 包名、版本与签名校验均通过。未运行模拟器回归、真机覆盖安装或自动化真机仪器测试。详见 [0.3.0 发布说明](../releases/release-0.3.0.md)。

2026-11-27 已发布 0.2.18 / versionCode 24：加入通知监听前台组件重绑回退，区分无障碍未授权与开关保留但服务断连，并补充五类厂商及通用 Android 的信任白名单和受限设置指引、可展开的无障碍撤权提醒与离线帮助。26 个宿主测试文件的 187 项测试、TypeScript/Vite 生产构建、Capacitor 同步、Android Debug APK 构建、39 项 Android JVM 单元测试（`ExampleUnitTest` 1、`AntiCloseWindowOemTest` 2、`AppUsageGuardTest` 3、`BackgroundKeepAliveTest` 3、`FocusNotificationListenerRebindTest` 7、`FocusOverlayAndNavPolicyTest` 10、`OemKeepAliveRouterTest` 4、`RemindersCopyTest` 2、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3）、仪器测试 Java 编译检查及 `prepare-update.py` 包名、版本与签名校验均通过。OPPO Find X7 Ultra（Android 17 / ColorOS V17.0.0）从 0.2.17 / 23 覆盖升级，首次安装时间与用户数据目录 inode 一致，末次更新时间推进。小猫专注和木木记账的无障碍服务均已绑定，崩溃服务列表为空，通知监听已连接，保活向导的 ColorOS 信任白名单文案核验后已返回待办主页。未运行模拟器回归或自动化真机仪器测试。详见 [0.2.18 发布说明](../releases/release-0.2.18.md)。

2026-11-25 已发布 0.2.17 / versionCode 23：加固无障碍连接稳定性与严管防绕过能力——修复 `FocusAccessibilityService` `:a11y` 进程隔离与 `onUnbind` 重连回调问题、补充 `ACCESSIBILITY_ENABLED` 全局开关校验与 `onTaskRemoved` 会话期保活拉起；新增 `FocusKeepAliveService` 会话看门狗与 180 秒心跳、按品牌适配的 4 步「后台防清理与保活」向导（含 `com.oplus.battery` ColorOS 自启动路由）、统一四态 `FocusBlockOverlay` 全屏专注覆盖页与白名单切换让位，以及严格模式可选「严格权限目录防撤权」「设备管理器防卸载」「重启后未到期续锁」。26 个测试文件 / 184 项宿主单元测试、TypeScript/Vite 生产构建、Capacitor 同步、安卓 Debug APK 构建、34 项安卓 JVM 单元测试（`ExampleUnitTest` 1、`AntiCloseWindowOemTest` 2、`AppUsageGuardTest` 3、`BackgroundKeepAliveTest` 3、`FocusNotificationListenerRebindTest` 5、`FocusOverlayAndNavPolicyTest` 10、`OemKeepAliveRouterTest` 2、`RemindersCopyTest` 1、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3）、安卓仪器测试编译检查与包名/签名/完整性校验（`prepare-update.py`）通过，未运行模拟器与自动化真机回归。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.17 发布说明](../releases/release-0.2.17.md)。

2026-11-24 已发布 0.2.16 / versionCode 22：上线双引擎免掉权应用限制（`AppUsageGuard`、`UsageAppMonitor`、`FocusBlockOverlay`）——日常「应用限制」与「独立锁机」改用「使用情况访问 + 悬浮窗」持久化权限执行，划卡退出、强停或重启均不掉权，后台弹窗受限时以全屏悬浮窗阻挡页兜底；「无障碍服务」降级为仅「限制桌面与最近任务 / 精确防关闭」高阶增强所需；同步更新 `StudyModeSheet`、`LockView`、`ProtectionDiagnostics`、`protectionHelp`、`docs/ux-spec.md` 与 `android-dev-install` 授权脚本。24 个测试文件 / 179 项宿主单元测试、TypeScript/Vite 生产构建、Capacitor 同步、安卓 Debug APK 构建、19 项安卓 JVM 单元测试（`ExampleUnitTest` 1、`AppUsageGuardTest` 2、`BackgroundKeepAliveTest` 3、`FocusNotificationListenerRebindTest` 5、`RemindersCopyTest` 1、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3）、安卓仪器测试编译检查与包名/签名/完整性校验（`prepare-update.py`）通过，未运行模拟器与自动化真机回归。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.16 发布说明](../releases/release-0.2.16.md)。

2026-11-24 已发布 0.2.15 / versionCode 21：修复 OPPO Find X7 Ultra（Android 17 / ColorOS 17）真机全量实测发现的全部 10 项问题——在 `MainActivity` `onCreate`/`onResume` 及 `app.ts` 会话启动前自动重连已授权的通知使用权监听（含 10s 冷却节流）；将专注结束通知标题修正为符合 `GLOSSARY.md` 的“本次专注正常结束”；抽取 `catFocusPlugin.ts` 单例消除重复注册警告；限制统计图表 `devicePixelRatio <= 2` 优化 4.5x 高分屏显存；适配 320px 超窄屏 7 列日历与更新 `docs/ux-spec.md`；补充 ColorOS 强行停止与备份恢复范围披露；并修复 `ux-e2e-device-runner` / `ux-compliance-audit` / `device-bridge` / `android-dev-install` 的边距/日历/弹窗动画/ADB 握手与只读权限预检（含 `32MB maxBuffer`）。24 个测试文件 / 177 项宿主单元测试、TypeScript/Vite 生产构建、安卓 APK 构建、17 项安卓 JVM 单元测试、安卓仪器测试编译检查、包名/签名/完整性校验（`prepare-update.py`），以及 **OPPO Find X7 Ultra（Android 17 / API 37）** 真机覆盖升级（保留个人数据）、`ux-e2e-device-runner.mjs --suite all`（10/10 场景、28/28 UX 审计、0 JS 错误、0 Logcat 崩溃）与逐项专项回归全部通过。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.15 发布说明](../releases/release-0.2.15.md)。

2026-11-23 已发布 0.2.14 / versionCode 20：新增应用覆盖安装升级（`ACTION_MY_PACKAGE_REPLACED`）后自动请求重连已授权通知监听服务（`FocusNotificationListener.rebindIfAuthorized`），减少升级后“已授权但等待连接”；同步补充本地开发期一键真机覆盖安装与自动恢复调试权限脚本（`android:dev-install` / `android:install` / `android:grant`，适配 OPPO / ColorOS）。23 个测试文件 / 174 项宿主单元测试、TypeScript/Vite 生产构建、安卓 APK 构建、15 项安卓 JVM 单元测试（`ExampleUnitTest` 1、`BackgroundKeepAliveTest` 3、`FocusNotificationListenerRebindTest` 4、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3）、安卓仪器测试编译检查与包名/签名/完整性校验（`prepare-update.py`）通过，未运行模拟器与真机回归。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.14 发布说明](../releases/release-0.2.14.md)。

2026-11-23 已发布 0.2.13 / versionCode 19：新增每次启动后台自动检查更新与非打扰单层更新弹窗（支持 Option A 按版本持久化「稍后再说」免打扰及下载中收起后台继续）；新增 Android 专注/锁机 `specialUse` 前台保活服务（复用现有专注通知 ID `40`）与冷静零红标焦虑的「后台运行不限制」一键放行及各品牌设置指引。22 个测试文件 / 169 项宿主单元测试、5 个 E2E 文件 / 32 项浏览器及 UX 门禁检查、`impeccable detect --json --changed`（0 告警）与 390px/320px 视觉巡检、TypeScript/Vite 生产构建、安卓 APK 构建、11 项安卓 JVM 单元测试（`ExampleUnitTest` 1、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3、`BackgroundKeepAliveTest` 3）、安卓仪器测试编译检查与包名/签名/完整性校验（`prepare-update.py`）通过，未运行模拟器与真机回归。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.13 发布说明](../releases/release-0.2.13.md)。

2026-11-23 已发布 0.2.12 / versionCode 18：优化单段原生小猫开屏节奏（增加约 320ms 静候反应停顿后再触发歪头抖耳 Wink，总动画时长 1000ms，`MAX_WAIT_MS` 调整为 2000ms，继续保留进行中会话与减少动态效果直通及 180ms 淡出退场）。20 个测试文件 / 161 项宿主单元测试、5 个 E2E 文件 / 32 项浏览器及 UX 门禁检查、TypeScript/Vite 生产构建、安卓 APK 构建、5 项安卓 JVM 单元测试、安卓仪器测试编译检查与包名/签名/完整性校验（`prepare-update.py`）通过，未运行模拟器与真机回归。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.12 发布说明](../releases/release-0.2.12.md)。

2026-11-23 已发布 0.2.11 / versionCode 17：单段原生「歪头抖耳 Wink」纯黑白猫头开屏动画（`AnimatedVectorDrawable` + 底部「小猫专注 / 专注此刻，陪小猫一起长大」品牌标识 + `SplashCoordinator` 首帧就绪保持与 180ms 淡出退场，消除原生/前端两段切换闪屏；进行中会话拉回与减少动态效果跳过等待，Android 7–11 静默降级为纯猫头静态图标）。20 个测试文件 / 161 项宿主单元测试、5 个 E2E 文件 / 32 项浏览器及 UX 门禁检查、TypeScript/Vite 生产构建、安卓 APK 构建、5 项安卓 JVM 单元测试、安卓仪器测试编译检查与包名/签名/完整性校验（`prepare-update.py`）通过，未运行模拟器与真机回归。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.11 发布说明](../releases/release-0.2.11.md)。

2026-11-23 已发布 0.2.10 / versionCode 16：全端交互精简与窄屏适配（单层弹窗与三层渐进披露重构、专注结果页情绪与休息/再来一轮出口、待办防误触单区学霸胶囊与独立图标、日历起止时间整行排布与 320px 周条适配、统计日视图指标与整数纵轴、权限中心单行横滑与术语折叠，以及无障碍服务解绑重连与授权读取加固）。19 个测试文件 / 159 项宿主单元测试、5 个 E2E 文件 / 32 项浏览器与 UX 门禁检查、TypeScript/Vite 生产构建、安卓 APK 构建、安卓 JVM 单元测试、安卓仪器测试编译检查与包名/签名/完整性校验（`prepare-update.py`）通过，未运行模拟器与真机回归。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.10 发布说明](../releases/release-0.2.10.md)。

2026-11-21 已发布 0.2.9 / versionCode 15：重构学霸模式为「总开关 + 应用限制 / 严格模式 / 免打扰 + 授权与权限中心」，支持学霸专注页锁定、推荐默认与自定义记忆及旧版迁移/备份兼容；支持临时放行与白名单通知放行独立开关并优化输入法临时浮层识别；换装全新小猫应用图标并优化待办编辑弹窗交互。19 个测试文件 / 175 项宿主测试、TypeScript/Vite 生产构建、安卓 APK 构建、安卓 JVM 单元测试、安卓仪器测试编译检查与包名/签名/完整性校验（`prepare-update.py`）通过，未运行模拟器与真机回归。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。详见 [0.2.9 发布说明](../releases/release-0.2.9.md)。

0.2.8 / versionCode 14 优化待办创建、开始专注和主题管理，修复今日统计及跨午夜显示。157 项宿主测试、浏览器待办流程、前端生产构建、安卓 APK 构建、安卓 JVM 单元测试与签名校验通过。按发布要求跳过模拟器测试。详见 [0.2.8 发布说明](../releases/release-0.2.8.md)。

2026-11-19 已发布 0.2.7 / versionCode 13：修复 `NotificationProtection` 严格倒计时到期交接空窗期误判（`absent`）、优化重复日程/课程与锁机快照锁定及壁纸操作修订守卫、精简安卓启动图标/闪屏资源并加固 API 26–36 兼容、修复发布页 `download.js` 20 秒总时长误中断并支持 `SSH_BIND_ADDRESS` 分发同步。宿主机 16 个测试文件 / 143 项单元测试、TypeScript/Vite、正式 APK 构建与签名/完整性校验（`prepare-update.py`）通过；D 盘 API 36 隔离 QA 模拟器通过 125 项核心/兼容性仪器测试、25 项通知原生/真机测试、3 项全局白名单烟雾测试与 5 项业务回归烟雾测试（`--details-only`）。GitHub Release、官网下载页、`/download` 跳转及线上 `domain-stable.json` 已同步。

2026-11-17 已发布 0.2.6 / versionCode 12：全盘排查修复前端界面与流程、权限授权等待状态机（`usePendingEnable`）、Top-layer `[popover]` `.toast` 定位、`ProtectionHelpView` 标题对齐、`Chart` 重绘守卫及安卓端 `FocusNavigation` `SessionClock` 同步等多项问题。宿主机 16 个测试文件 / 132 项单元测试、TypeScript/Vite、正式 APK 构建及签名/完整性校验通过；D 盘 API 36 隔离 QA 模拟器通过 121 项核心/保护仪器测试、5 项学习模式测试、5 项滚屏/手势导航触摸测试、6 项 WebView 端到端巡检及软键盘弹窗适配检查。GitHub Release、官网下载页、下载跳转及线上 `domain-stable.json` 同步发布。

2026-11-16 已完整发布 0.2.5 / versionCode 11：响应式布局、统一弹窗与开关、保护状态及白名单显示修正、设置与休息页优化。66 项宿主测试、TypeScript/Vite、Android assembleDebug 和 1 项安卓 JVM 单元测试通过；包名、原签名及 APK 完整性通过 `prepare-update.py` 校验。浏览器巡检覆盖 9 页与 27 组视口。本轮不启动模拟器，也不将旧版的系统效果测试当作本轮复测。GitHub、官网页面、下载跳转、域名 stable 与 IP domain-stable 均已同步，公网 APK 哈希一致。旧 IP stable 仍保留 0.2.0。逐项状态见 [0.2.5 发布记录](../releases/publication-0.2.5.json)。

本次同步曾因本机 Meta/TUN 出站路径提前关闭 TCP/22 而受阻：服务器与 GitHub 的 22 端口都在 SSH banner 前 EOF，但代理中的 GitHub SSH/443 正常；仅为单个 socket 选择物理 WLAN 后，目标服务器 0.42 秒返回 OpenSSH banner，原有密钥成功登录。后续发布通过该单连接通道完成，未修改服务器 SSH 服务、密钥、全局代理或路由表。

2026-11-16 按用户“提交推送，然后发布”的指令准备 0.2.4 / versionCode 10，沿用 `com.xiaomao.focus` 与原内测签名。分发构建通过58项宿主测试、TypeScript/Vite、Android打包及签名/包名校验；D盘API36模拟器正式包冷启动、五栏图标、十项诊断及版本读取通过。此前隔离QA的140项去重原生结果和平台限制见[最终验收报告](focus-control-final-acceptance.md)。0.2.4发布说明明确保留图标缓存、壁纸恢复及OEM/其他API缺口，不声明完整平台矩阵通过。发布结果见[0.2.4发布记录](../releases/publication-0.2.4.json)。

已确认规则：手机首次手动覆盖安装带更新能力的版本，之后在“我的 → 检查更新”完成下载，并通过系统确认安装。

- 面向本人和少量朋友。用户后续已明确要求将 cjx-bc/kitten-focus 改为公有，源码及 Releases 现已公开，安装包免登录下载。
- 更新清单通过 `focus.linma.asia` 提供，IP 保留备用；80 用于证书验证，443 用于 HTTPS。0.2.1 APK 正式来源为公开 GitHub Releases，默认尝试免费代理候选，失败再换备用。
- 每次启动自动在后台检查一次更新（进程内 60 秒恢复冷却防重，离线或网络失败静默处理）；发现新版本时，若当前无进行中专注/休息/锁机、未打开其他弹窗且该版本未被点击过「稍后再说」，则以单层弹窗提示并可在「我的」显示红点（手动点击随时可用，下载支持收起后台继续），绝不自动下载。
- 更新可跳过，离线仍可使用原有功能。
- 有未结束专注（包括暂停）时，可查看更新，结束后才能下载或安装。
- Wi-Fi 下点击直接下载；计费网络先确认包大小。系统下载管理器负责后台传输，支持取消、失败重试。
- 下载后校验长度、SHA-256、包名、版本和签名，安装前再次确认专注状态。
- 升级前本地自动保存恢复副本，保留最近三次；与手动导出分开。迁移失败保留原数据与副本。
- 维持现有内测签名身份，签名密钥仅保存在开发电脑，禁止上传到服务器或 Git。
- 每次发布前完成验证并取得用户确认；原子切换线上版本清单，半上传的文件不对手机声明可用。

本次交付版本为 0.2.0（versionCode 6）。经用户确认后已发布到正式 stable 更新清单；后续版本仍先准备候选包，通过验证并确认后再切换清单。

## 接口

`GET /updates/stable.json`：顶层 `schemaVersion: 1`，`release` 为 null 或包含 `applicationId`、`versionName`、`versionCode`、`minSdk`、`url`、`size`、`sha256`、`notes` 的对象。0.2.1 新增 `downloadUrls`：最多四个不重复 HTTPS 地址，表示下载顺序。`url` 为 GitHub 正式原链接，所有线路必须提供同一个 SHA-256 对应的 APK。客户端只接收本仓库对应版本的 GitHub 原链、获准代理前缀、自有下载域名和 IP 地址。

文件名含版本号，已发布 APK 不覆盖。清单禁止缓存，APK 可缓存并支持 Range，发布脚本先验证服务器文件哈希再替换清单。

## 官方资料

- Android DownloadManager：https://developer.android.com/reference/android/app/DownloadManager
- 安装权限：https://developer.android.com/reference/android/content/pm/PackageManager#canRequestPackageInstalls()
- 应用更新身份：https://developer.android.com/google/play/app-updates
- IP HTTPS 证书：https://letsencrypt.org/2026/03/11/shorter-certs-certbot/

## 验证记录

0.2.0：14 项业务测试、18 项安卓测试通过；独立 Android 15 模拟器完成 0.1.4 → 0.2.0 QA → 0.2.1-qa2 的覆盖安装、应用内下载和系统安装确认，业务数据完全一致，原生安装前副本存在。具体证据和限制见 [verification.md](verification.md)。

发布时重新核对 HTTPS 公网安装包长度、SHA-256 与正式清单，均与已验证候选包一致。正式下载地址为 `https://47.251.9.162/releases/xiaomao-focus-0.2.0.apk`，首次手动覆盖安装；安装 0.2.0 后会显示已经是最新版本，等下次发布更高版本时才能在应用内更新。

原生网络失败采用可注入的清单读取接口验证 IOException；实际 HTTPS 网络和安装链路已运行。真实蜂窝网络确认、厂商省电策略、API 24 下载服务的证书兼容仍待物理设备验证，不能把模拟器结果等同于所有设备支持。

## 开发与发布

服务器目录为 `/opt/kitten-focus`，服务容器 `kitten-focus-updates`。没有恢复已被用户删除的图书系统容器，数据库卷仍保留。服务器只存公开 APK、清单和 TLS 服务证书，应用签名密钥只保存在开发电脑。域名与公开下载策略见 [domain-distribution.md](domain-distribution.md)。

应用最低 API 24。更新检查额外信任域内的公开 ISRG Root X1，以照顾较旧设备；系统 DownloadManager 的实际信任链取决于设备系统。新增公开根证书来自 Let's Encrypt 官网，SHA-256 为 `96bcec06264976f37460779acf28c5a7cfe8a3c0aaae11a8ffcee05c0bddf08c6`，不是关闭证书校验。

签名备份位于开发电脑 `C:\Users\33428\.codex\signing-backups\kitten-focus-internal.keystore`，已限制目录 ACL，不进 Git。当前内测继续使用原 Android Debug 身份；换开发电脑或改签名必须先处理兼容，不能直接生成新签名。

先构建并生成清单：

```powershell
npm.cmd run build
npx.cmd cap sync android
.\android\gradlew.bat -p android :app:assembleDebug --console=plain
python scripts/prepare-update.py --apk releases/xiaomao-focus-0.2.0-debug.apk --notes-file releases/notes-0.2.0.txt --output releases/update-0.2.0.json
python scripts/publish-update.py --apk releases/xiaomao-focus-0.2.0-debug.apk --manifest releases/update-0.2.0.json
```

上面的最后一步只上传至服务器私有候选目录，不修改在线清单。用户确认后，使用同样参数加 `--publish` 才会公开 APK 并原子发布 stable 清单。发布脚本会检查远程文件 SHA-256、实际公网下载内容，再切换清单；已有 APK 同名内容不可覆盖，旧清单留存在服务器的 manifest-history。

默认构建读取 stable。自动升级演练使用 Gradle 参数 `-PupdateChannel=qa-20261114-c98b` 和递增的 `updateVersionCode` / `updateVersionName`，仅用于测试；不能把 QA 版本发给日常用户。先准备两个 QA APK 和 QA 清单，再在干净测试模拟器执行 `ANDROID_SERIAL=... node scripts/updater-smoke.mjs`。

## 服务器运维

部署配置为 `deploy/updates/compose.yaml`、`nginx.conf`、`renew-certificates.sh` 和 systemd service/timer。镜像固定摘要。每 6 小时检查短周期 IP 证书，续签后重载 Nginx。无邮箱的 ACME 账号不依赖邮件提醒，应检查定时任务和证书到期日期。

```powershell
ssh myserver "sudo -n systemctl status kitten-focus-cert-renew.timer --no-pager"
ssh myserver "sudo -n journalctl -u kitten-focus-cert-renew.service -n 30 --no-pager"
curl.exe --noproxy '*' https://47.251.9.162/health
```

端口 80、443 已实际从公网访问。当前云端已允许访问，没有改动不相关的端口或恢复图书服务。更换公网 IP 前必须同时修改证书、服务地址、客户端信任域和发布脚本，并先发过渡版。
