export function gpgFixturePath(
  path: string,
  executable: string,
  platform = process.platform,
): string {
  if (platform !== "win32" || !/\/usr\/bin\//i.test(executable.replaceAll("\\", "/"))) return path;

  return path
    .replaceAll("\\", "/")
    .replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`);
}
