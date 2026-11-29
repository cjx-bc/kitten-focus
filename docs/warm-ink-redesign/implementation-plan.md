# 暖纸墨绘风（路线 A）完整开发执行方案（M1–M4）

> **前置状态**：✅ 阶段 0 已全部完成——D1–D6 决策拍板、51 枚透明 WebP 切图与棋盘格视觉 QA、19 屏交互式原型 [preview.html](preview.html)、三大规范基线（[brand-spec.md](../brand-spec.md) / [DESIGN.md](../../DESIGN.md) / [ux-spec.md](../ux-spec.md) C12）均已锁定。  
> **执行原则**：按 **M1 → M2 → M3 → M4** 四个可独立验收、可随时回滚的里程碑递进；**不改动**既有 Vue + Pinia + Capacitor + Android Java/SQLite 核心业务与会话引擎，严格守住 `docs/ux-spec.md` R1–R4 门禁与 `GLOSSARY.md` 术语契约。

---

## 执行总览（4 个独立可验收里程碑）

| 里程碑 | 主题 | 核心交付物 | 预计工作量 | 验收门禁 |
|---|---|---|---:|---|
| **M1** | **素材入库 + 全局暖纸换肤 + 图表/底栏升级** | `src/assets/ink/**`、`src/style.css`、`App.vue`、`CalendarView.vue`、`StatisticsView.vue`、`TasksView.vue`、`SettingsView.vue`、`LockView.vue`、`ProtectionHelpView.vue`、`tests/e2e/helpers/uxAudit.ts` | 1 天 | `npm test` + `npm run build` + 全套 UX E2E 全绿 |
| **M2** | **水墨宠物渲染器 + 专注首屏/闭环重排 + 一周农场草坡重构** | 新建 `src/domain/petArt.ts`、重构 `PetGraphic.vue` / `PetPickerSheet.vue` / `FocusView.vue` / `RestView.vue` / `CatView.vue` / `farmCard.ts` | 1.5–2 天 | 宿主单测 + 农场 PNG 导出单测 + UX E2E 全绿 |
| **M3** | **Android 原生层暖纸同步（图标 / 启动屏 / 防分心遮罩）** | `ic_launcher_background.xml`、`mipmap-*`、`values/styles.xml`、`values-v31/styles.xml`、`drawable-nodpi/overlay_cat_stop.webp`、`FocusBlockOverlay.java`、`FocusBlockActivity.java`、`MainActivity.java` | 0.5–1 天 | Android JVM 单测 + Debug APK 编译 + 真机实测 |
| **M4** | **官网 Web 下载页同步 + README 截图更新 + 回归封版** | `deploy/landing/{index.html,style.css}`、`docs/assets/app-icon.png`、新版实机截图与验收记录 | 0.5 天 | 全仓测试 + 真机全流程验收通过 |

---

## M1：素材入库、全局暖纸换肤与图表/时间轴升级

### 1.1 生产素材拷贝入前端目录
- [ ] 从 `docs/warm-ink-redesign/sliced/` 拷贝生产 WebP 到 `src/assets/ink/`（不拷贝 `*-raw.webp` 与 `app-icon-1024.png`）：
  - `sliced/pets/**` → `src/assets/ink/pets/**`
  - `sliced/states/{rest-teacup,fail-melt,empty-notebook}.webp` → `src/assets/ink/states/`
  - `sliced/backgrounds/farm-hill-bg.webp` → `src/assets/ink/backgrounds/`
  - `sliced/icons/{white-noise,nav,feature}/*.webp` → `src/assets/ink/icons/`
- [ ] 核对 `vite.config.ts` / `tsconfig.json` 对 `.webp` 静态导入的 TypeScript 类型支持（`vite/client` 已默认声明 `.webp`，单测中无需额外 loader）。

### 1.2 全局样式与暖纸 Token 迁移（`src/style.css`）
- [ ] 引入完整暖纸墨绘 Token（见 [design-tokens.md](design-tokens.md) §2）：
  - `--bg-paper: #faf8f4`、`--bg-paper-deep: #f3efe8`、`--surface-card: #ffffff`、`--surface-soft: #efece5`
  - `--ink-primary: #1e1d1b`、`--ink-secondary: #6e6a63`、`--ink-secondary-surface: #5e5a53`、`--ink-line: rgba(30, 29, 27, 0.10)`
  - `--accent-vermilion: #e84d38`、`--accent-crimson: #c13a25`、`--accent-vermilion-soft: rgba(232, 77, 56, 0.07)`、`--accent-vermilion-line: rgba(232, 77, 56, 0.35)`
