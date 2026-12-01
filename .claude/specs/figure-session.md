# MolPlot 科研图表查看与编辑重构纲要

三个阶段已通过仓库回归和浏览器端到端验收。用户可以在同一个工作台打开 Vega-Lite 图或 Matplotlib Figure，选中实验曲线、改色，并导出当前版本。报告默认提供只读预览，作者可以启用编辑入口。Agent 可以引用用户的选择，作者可以保存并重新打开可编辑的图。

## 1. 架构决策

每张打开的图由一个会话负责写入和发布版本。输入决定会话运行在哪里。Python 生成 spec 交给网页时，浏览器持有该图；通过 `molplot serve` 打开脚本时，Python 持有 Figure。两个引擎之间转换图表属于显式的构图操作，日常编辑始终回到创建会话的引擎。

```mermaid
flowchart TD
    P["报告 / Notebook · Web Component"] --> S
    W["独立工作台 · React + TypeScript"] --> S
    A["宿主 / Agent · 引用当前图和选择"] --> S
    S["同一份会话契约 · 每张图选择一个所有者"]
    S -->|"本地调用"| V["浏览器 · TypeScript / VegaEngine"]
    S -->|"现有 HTTP host"| M["Python · Session / MatplotlibEngine"]
    V --> VS["Vega-Lite spec + 当前数据"]
    VS --> VV["Vega View · 页面交互与图像导出"]
    M --> MF["Matplotlib Figure / Artists"]
    MF --> MV["SVG 预览 · 原生 PDF / SVG / PNG"]
```

会话契约是两种接入方式共同遵守的行为约定。纯网页绘图可离线使用，Python 工作台由现有 host 提供页面与 API。宿主管理图目录、窗口和访问模式；每张图单独管理数据、编辑版本和保存结果。

## 2. 会话的最小契约

| 操作 | 输入与输出 | 约束 |
|---|---|---|
| 读取、跟随图 | 图的身份 → 当前已提交版本、Scene、视图和诊断 | 沿用 `RenderResult`。本地提交通知和 host 版本检查都触发读取；切图或重连时丢弃旧实例、旧图和旧版本的迟到响应。 |
| 选择对象 | 画布命中或对象树选择 → 图身份、版本、节点、作用范围 | 选择属于当前观察者。宿主可把其选择交给 Agent。图更新后重新验证目标；只读预览也能检查对象。 |
| 修改属性 | 图身份、请求 ID、带 `baseRevision` 的 `Command` → `ApplyResult` | UI 与 Agent 使用相同入口。会话检查写权限，引擎检查属性可编辑性和值。同一请求重试最多提交一次。 |
| 导出 | 图身份、预期版本、引擎支持的格式 → 文件 | 引擎对指定版本生成文件。版本已变化且该版本不可取时返回冲突，调用方可重新选择。格式列表取自当前引擎能力。 |
| 保存、重开 | 已提交版本 → 可重开的来源；打开来源 → 新会话 | 宿主决定存放位置。报告默认引用已保存版本；明确指定实时预览时跟随一个活会话。 |

在当前 host 中可用 `instanceId + figureId` 标识活图；单图版本使用引擎的 `revision`。图目录有独立版本。工作区选择、悬停、放大、适应窗口是观察者状态。用户显式设置轴范围、应用样式或追加数据会改变图内容，应归入版本管理；流式数据可按批次提交。

## 3. 信源与提交规则

- **Vega。** 会话持有可保存的源 spec 和当前数据，包括通过图表 API 追加的行。Vega View 负责已挂载画布的交互和导出。重绘、切换为编辑模式或调整容器尺寸时，都从同一会话恢复数据和已提交的编辑。只读元素按需加载，进入编辑器才加载工作台。
- **Matplotlib。** Python 会话持有活 Figure，浏览器读取该 Figure 反射出的节点及渲染结果。画布的命中信息、数据表和属性面板应对应同一版本；重跑脚本应用样式也走同一提交流程。
- **一次提交。** 在单图范围内串行检查版本与能力，应用修改，生成一致的 Scene 和渲染结果，再发布新版本。渲染失败时丢弃候选状态或恢复修改前的对象；后续读取和导出仍得到上次成功的版本。过期写入返回 `stale_revision`，重新读取后由发起者确认目标。导出在检查版本与读取图之间必须持有同一快照或锁。
- **对象粒度。** 若实验组与对照组是两个独立图层或 Artist，改色只作用于选中组。若颜色来自同一字段映射，引擎只声明实际可写的范围；第一阶段允许将单组颜色标为只读，并解释原因。画布、属性面板、Agent 使用相同的节点与范围。

## 4. 实现归属与复用

