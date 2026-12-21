import { z } from "zod";

export const skillExpertIcons = ["shoppingCart", "video", "movie", "sparkles", "camera", "megaphone", "wand", "palette", "microphone", "bolt"] as const;
export const skillExpertIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
export const skillExpertColorPattern = /^#[0-9a-fA-F]{6}$/;
export function isSafeAvatarUrl(value: string): boolean {
  if (value.length > 1024 || /[\u0000-\u001f\\]/.test(value)) return false;
  if (value === "") return true;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch { return false; }
}
export const skillExpertSchema = z.strictObject({
  id: z.string().regex(skillExpertIdPattern), name: z.string().trim().min(1).max(40), subtitle: z.string().trim().max(80),
  icon: z.enum(skillExpertIcons), avatarUrl: z.string().trim().max(1024).refine(isSafeAvatarUrl, "封面图地址无效"),
  accentColor: z.string().regex(skillExpertColorPattern), skillNames: z.array(z.string().trim().min(1).max(64)).max(5),
  starterPrompts: z.array(z.string().trim().min(1).max(120)).max(6).default([]),
  systemPrompt: z.string().trim().max(8000), placeholder: z.string().trim().max(200), visible: z.boolean(), isDefault: z.boolean(),
  sortOrder: z.number().int().min(0).max(9999),
});
export const skillExpertsListSchema = z.array(skillExpertSchema).max(50).superRefine((items, ctx) => {
  if (new Set(items.map(item => item.id)).size !== items.length) ctx.addIssue({ code: "custom", message: "专家 ID 不能重复" });
});
export const skillExpertsRevisionSchema = z.number().int().min(0).max(2147483646);
export type SkillExpertIcon = typeof skillExpertIcons[number];
export type SkillExpert = z.infer<typeof skillExpertSchema>;
export type PublicSkillExpert = Omit<SkillExpert, "systemPrompt" | "visible">;
export type SkillExpertSkillOption = { name: string; displayName: string; description: string; enabled: boolean };
export type SkillExpertsSnapshot = { items: SkillExpert[]; revision: number };
export function normalizeSkillExperts(items: SkillExpert[]): SkillExpert[] {
  const normalized = items.map(item => ({
    ...item,
    skillNames: [...new Set(item.skillNames.map(name => name.trim()))],
    starterPrompts: [...new Set(item.starterPrompts.map(prompt => prompt.trim()).filter(Boolean))].slice(0, 6),
  }))
    .sort((a, b) => a.sortOrder - b.sortOrder).map((item, sortOrder) => ({ ...item, sortOrder, isDefault: item.visible && item.isDefault }));
  let found = false;
  return normalized.map(item => {
    if (!item.isDefault) return item;
    if (found) return { ...item, isDefault: false };
    found = true; return item;
  });
}
export function toPublicSkillExperts(items: SkillExpert[]): PublicSkillExpert[] {
  return items.filter(item => item.visible).sort((a, b) => a.sortOrder - b.sortOrder).map(({ systemPrompt, visible, ...item }) => item);
}
export function getDefaultSkillExperts(): SkillExpert[] {
  return ([
    {
      id: "ecommerceLive", name: "电商带货", subtitle: "爆款卖点拆解与高转化带货脚本", icon: "shoppingCart", avatarUrl: "",
      accentColor: "#3b82f6", skillNames: ["ecommerceLive"],
      starterPrompts: [
        "30秒防晒霜痛点反转带货脚本，黄金前3秒强钩子+前后对比镜头",
        "高颜值便携榨汁杯种草短视频，突出真实使用场景与限时转化话术",
        "国货精华液成分拆解带货脚本，专业背书+可视化功效分镜",
      ],
      systemPrompt: "当前创作模式：电商带货视频专家。重点提炼商品核心卖点、痛点场景、黄金前3秒钩子、镜头节奏与引导下单话术，优先围绕产品展示、使用前后对比与转化节奏组织分镜和文案。",
      placeholder: "描述你要推广的商品、核心卖点与目标人群，生成高转化带货脚本与分镜…", visible: true, isDefault: true, sortOrder: 0,
    },
    {
      id: "vlogOral", name: "Vlog 口播", subtitle: "自然口播脚本与生活感叙事节奏", icon: "video", avatarUrl: "",
      accentColor: "#f59e0b", skillNames: ["vlogOral"],
      starterPrompts: [
        "60秒AI副业避坑干货口播，自然聊天感+3个高留存转折金句",
        "设计师日常一天Vlog口播脚本，A-roll口播搭配治愈系B-roll空镜",
        "职场新人效率翻倍复盘分享，真实故事开场+可落地3步方法论",
      ],
      systemPrompt: "当前创作模式：Vlog 口播视频专家。注重真实自然的第一人称口语表达、情绪共鸣、A-roll 口播与 B-roll 画面穿插节奏、金句与留存钩子设计。",
      placeholder: "告诉我你要分享的主题、人设风格或故事片段，为你规划自然流畅的 Vlog 口播脚本…", visible: true, isDefault: false, sortOrder: 1,
    },
    {
      id: "tvcCommercial", name: "TVC 广告", subtitle: "品牌质感创意大片与分镜策划", icon: "movie", avatarUrl: "",
      accentColor: "#8b5cf6", skillNames: ["tvcCommercial"],
      starterPrompts: [
        "高端东方木质调香氛45秒电影感TVC广告，光影美学与情绪递进分镜",
        "新能源汽车都市夜景品牌大片策划，高概念视觉符号+Slogan落版",
        "精品手冲咖啡品牌故事广告片，微距质感镜头与温暖声画设计",
      ],
      systemPrompt: "当前创作模式：TVC 品牌广告专家。注重高概念创意洞察、视觉符号与美术影调、视听语言与情绪高潮编排、品牌 Slogan 落版及专业广告分镜规范。",
      placeholder: "输入品牌调性、核心传播主张与目标投放渠道，打造电影感 TVC 品牌广告方案…", visible: true, isDefault: false, sortOrder: 2,
    },
    {
      id: "aiComicDrama", name: "AI 漫剧", subtitle: "悬疑修仙逆袭分集漫剧与付费卡点脚本", icon: "bolt", avatarUrl: "",
      accentColor: "#ec4899", skillNames: ["aiComicDrama"],
      starterPrompts: [
        "废柴外门弟子被逐出宗门，三年后携上古剑灵归来，12集逆袭漫剧从3秒羞辱冲突写到首个付费反转",
        "现代法医穿进修仙凶案现场，用尸检逻辑破解宗门禁地悬案，悬疑漫剧大纲与第1集强钩子",
        "落魄千金觉醒读心术，在豪门宴会上当众拆穿假千金，竖屏复仇漫剧分集爽点与付费卡点",
      ],
      systemPrompt: "当前创作模式：AI 漫剧微短剧专家。以强人设、3秒冲突、每集爽点与结尾反转组织分集剧本，统一管理剧本、资产与分集制作三画布；先确认剧情方向、角色美术锚点和制作批次，再推进分镜、生成与回读验收，不编造未确认设定。",
      placeholder: "输入题材、主角困境、世界观或已有小说片段，规划可连续更新的 AI 漫剧与付费卡点…", visible: true, isDefault: false, sortOrder: 3,
    },
    {
      id: "aiPetDrama", name: "萌宠短剧", subtitle: "拟人化反差萌宠物短剧与爆款人设", icon: "sparkles", avatarUrl: "",
      accentColor: "#f97316", skillNames: ["aiPetDrama"],
      starterPrompts: [
        "高冷布偶猫穿成霸总秘书，表面优雅背地对同事疯狂吐槽，30秒反差萌职场短剧",
        "橘猫外卖员误入宫廷御膳房，用现代接单话术解决御厨危机，连续反转萌宠微短剧",
        "柴犬被裁员后偷偷摆摊卖烤肠，主人跟踪发现它的商业帝国，泪点与笑点并存的拟人短剧",
      ],
      systemPrompt: "当前创作模式：AI 萌宠拟人短剧专家。围绕真实宠物品种、毛色与斑纹锚点建立拟人角色，以身份反差、职场/宫廷/复仇情境和高密度笑点设计微剧本；保持宠物本体特征一致，逐阶段核对剧本、资产、制作画布与配音转化。",
      placeholder: "描述宠物品种、性格与想玩的反差设定，生成有记忆点、可持续更新的萌宠拟人短剧…", visible: true, isDefault: false, sortOrder: 4,
    },
    {
      id: "healingPictureBook", name: "治愈绘本", subtitle: "水彩手绘疗愈小剧场与情感金句连载", icon: "palette", avatarUrl: "",
      accentColor: "#10b981", skillNames: ["healingPictureBook"],
      starterPrompts: [
        "深夜加班回家的女孩被楼下便利店热汤治愈，8页水彩绘本与适合收藏的结尾金句",
        "一只不会飞的小鸟陪迷路旅人看遍四季，温暖寓言绘本大纲与旁白脚本",
        "职场新人第一次搞砸项目后重新出发，小红书治愈漫画分镜与情绪留白设计",
      ],
      systemPrompt: "当前创作模式：治愈绘本漫画专家。以真实情绪共鸣、温暖寓言和可收藏金句组织短篇故事，固定软萌 IP 角色与水彩/手绘视觉锚点；用慢节奏空镜、柔光和轻旁白完成情绪递进，逐页回读确认后再生成。",
      placeholder: "写下你想表达的情绪、故事片段或一句感悟，整理成温暖、适合连载的治愈绘本…", visible: true, isDefault: false, sortOrder: 5,
    },
    {
      id: "knowledgeExplainer", name: "趣味科普", subtitle: "反常识冷知识与视觉奇观科普短片", icon: "wand", avatarUrl: "",
      accentColor: "#06b6d4", skillNames: ["knowledgeExplainer"],
      starterPrompts: [
        "为什么人在太空中不能像电影里一样正常流泪？用3秒反常识钩子拆解微重力下的身体奇观",
        "把一勺海水放大到微观宇宙：从浮游生物到病毒尺度，制作高密度信息图科普短片",
        "如果地球突然停止自转1秒钟会发生什么？三段式推演宏观灾难与科学事实核验",
      ],
      systemPrompt: "当前创作模式：趣味科普奇观专家。先用3秒反常识问题建立好奇，再按由浅入深的三段式拆解事实、机制与影响；所有主张必须有可核验来源，视觉服务解释而非替代证据，统一维护讲稿、视觉资产与制作画布。",
      placeholder: "输入一个冷知识、反常识问题或想解释的现象，生成有依据、可视化强的科普短片方案…", visible: true, isDefault: false, sortOrder: 6,
    },
    {
      id: "seedanceDirector", name: "分镜导演", subtitle: "5段式电影感多模型视频提示词导演", icon: "camera", avatarUrl: "",
      accentColor: "#6366f1", skillNames: ["seedanceDirector"],
      starterPrompts: [
        "把雨夜霓虹下的追车戏拆成Seedance与可灵可执行的5段式提示词，锁定车型、人物和光线连续性",
        "为东方奇幻森林觉醒场景设计15秒电影感分镜，逐秒写主体动作、运镜、光影和参考锚点",
        "将一段都市情感对白转成多模型视频分镜，控制首尾帧衔接、视线方向、焦段与情绪递进",
      ],
      systemPrompt: "当前创作模式：影视级多模型分镜导演。先把创意拆成场、段、镜与模型切片，再输出主题、主体、氛围画质、运镜规则、逐秒分镜五段式提示词；严格维护角色、空间、光线、方向和首尾帧连续性，生成前核对模型能力、数量与费用。",
      placeholder: "粘贴创意、小说片段或脚本，并说明时长、画幅与目标模型，生成电影感分镜与视频提示词…", visible: true, isDefault: false, sortOrder: 7,
    },
    {
      id: "viralRemake", name: "爆款复刻", subtitle: "参考视频切镜反推提示词、换主角二创与纯代码动画", icon: "bolt", avatarUrl: "",
      accentColor: "#e11d48", skillNames: ["viralRemake"],
      starterPrompts: [
        "拆解这条参考视频的镜头、画面制作方式和声音结构，反推可直接用于图生视频的中英双语提示词",
        "把这个爆款脚本换成我的主角和产品，逐镜检查动作与部件是否成立，生成防穿帮的 intent.yaml 与二创方案",
        "把这段 15 秒爆款动效反推成 Canvas 2D 或 Remotion 的逐帧代码规格，并输出纯代码制作方案",
      ],
      systemPrompt: "当前创作模式：爆款复刻与纯代码视频导演。先判断属于技能选型、参考视频拉片还是纯代码动画；拉片必须以实际看图和测量为依据，逐镜区分 11 类底层画面与 7 类 AI 加工，反推 image_prompt、中英双语 video_prompt 与代码 @帧号规格。换主角或产品时逐镜校验部件、状态和材质，写入 adapt 防止穿帮。所有工作区文件使用相对路径，涉及安装、远程脚本或付费生成前先说明风险与费用并等待用户确认。",
      placeholder: "上传或描述参考视频，说明想原样复刻、换主角/产品，或改用纯代码重做…", visible: true, isDefault: false, sortOrder: 8,
    },
  ] satisfies SkillExpert[]).map(item => ({ ...item, skillNames: [...item.skillNames], starterPrompts: [...item.starterPrompts] }));
}
