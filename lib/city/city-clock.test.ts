/** The city's clock: a date reads with a four-digit year. */
import { expect, test } from "bun:test";
import { cityClock, instantAt } from "./city-clock";

test("an early year keeps four digits and survives a change of the time", () => {
  const early = instantAt(new Date(), {
    datum: "0929-06-21",
    uhrzeit: "12:00",
  });
  expect(cityClock(early).datum).toBe("0929-06-21");
  const later = instantAt(early, { uhrzeit: "13:00" });
  expect(cityClock(later)).toEqual({ datum: "0929-06-21", uhrzeit: "13:00" });
});