- [ ] **关键防坑点**：把原先混用的 `--white` 拆清——页面底色改用 `var(--bg-paper)` / `var(--bg-paper-deep)`，主按钮反白字和纯白纸片卡显式用 `var(--surface-card)`（`#ffffff`），避免反白字变黄或白卡融合进底色。
- [ ] 锁定输入框 A 方案：常态 `background: var(--surface-soft)` + `1.5px solid rgba(30, 29, 27, 0.14)`，聚焦 `background: #ffffff` + `border-color: #7a756d`（禁用朱红光圈）。
- [ ] 保留 `24px` 页边距（`<=340px` 回退 `16px`）、`20px` 圆角、`>=48px` 触控与 `>=12px` 字号不回归。

### 1.3 五栏底栏、时间轴、统计与常规页面换肤
- [ ] **`src/App.vue`**：底栏切为 `#FAF8F4` 底 + 顶部细描边，接入 5 枚手绘导航图标 `src/assets/ink/icons/nav/{focus,calendar,cat,statistics,settings-paw}.webp`（严格保留 `aria-label` 与 `aria-current="page"`）。
- [ ] **`src/views/CalendarView.vue`**：页面底色切 `--bg-paper-deep`，正常结束/日程卡切纯白 `#FFFFFF` 纸片卡；提前结束卡改用 `--accent-vermilion-soft` 底 + `1px dashed var(--accent-vermilion-line)` 虚线框 + `ghost-fail.webp`；空态接入 `empty-notebook.webp`；一周四色图色阶切为 `#1E1D1B` / `#CFC9BE` / `#E84D38` / `#8C9A8E`。
- [ ] **`src/views/StatisticsView.vue`**：页面底色切 `--bg-paper-deep`，各模块装入纯白 `20px` 卡片；ECharts 环形图切换为 `['#1E1D1B', '#5E5A53', '#9B958B', '#CFC9BE', '#E84D38']`；趋势柱图均值标签移至图表右上角空白处防压动物头；365 热力图切为暖灰 → 暖红 → 炭墨 5 档。
- [ ] **`src/views/TasksView.vue` / `SettingsView.vue` / `LockView.vue` / `ProtectionHelpView.vue` / `StudyModeSheet.vue`**：统一承接暖纸二级底 + 纯白分组纸卡 + 炭墨开关与手绘功能图标（`study-shield` / `lock-padlock` / `manual-pencil` / `export-camera`），常规操作小图标继续用炭墨化 Lucide。

### 1.4 同步 E2E 品牌门禁并验收 M1
- [ ] 更新 `tests/e2e/helpers/uxAudit.ts`：
  - `auditBrandSpec`（约 664–681 行）Token 校验更新为暖纸墨绘精确 RGB；
  - `auditInputSchemeA` 同步更新常态 `#efece5` / 聚焦 `#ffffff` + `#7a756d` 校验。
- [ ] **M1 验收命令**：
  ```powershell
  npm.cmd test
  npm.cmd run build
  npx.cmd vitest run --config vitest.e2e.config.ts
  ```

---

## M2：水墨百兽渲染器、专注闭环升级与一周农场草坡重构

### 2.1 新建水墨资产解析层 & 切换 `PetGraphic.vue`
- [ ] 新建 **`src/domain/petArt.ts`**：集中静态导入 `src/assets/ink/pets/**/*.webp`，对外暴露纯函数 `resolvePetArt(animalId, stage, skinId, options?: { strictMode?: boolean })`：
  - `black-cat`：完整映射 `stage-1/2/3`、`skin-cow-s3`、`skin-siamese-s3`、`state-rest`、`state-win`、`state-strict`；
  - 12 只百兽 `stage-3` / `standby` 全部使用各自专属水墨成品；
  - `stage-1`：`pixel-bird`、`black-dragon`、`white-goose`、`orange-cat`、`patch-bear`、`balloon-dog` 用专属图，`yellow-chick`/`green-parrot` 用 `common/egg-crack.webp`，`angel-cat` 用 `black-cat/stage-1.webp`，`flying-pig`/`light-deer` 暂复用通用初阶毛球/蛋（遵循决策 D4）；
  - `stage-2`：除小黑猫使用 `stage-2.webp` 外，其余 11 只按 D4 渲染 `0.78×` 过渡缩放态；
  - `failed` 状态统一返回 `pets/common/ghost-fail.webp`。
