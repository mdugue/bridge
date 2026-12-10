/** Whether the viewer's mobile media query matches, kept live for React. */
import { useMediaQuery } from "@/components/ui/use-media-query";
import { MOBILE_MEDIA_QUERY } from "./scene-profile";

/**
 * True on touch-first devices (phones/tablets): the primary pointer is
 * coarse and cannot hover. Drives the touch UI (joystick, drawer, action
 * bar) independently of viewport width.
 */
export function useCoarsePointer() {
  return useMediaQuery(MOBILE_MEDIA_QUERY);
}
