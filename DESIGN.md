---
name: '松仓 · Acornary'
description: '家庭库存工作台。亮蓝标识操作与选择，青柠标识完成。'
colors:
  primary: '#2455EB'
  primary-hover: '#2048C4'
  primary-active: '#173798'
  primary-text: '#2048C4'
  primary-text-hover: '#173798'
  link: '#2048C4'
  paper: '#F6F8FB'
  panel: '#FFFFFF'
  ink: '#17212E'
  muted: '#536275'
  placeholder: '#536275'
  divider: '#E3E8EF'
  instance-divider: '#E3E8EF'
  selection: '#EBF1FF'
  location-ink: '#334358'
  date-past: '#AD2534'
  consumption-border: '#73829A'
  line-strong: '#73829A'
  complete: '#C5F65B'
  complete-ink: '#192915'
  success: '#165D4D'
  success-soft: '#DCFAE9'
  warning: '#804500'
  warning-soft: '#FFF0CE'
  danger: '#AD2534'
  danger-soft: '#FFE8EC'
  info: '#2048C4'
  info-soft: '#EBF1FF'
  cat-food: '#FFEADB'
  cat-food-ink: '#A53E0D'
  cat-clothing: '#F0E9FF'
  cat-clothing-ink: '#6C3CC2'
  cat-device: '#E3EFFF'
  cat-device-ink: '#2058AD'
  cat-cleaning: '#D9F8F3'
  cat-cleaning-ink: '#066860'
  cat-neutral: '#EAF0F7'
  cat-neutral-ink: '#455970'
typography:
  brand:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '22px'
    fontWeight: 700
    letterSpacing: '0.02em'
  headline:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '26px'
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: '-0.02em'
  headline-mobile:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '23px'
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: '-0.02em'
  dossier-title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '26px'
    fontWeight: 600
    lineHeight: 1.25
  section-title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '20px'
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '14px'
    fontWeight: 400
    lineHeight: 1.5
  body-mobile:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '16px'
    fontWeight: 400
  group-title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '16px'
    fontWeight: 600
    lineHeight: 1.4
  instance-meta:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '13px'
    fontWeight: 400
    lineHeight: 1.45
  instance-meta-mobile:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '14px'
    fontWeight: 400
    lineHeight: 1.5
  remaining:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '20px'
    fontWeight: 700
  nav-label:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
    fontSize: '12px'
    fontWeight: 600
rounded:
  control: '8px'
  panel: '12px'
  pill: '999px'
spacing:
  tight: '4px'
  small: '8px'
  compact: '12px'
  section: '16px'
  page: '24px'
  large: '32px'
  spacious: '48px'
components:
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.panel}'
    rounded: '{rounded.control}'
    height: '38px'
  button-primary-hover:
    backgroundColor: '{colors.primary-hover}'
  button-primary-active:
    backgroundColor: '{colors.primary-active}'
  button-default:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    height: '38px'
  button-small:
    rounded: '{rounded.control}'
    height: '32px'
  button-touch:
    rounded: '{rounded.control}'
    height: '44px'
  input:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    typography: '{typography.body}'
    height: '38px'
  inventory-search:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.ink}'
    rounded: '10px'
    height: '42px'
  bottom-navigation:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.muted}'
    typography: '{typography.nav-label}'
    padding: '4px 8px'
  attention-filter:
    backgroundColor: '{colors.selection}'
    textColor: '{colors.primary-text}'
    rounded: '10px'
    height: '42px'
  inventory-panel:
    backgroundColor: '{colors.panel}'
    rounded: '{rounded.panel}'
  group-toggle:
    textColor: '{colors.ink}'
    typography: '{typography.group-title}'
    padding: '13px 16px'
  instance-selected:
    backgroundColor: '{colors.selection}'
    textColor: '{colors.ink}'
    padding: '13px 16px'
  remaining-panel:
    backgroundColor: '{colors.selection}'
    textColor: '{colors.primary-active}'
    rounded: '{rounded.panel}'
    padding: '16px'
  completion-mark:
    backgroundColor: '{colors.complete}'
    textColor: '{colors.complete-ink}'
    rounded: '{rounded.pill}'
    height: '32px'
