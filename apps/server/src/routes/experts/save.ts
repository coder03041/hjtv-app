import { Router } from "express";
import { z } from "zod";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { saveExpertSnapshot } from "@/utils/experts";
import { skillExpertsListSchema, skillExpertsRevisionSchema } from "@/utils/experts/config";

const bodySchema = z.object({
  items: skillExpertsListSchema,
  revision: skillExpertsRevisionSchema,
});

export default Router().put("/", async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  const body = bodySchema.parse(req.body);
  const result = await saveExpertSnapshot(body.items, body.revision);
  res.json(success(result));
});
