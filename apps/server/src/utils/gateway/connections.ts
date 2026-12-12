import { dirname, join } from "node:path";
import { mkdir, readFile, writeAtomic } from "@toonflow/file";
import { z } from "zod";
import conf from "@/utils/conf";
import { providerHeadersSchema } from "@/utils/ai/provider";
import { lockWorkspaceFiles } from "@/utils/workspace/files";

const connectionUrlSchema = z.url({ protocol: /^https?$/ }).refine(value => {
  const parsed = new URL(value);
  return !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
}, "请填写不含查询参数或凭据的 HTTP/HTTPS 地址");

export const connectionIdSchema = z.string().trim().min(1).max(64).regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/, "渠道 ID 仅支持字母、数字、下划线和连字符");

export const gatewayConnectionSchema = z.strictObject({
  id: connectionIdSchema,
  label: z.string().trim().min(1).max(120),
  apiUrl: connectionUrlSchema,
  fallbackUrls: z.array(connectionUrlSchema).max(5).optional(),
  apiKey: z.string().max(8192).default(""),
  headers: providerHeadersSchema.optional(),
  timeoutMs: z.number().int().min(2000).max(180_000).optional(),
  maxRetries: z.number().int().min(0).max(5).optional(),
  updatedAt: z.number().int().nonnegative().optional(),
});

export type GatewayConnection = z.infer<typeof gatewayConnectionSchema>;

const storeSchema = z.strictObject({
  version: z.literal(1),
  connections: z.array(gatewayConnectionSchema).max(200),
});

function connectionsFilePath() {
  return join(dirname(conf.path), "connections.json");
}

async function readStore(): Promise<GatewayConnection[]> {
  const filePath = connectionsFilePath();
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = storeSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data.connections;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.warn("读取统一渠道配置失败:", error);
    }
  }
  return [];
}

async function writeStore(connections: GatewayConnection[]) {
  const filePath = connectionsFilePath();
  await mkdir(dirname(filePath), { recursive: true });
  await writeAtomic(filePath, JSON.stringify({ version: 1, connections }, null, 2), { mode: 0o600 });
}

export async function listConnections(): Promise<GatewayConnection[]> {
  return readStore();
}

export async function getConnection(id: string): Promise<GatewayConnection | undefined> {
  if (!connectionIdSchema.safeParse(id).success) return undefined;
  const list = await readStore();
  return list.find(item => item.id === id);
}

export async function saveConnection(input: unknown): Promise<GatewayConnection> {
  const parsed = gatewayConnectionSchema.parse(input);
  const next: GatewayConnection = {
    ...parsed,
    apiUrl: parsed.apiUrl.trim().replace(/\/+$/, ""),
    fallbackUrls: parsed.fallbackUrls?.map(u => u.trim().replace(/\/+$/, "")).filter(Boolean),
    apiKey: parsed.apiKey.trim(),
    updatedAt: Date.now(),
  };
  const filePath = connectionsFilePath();
  const release = lockWorkspaceFiles([filePath]);
  try {
    const current = await readStore();
    const index = current.findIndex(item => item.id === next.id);
    if (index >= 0) current[index] = next;
    else current.push(next);
    await writeStore(current);
    return next;
  } finally {
    release();
  }
}

export async function deleteConnection(id: string): Promise<void> {
  const checked = connectionIdSchema.parse(id);
  const filePath = connectionsFilePath();
  const release = lockWorkspaceFiles([filePath]);
  try {
    const current = await readStore();
    const filtered = current.filter(item => item.id !== checked);
    if (filtered.length === current.length) {
      throw Object.assign(new Error("渠道连接不存在"), { status: 404 });
    }
    await writeStore(filtered);
  } finally {
    release();
  }
}
