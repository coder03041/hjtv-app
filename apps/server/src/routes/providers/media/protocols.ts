import { Router } from "express";
import { success } from "@/lib/responseFormat";
import { listMediaAdapters } from "@/utils/media/adapters";

export default Router().get("/", (_req, res) => {
  res.json(success(listMediaAdapters()));
});
