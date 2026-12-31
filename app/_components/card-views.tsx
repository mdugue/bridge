"use client";

/**
 * What one can do with the thing on the open Detailansicht (ADR 0071): see
 * it another way — circled, from the street before it, from above — or
 * take a building away. The first row under the title, so that pointing
 * at something leads on to it; the scene finds the view (create-app.ts
 * `viewPick`). In Modell only the demolishing stays: its picture turns by
 * itself.
 */
import { Button } from "@ui-sdk/react/button";
import {
  FootprintsIcon,
  HammerIcon,
  OrbitIcon,
  SquareArrowDownIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Inquiry } from "@/lib/city/inquiry";
import { useSceneStatus } from "./scene-status";

export type PickView = "above" | "front" | "round";

const VIEWS: readonly {
  how: PickView;
  icon: LucideIcon;
  label: string;
  title: string;
}[] = [
  {
    how: "round",
    icon: OrbitIcon,
    label: "Umrunden",
    title: "Hinfliegen und langsam umrunden; jede Eingabe hält an",
  },
  {
    how: "front",
    icon: FootprintsIcon,
    label: "Davorstellen",
    title: "Zu Fuß davor, mit Blick darauf",
  },
  {
    how: "above",
    icon: SquareArrowDownIcon,
    label: "Von oben",
    title: "Steil von oben, mit der Umgebung",
  },
];

const ACTION =
  "inline-flex h-8 items-center gap-1.5 rounded-full bg-muted px-2.5 text-[12px] leading-none text-foreground/85 hover:bg-accent hover:text-foreground pointer-coarse:h-9";

export const CardViews = ({
  inquiry,
  onDemolish,
  onView,
}: {
  inquiry: Inquiry;
  onDemolish: () => void;
  onView: (how: PickView) => void;
}) => {
  const model = useSceneStatus("mode") === "model";
  // (a counted street has no shape to go round)
  const views = model || inquiry.kind === "traffic" ? [] : VIEWS;
  const building = inquiry.kind === "building";
  if (views.length === 0 && !building) {
    return null;
  }
  return (
    <div className="mt-3 flex flex-wrap gap-1" data-testid="card-views">
      {views.map(({ how, icon: Icon, label, title }) => (
        <Button
          className={ACTION}
          key={how}
          onClick={() => onView(how)}
          title={title}
          type="button"
        >
          <Icon aria-hidden className="size-3.5 text-primary" />
          {label}
        </Button>
      ))}
      {building && (
        <Button
          className={`${ACTION} bg-transparent text-muted-foreground`}
          data-agent-confirm="Nimmt das Gebäude für diesen Besuch aus der Stadt"
          onClick={onDemolish}
          title="Für diesen Besuch aus der Stadt nehmen; ein Neuladen bringt es zurück"
          type="button"
        >
          <HammerIcon aria-hidden className="size-3.5" />
          Abreißen
        </Button>
      )}
    </div>
  );
};
