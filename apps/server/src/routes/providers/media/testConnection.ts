import { Router } from "express";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { mediaProviderFileSchema } from "@/utils/media/provider";

export default Router().post("/", validateFields({ fileName: mediaProviderFileSchema }), async (req, res) => {
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const { fileName } = req.body as { fileName: string };
  res.json(success(await u.mediaProvider.testMediaProviderConnection(fileName, controller.signal)));
});
