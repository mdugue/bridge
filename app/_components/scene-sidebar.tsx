"use client";

import {
  ChevronDownIcon,
  ClipboardPasteIcon,
  CoffeeIcon,
  CopyIcon,
  FullscreenIcon,
  HammerIcon,
  ImageDownIcon,
  LinkIcon,
  XIcon,
} from "lucide-react";
import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import Link from "next/link";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { SUPPORT_URL } from "@/lib/brand";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "@/components/ui/sidebar";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LOOK_CONTROLS, lookPatch } from "@/lib/city/look-controls";
import type { LookValues } from "@/lib/city/look-controls";
import { siteDataLayers } from "@/lib/city/data-layers";
import type { DataLayerKey } from "@/lib/city/data-layers";
import { sitePlaces } from "@/lib/city/places";
import { RENDER_STYLE_BY_ID, RENDER_STYLES } from "@/lib/city/render-style";
import type { RenderStyle } from "@/lib/city/render-style";
import type { PlayerPose } from "@/lib/city/pose";
import type { TerrainBounds } from "@/lib/city/terrain-geometry";
import type { CityWalkHandle } from "./scene-client";
import { DataLayersPanel } from "./data-layers-panel";
import type { MapPicture } from "@/lib/city/minimap";
import { Minimap } from "./minimap";
import { PlacesList } from "./places-list";
import { WalksList } from "./walk-player";
import type { Walk } from "@/lib/city/walks";
import { hintsFor } from "./control-hints";
import { LegalLinks } from "./legal-links";
import { DesignPanel } from "./design-panel";
import {
  PanelAction,
  PanelFold,
  PanelKey,
  PanelNote,
  PanelRow,
  PanelRows,
  PanelSection,
} from "./panel-section";
import { ProjectionPanel } from "./projection-panel";
import { QualityPanel } from "./quality-panel";
import type { SceneBudget } from "./scene-profile";
import { useSceneStatus, useSceneStatusStore } from "./scene-status";
import { SceneTabPanel, SceneTabs } from "./scene-tabs";
import type { SceneTabId } from "./scene-tabs";
import { StyleSwatch, useStyleComing } from "./style-coming";
import { ShadowStudy, SunControls } from "./sun-controls";
import type { SunState } from "./sun-rig";
import { siteAttribution, siteShortCredit } from "@/lib/city/site";
import type { ViewpointGeometry } from "@/lib/city/site";
import { useSite } from "./site-context";

/**
 * The settings panel (ADR 0071), by what you came to do:
 *
 *  - **Karte**: where you can go. The map, the places (vantages and
 *    landmarks as one list), the walks; in Modell its *Projektion* first.
 *  - **Darstellung**: what the city looks like. Sun and time, the picture
 *    style, the traffic's data; folded, the fine settings and the shadow
 *    study.
 *  - **Mehr**: what you take away or bring. The picture, a link, a design
 *    of your own, the tools; folded, the keys, the snapshot codec, and
 *    the device's quality with the counters.
 *
 * What works on the view while you look at it (walking, flying, Modell,
 * the compass, asking) is the rail's (scene-rail.tsx), not the panel's.
 */

/** A labelled 0–100 percent slider that writes straight to the look store. */
const PctSlider = ({
  description,
  id,
  label,
  onChange,
  value,
}: {
  description?: ReactNode;
  id: string;
  label: string;
  onChange: (value: number) => void;
  value: number;
}) => (
  <Field>
    <FieldLabel className="justify-between font-medium text-xs" htmlFor={id}>
      {label}
      <span className="font-mono font-normal text-[11px] text-muted-foreground tabular-nums">
        {value} %
      </span>
    </FieldLabel>
    <Slider
      id={id}
      max={100}
      min={0}
      onValueChange={onChange}
      step={1}
      value={value}
    />
    {description ? (
      <FieldDescription className="text-[11px] leading-snug">
        {description}
      </FieldDescription>
    ) : null}
  </Field>
);

/** The fog and the crowns: every slider of LOOK_CONTROLS. */
const LookSliders = ({
  look,
  onLook,
}: {
  look: LookValues;
  onLook: (patch: Partial<LookValues>) => void;
}) => (
  <>
    {LOOK_CONTROLS.map((def) => (
      <PctSlider
        description={def.description}
        id={def.id}
        key={def.key}
        label={def.label}
        onChange={(n) => onLook(lookPatch(def.key, n / 100))}
        value={Math.round(look[def.key] * 100)}
      />
    ))}
  </>
);

