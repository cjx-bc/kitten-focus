# 暖纸墨绘风视觉规范与 Design Tokens 映射

> **对应基准文件**：现行 [docs/brand-spec.md](../brand-spec.md)、[DESIGN.md](../../DESIGN.md) 与 [src/style.css](../../src/style.css)  
> **说明**：本文档定义「路线 A：暖纸墨绘风」的完整视觉参数与旧版冷白手帐的逐项映射。正式编码前，需将定稿后的参数回写进上述 3 份基线文件。

---

## 1. 核心色板对比（现行冷白 v0.3.1 vs 新版暖纸墨绘风）

| 语义角色 | 建议新 Token | 新版暖纸墨绘风 | 现行 `src/style.css` | 变更意图与使用场景 |
|---|---|---|---|---|
| **主画布底色** | `--bg-paper` | `#FAF8F4` | `#FFFFFF` (`--white`) | 暖米白宣纸质感，替代刺眼纯白；用于专注首屏、农场、设置主画布 |
| **二级背景底色** | `--bg-paper-deep` | `#F3EFE8` | `#F1F1F1` / `#F5F5F5` | 略深一档的暖纸底，用于时间轴、统计页及桌面端外框，衬托纯白纸卡 |
| **纸片卡片面** | `--surface-card` | `#FFFFFF` | `#F5F5F5` (`--surface`) | 配合 `--bg-paper-deep` 拉出轻纸片感；或在 `--bg-paper` 上作次级悬浮卡 |
| **柔和控件底色** | `--surface-soft` | `#EFECE5` | `#F5F5F5` (`--surface`) | 次要胶囊按钮、未选中 Chip、分段控制器槽底、输入框常态底色 |
| **主墨色** | `--ink-primary` | `#1E1D1B` | `#222222` (`--ink`) | 标题、倒计时数字、主 CTA 胶囊背景、激活图标、动物主墨线 |
| **次墨色（正文辅助）** | `--ink-secondary` | `#6E6A63` | `#737378` (`--muted`) / `#66666B` | 副标题、说明文案、未选中底栏图标、坐标轴刻度 |
| **极细手帐描边** | `--ink-line` | `rgba(30, 29, 27, 0.10)` | `#EAEAEA` (`--line`) | 列表分割线、卡片细轮廓、待办下拉胶囊边框、图表辅助网格线 |
| **输入框描边（常态）** | `--field-line` | `rgba(30, 29, 27, 0.14)` | `#ECECEE` | 延续输入框 A 方案：常态 `1.5px` 暖灰细边 |
| **焦点描边（聚焦）** | `--focus` | `#7A756D` | `#838388` | 输入框聚焦白底 + `1.5px` 暖灰边框，键盘 `:focus-visible` 轮廓（**禁用朱红光圈**） |
| **克制朱红（强调）** | `--accent-vermilion` | `#E84D38` | `#EF4E36` (`--accent`) | 统计峰值柱与红冠气泡、好感红心、活跃红点、动物点缀色 |
| **警示深朱红（文本/危险）** | `--accent-crimson` | `#C13A25` | `#C13A25` | 破坏性按钮文字、表单报错、必填缺失权限文字（保证小字 WCAG AA 对比度） |
| **柔和朱红底（放弃/警示面）** | `--accent-vermilion-soft` | `rgba(232, 77, 56, 0.07)` | `#FFF1EF` | 提前结束记录的虚线卡片底色、危险确认按钮底色 |
| **放弃卡片虚线边框** | `--accent-vermilion-line` | `rgba(232, 77, 56, 0.35)` | `#EF4E36` 实线 | 替代原版生硬纯红细框，情绪更克制耐看 |

### WCAG AA 对比度核验（防回归）

