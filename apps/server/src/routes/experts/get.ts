import { Router } from "express";
import { loadSkillsFromDir } from "@earendil-works/pi-coding-agent";
import { dirname, resolve } from "node:path";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { readExpertSnapshot } from "@/utils/experts";

export default Router().get("/", async (req, res) => {
  u.mcpControl.assertAppRequest(req);
  const snapshot = await readExpertSnapshot();
  const skillsDirectory = resolve(dirname(u.conf.path), "skills");
  const { skills } = loadSkillsFromDir({ dir: skillsDirectory, source: "user" });
  const skillOptions = skills.map(skill => ({
    name: skill.name,
    displayName: skill.name,
    description: skill.description,
    enabled: u.skillFile.isEnabled(skill.name),
  }));

  res.set("Cache-Control", "no-store");
  res.json(success({
    ...snapshot,
    skills: skillOptions,
    storage: { mode: "local", path: resolve(dirname(u.conf.path), "experts", "config.json") },
  }));
});
