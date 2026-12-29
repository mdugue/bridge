/**
 * Hands a file to the browser to save: a blob URL on a clicked anchor,
 * revoked only after the click has handed the file over — a URL revoked
 * at once can cancel the download (Firefox, Safari). Used by *Bild
 * speichern*, the design's placement file and the Prüfstand's report.
 */

/** How long the blob URL outlives the click (ms). */
const HAND_OVER_MS = 10_000;

export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), HAND_OVER_MS);
}
