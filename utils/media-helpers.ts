export function isVideoMediaUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  const clean = url.split("?")[0].split("#")[0].toLowerCase();
  return (
    clean.startsWith("data:video/") ||
    /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(clean)
  );
}
