import { afterAll, expect, test } from "bun:test";
import { Document, WebIO } from "@gltf-transform/core";
import { BoxGeometry, Group } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import { placementFile } from "@/lib/city/design-placement";
import type { DesignTier } from "@/lib/city/design-budget";
import { stopBvhWorker } from "./bvh-client";
import "./collision";
import { createDesignLayer } from "./design-layer";
import type { DesignStatus } from "./design-layer";

afterAll(stopBvhWorker);

/** A box `size` m wide, its foot `deep` m under its ±0, without a place of
 *  its own. */
async function box(name: string, size = 10, deep = 0): Promise<File> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const geometry = new BoxGeometry(size, size, size);
  geometry.translate(0, size / 2 - deep, 0);
  const prim = doc
    .createPrimitive()
    .setAttribute(
      "POSITION",
      doc
        .createAccessor()
        .setType("VEC3")
        .setArray(new Float32Array(geometry.getAttribute("position").array))
        .setBuffer(buffer)
    )
    .setIndices(
      doc
        .createAccessor()
        .setType("SCALAR")
        .setArray(new Uint16Array(geometry.getIndex()?.array ?? []))
        .setBuffer(buffer)
    );
  doc
    .createScene()
    .addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return new File([await new WebIO().writeBinary(doc)], name);
}

/** The layer over flat ground, its designs in `city`. */
function layer(tier: DesignTier = "desktop") {
  const city = new Group();
  const said: (DesignStatus | null)[] = [];
  const held: number[] = [];
  const design = createDesignLayer({
    parent: city,
    offset: { cx: 0, cy: 0 },
    epsg: 25_833,
    tier,
    heightAt: () => 100,
    beyondSite: () => 0,
    capGround: () => {},
    pose: () => ({
      epsgX: 0,
      epsgY: 0,
      groundZ: 100,
      heading: 0,
      pitch: 0,
      eyeHeight: 1.7,
    }),
    compile: async (object: Object3D) => {
      held.push(city.children.filter((c) => c !== object).length);
      await Promise.resolve();
    },
    footprintsIn: () => new Map(),
    footprintsSettled: async () => {
      await Promise.resolve();
    },
    changed: () => {},
    edited: () => {},
    reserve: () => {},
    report: (status) => {
      said.push(status);
    },
  });
  return {
    design,
    /** how many others stood in the city as each was built */
    held,
    /** the designs' names in the city */
    standing: () => city.children.map((c) => c.name.replace("design:", "")),
    said,
  };
}

test("a kept variant follows the plot the one in the city is moved to", async () => {
  const { design } = layer();
  await design.load([await box("a.glb")]);
  design.setFamily(["a.glb", "b.glb"]);
  expect(await design.prepare([await box("b.glb")])).toMatchObject({
    size: [10, 10, 10],
  });
  design.setPlacement({ east: 500, north: 300 });
  const [a, b] = design.designs();
  expect([a.name, b.name]).toEqual(["a.glb", "b.glb"]);
  expect(b.mesh.position.toArray()).toEqual(a.mesh.position.toArray());
  design.dispose();
});

test("a file read again takes the place of the one of its name", async () => {
  const { design, standing } = layer();
  design.setFamily(["a.glb", "b.glb"]);
  await design.load([await box("a.glb", 10)]);
  await design.load([await box("a.glb", 20)]);
  expect(standing()).toEqual(["a.glb"]);
  expect(design.designs()).toHaveLength(1);
  expect(design.status()?.size).toEqual([20, 20, 20]);
  design.dispose();
});

test("under today's city a switch in the panel brings no design back", async () => {
  const { design, standing, said } = layer();
  await design.load([await box("a.glb")]);
  design.setShown(false);
  design.setReplaceExisting(false);
  expect(standing()).toEqual([]);
  expect(said.at(-1)).toMatchObject({ replaceExisting: false, shown: false });
  design.dispose();
});

test("a phone keeps none beside the one in the city", async () => {
  const { design, held, standing } = layer("mobile");
  design.setFamily(["a.glb", "b.glb"]);
  await design.load([await box("a.glb")]);
  expect(await design.prepare([await box("b.glb")])).toBeNull();
  await design.load([await box("b.glb")]);
  expect(standing()).toEqual(["b.glb"]);
  expect(design.designs()).toHaveLength(1);
  // the one before went before the next was built
  expect(held).toEqual([0, 0]);
  design.dispose();
});

test("a variant with a cellar stands on the same ground, not on its foot", async () => {
  const { design } = layer();
  await design.load([await box("a.glb")]);
  design.setFamily(["a.glb", "b.glb"]);
  await design.prepare([await box("b.glb", 10, 6)]);
  const [a, b] = design.designs();
  expect([a.mesh.position.y, b.mesh.position.y]).toEqual([100, 94]);
  await design.show("b.glb");
  expect(design.status()?.placement.base).toBe(94);
  await design.show("a.glb");
  expect(design.status()?.placement.base).toBe(100);
  design.dispose();
});

test("a refused placement file is told, the design stands all the same", async () => {
  const { design, standing } = layer();
  const wrong = new File(
    [
      placementFile(
        { base: 3, east: 1, north: 2, rotation: 0 },
        25_832,
        "a.glb"
      ),
    ],
    "a.lage.json"
  );
  expect(await design.load([await box("a.glb"), wrong])).toMatch(/25832/u);
  expect(standing()).toEqual(["a.glb"]);
  design.setFamily(["a.glb", "b.glb"]);
  const read = await design.prepare([await box("b.glb"), wrong]);
  expect(read?.refused).toMatch(/25832/u);
  design.dispose();
});