| 责任 | 改造位置与边界 |
|---|---|
| 编辑词汇与类型 | 扩展 `schema/editor/model.json` 和 `scripts/build-schema.mjs`，生成 TS、Python 类型。属性含义、单位与范围在契约中维护，特别是尺寸和坐标系。运行时可编辑性由引擎报告。 |
| 交互与面板 | 复用 `page/src/components/workbench/` 的对象树、检查器和工具栏。将 `page/src/hooks/useHostSession.ts` 中的会话行为与 HTTP、目录轮询分开。Matplotlib 样式源和 rc 参数按引擎能力呈现。 |
| 浏览器绘图与编辑 | 接通 `core/src/element.ts`、`core/src/chart_base.ts` 和 `core/src/engines/vega/vega_engine.ts`。编辑引擎复用当前图的嵌入、命中、增量数据更新和销毁流程。预览进入编辑时传递原会话；避免 RawChart 和 VegaEngine 各自维护一份可写 spec 或给同一画布挂两个 View。 |
| Python 绘图与编辑 | 复用 `python/src/molplot/host/session.py`、`engines/matplotlib/` 及 `page/src/lib/host.ts` 的现有 HTTP 接口。引擎各自实现原生对象定位、写入与导出。 |
| 主题与跨端验证 | 视觉默认值沿用 `presets/*.json` 和现有生成器。公共行为用 `tests/fixtures/editor/` 中的同一份输入、指令与预期结果驱动两端测试。原生渲染与命中各自验证。 |

兼容范围包括已发布的 TS 图表类、点击回调、LineChart 增量更新、Markdown 和 Web Component、Python 构图与渲染 API，以及多图 `molplot serve`。Vega 运行时保持惰性加载。引擎继续作为内部实现。现有 Vega-Lite → Matplotlib 构图路径独立于会话协议。

## 5. 分阶段迁移与验收

| 阶段 | 交付 | 通过条件 |
|---|---|---|
| 1 · 贯通两个入口 | 把工作台接到会话契约。先接回 Python，再接浏览器本地 Vega。复用现有 `set` 命令。 | 在同一工作台分别打开双图层 Vega 图和双曲线 Figure，选中实验组改红，检查对照组维持原色，导出 SVG 验证实际笔画。字段映射样例拒绝越界编辑。纯浏览器用例无 Python 依赖。 |
| 2 · 版本与宿主 | 统一只读和编辑模式、选择反馈、版本检查与提交结果广播。Agent 使用宿主提供的图及选择上下文。 | 只读入口拒绝写命令；两方基于同版修改时仅一次成功；重试、渲染失败、切图时收到旧响应、请求旧版导出均有测试。预览进入编辑后已有数据和编辑可见。 |
| 3 · 保存与撤销 | Vega 保存源 spec 与数据快照。脚本 Figure 保存源脚本引用、内容指纹、图标识和带稳定目标的编辑记录。撤销与重做通过同一会话提交新版本。 | 关闭并重开后可继续改同一条曲线。源脚本变化或目标有歧义时报告具体冲突；回放按整次恢复处理。撤销后导出与撤销后的画面一致。 |

每一阶段均从正常入口验收。重点回归已有网页的缩放、流式追加后再编辑或 resize、Python 工作台多图切换及独立导出。沿用仓库检查 `npm run check:schema`、`npm run check:presets`、`npm run typecheck`、`npm test` 和 `npm run test:e2e`。

## 6. 已验收的入口与边界

| 入口 | 已验证的行为 |
|---|---|
| 浏览器工作台 `?local` | 打开双层 Vega-Lite 图，改单层颜色，检查 SVG 笔画和对照组。URL 数据只读一次，保存后的 JSON 能独立重开。 |
| 报告中的 `<molplot-chart mode="edit">` | 从预览打开同一工作台，关闭编辑器后改动仍在。切换只读模式保留图的身份并撤回原句柄写权限，恢复编辑后可撤销并导出原色 SVG。 |
| TypeScript 图表类 | 通过 `figureSession()` 观察或编辑已挂载图。LineChart 追加数据、编辑、resize、撤销后保留已追加的行。 |
| Python 的 `molplot serve` | 多图切换、跨窗口跟随、过期写入与导出、撤销后的 SVG、保存再打开并继续改色。脚本内容变化或对象定位不唯一时拒绝整次恢复。 |
| Agent 与只读宿主 | `window.molplot.getSelection()` 返回当前对象和版本。UI 和 Agent 共用命令通道；`molplot serve --readonly` 在服务端检查权限。 |

Vega-Lite 保存文件包含已提交的 spec 和静态数据快照。Matplotlib 保存文件使用 `molplot.matplotlib/1`，恢复时需要原脚本和输入文件。依赖不可复制原生资源的自定义 Figure 可能无法建立撤销检查点；工作台按已有检查点显示撤销能力。日常操作见[工作台文档](../../docs/getting-started/workbench.md)。
