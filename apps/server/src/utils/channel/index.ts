import { Hjtv } from "./hjtv";
import type { Channel } from "./types";

const defaultChannel = new Hjtv();
const channels = new Map<string, Channel>([
  ["hjtv", defaultChannel],
  ["toonflow", defaultChannel],
]);

export function getChannel(): Channel {
  const source = channels.get(process.env.TOONFLOW_CHANNEL?.trim() || "hjtv");
  if (!source) throw Object.assign(new Error("渠道未配置，请检查 TOONFLOW_CHANNEL"), { status: 503 });
  return source;
}
