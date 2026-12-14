import { describe, expect, test } from "bun:test";
import {
  parseAskSelection,
  sameSelection,
  selectionQuestions,
} from "./ask-selection";

describe("the selection a question carries", () => {
  test("is checked: a known kind, short words, whole metres", () => {
    expect(
      parseAskSelection({
        art: "Gebäude",
        id: "DESN_1",
        name: "Haus",
        x: 1.6,
        y: 2.2,
      })
    ).toEqual({ art: "Gebäude", id: "DESN_1", name: "Haus", x: 2, y: 2 });
    expect(parseAskSelection({ art: "Rakete", x: 1, y: 2 })).toBeUndefined();
    expect(parseAskSelection({ art: "Baum", name: "a\\nb", x: 1 })).toEqual({
      art: "Baum",
      name: "a\\nb",
    });
    expect(parseAskSelection({ art: "Baum", name: "a\nb" })).toEqual({
      art: "Baum",
    });
    expect(parseAskSelection("Gebäude")).toBeUndefined();
  });

  test("the same thing picked anew is the same; the card offers questions by kind", () => {
    expect(
      sameSelection(
        { art: "Gebäude", id: "a", x: 1, y: 1 },
        { art: "Gebäude", id: "a", x: 9, y: 9 }
      )
    ).toBe(true);
    expect(
      sameSelection({ art: "Baum", x: 1, y: 1 }, { art: "Baum", x: 2, y: 3 })
    ).toBe(true);
    expect(
      sameSelection({ art: "Baum", x: 1, y: 1 }, { art: "Baum", x: 9, y: 1 })
    ).toBe(false);
    expect(selectionQuestions({ art: "Denkmal" })[0]).toBe(
      "Wer oder was ist das?"
    );
  });
});
