import { expect, test } from "bun:test";
import { askedMoment, designAnswer } from "./design-answer";
import type { DesignQuestion, MeasuredDesign } from "./design-answer";
import type { DesignFigures } from "./design-figures";

const FIGURES: DesignFigures = {
  title: "Turm",
  parts: 3,
  stands: true,
  height: 47.96,
  overGround: 48.24,
  top: 160.04,
  area: 399.6,
  length: 20.04,
  width: 19.96,
  at: { x: 411_500.4, y: 5_655_900.2, z: 111.8, r: 14.1 },
  replaced: { count: 2, names: ["Altes Haus"] },
  near: [
    {
      name: "",
      addr: "Ring 1",
      id: "a",
      height: null,
      x: 1,
      y: 2,
      z: 3,
      r: 4,
      gap: 12.34,
      bearing: 90,
    },
    {
      name: "",
      addr: "",
      id: "b",
      height: 15,
      x: 1,
      y: 2,
      z: 3,
      r: 4,
      gap: 0,
      bearing: 0,
    },
  ],
  to: null,
  shade: null,
  shadow: null,
  incomplete: false,
};
const LOST = {
  today: 8,
  withDesign: 4.46,
  lostArea: 120.4,
  gainedArea: 0,
  darkest: 620,
};
const shaded = (over: Partial<DesignFigures> = {}): DesignFigures => ({
  ...FIGURES,
  ...over,
  shade: {
    day: "2027-03-21",
    looked: 40,
    losing: 1,
    gaining: 0,
    buildings: [{ ...FIGURES.near[0], sun: LOST }],
  },
});
const one = (figures: DesignFigures): MeasuredDesign => ({
  mark: null,
  shown: true,
  figures,
  sight: null,
});
const ASKED: DesignQuestion = {
  sizes: true,
  shadow: null,
  to: null,
  left: 0,
};
const firstOf = (answer: Record<string, unknown>) =>
  (answer.entwuerfe as Record<string, unknown>[])[0];
const notesOf = (answer: Record<string, unknown>) =>
  (answer.hinweise as string[]).join(" ");

test("the sizes come rounded, with their neighbours, and no more than asked", () => {
  const answer = designAnswer([one(FIGURES)], ASKED);
  expect(firstOf(answer)).toEqual({
    titel: "Turm",
    steht_gerade_in_der_stadt: true,
    lage: { x: 411_500, y: 5_655_900, z: 112, h: 48.2, r: 14 },
    masse: {
      hoehe_m: 48,
      hoehe_ueber_tiefstem_gelaende_m: 48.2,
      oberkante_m_ue_nn: 160,
      grundflaeche_von_oben_m2: 400,
      laenge_m: 20,
      breite_m: 20,
      bauteile_der_datei: 3,
    },
    ersetzt_gebaeude: 2,
    ersetzt_namen: ["Altes Haus"],
    naechste_gebaeude: [
      {
        name: "Ring 1",
        abstand_m: 12.3,
        richtung: "Osten",
        lage: { x: 1, y: 2, z: 3, r: 4 },
      },
      {
        name: "Gebäude ohne Namen und Adresse",
        abstand_m: 0,
        ueberschneidet_den_entwurf: true,
        richtung: "Norden",
        hoehe_m: 15,
        lage: { x: 1, y: 2, z: 3, h: 15, r: 4 },
      },
    ],
  });
  expect(notesOf(answer)).not.toContain("DIN");
});

test("the shade says the hours, the day and what it does not count", () => {
  const answer = designAnswer([one(shaded({ incomplete: true }))], {
    ...ASKED,
    sizes: false,
    shadow: { day: "2027-06-21", minutes: 0 },
  });
  const first = firstOf(answer);
  expect(first.masse).toBeUndefined();
  expect(first.besonnung).toMatchObject({
    tag: "21. März 2027",
    untersuchte_gebaeude: 40,
    gebaeude_mit_weniger_sonne: 1,
    am_staerksten_betroffen: [
      {
        name: "Ring 1",
        sonnenstunden_heute: 8,
        sonnenstunden_mit_entwurf: 4.5,
        verlust_stunden: 3.5,
        fassade_mit_verlust_m2: 120,
        schatten_am_groessten_um: "10:20",
      },
    ],
  });
  expect(first.schattenwurf_auf_ebenem_boden).toMatchObject({
    um: "00:00",
    hinweis: "Die Sonne steht unter dem Horizont.",
  });
  expect(notesOf(answer)).toContain("Kein Nachweis nach DIN EN 17037");
  expect(notesOf(answer)).toContain("nicht alle Gebäude geladen");
});

test("without a body nothing is measured against the city, and that is said", () => {
  const surfaces = { ...FIGURES, stands: false, area: null, near: [] };
  const answer = designAnswer([one(surfaces)], {
    ...ASKED,
    shadow: { day: "2027-06-21", minutes: 720 },
  });
  const first = firstOf(answer);
  expect(first.masse).toMatchObject({ hoehe_m: 48 });
  for (const key of ["schattenwurf_auf_ebenem_boden", "naechste_gebaeude"]) {
    expect(first[key]).toBeUndefined();
  }
  expect(notesOf(answer)).toContain("ohne Baukörper");
  // walls without a roof have neighbours and a shadow, and no area
  const walls = designAnswer([one({ ...FIGURES, area: null })], ASKED);
  expect(firstOf(walls).naechste_gebaeude).toHaveLength(2);
  expect(notesOf(walls)).toContain("kein Dach");
});

test("variants stand side by side, subtracted here", () => {
  const line = {
    name: "Dom",
    distance: 900,
    today: 10,
    withDesign: 10,
    lost: 0,
  };
  const low = shaded({ height: 12, area: 1600 });
  const answer = designAnswer(
    [
      { mark: "A", shown: false, figures: shaded(), sight: [line] },
      {
        mark: "B",
        shown: true,
        figures: {
          ...low,
          shade: low.shade && { ...low.shade, losing: 0, buildings: [] },
        },
        sight: [{ ...line, withDesign: null, lost: 30 }],
      },
    ],
    { ...ASKED, left: 2 }
  );
  expect(answer.vergleich).toEqual([
    {
      variante: "B gegenüber A",
      hoehe_m: -36,
      grundflaeche_von_oben_m2: 1200,
      gebaeude_mit_weniger_sonne: -1,
      groesster_verlust_stunden: -3.5,
      wahrzeichen_schlechter_zu_sehen: 1,
    },
  ]);
  expect(notesOf(answer)).toContain("2 weitere Varianten");
});

test("the moment asked for is a day and a time there are", () => {
  expect(askedMoment({}, 2027)).toEqual({ day: "2027-03-21", minutes: 720 });
  expect(askedMoment({ datum: "2028-02-29", uhrzeit: "9:05" }, 2027)).toEqual({
    day: "2028-02-29",
    minutes: 545,
  });
  expect(askedMoment({ datum: "2027-02-29" }, 2027)).toBeNull();
  expect(askedMoment({ uhrzeit: "24:00" }, 2027)).toBeNull();
});
