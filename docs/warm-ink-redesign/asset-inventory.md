# 美术资产逐格盘点、代码 ID 映射与缺口清单

> **素材目录**：[assets/](assets/)（共 8 张 2000px 级原始高分辨率 JPEG，统一暖纸底 `#FAF8F4`、无边框、无文字、大留白平铺）  
> **对应代码**：[src/domain/pet.ts](../../src/domain/pet.ts)、[src/components/PetGraphic.vue](../../src/components/PetGraphic.vue)、[src/domain/farmCard.ts](../../src/domain/farmCard.ts)、[src/components/Icon.vue](../../src/components/Icon.vue)

---

## 1. 原始素材总表（8 张）

| 编号 | 文件名 | 分辨率 | 切分规格 | 主要用途 |
|---:|---|---|---|---|
| 01 | [01-app-icon.jpg](assets/01-app-icon.jpg) | `2000 × 2000` | 单图 | Android 自适应桌面图标、`docs/assets/app-icon.png`、官网图标 |
| 02 | [02-black-cat-sheet.jpg](assets/02-black-cat-sheet.jpg) | `2000 × 2000` | `3 × 3`（9 格） | 小黑猫 3 阶段成长、3 组状态反馈、2 款皮肤、学霸监工态 |
| 03 | [03-12-animals-sheet.jpg](assets/03-12-animals-sheet.jpg) | `2000 × 1493` | `4 × 3`（12 格） | 12 只百兽图鉴完整成品（Stage 3 / 待机 / 农场贴纸） |
| 04 | [04-eggs-stages-skins-sheet.jpg](assets/04-eggs-stages-skins-sheet.jpg) | `2000 × 2000` | `3 × 3`（9 格） | 7 种蛋/毛球初阶形态（Stage 1）+ 小黄鸡 2 款额外皮肤 |
| 05 | [05-farm-hill-bg.jpg](assets/05-farm-hill-bg.jpg) | `1493 × 2000` | 单图（3:4） | `/cat` 一周农场草坡舞台背景与周打卡 PNG 底图 |
| 06 | [06-states-overlay-sheet.jpg](assets/06-states-overlay-sheet.jpg) | `2000 × 1493` | `2 × 2`（4 格） | 原生学霸遮罩、休息页、提前结束失败页、空状态插画 |
| 07 | [07-handdrawn-icons-sheet.jpg](assets/07-handdrawn-icons-sheet.jpg) | `2000 × 1493` | `5 × 3`（15 格） | 5 路白噪音、底部 5 栏导航、5 枚高频功能手绘图标 |
| 08 | [08-ui-redesign-4screens.jpg](assets/08-ui-redesign-4screens.jpg) | `2000 × 1116` | 参考稿 | 专注首屏、一周农场、时间轴、统计 4 大核心页面视觉对照图 |

---

## 2. 逐张原图切片网格与代码映射

### 图 1：新版 Android App 图标（`01-app-icon.jpg`）

![新版 Android App 图标](assets/01-app-icon.jpg)

- **建议落位**：
  - `android/app/src/main/res/mipmap-*/ic_launcher.png` & `ic_launcher_round.png`
  - Android 8+ Adaptive Icon：抠出居中炭墨黑猫放 `foreground`（遵循 66% 安全圆区），`ic_launcher_background.xml` 填 `#FAF8F4`
  - `docs/assets/app-icon.png` 与 `deploy/` 官网下载页图标

---

### 图 2：小黑猫全状态、3 阶段成长与毛色皮肤（`02-black-cat-sheet.jpg`，3×3）

![小黑猫 3×3 切片图集](assets/02-black-cat-sheet.jpg)

