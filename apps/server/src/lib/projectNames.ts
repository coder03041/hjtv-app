export const internalProjectNames = new Set([".agent", "assets", "remake", "成片"]);

export function isInternalProjectName(name: string) {
  return internalProjectNames.has(name.toLowerCase());
}
