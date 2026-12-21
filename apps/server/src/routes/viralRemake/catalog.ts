import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";

const fields = {
  category: z.enum(["all", "general", "promo", "explainer", "editing", "shorts", "avatar", "story", "motion", "craft", "music"]).optional(),
  q: z.string().trim().max(100).optional(),
  securityGrade: z.enum(["all", "safe", "caution"]).optional(),
  testedOnly: z.enum(["true", "false"]).optional(),
  sort: z.enum(["stars", "tested"]).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(48).optional(),
};

export default Router().get("/", validateFields(fields, "query"), async (req, res) => {
  const query = req.query as {
    category?: "all" | "general" | "promo" | "explainer" | "editing" | "shorts" | "avatar" | "story" | "motion" | "craft" | "music";
    q?: string;
    securityGrade?: "all" | "safe" | "caution";
    testedOnly?: "true" | "false";
    sort?: "stars" | "tested";
    page?: string;
    limit?: string;
  };
  const result = await u.viralRemake.queryVideoSkillsCatalog({
    category: query.category,
    q: query.q,
    securityGrade: query.securityGrade,
    testedOnly: query.testedOnly === "true",
    sort: query.sort,
    page: query.page === undefined ? undefined : Number(query.page),
    limit: query.limit === undefined ? undefined : Number(query.limit),
  });
  res.json(success(result));
});