| 网格位置 | 内容描述 | 对应代码标识 / 场景 | 建议切片文件名（WebP） |
|---|---|---|---|
| **R1C1** | 黑毛球（大白眼毛团） | `black-cat` · Stage 1（`黑毛球`） | `pets/black-cat/stage-1.webp` |
| **R1C2** | 短尾奶猫（坐姿红项圈） | `black-cat` · Stage 2（`短尾奶猫`） | `pets/black-cat/stage-2.webp` |
| **R1C3** | 圆眼翘尾成猫 | `black-cat` · Stage 3 / 待机（`圆眼翘尾猫`） | `pets/black-cat/stage-3.webp` |
| **R2C1** | 卷团睡觉（飘 `Zzz`） | 休息状态 / 夜间休眠反馈 | `pets/black-cat/state-rest.webp` |
| **R2C2** | 眯眼开心庆祝（小红心） | 正常结束结算页（养成成功） | `pets/black-cat/state-win.webp` |
| **R2C3** | 白色小猫幽灵 + 朱红水滴 | 时间轴提前结束图标 / 放弃反馈 | `pets/common/ghost-fail.webp` |
| **R3C1** | 奶牛黑白斑皮肤 | `black-cat` · `skinId: 'cow'`（养大 10 只解锁） | `pets/black-cat/skin-cow-s3.webp` |
| **R3C2** | 暹罗重点色皮肤 | `black-cat` · `skinId: 'siamese'`（养大 30 只解锁） | `pets/black-cat/skin-siamese-s3.webp` |
| **R3C3** | 举双爪 + 朱红感叹号 | 学霸模式 / 严格模式专注中监工态 | `pets/black-cat/state-strict.webp` |

---

### 图 3：12 只百兽图鉴完整成品（`03-12-animals-sheet.jpg`，4×3）

![12 只百兽图鉴 4×3 切片图集](assets/03-12-animals-sheet.jpg)

严格按 `src/domain/pet.ts` 中 `ANIMAL_CATALOG` 的解锁顺序一一对应：

| 网格 | 序号 | `AnimalId` | 现行名称 | 解锁条件 | 画面实况核验与注意事项 |
|---|---:|---|---|---|---|
| **R1C1** | 1 | `black-cat` | 小黑猫 | 默认自带 | 炭墨黑猫 + 朱红项圈铃铛，与图 1/图 2 完全一致 ✅ |
| **R1C2** | 2 | `yellow-chick` | 小黄鸡 | 好感 `15` | ⚠️ **细节提示**：画面呈暖白绒毛 + 红冠 + 红腮红，与图 4 R3C3 的 `snow`（雪团白）皮肤非常接近；如需区分默认 `嫩芽黄` 与 `雪团白`，建议给本格叠加极浅淡奶黄底色（或调整皮肤差异） |
| **R1C3** | 3 | `white-goose` | 大白鹅 | 好感 `35` | 墨线白鹅 + 朱红围巾，辨识度极佳 ✅ |
| **R1C4** | 4 | `orange-cat` | 小橘猫 | 好感 `65` | ⚠️ **细节提示**：画面画成了**暖灰条纹狸花猫** + 红项圈（非橘色），非常契合单色墨绘但与「小橘猫」名称有轻微色差；需拍板是轻调低饱和暖橘，还是保留狸花质感 |
| **R2C1** | 5 | `pixel-bird` | 像素肥啾 | 好感 `110` | 手绘圆角方块鸟 + 红腮红，成功解决旧版 8-bit 割裂问题；可同步把 `pet.ts` Stage 3 描述从「8-bit 复古紫肥啾」微调为「方块墨绘肥啾」 ✅ |
| **R2C2** | 6 | `patch-bear` | 独眼小熊 | 好感 `170` | 炭墨黑熊 + 朱红星形眼罩，高度契合 `红星眼罩酷黑熊` ✅ |
| **R2C3** | 7 | `green-parrot` | 小太阳鹦鹉 | 好感 `245` | ⚠️ **细节提示**：画面为白羽红冠红腮红鹦鹉（接近玄凤/葵花凤头），去除了绿色以保持墨白红克制感；建议同步核对 `绿羽团` 文案或轻点低饱和鼠尾草绿 |
| **R2C4** | 8 | `flying-pig` | 飞天小猪 | 好感 `340` | 炭墨黑猪 + 白色小翅膀 + 朱红猪鼻，还原度极高 ✅ |
| **R3C1** | 9 | `balloon-dog` | 气球小狗 | 好感 `460` | 墨线白气球狗 + 朱红领结，极简有趣；可微调 `粉黄扭扭气球狗` 描述 ✅ |
| **R3C2** | 10 | `light-deer` | 彩灯小鹿 | 好感 `600` | 墨线白鹿 + 鹿角挂暖红小灯泡 + 红鼻头，精准克制 ✅ |
| **R3C3** | 11 | `angel-cat` | 天使黑猫 | 连续专注 7 天 | 炭墨黑猫 + 白色小翅膀 + 朱红光环与项圈，与默认黑猫区分鲜明 ✅ |
| **R3C4** | 12 | `black-dragon` | 小黑龙 | 累计养大 50 只 | 炭墨东方小黑龙 + 朱红龙角 + 墨线祥云，压轴感强 ✅ |