| 前景 / 背景组合 | 计算对比度 | 是否达标 | 说明 |
|---|---:|---|---|
| `#1E1D1B` 在 `#FAF8F4`（主纸底） | `~16.1:1` | AAA ✅ | 主文案、计时大数字、主图标 |
| `#1E1D1B` 在 `#F3EFE8`（二级纸底） | `~14.9:1` | AAA ✅ | 时间轴/统计页标题与数字 |
| `#6E6A63` 在 `#FFFFFF`（纯白纸卡） | `~5.38:1` | AA ✅ | 卡片内副文、备注、时间范围 |
| `#6E6A63` 在 `#FAF8F4`（主纸底） | `~5.07:1` | AA ✅ | 页面次级说明、底栏未激活图标 |
| `#6E6A63` 在 `#F3EFE8`（二级纸底） | `~4.69:1` | AA ✅ | 统计页图表轴标签与说明 |
| `#6E6A63` 在 `#EFECE5`（次级控件底） | `~4.52:1` | AA 临界 ⚠️ | 建议次级控件内辅助文字进一步压深至 `#5E5A53`（`~5.6:1`）更稳妥 |
| `#E84D38` 在 `#FAF8F4`（强调色） | `~3.8–4.4:1` | 仅大字/图形 ✅ | 用于图标、徽章、大数字与红点；**12–15px 警示小字继续使用 `#C13A25`（`~5.1:1` AA ✅）** |

---

## 2. 推荐 CSS 变量定义（直接适配 `src/style.css`）

```css
/* 路线 A：暖纸墨绘风核心色板（保留旧变量别名以平滑兼容现有组件） */
:root {
  color-scheme: light;

  /* 暖纸与墨色核心 Token */
  --bg-paper: #faf8f4;
  --bg-paper-deep: #f3efe8;
  --surface-card: #ffffff;
  --surface-soft: #efece5;
  --ink-primary: #1e1d1b;
  --ink-secondary: #6e6a63;
  --ink-secondary-surface: #5e5a53;
  --ink-line: rgba(30, 29, 27, 0.1);
  --accent-vermilion: #e84d38;
  --accent-crimson: #c13a25;
  --accent-vermilion-soft: rgba(232, 77, 56, 0.07);
  --accent-vermilion-line: rgba(232, 77, 56, 0.35);

  /* 与现行 src/style.css 兼容映射 */
  --white: var(--bg-paper);
  --surface: var(--surface-soft);
  --ink: var(--ink-primary);
  --muted: var(--ink-secondary);
  --muted-surface: var(--ink-secondary-surface);
  --line: var(--ink-line);
  --field-line: rgba(30, 29, 27, 0.14);
  --focus: #7a756d;
  --accent: var(--accent-vermilion);

  /* 保持 docs/brand-spec.md 锁定的几何与布局参数不变 */
  --radius: 20px;
  --page-inline: 24px;
}
```

> **开发注意**：现行 `src/style.css` 中 `--white` 被大量用作页面底色和按钮反白字（如主按钮 `background: var(--ink); color: var(--white);`）。迁移时应将「纯白文字/卡片面 `--surface-card: #FFFFFF`」与「页面暖纸底色 `--bg-paper: #FAF8F4`」显式拆开，避免直接把 `--white` 改为 `#FAF8F4` 导致纯白卡片丢失对比层次。

---

## 3. 统计图表与数据可视化收口色板（ECharts）

解决现行统计页环形图高饱和红黄蓝绿破功的问题，全站图表统一为「**炭墨灰阶 + 克制朱红 + 低饱和大地暖色**」：

1. **趋势柱状图（含达标动物头）**：
   - 未达标 / 普通柱：`#D6D1C7`（暖浅灰）或 `#9E998F`
   - 达标柱：`#1E1D1B`（炭墨黑）
   - 峰值柱 / 红冠标签：`#E84D38`（克制朱红气泡 + 白字）
   - 均值虚线：`rgba(30, 29, 27, 0.25)`，均值数字标签移至图表**右上角留白区**，禁止压住顶部动物头。
2. **365 天年度热力图（5 档阶梯）**：
   - Level 0（无记录）：`#EAE5DC`
   - Level 1（轻投入）：`#D7CFC4`
   - Level 2（中投入）：`#B98B7C`（或暖浅朱红 `rgba(232, 77, 56, 0.35)`）
   - Level 3（高投入）：`#E84D38`（朱红）
   - Level 4（巅峰投入）：`#1E1D1B`（炭墨黑）
3. **专注分布环形图（按主题 / 按动物）**：
   - 推荐默认阶梯方案（方案一，最贴墨绘风）：`['#1E1D1B', '#5E5A53', '#9B958B', '#CFC9BE', '#E84D38']`
   - 可选低饱和暖手帐色系（方案二，视觉稿 8 参考）：`['#6D7B73', '#D69A52', '#E84D38', '#737B84', '#B5A898']`（低饱和鼠尾草绿、暖赭黄、克制朱红、青石灰、亚麻棕，严格控制饱和度不刺眼）。
