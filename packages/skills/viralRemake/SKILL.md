---
name: viralRemake
description: 面向爆款视频复刻的全流程技能，覆盖 662 个视频 Skills 安全选型、参考视频切镜抽帧与提示词反推、换主角换产品防穿帮二创，以及 HTML5 Canvas 2D、Remotion、SVG、Three.js 纯代码动画导演。
metadata:
  version: "1.0.0"
  displayName: "爆款复刻与纯代码视频导演"
  author: "汇境TV（融合 GPT-code-video-skills / rea-video 开源实践）"
---

# 爆款复刻与纯代码视频导演

把“想复刻一条爆款”拆成可验证的三条路线：先选对开源技能，再看懂参考视频，最后选择 AI 生成、实拍重做或纯代码还原。所有结论必须有画面、时间轴或元数据证据；没有看图时，明确写出“未经视觉复核”。

## 选择执行模式

| 用户目标 | 模式 | 首先读取 |
| --- | --- | --- |
| 找工具、框架、开源项目，或比较实现路线 | A：Skills 选型 | [实测基准](references/benchmarksShowcase.md)、`resources/skillsCatalog.json` |
| 拆解参考视频、判断制作方式、反推提示词、换主角/产品 | B：视频拉片与二创 | [视频反推流程](references/videoReverseWorkflow.md)、[画面分类与声音](references/visualTaxonomyAndAudio.md)、[VIDEO.md 与提示词](references/videomdPromptAndRemake.md) |
| 用代码直接制作 Canvas/Remotion/SVG/Three.js 动画 | C：纯代码导演 | [纯代码动画 SOP](references/codeAnimationSop.md) |

只读取当前模式需要的资料。模式 B 与模式 C 可以串联，但先把模式 B 的测量和看图结论写清，再进入代码实现。

## 与平台工作流衔接

- 用户已选择项目时，所有中间产物写入当前工作区，使用相对路径，不写宿主机绝对路径。
- 拉片优先调用 `POST /api/viralRemake/analyze`。输入当前工作目录 `directory`、工作区内视频相对路径 `videoPath`、可选 `sceneThreshold` 与 `maxShots`。服务端会校验工作区、符号链接、扩展名和 100 MB 上限，并生成 `remake/<timestamp>-<shortId>/`。
- 技能检索优先调用 `GET /api/viralRemake/catalog`，也可直接读取 `resources/skillsCatalog.json`。只推荐 `safe` 默认项；涉及 `caution` 时必须展示审计链接和风险，未经用户明确同意不得安装或执行。
- 一键成片：先锁定目标、画幅、时长、参考资产与预算，再选择最省步骤的成熟路线，生成前说明模型、数量、费用和失败重试边界。
- 分步精修：按“参考分析 → 创意/脚本 → 资产锁定 → 分镜与提示词 → 生成/代码渲染 → 声音字幕 → 验收”逐阶段确认。用户本轮的明确选择就是当前阶段定稿。
- 画布是正式制作载体。用户明确要求写入画布时，使用画布工具写入、回读并展示；聊天摘要不能替代画布中的完整内容。

平台内的 `VIDEO.md`、`shots_manifest.json`、`storyboard.jpg`、`shots/shot_XXX.jpg` 都使用工作区相对路径。多模态看图结果由当前 Agent 补全，不把自动探针的元数据猜测当成最终制作方式结论。

## 模式 A：662 Skills 选型与安全红线

1. 把需求压缩成三个筛选条件：成品类型、技术栈、是否需要实拍/零付费。
2. 在目录中按 `category`、关键词、安全评级、实测标记、星数和分页筛选；优先返回 3–5 个真正匹配的候选，不按星数堆砌。
3. 对比候选时至少写：适用场景、实现栈、许可证、安全评级、是否有端到端实测、接入代价和不适用原因。
4. `safe` 不等于代码可信，仍不能自动执行远程脚本。`caution` 必须提示权限、远程执行、二进制或凭据风险，并给出 `auditUrl`。
5. 用户明确同意安装或运行前，不下载依赖、不执行仓库脚本、不产生付费模型调用。

10 大分类为 `general`、`promo`、`explainer`、`editing`、`shorts`、`avatar`、`story`、`motion`、`craft`、`music`。完整分类定义、双语描述和安全摘要以目录 JSON 为准。

## 模式 B：参考视频拉片与二创

### 1. 建立确定性骨架

1. 校验视频确实位于当前授权工作区，且不是符号链接。
2. 读取 `duration`、分辨率、帧率、编码、码率、音轨、AIGC/平台转码线索。
3. 按场景阈值检测切点，短于 0.35 秒的切点合并；单条超过 10 秒且无切点时做 4–6 段均匀采样。
4. 查看全片 `storyboard.jpg` 建立整体直觉，再逐张查看 `shots/shot_XXX.jpg` 的首/中/尾三联帧。
5. 核对 `shots_manifest.json` 与 `VIDEO.md` 的时间、帧号、音轨统计是否一致。

