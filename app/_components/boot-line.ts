/**
 * The scene's one boot line (lib/city/boot-line.ts): until the boot tile's
 * first bytes are in, the tile contents wait for it (tile-content-fetch.ts)
 * while its own contents and rasters (raster-upload.ts) claim it. One for
 * the thread, as the rasters' gates are: a boot begins it (create-app.ts),
 * and each boot waits for the one before it to settle.
 */
import { createBootLine } from "@/lib/city/boot-line";

export const bootLine = createBootLine();