---

### 图 4：孵化蛋、初阶绒球与小黄鸡多毛色皮肤（`04-eggs-stages-skins-sheet.jpg`，3×3）

![孵化蛋、初阶绒球与小黄鸡多毛色皮肤 3×3 切片图集](assets/04-eggs-stages-skins-sheet.jpg)

| 网格位置 | 内容描述 | 对应代码标识 / 复用建议 | 建议切片文件名（WebP） |
|---|---|---|---|
| **R1C1** | 裂缝蛋（蛋壳内一双大白眼） | `yellow-chick` Stage 1（`裂缝蛋`），可临时复用给 `green-parrot` | `pets/common/egg-crack.webp` |
| **R1C2** | 方块裂缝蛋 | `pixel-bird` Stage 1（`像素蛋`） | `pets/pixel-bird/stage-1.webp` |
| **R1C3** | 炭墨鳞片黑龙蛋（破壳露红角） | `black-dragon` Stage 1（`金元宝龙蛋` / 黑龙蛋） | `pets/black-dragon/stage-1.webp` |
| **R2C1** | 蓬松白绒团 | `white-goose` Stage 1（`白绒团`） | `pets/white-goose/stage-1.webp` |
| **R2C2** | 条纹猫毛球 | `orange-cat` Stage 1（`橘纹球`，当前同为灰白条纹，随 D3 统一调色或保留） | `pets/orange-cat/stage-1.webp` |
| **R2C3** | 黑耳毛团 | `patch-bear` Stage 1（`黑耳团`） | `pets/patch-bear/stage-1.webp` |
| **R3C1** | 淡粉充气球（打结蝴蝶结） | `balloon-dog` Stage 1（`充气粉球`） | `pets/balloon-dog/stage-1.webp` |
| **R3C2** | 小黄鸡 · 栗子棕皮肤 | `yellow-chick` · `skinId: 'chestnut'`（养大 10 只解锁） | `pets/yellow-chick/skin-chestnut-s3.webp` |
| **R3C3** | 小黄鸡 · 雪团白皮肤 | `yellow-chick` · `skinId: 'snow'`（养大 30 只解锁） | `pets/yellow-chick/skin-snow-s3.webp` |

---

### 图 5：一周农场草坡背景画布（`05-farm-hill-bg.jpg`，3:4）

![一周农场草坡背景画布](assets/05-farm-hill-bg.jpg)

- **画布构成**：顶部大留白 + 朱红小太阳 + 2 朵手绘墨线云；中下方 3 层淡墨浅灰缓坡草丘 + 左侧手绘木牌 + 蒲公英 + 零星小草，画面内无动物，便于前端动态叠加。
- **前端坐标区建议**：
  - 动物活动草坡区间：纵向 `38%–82%`、横向 `8%–92%`；
  - 视觉纵深：上方远坡宠物缩放 `0.78×–0.86×`，中坡 `0.92×–1.0×`，前景近坡 `1.05×–1.15×`，并按记录 ID 哈希决定稳定位置与左右朝向（`scaleX(-1)`），避免每次渲染乱跳；
  - 导出周打卡图（`src/domain/farmCard.ts`）：可直接将此图作为 Canvas 底层，叠加本周动物贴纸与底部统计栏，导出分辨率清晰的周打卡 PNG。

---

### 图 6：学霸遮罩、休息、失败与空状态插画（`06-states-overlay-sheet.jpg`，2×2）

![学霸遮罩、休息、失败与空状态 2×2 切片图集](assets/06-states-overlay-sheet.jpg)

| 网格位置 | 内容描述 | 对应页面 / 原生位置 | 建议落位 |
|---|---|---|---|
| **R1C1（左上）** | 炭墨黑猫叉腰举朱红禁止牌 | 原生防分心遮罩 `FocusBlockOverlay` & 独立锁机拦截页 | `android/app/src/main/res/drawable-nodpi/overlay_cat_stop.webp` |
| **R1C2（右上）** | 黑猫蜷缩在冒热气的手绘茶杯里睡觉（`Zzz`） | `/rest` 自定义休息倒计时居中主插画 | `src/assets/ink/states/rest-teacup.webp` |
| **R2C1（左下）** | 黑猫融化成一滩墨汁并飘起小幽灵与红滴 | `/focus` 提前结束（养成失败）结算页插画 | `src/assets/ink/states/fail-melt.webp` |
| **R2C2（右下）** | 黑猫坐在翻开的笔记本与铅笔旁抬头张望 | 时间轴 / 常驻待办 / 课表 / 本周农场无数据空状态占位 | `src/assets/ink/states/empty-notebook.webp` |

