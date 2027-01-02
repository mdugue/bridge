import { afterAll, expect, test } from "bun:test";
import { Document, WebIO } from "@gltf-transform/core";
import { BoxGeometry, Group } from "three/webgpu";
import type { DesignTier } from "@/lib/city/design-budget";
import { stopBvhWorker } from "./bvh-client";
import "./collision";
import { createDesignLayer } from "./design-layer";
import type { DesignStatus } from "./design-layer";

afterAll(stopBvhWorker);

/** A box `size` m wide, without a place of its own. */
async function box(name: string, size = 10): Promise<File> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const geometry = new BoxGeometry(size, size, size);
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
    compile: async () => {
      await Promise.resolve();
    },
    footprintsIn: () => new Map(),
    footprintsSettled: async () => {
      await Promise.resolve();
    },
    changed: () => {},
    reserve: () => {},
    report: (status) => {
      said.push(status);
    },
  });
  return {
    design,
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
  const { design, standing } = layer("mobile");
  design.setFamily(["a.glb", "b.glb"]);
  await design.load([await box("a.glb")]);
  expect(await design.prepare([await box("b.glb")])).toBeNull();
  await design.load([await box("b.glb")]);
  expect(standing()).toEqual(["b.glb"]);
  expect(design.designs()).toHaveLength(1);
  design.dispose();
});
