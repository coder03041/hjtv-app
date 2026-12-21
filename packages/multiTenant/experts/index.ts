import { z } from "zod";
import { openDatabase } from "@toonflow/multi-tenant-db";
import type { AdminDatabase } from "@toonflow/multi-tenant-db";
import { getDefaultSkillExperts, normalizeSkillExperts, skillExpertsListSchema, skillExpertsRevisionSchema } from "./config";
import type { SkillExpert, SkillExpertsSnapshot } from "./config";
export * from "./config";
const storedSchema = z.strictObject({ experts: skillExpertsListSchema, revision: skillExpertsRevisionSchema });
export function createSkillExperts(dataDirectory: string) {
  let database: Promise<AdminDatabase | undefined> | undefined;
  async function getDatabase() {
    if (database) return database;
    const opening = openDatabase(dataDirectory, false);
    database = opening;
    try {
      const current = await opening;
      if (!current && database === opening) database = undefined;
      return current;
    } catch (error) {
      if (database === opening) database = undefined;
      throw error;
    }
  }
  return {
    async read(): Promise<SkillExpertsSnapshot> {
      const record = await (await getDatabase())?.getSkillExperts();
      if (!record) return { items: getDefaultSkillExperts(), revision: 0 };
      const parsed = storedSchema.safeParse(record);
      if (!parsed.success) throw Object.assign(new Error("技能专家配置无效，请检查数据库记录"), { status: 503 });
      return { items: normalizeSkillExperts(parsed.data.experts), revision: parsed.data.revision };
    },
    async save(items: SkillExpert[], expectedRevision: number, options?: { requireAdmin?: boolean }): Promise<SkillExpertsSnapshot> {
      const values = skillExpertsListSchema.parse(items);
      const revision = skillExpertsRevisionSchema.parse(expectedRevision);
      const db = await getDatabase();
      if (!db) throw Object.assign(new Error("多租户数据源尚未初始化"), { status: 503 });
      if ((options?.requireAdmin ?? true) && !await db.getAdmin()) throw Object.assign(new Error("请先设置超级管理员账号"), { status: 409 });
      const normalized = normalizeSkillExperts(values);
      await db.initializeSkillExperts();
      if (!await db.writeSkillExperts(normalized, revision)) throw Object.assign(new Error("技能专家配置已被更新，请重新加载后再保存"), { status: 409 });
      return { items: normalized, revision: revision + 1 };
    },
  };
}