---

### 图 7：白噪音、底部导航与核心功能手绘图标（`07-handdrawn-icons-sheet.jpg`，5×3）

![白噪音、底部导航与核心功能手绘图标 5×3 切片图集](assets/07-handdrawn-icons-sheet.jpg)

| 行 | 位置 | 对应功能 | 对应代码 / 路由 | 核验备注 |
|---|---|---|---|---|
| **第 1 行：5 路离线白噪音** | R1C1 | 雨声（雨云+雨滴） | `whiteNoise: 'rain'` | 识别度清晰 ✅ |
| | R1C2 | 鸟鸣（唱歌小鸟+音符） | `whiteNoise: 'bird'` | 识别度清晰 ✅ |
| | R1C3 | 溪流（波纹线条） | `whiteNoise: 'stream'` | ⚠️ 视觉偏像「微风/气流」，后续如追求更直觉可微调为水波+石子/水滴，或配文字标签消除歧义 |
| | R1C4 | 篝火（木柴+朱红火苗） | `whiteNoise: 'fire'` | 识别度清晰 ✅ |
| | R1C5 | 海浪（翻卷浪花） | `whiteNoise: 'wave'` | 识别度清晰 ✅ |
| **第 2 行：底部 5 栏导航** | R2C1 | 专注（手绘秒表） | `/focus` | 选中态可加粗/填实心或叠加底部小圆点 |
| | R2C2 | 时间轴（手绘日历+朱红点） | `/calendar` | 与视觉稿 8 一致 ✅ |
| | R2C3 | 农场（炭墨大眼猫头） | `/cat` | 品牌识别锚点 ✅ |
| | R2C4 | 统计（三根柱图+朱红顶圆点） | `/statistics` | 呼应「长红冠柱图」 ✅ |
| | R2C5 | 我的（手绘猫爪） | `/settings` | ⚠️ 与视觉稿 8 底栏人形图标二选一（见决策 D5） |
| **第 3 行：高频功能图标** | R3C1 | 学霸模式（盾牌+朱红圆点） | 专注页顶栏学霸开关 / 学霸配置 | 开启态可切换朱红圆点或反白填充 ✅ |
| | R3C2 | 独立锁机（手绘挂锁） | `/lock` 锁机入口与卡片 | 识别度清晰 ✅ |
| | R3C3 | 好感值（手绘朱红爱心） | 图鉴好感计数 / 结算好感增量 | 识别度清晰 ✅ |
| | R3C4 | 手动补录（手绘铅笔） | 时间轴手动补录 & 复盘小结编辑 | 识别度清晰 ✅ |
| | R3C5 | 打卡图导出（手绘相机） | 一周农场 / 一周四色图 PNG 导出入口 | 识别度清晰 ✅ |

---

## 3. 素材覆盖度与缺口盘点（按优先级排序）

### 当前已直接可用（覆盖 ~80% 首期改版）
- ✅ 新版 App 图标（1 张）
- ✅ 小黑猫完整闭环（3 阶段 + 休息 + 成功 + 失败幽灵 + 2 款皮肤 + 学霸态）
- ✅ 12 只百兽全部 Stage 3 成品（图鉴、待机、农场、时间轴、统计柱图均已覆盖）
- ✅ 7 种 Stage 1 蛋/毛球 + 小黄鸡 2 款皮肤
- ✅ 一周农场 3:4 草坡背景画布
- ✅ 4 大关键场景插画（学霸原生遮罩、休息页、失败页、空状态）
- ✅ 15 枚高频手绘图标（白噪音、底部五栏、学霸/锁机/好感/补录/导出）

### 缺口清单（明确边界，避免开发期临时抓瞎）