/**
 * The picture style: a swatch card each, exactly one pressed — the chosen
 * one, which fills in while the scene still builds it.
 */
const StylePicker = ({
  onStyle,
  style,
}: {
  onStyle: (style: RenderStyle) => void;
  style: RenderStyle;
}) => {
  const coming = useStyleComing();
  return (
    <div className="flex flex-col gap-2">
      <ToggleGroup
        aria-label="Bildstil"
        className="grid w-full grid-cols-4 gap-1.5"
        id="render-style"
        onValueChange={(value: string[]) => {
          const next = value[0] as RenderStyle | undefined;
          if (next) {
            onStyle(next);
          }
        }}
        size="sm"
        spacing={1}
        value={[style]}
        variant="outline"
      >
        {RENDER_STYLES.map((def) => (
          <ToggleGroupItem
            className="h-auto min-w-0 flex-col gap-1.5 rounded-lg p-1 pb-1.5 text-[10px] text-muted-foreground leading-none tracking-tight data-pressed:border-ring data-pressed:bg-background data-pressed:text-foreground data-pressed:ring-1 data-pressed:ring-ring"
            data-style={def.id}
            key={def.id}
            title={def.description}
            value={def.id}
          >
            <StyleSwatch
              className="h-7 w-full rounded-md"
              share={coming?.style === def.id ? coming.share : undefined}
              style={def.id}
            />
            {def.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <PanelNote>
        {RENDER_STYLE_BY_ID[style].description}
        <span className="hidden [@media(pointer:fine)]:inline"> · Taste V</span>
      </PanelNote>
    </div>
  );
};

/** Reports an element's width (px, rounded) now and as it resizes; the
 *  returned function stops. */
const observeWidth = (
  el: HTMLElement,
  report: (px: number) => void
): (() => void) => {
  const measure = () => report(Math.round(el.clientWidth));
  measure();
  const ro = new ResizeObserver(measure);
  ro.observe(el);
  return () => ro.disconnect();
};

/**
 * The map: a click flies there, the blue dot is you. The footprints
 * and the pose come from the scene's status (scene-status.ts); the pose
 * moves the dot on the map's canvas without a render.
 */
const MinimapCard = ({
  bounds,
  coarse,
  mapPicture,
  onTeleport,
}: {
  bounds: TerrainBounds;
  coarse: boolean;
  mapPicture: MapPicture | null;
  onTeleport: (epsgX: number, epsgY: number) => void;
}) => {
  const footprints = useSceneStatus("footprints");
  const status = useSceneStatusStore();
  const subscribePose = useCallback(
    (onPose: (pose: PlayerPose) => void) => {
      const tell = (pose: PlayerPose | null) => {
        if (pose) {
          onPose(pose);
        }
      };
      // (a still view reports nothing new)
      tell(status.get("pose"));
      return status.subscribe("pose", tell);
    },
    [status]
  );
  // The minimap's overlays are fixed-size canvases, so it needs a pixel count
  // rather than a CSS width: measure the card and hand it the result.
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  useEffect(
    () => (ref.current ? observeWidth(ref.current, setSize) : undefined),
    []
  );
  return (
    <div className="px-3 pb-1">
      <div
        className="relative overflow-hidden rounded-xl ring-1 ring-sidebar-border"
        ref={ref}
      >
        {size > 0 && (
          <Minimap
            bounds={bounds}
            footprints={footprints}
            mapPicture={mapPicture}
            onTeleport={onTeleport}
            size={size}
            subscribePose={subscribePose}
          />
        )}
        <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-background/85 px-1.5 py-1 text-[10px] text-muted-foreground leading-none">
          {coarse ? "Tippen" : "Klick"} fliegt hin
        </span>
      </div>
    </div>
  );
};

/** The design bar's keys (design-bar.tsx), while a design is loaded. */
const DESIGN_KEYS = { key: ", / .", action: "voriger / nächster Entwurf" };

/** How you move, in full: the bar over the scene shows the first few. */
const ControlTable = ({ coarse }: { coarse: boolean }) => {
  const mode = useSceneStatus("mode");
  const design = useSceneStatus("design") !== null;
  const hints = hintsFor(coarse, mode);
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 text-xs">
      {(design && !coarse ? [...hints, DESIGN_KEYS] : hints).map((hint) => (
        <Fragment key={hint.key}>
          <span className="justify-self-start">
            <PanelKey>{hint.key}</PanelKey>
          </span>
          <span className="text-pretty text-muted-foreground leading-tight">
            {hint.action}
          </span>
        </Fragment>
      ))}
    </div>
  );
};

/**
 * Modell's *Projektion*, while Modell is shown: at its view's rate (the
 * pose tick), so it reads the view itself rather than the whole panel.
 */
const ModelProjection = ({
  handleRef,
}: {
  handleRef: RefObject<CityWalkHandle | null>;
}) => {
  const mode = useSceneStatus("mode");
  const view = useSceneStatus("modelView");
  if (mode !== "model" || !view) {
    return null;
  }
  return (
    <ProjectionPanel
      onCutOut={(on) => handleRef.current?.setCutOut(on)}
      onPreset={(p) => handleRef.current?.setModelPreset(p)}
      onScale={(d) => handleRef.current?.setModelScale(d)}
      onShear={(k) => handleRef.current?.setModelShear(k)}
      onTilt={(deg) => handleRef.current?.setModelTilt(deg)}
      onTurnTo={(deg) => handleRef.current?.turnModelTo(deg)}
      view={view}
    />
  );
};

/** The counters: what the scene holds, and how fast it draws. */
const SceneCounters = () => {
  const stats = useSceneStatus("stats");
  const fps = useSceneStatus("fps");
  return (
    <section aria-label="Statistik">
      <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-muted-foreground text-xs">
        <span>Gebäude</span>
        <span className="font-mono tabular-nums">
          {stats?.buildingCount.toLocaleString("de-DE") ?? "–"}
        </span>
        <span>Geländepunkte</span>
        <span className="font-mono tabular-nums">
          {stats?.terrainVertexCount.toLocaleString("de-DE") ?? "–"}
        </span>
        <span>GPU-Speicher</span>
        <span className="font-mono tabular-nums">
          {stats ? `≈ ${stats.gpuMegabytes} MB` : "–"}
        </span>
        <span>Bildrate</span>
        <span className="font-mono tabular-nums">
          {fps === null ? "–" : `${fps} fps`}
        </span>
      </div>
    </section>
  );
};

/**
 * Everything the panel is handed is the HUD's own state (the time, the
 * look, the tab, the snapshot); what the scene reports (the site, the
 * mode, Modell's view, the counters, the footprints) each part reads from
 * the scene's status itself (scene-status.ts), so a report re-renders the
 * part that shows it, not the panel.
 */
export interface SceneSidebarProps {
  applySnapshot: () => void;
  /** the page's budget: its safety level and what that level sets */
  budget: SceneBudget;
  coarse: boolean;
  /** the snapshot to the clipboard: its JSON, or a link to this view */
  copySnapshot: (as: "json" | "link") => void;
  /**
   * The centre-aimed tool is pointed at or focused: the HUD marks the
   * middle it will act on, which no dot marks otherwise.
   */
  onAimCentre: (aiming: boolean) => void;
  /** what a data layer that is on says in words (the bike counts) */
  dataLayerDetail?: Partial<Record<DataLayerKey, ReactNode>>;
  day: Date;
  handleRef: RefObject<CityWalkHandle | null>;
  look: LookValues;
  minutes: number;
  onDefaultTime: () => void;
  /** Jetzt: today's date at the current time */
  onNow: () => void;
  /** Bild speichern: the picture with its legend (image-export.ts) */
  onExport: () => void;
  /** the Verschattungsstudie sheet (image-export.ts) */
  onStudy: () => void;
  onLook: (patch: Partial<LookValues>) => void;
  /**
   * Back to full detail (*Qualität*): level 0 stored and, on a page that
   * runs lighter, a reload where the player stands; false when it could
   * not be stored.
   */
  onResetQuality: () => boolean;
  /** a walk from the Karte tab: its first stop (walk-player.tsx) */
  onStartWalk: (walk: Walk) => void;
  onTab: (tab: SceneTabId) => void;
  onTeleport: (epsgX: number, epsgY: number) => void;
  /** to a vantage (and its name): a glide, or while the scene loads,
   *  where it starts */
  onTravel: (view: ViewpointGeometry, label?: string) => void;
  /**
   * The scene can start (the browser has a GPU it draws with): without
   * one a place, or a snapshot, has nowhere to go.
   */
  canTravel: boolean;
  /**
   * The scene is up. Before that a place, the sun and the look can be
   * chosen already; what needs a camera (the tools, the pictures) waits.
   */
  ready: boolean;
  rememberedView: ViewpointGeometry | null;
  resetLook: () => void;
  setRememberedView: (view: ViewpointGeometry | null) => void;
  setSnapshotText: Dispatch<SetStateAction<string>>;
  snapshotMsg: string | null;
  snapshotText: string;
  sun: SunState | null;
  tab: SceneTabId;
  updateSun: (day: Date, minutes: number) => void;
  /** a step of a time drag (scene-time.ts `preview`): the scene follows
   *  once a frame, the HUD behind the frames */
  previewSun: (day: Date, minutes: number) => void;
}

/** *Karte*: where you can go. */
const ExploreTab = (props: SceneSidebarProps) => {
  const { handleRef } = props;
  const site = useSite();
  // the site as the tileset describes it: set once per boot
  const info = useSceneStatus("site");
  const landmarks = info?.landmarks;
  const places = useMemo(
    () => sitePlaces(site.viewpoints, landmarks ?? [], site.name),
    [site, landmarks]
  );
  return (
    <SceneTabPanel value="karte">
      <ModelProjection handleRef={handleRef} />
      {info?.terrainBounds && (
        <MinimapCard
          bounds={info.terrainBounds}
          coarse={props.coarse}
          mapPicture={info.mapPicture}
          onTeleport={props.onTeleport}
        />
      )}
      <PlacesList
        canRemember={props.ready}
        canTravel={props.canTravel}
        onForget={() => props.setRememberedView(null)}
        onRemember={() => {
          void handleRef.current
            ?.captureViewpoint()
            .then((here) => props.setRememberedView(here))
            .catch(() => null);
        }}
        onRestore={() => {
          if (props.rememberedView) {
            props.onTravel(props.rememberedView);
          }
        }}
        onTravel={(place) => props.onTravel(place.view, place.label)}
        places={places}
        remembered={props.rememberedView !== null}
        showKeys={!props.coarse}
      />
      <WalksList disabled={!props.ready} onStart={props.onStartWalk} />
    </SceneTabPanel>
  );
};

/** *Darstellung*: what the city looks like. */
const LookTab = (props: SceneSidebarProps) => {
  const { look, onLook, resetLook: handleResetLook } = props;
  const site = useSite();
  const latLng = useSceneStatus("site")?.latLng ?? null;
  const layerRows = siteDataLayers(site.dataLayers);
  const ownLight = RENDER_STYLE_BY_ID[look.style].ownLight?.note ?? null;
  return (
    <SceneTabPanel value="darstellung">
      <SunControls
        day={props.day}
        latLng={latLng}
        minutes={props.minutes}
        onDefaultTime={props.onDefaultTime}
        onNow={props.onNow}
        ownLight={ownLight}
        previewSun={props.previewSun}
        sun={props.sun}
        updateSun={props.updateSun}
      />
      <PanelSection title="Bildstil">
        <StylePicker
          onStyle={(next) => onLook({ style: next })}
          style={look.style}
        />
      </PanelSection>
      {layerRows.length > 0 && (
        <PanelSection title="Verkehr und Daten">
          <DataLayersPanel
            detail={props.dataLayerDetail}
            look={look}
            onLook={onLook}
            rows={layerRows}
          />
        </PanelSection>
      )}
      <PanelFold hint="Nebel" title="Feinheiten">
        <FieldGroup className="gap-3">
          <LookSliders look={look} onLook={onLook} />
        </FieldGroup>
        <PanelAction
          className="self-start"
          onClick={handleResetLook}
          title="Der Nebel zurück auf seinen Startwert; der Bildstil bleibt"
        >
          Zurücksetzen
        </PanelAction>
      </PanelFold>
      <PanelFold hint="Stichtage, Blatt" title="Verschattungsstudie">
        <ShadowStudy
          day={props.day}
          disabled={ownLight !== null}
          minutes={props.minutes}
          onStudy={props.onStudy}
          ready={props.ready}
          updateSun={props.updateSun}
        />
      </PanelFold>
    </SceneTabPanel>
  );
};

/** *Mehr*: what you take away or bring, and how it all works. */
const MoreTab = (props: SceneSidebarProps) => {
  const { copySnapshot: handleCopySnapshot, handleRef } = props;
  return (
    <SceneTabPanel value="mehr">
      <PanelSection title="Mitnehmen">
        <PanelRows>
          <PanelRow
            disabled={!props.ready}
            icon={ImageDownIcon}
            label="Bild speichern"
            note="PNG mit Quellen, im Modell mit Maßstab und Nordpfeil"
            onClick={props.onExport}
          />
          <div data-agent-confirm="Kopiert einen Link mit dem Ort der Kamera">
            <PanelRow
              disabled={!props.ready}
              icon={LinkIcon}
              label="Link zu dieser Ansicht kopieren"
              note="Er enthält den Ort der Kamera"
              onClick={() => handleCopySnapshot("link")}
            />
          </div>
        </PanelRows>
        {props.snapshotMsg && (
          <output className="block text-[11px] leading-snug text-muted-foreground">
            {props.snapshotMsg}
          </output>
        )}
      </PanelSection>

      <DesignPanel
        controls={() => handleRef.current?.design ?? null}
        ready={props.ready}
      />

      <PanelSection title="Werkzeuge">
        <PanelRows>
          <DemolishRow
            coarse={props.coarse}
            disabled={!props.ready}
            onAim={props.onAimCentre}
            onDemolish={() => handleRef.current?.demolishAtCrosshair()}
          />
          {!props.coarse && (
            <PanelRow
              disabled={!props.ready}
              hint="Esc beendet"
              icon={FullscreenIcon}
              label="Immersiver Modus"
              note="Die Maus dreht den Blick"
              onClick={() => handleRef.current?.enterImmersive()}
            />
          )}
        </PanelRows>
      </PanelSection>

      <PanelFold
        hint={props.coarse ? "alle Gesten" : "Maus und Tasten"}
        title="Steuerung"
      >
        <ControlTable coarse={props.coarse} />
      </PanelFold>
      <PanelFold hint="Ansicht als JSON" title="Snapshot">
        <SnapshotCodec {...props} />
      </PanelFold>
      <PanelFold hint="dieses Gerät" title="Qualität und Statistik">
        <QualityPanel budget={props.budget} onReset={props.onResetQuality} />
        <SceneCounters />
      </PanelFold>
    </SceneTabPanel>
  );
};

/** Demolishing what the middle of the picture shows; the HUD marks the
 *  middle while the row is pointed at or focused. */
const DemolishRow = ({
  coarse,
  disabled,
  onAim,
  onDemolish,
}: {
  coarse: boolean;
  disabled: boolean;
  onAim: (aiming: boolean) => void;
  onDemolish: () => void;
}) => {
  // a panel that closes unmounts the row without a blur or a pointer leave
  useEffect(() => () => onAim(false), [onAim]);
  return (
    <PanelRow
      disabled={disabled}
      hint={coarse ? undefined : "R"}
      icon={HammerIcon}
      label="Gebäude abreißen"
      note={
        coarse
          ? "Das in der Bildmitte"
          : "Das in der Bildmitte; mit R das unter dem Mauszeiger"
      }
      onBlur={() => onAim(false)}
      onClick={onDemolish}
      onFocus={() => onAim(true)}
      onPointerEnter={() => onAim(true)}
      onPointerLeave={() => onAim(false)}
    />
  );
};

/** The view, the time and the look as JSON, out and in. */
const SnapshotCodec = ({
  applySnapshot: handleApplySnapshot,
  canTravel,
  copySnapshot: handleCopySnapshot,
  ready,
  setSnapshotText,
  snapshotText,
}: SceneSidebarProps) => (
  <div
    className="flex flex-col gap-2"
    data-agent-confirm="Kopiert oder setzt einen Snapshot mit dem Ort der Kamera"
  >
    <Textarea
      aria-label="Snapshot"
      className="font-mono text-[10px] leading-snug"
      id="snapshot"
      onChange={(e) => setSnapshotText(e.target.value)}
      placeholder="Snapshot-JSON hier einfügen und „Anwenden“ drücken."
      rows={5}
      spellCheck={false}
      value={snapshotText}
    />
    <div className="grid grid-cols-2 gap-1.5">
      <Button
        disabled={!ready}
        onClick={() => handleCopySnapshot("json")}
        size="sm"
        type="button"
        variant="outline"
      >
        <CopyIcon data-icon="inline-start" />
        Kopieren
      </Button>
      <Button
        disabled={!canTravel}
        onClick={handleApplySnapshot}
        size="sm"
        type="button"
        variant="outline"
      >
        <ClipboardPasteIcon data-icon="inline-start" />
        Anwenden
      </Button>
    </div>
  </div>
);

export const SceneSidebar = (props: SceneSidebarProps) => {
  const { isMobile, open, setOpen } = useSidebar();
  const site = useSite();
  return (
    <Sidebar
      // the nameplate keeps clear of it (nameplate-ask.ts)
      data-scene-cover={isMobile || open ? "" : undefined}
      description="Karte, Orte, Licht, Bildstil und Werkzeuge der Szene."
      title="Erkunden"
    >
      <SidebarHeader className="flex-row items-center justify-between gap-2 pt-3.5 pr-2 pb-2.5 pl-4">
        <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3 pr-2">
          <span className="truncate font-semibold text-base leading-tight">
            {site.label}
          </span>
          <Link
            className="shrink-0 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            href="/"
          >
            Andere Stadt
          </Link>
        </div>
        {/* (on a desktop the rail's *Erkunden* beside the panel closes it) */}
        {isMobile && (
          <Button
            aria-label="Schließen"
            onClick={() => setOpen(false)}
            size="icon-lg"
            variant="ghost"
          >
            <XIcon />
          </Button>
        )}
      </SidebarHeader>

      <SidebarContent className="overflow-hidden">
        <SceneTabs onValueChange={props.onTab} value={props.tab}>
          <ExploreTab {...props} />
          <LookTab {...props} />
          <MoreTab {...props} />
        </SceneTabs>
      </SidebarContent>

      <SidebarFooter className="border-t px-4 pt-2 pb-3 text-[10px] text-muted-foreground leading-snug">
        <SourcesFooter />
      </SidebarFooter>
    </Sidebar>
  );
};

/**
 * The footer, two rows high: the one-line credit (OpenStreetMap and the
 * Land's survey) folds every source with its licence out above itself —
 * the murals' photos with them — so the trigger does not move; below it the way to Impressum, Datenschutz and
 * /wissen — in a new tab, so the walk stays — and the one call to action.
 */
const SourcesFooter = () => {
  const site = useSite();
  // the murals' photos (mural-layer.ts), each credited as its licence asks
  const photos = useSceneStatus("site")?.photoCredits ?? [];
  return (
    <Collapsible>
      <CollapsibleContent>
        <ul className="flex flex-col gap-1 pb-2">
          {[...siteAttribution(site), ...photos].map((line, i) => (
            // two murals' credits can read alike: a fixed list, keyed by place
            <li key={`${i}:${line}`}>{line}</li>
          ))}
        </ul>
      </CollapsibleContent>
      <CollapsibleTrigger className="group/sources flex w-full min-w-0 items-center gap-1 text-left hover:text-foreground">
        <span className="min-w-0 truncate">{siteShortCredit(site)}</span>
        <span className="sr-only">– alle Quellen und Lizenzen</span>
        <ChevronDownIcon
          aria-hidden
          className="size-3 shrink-0 rotate-180 opacity-50 transition-transform group-aria-expanded/sources:rotate-0"
        />
      </CollapsibleTrigger>
      {/* Too narrow for the button's word (a phone's sheet), it keeps its
          icon; its aria-label still says what it is. */}
      <div className="@container mt-1.5 flex items-center gap-3">
        <LegalLinks newTab>
          <Link
            className="underline underline-offset-2 hover:text-foreground"
            href="/wissen"
            rel="noopener"
            target="_blank"
          >
            Wissen
          </Link>
        </LegalLinks>
        {/* The one call to action in the footer, so it is a button, not a
            second muted link. A plain link to Ko-fi, not its widget:
            nothing loads from there until it is clicked. */}
        <Button
          className="ml-auto"
          render={
            <a
              aria-label="Unterstützen – auf Ko-fi, öffnet in neuem Tab"
              href={SUPPORT_URL}
              rel="noopener noreferrer"
              target="_blank"
              title="Auf Ko-fi unterstützen"
            />
          }
          size="sm"
          variant="outline"
        >
          <CoffeeIcon aria-hidden data-icon="inline-start" />
          <span className="@max-[17rem]:sr-only">Unterstützen</span>
        </Button>
      </div>
    </Collapsible>
  );
};