4. **一周 24 小时四色打卡图**：
   - 有效专注：`#1E1D1B`（炭墨）
   - 暂停间隙：`#CFC9BE`（暖灰）
   - 提前结束：`#E84D38`（朱红）
   - 手动补录：`#8C9A8E`（低饱和灰绿，清晰区分于自动计时）

---

## 4. 字体、圆角、阴影与动效（继承锁定期望）

| 维度 | 参数锁定 | 说明 |
|---|---|---|
| **计时数字字体** | 离线 `Nunito` 可变字体 + `font-variant-numeric: tabular-nums` | 保持 `clamp(72px, 22vw, 112px)`、`weight: 900`、紧凑字距 `-0.065em`，避免倒计时跳动 |
| **正文字体** | 系统中文无衬线栈 | 标题 `24–28px`，卡片/弹窗标题 `20px`，正文 `15px`，全站可见文字 **`>= 12px`** |
| **圆角体系** | 卡片/弹窗/提示卡统一 `20px`；输入框 `12px`；分段轨道 `14px`；按钮/胶囊/开关 `999px` | 完整继承 `docs/ux-spec.md` C3 裁决，避免再次出现 `14px/26px/28px` 漂移 |
| **层次与投影** | **纸片色阶 + 极细描边优先**，静态卡片不使用厚重投影 | 仅 `<dialog>` 弹窗、底部浮卡（如农场选中记录卡）与开关滑块保留极轻暖灰阴影 `rgba(30, 29, 27, 0.08)` |
| **触控与留白** | 页边距 `24px`（`<=340px` 屏幕回退 `16px`），所有可点目标 `>= 48×48px` | 符合 Android 近距离单手操作 |
| **动效原则** | 状态切换 `150–220ms` 淡入；农场与宠物采用轻量 `translateY` 呼吸/弹性跳动；严格响应 `prefers-reduced-motion` 与应用内动画开关 | 不做干扰专注的持续高频炫技动效 |

---

## 5. Android 原生层同步换肤清单（消除冷暖断层）

由于 `docs/brand-spec.md` 与 `docs/ux-spec.md` §2.2 要求 **Vue 前端与 Android 原生层零视觉断层**，切换到暖纸墨绘风时，以下原生位置必须同步更新：

| 原生位置 | 现行值 | 目标值（暖纸墨绘风） | 关联素材 |
|---|---|---|---|
| **桌面应用图标背景** `android/app/src/main/res/values/ic_launcher_background.xml` | `#FFFFFF` / 旧色 | `#FAF8F4` | 配合 `01-app-icon.jpg` 抠出的透明炭墨黑猫作 Adaptive Foreground |
| **桌面图标各密度切图** `mipmap-hdpi..xxxhdpi` & `docs/assets/app-icon.png` | 旧版图标 | 新版暖纸炭墨黑猫图标 | `assets/01-app-icon.jpg` |
| **单段原生启动屏** `values/styles.xml` / `values-v31/styles.xml` | `#FFFFFF` 纯白底 | `#FAF8F4` 暖纸底 + `#1E1D1B` 猫头与品牌字标 | 保持 1000ms Wink 动画与无缝交接逻辑不变 |
| **原生状态栏 / 导航栏** `MainActivity` & `styles.xml` | `#FFFFFF` 浅色栏 | `#FAF8F4`（专注/农场/设置）或 `#F3EFE8`（可选统一 `#FAF8F4` 简化切换），深色图标 | 避免顶部状态栏与暖纸页面出现一条白边 |
| **防分心全屏遮罩** `FocusBlockOverlay`（Java 原生视图 + `res/drawable`） | `#FFFFFF` 底 / `#F5F5F5` 次级面 / `#222222` 字 / `#EF4E36` 强调 | `#FAF8F4` 暖纸底 / `#FFFFFF` 或 `#EFECE5` 次级面 / `#1E1D1B` 炭墨字 / `#E84D38` 朱红 + 离线 `Nunito` 数字 | 嵌入 `06-states-overlay-sheet.jpg` 左上「举朱红禁止牌黑猫」插画 |
| **P1 深色模式预留**（暂不实装） | 纯黑 `#111113` | 待后续 P1 启动时单独设计「暖炭暗夜纸」配色与手绘线稿贴纸白边/反相方案 | 当前版本继续锁定浅色单主题 |
