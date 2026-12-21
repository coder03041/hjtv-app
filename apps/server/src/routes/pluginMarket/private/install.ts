import { Router } from "express";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";
import { error, success } from "@/lib/responseFormat";

export default Router().post("/", validateFields({
  id: z.number().int().positive(),
  force: z.boolean().optional(),
}), async (req, res) => {
  if (u.multiTenant.isEnabled() && u.multiTenant.requestIdentity(req)?.role !== "admin") {
    return res.status(403).json(error("普通账号不能安装宿主机插件", null, 403));
  }
  const controller = new AbortController();
  const cancel = () => controller.abort(new Error("私有插件安装已取消"));
  res.on("close", cancel);
  try {
    const result = await u.privatePluginMarket.installPrivateMarketPlugin(req.body.id, req.body.force === true, controller.signal);
    res.json(success(result, "私有插件已安装"));
  } finally {
    res.off("close", cancel);
  }
});