---

# Design System: 松仓 · Acornary

## 设计方向

先看家里有几件、放在哪里，再认准要动的那一件。浅灰蓝页面上用白色列表对齐物品、位置、数量和提醒。亮蓝引导操作，青柠只在结果确认后出现。信息密度靠对齐和层级控制，长名称可以换行。

[Web 主题值](apps/web/src/ui/tokens.ts) 同时供 Ant Design 与 [CSS 变量](apps/web/src/ui/tokens.css) 使用。前置表记录 Web 浅色值及业务组件覆盖值。[Android 主题](apps/android/app/src/main/java/top/protium/acornary/AcornaryTheme.kt) 使用 Material 3，在浅色和深色模式下分别定义前景与背景。品牌图标沿用原始资产。

## 色彩

| 角色 | 前景 | 背景 | 用法 |
| --- | --- | --- | --- |
| 主要操作 | `#FFFFFF` | `#2455EB` | 添加物品、确认等当前主要动作 |
| 选中 | `#2048C4` | `#EBF1FF` | 导航、筛选和已选范围。配合勾选、边线或字重 |
| 完成 | `#192915` | `#C5F65B` | 入库回执的勾号、Android 已确认完成的标签 |
| 成功提示 | `#165D4D` | `#DCFAE9` | 常规成功反馈 |
| 待核对 | `#804500` | `#FFF0CE` | 需留意的计数、余量归零的选择 |
| 错误与危险 | `#AD2534` | `#FFE8EC` | 错误、严重提醒和高风险后果 |
| 信息 | `#2048C4` | `#EBF1FF` | 操作说明、信息提示 |

主按钮悬停用 `#2048C4`，按下用 `#173798`。普通文字链接用较深的蓝色。青柠色块配深色符号或文字，旁边明确写出结果和数量。待提交、结果未知或仍需核对时保留具体说明。

页面底色为 `#F6F8FB`，内容面为白色。正文用 `#17212E`，位置和次级正文用 `#334358`，辅助文字与输入提示用 `#536275`。列表细线用 `#E3E8EF`，需要辨认的控件轮廓用 `#73829A`。浅底分类图标区分食品、衣物、设备、清洁和其他物品，名称与状态独立显示。颜色不能单独承担识别、提醒或授权。

## 字体与数字

界面使用设备自带的无衬线字体。中文优先采用系统字体，网页不请求远程字体。数量、日期和余量用等宽数字，短尾号用于区分同款实物。完整 ID 与版本信息可放在技术详情中。

| 文字角色 | Web 桌面 | 窄屏 |
| --- | --- | --- |
| 我的物品主标题 | 26px，700 | 内容宽至多 680px 时 23px，至多 355px 时 21px |
| 单件档案标题 | 26px，600 | 手机 24px |
| 分区标题 | 20px，600 | 20px，600 |
| 物品名称 | 16px，600 | 16px，600 |
| 位置、规格、尾号等说明 | 13–14px | 13–14px |
| 输入 | 通用控件 14px，物品搜索 15px | 手机 16px |
| 使用后剩余 | 消耗预览 20px | 消耗预览 20px |

## 布局与导航

[工作台](apps/web/src/next/NextShell.tsx) 在 1040px 以上使用 224px 侧栏，768–1040px 使用 184px 侧栏。顶部展示品牌和当前家庭，底部放设置。插件中显示当前家庭名称，切换账号或管理连接需回到相应应用。

视口小于 768px 时切换到底部图文导航。我的物品、商品目录、动态和设置各占一份宽度，每项至少 56 × 52px，配 21px 图标和 12px 文字。当前页使用亮蓝、加粗图标描边和 `aria-current`。添加物品放在内容区。底部导航、批量工具条和抽屉需避开宿主安全区。

[物品列表](apps/web/src/features/items/screens/ItemsScreen.module.css) 最大宽 1120px，单件档案最大宽 840px，设置最大宽 720px。列表按自身可用宽度重排。

- 超过 820px 时按物品、存放位置、数量与状态、提醒与日期分列显示。
- 至多 820px 时名称与数量同排，位置和提醒移到下方。保留独立的更多操作入口。
- 至多 680px 时搜索独占一行，需留意、位置和排序排在下一行。至多 355px 时进一步缩小装饰图标，保留筛选文字。

