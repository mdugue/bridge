import { expect, test } from "bun:test";
import { rankView } from "./ask-rank";

test("a ranking's result becomes bars with a caption; anything else none", () => {
  const view = rankView({
    was: "bruecken",
    nach: "laenge",
    umkreis_m: 600,
    rangfolge: [
      { platz: 1, name: "Albertbrücke", wert: 321, x: 1, y: 2 },
      { platz: 2, name: "kaputt" },
    ],
  });
  expect(view?.caption).toBe("Brücken nach Länge, im Umkreis von 600 m");
  expect(view?.rows.map((r) => r.name)).toEqual(["Albertbrücke"]);
  expect(rankView({ was: "baeume", nach: "alter", rangfolge: [] })).toBeNull();
  expect(rankView({ anzahl: 3 })).toBeNull();
  expect(rankView(undefined)).toBeNull();
});