- [ ] 重构 **`src/components/PetGraphic.vue`**：将 `<svg>` 替换为 `<img :src="artUrl" class="pet-img" draggable="false" />`，保留 `size`、`bouncing` 弹性跳动、`reducedMotion` 与完整 `aria-label`、`data-animal-id` / `data-skin-id` / `data-stage` 属性（确保所有已有 DOM 测试属性零破坏）。
- [ ] 更新 **`src/components/PetPickerSheet.vue`**：图鉴网格直接展示统一水墨贴纸，未解锁项采用低透明度灰阶剪影 + 解锁条件文案；黑猫与小黄鸡下方展示真实皮肤预览。
- [ ] 检查 **`src/domain/pet.ts`**：微调少量与水墨图存在色差的阶段中文描述（如 `pixel-bird`「方块墨绘肥啾」），**不改动**任何 `AnimalId`、皮肤 ID、解锁门槛与好感/产崽公式。

### 2.2 专注待机首屏、运行态、结算页与休息页升级
- [ ] **`src/views/FocusView.vue`**（按决策 D1）：
  - 重排待机顶栏：左侧单枚轻量白底待办细边胶囊，右侧「学霸模式盾牌 + 白噪音音符」两枚 `48×48px` 轻量圆钮（开启态点亮朱红圆点或反白）；
  - 放大待机宠物至 `172–184px`（约 `1.35×`），数字下方增加极细刻度标尺，轻量化快捷时长挡位与换伙伴胶囊；
  - 运行态开启学霸/严格模式且上阵小黑猫时切换 `state-strict.webp` 监工态；
  - 正常结束结算页展示 `state-win.webp` + `本次专注正常结束`（严禁出现禁用词）；
  - 提前结束结算页展示 `states/fail-melt.webp` + 柔和淡朱红虚线框；
  - 白噪音面板接入 5 枚手绘白噪音图标（`rain/bird/stream/fire/wave.webp`）。
- [ ] **`src/views/RestView.vue`**：居中接入 `states/rest-teacup.webp` 茶杯黑猫插画，保持离线 `Nunito` 倒计时与番茄循环逻辑不变。

### 2.3 一周农场全草坡重构与周打卡 PNG 导出（按决策 D2）
- [ ] **`src/views/CatView.vue`**：
  - 放弃横平竖直网格，主舞台全幅铺设 `src/assets/ink/backgrounds/farm-hill-bg.webp`（3:4 比例自适应）；
  - 实现确定性草坡坐标排布算法（按 `instance.id` 稳定哈希落在草坡 `y: 38%–82%`、`x: 8%–92%` 区间，附最小间距排斥避免重叠，按 `y` 深度计算 `0.78×–1.15×` 缩放与 `z-index`，稳定分配左右朝向）；
  - 为草坡动物叠加轻微错峰 `translateY` 呼吸起伏动效（响应 `prefers-reduced-motion` 与应用内动画关闭设置）；
  - 点按动物原地蹦跳并在底部浮现 `20px` 纯白记录轻浮卡（点击 `查看记录 ›` 进单层 `<Sheet>` 详情，0 嵌套弹窗）；空周居中展示 `empty-notebook.webp`。
- [ ] **`src/domain/farmCard.ts`**：
  - 改造 `renderWeeklyFarmCard`：异步预加载 `farm-hill-bg.webp` 与本周上榜动物 WebP（单测环境无真实图片解码时提供安全降级占位，防止 jsdom 报错），按相同草坡坐标绘制高清打卡图 PNG，保证所见即所得。
- [ ] **M2 验收命令**：
  ```powershell
  npm.cmd test
  npm.cmd run build
  npx.cmd vitest run --config vitest.e2e.config.ts
  ```

---

## M3：Android 原生层暖纸同步（消除冷暖视觉断层）

