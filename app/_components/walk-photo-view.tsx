"use client";

/**
 * A walk's photo whole, over the scene: the card crops it, this does not.
 * A chunk of its own (walk-player.tsx loads it on the first open), so the
 * dialog's code is not part of the first load.
 */
import Image from "next/image";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { WalkPhoto } from "@/lib/city/walks";

export const PhotoView = ({
  credit,
  onOpenChange,
  open,
  photo,
  src,
  title,
}: {
  /** author, licence and source, as the card writes them */
  credit: ReactNode;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  photo: WalkPhoto;
  /** the published copy's URL */
  src: string;
  title: string;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent
      className="w-auto max-w-[min(calc(100vw-2rem),64rem)] gap-0 overflow-hidden bg-black p-0 text-white ring-white/10 sm:max-w-[min(calc(100vw-2rem),64rem)]"
      data-testid="walk-photo-view"
    >
      {/* the published copy at its own size: not resized again */}
      <Image
        alt={photo.caption ?? `Foto: ${title}`}
        className="mx-auto block h-auto max-h-[calc(100dvh-8rem)] w-auto max-w-full object-contain"
        height={photo.h}
        src={src}
        unoptimized
        width={photo.w}
      />
      <div className="flex flex-col gap-0.5 px-4 py-2.5 font-sans">
        <DialogTitle className="font-normal text-[13px] text-white/95">
          {photo.caption ?? title}
        </DialogTitle>
        <DialogDescription className="text-[10.5px] text-white/65">
          {credit}
        </DialogDescription>
      </div>
    </DialogContent>
  </Dialog>
);