| 优先级 | 缺口项 | 涉及范围 | 短期过渡方案（首期不阻塞） | 后续补图建议 |
|---|---|---|---|---|
| **P0 必核** | **两处颜色与文案微差** | `orange-cat` 偏灰狸花、`yellow-chick` 默认体偏白（与 `snow` 撞脸） | 拍板决策 D3：轻微调色（给默认小黄鸡染浅暖黄、给橘猫染暖橘）或更新对应描述 | 局部 PS/脚本色相微调即可，无需整张重绘 |
| **P1 建议补** | **5 只百兽专属 Stage 1** | `green-parrot`、`flying-pig`、`light-deer`、`angel-cat`（及 `orange-cat` 如需橘化） | `green-parrot` 暂复用裂缝蛋；`angel-cat` 暂复用黑毛球；其余 2 只先复用通用绒球/蛋 | 补出 1 张 `2×2` 切片表即可补齐全部 12 只 Stage 1 |
| **P1 建议补** | **11 只百兽专属 Stage 2 幼体** | 除小黑猫外的其余 11 只 | 单局进度 `0–33%` 用 Stage 1、`33–66%` 用 Stage 1 轻微放大/破壳摇晃或直接过渡至 `0.78×` 缩小版 Stage 3、`66–100%` 成长为完整 Stage 3 | 可后续按 2 张 `3×2` 切片图集分批补齐 |
| **P2 可选** | **皮肤的 Stage 1 / Stage 2** | 奶牛猫、暹罗猫、栗子棕鸡、雪团白鸡 | Stage 1/2 沿用默认幼态，Stage 3 切换皮肤成品图 | 非必需，视用户反馈决定 |
| **P2 可选** | **2 帧微动画 & 20 枚成就圆章** | 眨眼/摇尾微动画；路线图 P1 物理成就徽章 | 首期用 CSS `scaleY`/`translateY` 弹性跳动与呼吸动画即可 | 随 P1 成就系统一并按路线 A 垫图生成 |
| **不重绘** | **其余 30+ 通用线性操作图标** | `+`、`×`、返回、搜索、删除、展开、设置列表项等 | 继续使用 `@lucide/vue`（颜色切为 `#1E1D1B` / `#6E6A63`，`stroke-width: 1.8`） | 保持工程轻量与工具操作清晰度 |

---

## 4. 切图与压缩工程规范（✅ 已自动化生成并归档）

本目录已内置可复现的自动切图脚本 [scripts/slice_assets.py](scripts/slice_assets.py)，产出全部透明 WebP 生产资产至 [sliced/](sliced/)，并生成棋盘格透明验收拼图 [qa/qa-pets-sheet.png](qa/qa-pets-sheet.png) 与 [qa/qa-states-icons-sheet.png](qa/qa-states-icons-sheet.png)：

1. **动态零墨水谷底裁切**：脚本按各图集实测行列墨水投影自动定位空白谷底，避免固定等分切伤猫耳、感叹号或胡须。
2. **边缘泛洪去底 + 描边闭隙 + 去色边**：
   - 背景色集中在暖米白（RGB 约 `250, 246, 235`）；对所有动物与插画采用从四边向内泛洪（flood-fill），并在羽毛/毛边动物（`yellow-chick`、`white-goose/s1`、`green-parrot`、`chick/snow`）上临时做 `3–5px` 墨线闭隙防漏，确保**动物大圆白眼珠、白色身体、茶杯与幽灵 100% 不被抠穿**；
   - 对 14 枚开放线稿图标使用全局纸底色差去底（保留 `nav/cat.webp` 猫头白眼泛洪保护），使挂锁孔、日历环与秒表内圈完全透明；
   - 对过渡像素执行暖纸反混合（color decontamination），在深浅背景上均无米黄脏边。
3. **D3 轻水墨调色与原版留档**：
   - `pets/yellow-chick/stage-3.webp` 已做极浅淡奶黄水墨洗色，与 `skin-snow-s3.webp` 明确区分（未调色原版保留于 `stage-3-raw.webp`）；
   - `pets/orange-cat/stage-1.webp` 与 `stage-3.webp` 已做低饱和暖橘水墨洗色（未调色原版保留于 `*-raw.webp`）。
4. **尺寸与体积实测**：
   - 宠物贴纸：`384 × 384` 透明 WebP（质量 `82`，2× Retina 清晰度）；
   - 状态/遮罩插画：`560 × 560` 透明 WebP（质量 `82`）；
   - 一周农场草坡画布：`900 × 1200` WebP（质量 `80`）；
   - 15 枚手绘图标：`128 × 128` 透明 WebP（质量 `88`）；
   - App 图标：`app-icon/foreground.webp`（`512 × 512` 透明前景）+ `app-icon/app-icon-1024.png`（`#FAF8F4` 暖纸底完整图标）。
