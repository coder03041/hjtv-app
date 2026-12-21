import { Router } from "express";
import { z } from "zod";
import { success } from "@/lib/responseFormat";
import { queryVideoSkillsCatalog } from "@/utils/viralRemake";

const querySchema = z.object({
  category: z.enum(["all", "general", "promo", "explainer", "editing", "shorts", "avatar", "story", "motion", "craft", "music"]).optional(),
  q: z.string().trim().max(100).optional(),
  securityGrade: z.enum(["all", "safe", "caution"]).optional(),
  testedOnly: z.enum(["true", "false"]).optional(),
  sort: z.enum(["stars", "tested"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(48).optional(),
});

export default Router().get("/", async (req, res) => {
  const query = querySchema.parse(req.query);
  const result = await queryVideoSkillsCatalog({
    category: query.category,
    q: query.q,
    securityGrade: query.securityGrade,
    testedOnly: query.testedOnly === "true",
    sort: query.sort,
    page: query.page,
    limit: query.limit,
  });
  res.json(success(result));
});
