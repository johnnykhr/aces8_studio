import type { Asset } from "./model";

export const leaf = (path: string) => path.split("/").pop() || "My files";
export const locationLabel = (path: string) => path.split("/").join(" › ");

export function ancestors(path: string) {
  const trail: string[] = [];
  if (path)
    for (const part of path.split("/"))
      trail.push(trail.length ? trail[trail.length - 1] + "/" + part : part);
  return trail;
}
export function directory(files: Asset[], saved: string[] = []) {
  return [
    ...new Set([...saved, ...files.map((f) => f.folder)].flatMap(ancestors)),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
export function childrenOf(paths: string[], parent: string) {
  return paths.filter(
    (p) => p.slice(0, Math.max(0, p.lastIndexOf("/"))) === parent,
  );
}
export function inside(path: string, parent: string) {
  return !parent || path === parent || path.startsWith(parent + "/");
}
