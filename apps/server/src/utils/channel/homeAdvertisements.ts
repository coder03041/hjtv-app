import type { HomeAdvertisement, HomeAdvertisements } from "./types";

/**
 * 首页自定义广告配置（顶部横幅与左下角侧边栏）。
 * - 若需暂时关闭全部广告，将 banners 和 sidebar 设为空数组 [] 即可。
 * - actionType 支持：
 *   - "web"：跳转到外部网页（actionTarget 填完整 http/https 链接）
 *   - "path"：跳转到站内路由（如 "/home?section=explore"）
 *   - "settings"：打开设置弹窗对应面板（如 "account"、"pluginMarket"）
 * - endsAt：活动结束时间戳（毫秒）；设为 null 则不显示倒计时且永不过期。
 */
const banners: HomeAdvertisement[] = [
  // TODO(ad-restore): 暂时关闭「双十二充值狂欢」顶部横幅广告，需要时取消下方注释恢复。
  // {
  //   title: "🔥双十二充值狂欢🔥",
  //   content: "汇境文化 充值加赠！单笔阶梯送：充100得120，充1000得1250，冲3000得3900！充得越多，送得越狠，最高加赠30%！",
  //   imageUrl: "",
  //   buttonText: "限时参与",
  //   actionType: "web",
  //   actionTarget: "https://huiyun-ai.cn",
  //   endsAt: 1798646400000,
  //   updatedAt: 1796024111713,
  //   appearance: {
  //     mode: "text",
  //     backgroundColor: "#409effff",
  //     backgroundEndColor: "#f36d78ff",
  //     textColor: "#ffffffff",
  //     buttonColor: "",
  //     buttonTextColor: "",
  //   },
  // },
];

const sidebar: HomeAdvertisement[] = [
  // TODO(ad-restore): 暂时关闭「汇境文化 · 双十二充值狂欢」侧栏广告，需要时取消下方注释恢复。
  // {
  //   title: "汇境文化 · 双十二充值狂欢",
  //   content: "",
  //   imageUrl: "/promotions/sidebar-recharge.svg",
  //   buttonText: "",
  //   actionType: "web",
  //   actionTarget: "https://huiyun-ai.cn",
  //   endsAt: 1798646400000,
  //   updatedAt: 1796024111713,
  // },
];

export const homeAdvertisementsConfig: HomeAdvertisements = {
  banner: banners[0] ?? null,
  banners,
  bannerMode: "carousel",
  bannerInterval: 5,
  sidebar,
};
