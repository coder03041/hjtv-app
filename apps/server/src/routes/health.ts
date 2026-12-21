import { Router } from "express";
import { success } from "@/lib/responseFormat";

const router = Router();

router.get("/", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(success({
    status: "ok",
    uptimeSec: Math.floor(process.uptime()),
  }));
});

export default router;