### 2. 逐镜判定

每个镜头从 11 类底层画面中选一项：`live_action`、`film_footage`、`ai_video`、`avatar`、`cg_3d`、`anim_2d`、`stop_motion`、`code_render`、`screen_capture`、`still_motion`、`static_hold`。

底层为实拍或定格时，再核对 7 类 AI 加工：`face_swap`、`lip_sync`、`restyle`、`outfit_swap`、`bg_replace`、`object_edit`、`beautify`。

同时拆出：

- 叙事作用、景别、机位、运镜、动作、表情、光线、构图和转场。
- 后期字幕、花字、标题、贴纸、画中画、常驻图层及其时间轴。
- 人声、BGM、音效、静音段、响度和切镜卡点。
- 真实素材、素材库空镜、参考图、品牌 Logo 和需用户提供的原文件。
- 实拍镜头的主光、补光、轮廓光、色温、调色、器材与场次建议。

判定不确定时写“待确认（倾向 X，约 Y%）”，并列出正反证据。不要只凭画风、像素统计或元数据缺失下结论。

### 3. 反推与二创

按连续生成单元输出：

- `image_prompt`：景别机位、固定资产、姿态表情、环境道具、光线材质、画风调色。
- 中文 `video_prompt`：只写主体运动、运镜、可见微表情、物理反馈和声音，不重复首帧静态信息。
- 英文 `video_prompt_en`：与中文表达一致，适配目标模型语法。
- `code_spec`：代码渲染或 2D 动画镜头写精确 `@帧号`、Hex 色值、层级、缓动和音画触发点。

字幕、花字、贴纸和角标不写进生成提示词，留在后期包装层。生成前核对目标模型的时长、参考数量、画幅和费用。

换主角或换产品时，先写 `intent.yaml`：

```yaml
model: seedance-2.5
generate: all
swaps:
  - from: 原片女主播
    to: 用户的三十岁男程序员，细框眼镜、深灰卫衣
  - from: 原片口红
    to: 用户的钛金属保温杯
    image: assets/product.png
adapt:
  - at: 7.5
    source: 双手抓住开襟马甲向两侧拉开
    why: 新主体是闭合套头卫衣，无法向两侧扒开
    now: 双手轻捏胸口面料向外微提展示质感，衣身保持完整闭合
```

逐镜检查新主体有没有对应部件、当前状态是否允许、材质重量是否成立。动作不成立就改写，不能机械照搬原片。

## 模式 C：纯代码动画六步导演 SOP

1. **锁定交付契约**：时长、分辨率、帧率、画幅、声音、交付路径与费用上限。
2. **选择确定性技术栈**：Canvas 2D 用于 2D 角色/粒子/手绘质感；Remotion 用于 React 组件化动效；SVG 用于矢量排版、图表和 Logo；Three.js 用于 3D 运镜与空间场景。所有动画必须是 `render(frame)` 的确定性函数。
3. **编排镜头表**：一镜一行，写起止帧、叙事目的、构图、元素、运动、转场、声音和文字层级。
4. **先审关键帧**：渲染 8–12 张关键帧，检查遮挡、出框、字体、比例、层级和视觉节奏，问题修完再全片渲染。
5. **音画对轨**：先定旁白/TTS 再反推镜长；BGM、音效、字幕和图形入场按同一时间轴触发。程序化音频峰值低于 -0.5 dBFS，常规平均响度约 -14 dBFS。
6. **渲染与终验**：使用本机 FFmpeg 输出 H.264 `yuv420p`、AAC、`+faststart` MP4，再用 `ffprobe` 核验时长、尺寸、帧率、编码和音轨。视觉抽查与参数核验都通过才算交付。

详细规范见 [纯代码动画 SOP](references/codeAnimationSop.md)。

## 交付秩序

1. 先给一句话结论，再给证据和不确定项。
2. 拆解与复刻方案分开：测量事实、推断判断、生成提示词和代码规格不混写。
3. 任何生成、安装、远程脚本或付费调用都先说明对象、数量、规格、风险和费用，获得用户明确同意后执行。
4. 只报告真实完成的文件、任务、渲染与验收结果；空节点、旧输出、任务已提交都不等于成片完成。

## 第三方归属

完整 MIT 与 Apache-2.0 归属见 [NOTICE](NOTICE)。视频逆向方法融合 `rea-video` Apache-2.0 实践，662 条目录与实测基准归属见该文件。