> 说明：项目 `minSdk 24`（Android 7.0+），系统原生 100% 支持带 Alpha 通道的透明 WebP 资源，无需额外兼容库。

- [ ] **应用桌面图标**：
  - 更新 `android/app/src/main/res/values/ic_launcher_background.xml` 背景为 `#FAF8F4`；
  - 用 `docs/warm-ink-redesign/sliced/app-icon/foreground.webp` 与 `app-icon-1024.png` 重新生成 `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png`、`ic_launcher_round.png` 及 Adaptive Foreground 资源。
- [ ] **单段原生启动屏 & 状态栏/导航栏**：
  - 更新 `android/app/src/main/res/values/styles.xml`、`values-v27/styles.xml`、`values-v31/styles.xml`：开屏背景与状态栏/导航栏同步切为 `#FAF8F4`，猫头与品牌字标墨色切为 `#1E1D1B`；
  - 检查 `android/app/src/main/java/com/xiaomao/focus/MainActivity.java` 的系统栏配色逻辑，确保状态栏不出现冷白细边。
- [ ] **原生防分心遮罩与锁机拦截页**：
  - 拷贝 `docs/warm-ink-redesign/sliced/states/overlay-cat-stop.webp` 至 `android/app/src/main/res/drawable-nodpi/overlay_cat_stop.webp`；
  - 更新 `FocusBlockOverlay.java` 与 `FocusBlockActivity.java`：背景 `#FAF8F4`、次级面 `#EFECE5` / `#FFFFFF`、主文字 `#1E1D1B`、次文字 `#6E6A63`、强调 `#E84D38`，居中展示 `overlay_cat_stop` 插画，继续保留离线 `Nunito` 数字与底部 2 步安全出口（ADR 0004）。
- [ ] **M3 验收命令**：
  ```powershell
  npm.cmd run build
  npx.cmd cap sync android
  cd android
  .\gradlew.bat :app:testDebugUnitTest --console=plain
  .\gradlew.bat :app:assembleDebug --console=plain
  ```
- [ ] 连接真机执行 `npm.cmd run android:dev-install`，实测桌面图标、暖纸启动屏无缝交接、学霸遮罩插画、一周农场导出 PNG 与时间轴/统计页效果。

---

## M4：官网 Web 下载页同步与封版收尾

- [ ] **官网下载页（`deploy/landing/`）**：
  - 更新 `deploy/landing/index.html` 与 `deploy/landing/style.css`：`meta theme-color` 与主背景切换为 `#FAF8F4`，展示卡片底色切换为 `#F3EFE8`，主文字/按钮切为 `#1E1D1B`，强调下划线切为 `#E84D38`；
  - 替换 `docs/assets/app-icon.png`（来自 `sliced/app-icon/app-icon-1024.png`）与官网品牌图标/专注示意图。
- [ ] **文档与截图同步**：
  - 按实机新界面更新 `docs/assets/screenshots/01..06-*.png`；
  - 检查 `docs/warm-ink-redesign/` 全部清单并勾选完成态，准备发布新版本。

---

## 工程防坑清单（开发时逐条核对）

1. **APK 体积守门**：严禁把 `docs/warm-ink-redesign/assets/`（2000px 原始母版）或 `qa/` 拷入 `src/` 或 `public/`；仅拷贝 `sliced/` 生产 WebP（合计约 `570 KB`），使 APK 继续保持 `~6.5 MB` 的轻巧体积。
2. **jsdom 单测兼容**：`farmCard.ts` 中加载 WebP 渲染 Canvas 时，须对非浏览器/jsdom 环境（`Image.onload` 不触发）提供兜底，避免现有 `tests/cat-farm.test.ts` 超时。
3. **E2E 门禁零放松**：严禁为了省事跳过 `ux-budgets-and-brand.e2e.ts`；只更新色板 Token 期望值，所有 `dialog[open] <= 1`、`primaryCta <= 1`、`decision <= 4`、`>= 48px`、`>= 12px`、0 横向溢出与禁用词检查必须 100% 通过。
4. **原生不变量零破坏**：`CatFocusPlugin.java` 全部 40 个 `@PluginMethod` 与 `AppUpdatesPlugin.java` 9 个方法签名一字不改，不引入第二套计时引擎。