桌面窄抽屉宽 480px，写入抽屉宽 560px，手机使用全宽。改变宽度时保留当前输入。批量工具条置于底部导航上方，选择范围有变化时提供明细核对。

## 组件与交互

### 物品与单件档案

多件同款商品显示摘要，展开后逐件辨认。单件直接进入档案。列表行最小高度为 76px，名称和位置较长时按内容增高。选中行使用浅蓝底、左侧蓝线与勾选标记，展开组使用折叠箭头。进入批量模式后按实物选择，明确当前已加载的件数、已选件数及筛选外的选择。

[单件档案](apps/web/src/next/screens/ItemScreen.tsx) 把名称与短码放在一起，余量和开封状态共用一行。日期类型、日期和临期提示一起显示。位置指向实际存放路径。「全部位置」只用于筛选。库存为空时直接提供「添加第一件」和「设置位置」，过滤后无结果则保留搜索与筛选。

### 界面文字

- 同一信息在同一层级出现一次。标题说明对象，按钮说明结果，能从字段值看出的状态无需再加副标题。
- [实物短码](apps/web/src/ui/ItemCode.tsx) 使用 14px 等宽字和等宽数字，保留原始大小写与前导零。可见文字省去「尾号」，读屏保留。重号时按需加长，窄屏先让品名换行，短码和带单位的数量保持完整。
- 搜索、关闭、展开和已有上下文的新增操作可用图标。所有图标操作提供读屏名称。排序显示当前条件，消耗、补货和批准使用明确动词。
- 输入框有固定标签，单位随数值显示。只在输入越界时给出修正值，如「最多 500 mL」。空输入不显示预览。估算量保留「约」，未知状态不推断成已知值。
- 动态先显示物品和时间，再显示这笔操作。多件同次入库可以展开核对每件和补打标签。纸张、补打数与出纸结果有差异时要明确。

### 操作与输入

通用桌面按钮高 38px，小按钮高 32px，手机按钮至少 44px。物品页工具栏的搜索及筛选控件桌面最小高度为 42px，窄屏为 44px。主按钮使用亮蓝实底，普通按钮用白底与清晰描边。高风险操作先说明对象和后果，保留明确的取消路径。焦点轮廓和禁用原因需清楚可见。

[写入抽屉](apps/web/src/ui/forms.tsx) 对已选商品的普通补货直接提供「入库 N 件」。新增商品或补充日期、开封、余量时再核对。需要分类审批时明确区分「申请批准」「仅批准本次」和「批准并入库」。提交成功后显示[入库回执](apps/web/src/features/items/components/IntakeReceipt.tsx)。

消耗量恰好等于余量时显示「将移出在库清单」，主按钮改为「确认整件用完」。关闭时等待草稿保存，成功后可直接继续编辑。保存失败、请求结果待确认、已提交但尚未刷新各自提供对应操作。

### 层次与动效

通用控件圆角 8px，内容面 12px。列表以细线区分条目，轻阴影用于列表和悬浮工具条。常用间距为 4、8、12、16、24、32 和 48px。交互过渡使用 120ms 或 180ms，缓动为 `cubic-bezier(.2,.8,.2,1)`。Web 在减少动态效果模式下将过渡和动画缩短至 0.01ms，部分动画直接关闭。

## Android

Android 提供跟随系统、浅色和深色主题。浅色主操作、选中、待核对、危险与完成色沿用上表。深色背景为 `#10161F`，内容面为 `#171E29`，正文为 `#EDF2FA`，主要按钮使用 `#B4C6FF` 配 `#071B58`。完成标签保留青柠与深色字。标题使用 20sp、16sp 与 14sp，正文使用 14sp，辅助说明使用 12sp。Web 的像素尺寸不直接套用到 Android。

## 规范与验证范围

[静态组件示例](.impeccable/design.json) 供浏览配色、文字层级与状态使用。示例色阶由基础颜色推算，仅用于预览。实际交互以应用代码为准。历史方向记录和截图保留当时的版本，设备、真实宿主及打印验证需查对应测试记录。
