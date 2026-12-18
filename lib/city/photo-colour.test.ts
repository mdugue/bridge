import { expect, test } from "bun:test";
import { withPhotoColour } from "./photo-colour";

test("the photos' colour goes on every Building they read", () => {
  const lut = withPhotoColour(
    { mapped: { colour: "#ffffff" }, plain: { levels: 4 } },
    { buildings: { mapped: "#aa8866", plain: "#aa8866", new: "#557799" } }
  );
  expect(lut?.mapped).toEqual({ colour: "#ffffff", photoColour: "#aa8866" });
  expect(lut?.plain).toEqual({ levels: 4, photoColour: "#aa8866" });
  expect(lut?.new).toEqual({ photoColour: "#557799" });
  const none = { a: { levels: 2 } };
  expect(withPhotoColour(none, { buildings: {} })).toBe(none);
});
