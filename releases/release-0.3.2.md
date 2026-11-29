# 小猫专注 v0.3.2 · 暖纸墨绘风视觉升级、水墨百兽图鉴与一周农场草坡（内测版）

- **全局暖纸墨绘色板与手绘 5 栏导航（`#41`、`src/style.css`、`App.vue`）**。引入暖米白宣纸主底（`#FAF8F4`）、二级暖纸底（`#F3EFE8`）、纯白纸片卡（`#FFFFFF`）、柔和暖灰控件（`#EFECE5`）、炭墨主色（`#1E1D1B`）、双档次墨色（`#6E6A63` / `#5E5A53`）与克制朱红强调（`#E84D38`，小字警示保持 `#C13A25` AA 对比度），同步适配输入框 A 方案焦点样式与二级页面纯白分组卡片；底部 5 栏导航接入 5 枚手绘透明 WebP 图标并保持完整 `aria-label` 与 `aria-current="page"`。
- **12 只水墨百兽图鉴、多毛色皮肤与渲染器升级（`#43`、`petArt.ts`、`PetGraphic.vue`、`PetPickerSheet.vue`）**。新建 `resolvePetArt()` 解析 12 只百兽各阶段/毛色/状态与小黑猫全状态透明 WebP 贴纸（`petSprites.ts` 旧纯矢量绘制模块已退场）；重构 `PetGraphic.vue` 与单层百兽图鉴弹窗 `PetPickerSheet.vue`，保留解锁条件、皮肤切换与高水位只增不减规则。
- **专注待机首屏重排、沉浸闭环结算与茶杯休息页（`#44`、`FocusView.vue`、`RestView.vue`）**。待机首屏调整为左轻量待办胶囊 + 右学霸盾牌/白噪音双圆钮，放大居中上阵宠物并在等宽 `Nunito` 计时数字下方增加细刻度滑尺；5 路离线白噪音切换对应手绘图标；专注进行中开启学霸/严格模式时小黑猫切换举爪监工态；正常结束展示开心黑猫插画与 `本次专注正常结束`，提前结束采用柔红虚线框与融化墨汁黑猫插画；休息页改用茶杯睡觉黑猫插画与纯白阶段卡。
- **一周农场全幅草坡舞台与高清周打卡图导出（`#45`、`farmLayout.ts`、`farmCard.ts`、`CatView.vue`）**。告别九宫格矩阵，改用 3:4 暖纸缓坡草丘背景与基于记录 ID 哈希的确定性防重叠排布（`0.78×–1.15×` 纵深缩放与错峰呼吸动效，遵守减少动态效果设置）；点按动物触发原地蹦跳与底部 `20px` 纯白记录浮卡并进入单层详情弹窗；升级 `renderWeeklyFarmCard()` 异步合成同坐标草坡与透明 WebP 动物打卡图（保留无图宿主单测安全兜底）。
- **时间轴、待办空态与多维统计/365 热力图收口（`#46`、`CalendarView.vue`、`StatisticsView.vue`、`weeklyGridPng.ts`）**。时间轴/日程/课表切换为二级暖纸配纯白纸片卡，提前结束改为极淡朱红底与柔和虚线框配小猫幽灵，手动补录配手绘铅笔图标并保持 ADR 0005 隔离；时间轴/待办/课表空状态接入笔记本黑猫插画；一周四色图与统计分布环形图收口为墨灰朱红阶梯色，将趋势均值标签移至卡片右上角彻底消除动物头重叠，365 天年度热力图切为暖灰—朱红—炭墨五档阶梯。
- **Android 原生层暖纸同步（`#42`、`FocusBlockOverlay.java`、`FocusBlockActivity.java`、`MainActivity.java`、`styles.xml`）**。自适应桌面图标前景/背景、单段原生启动屏、系统状态栏/导航栏（API 27+ 浅色导航栏，API 24–26 维持对比度）与原生防分心遮罩同步切换为 `#FAF8F4` / `#1E1D1B` / `#E84D38` 与举朱红禁止牌黑猫插画，继续保留离线 `Nunito` 数字与底部 2 步安全出口。

版本号为 `0.3.2`，versionCode 为 `27`。沿用 `com.xiaomao.focus` 和原内测签名。已安装的用户可从「我的 → 检查更新」升级，或直接覆盖安装 APK 保留本地数据。

38 个宿主测试文件的 292 项单元测试全部通过，6 个 E2E 测试文件的 39 项浏览器及 UX 预算门禁检查全部通过。TypeScript/Vite 生产构建、Capacitor 同步、Android Debug APK 构建、17 个 Android JVM 测试文件的 83 项单元测试（`ExampleUnitTest` 1、`AntiCloseWindowOemTest` 3、`AppUsageGuardTest` 3、`BackgroundKeepAliveTest` 4、`BusinessBackupDataPetTest` 7、`FocusEngineRegretWindowTest` 6、`FocusNotificationActionsTest` 3、`FocusNotificationListenerRebindTest` 7、`FocusOverlayAndNavPolicyTest` 16、`KeepScreenOnPolicyTest` 2、`LeaveAppWatcherTest` 11、`OemKeepAliveRouterTest` 4、`RemindersCopyTest` 3、`RestEngineCustomDurationTest` 2、`SplashCoordinatorTest` 4、`UpdateCheckPolicyTest` 3、`WhiteNoisePolicyTest` 4）、仪器测试 Java 编译检查（`compileDebugAndroidTestJavaWithJavac`），以及 APK 内 41 枚 WebP 打包与无冗余/原图泄漏检查均已通过；`prepare-update.py` 校验了包名、版本和签名，生成的 APK 大小为 6,892,866 字节，SHA-256 为 `f3eb6ca564b3cb19c9307d83a74727d45f3d595ebff428c18bddfed546b76c03`。

未运行模拟器回归、物理真机覆盖升级测试或自动化真机仪器测试套件。
