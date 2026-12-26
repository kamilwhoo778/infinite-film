import { expect, test } from "vitest";
import { pieces } from "./scratch";

const bytes = (...n: number[]) => new Uint8Array(n) as Uint8Array<ArrayBuffer>;

test("pieces join in order and later writes patch earlier bytes", async () => {
  const file = pieces();
  const w = file.writable.getWriter();
  await w.write({ type: "write", data: bytes(0, 0, 1, 2), position: 0 });
  await w.write({ type: "write", data: bytes(3, 4, 5), position: 4 });
  await w.write({ type: "write", data: bytes(9, 9), position: 0 });
  await w.write({ type: "write", data: bytes(7, 8, 6), position: 6 });
  await w.close();
  const blob = await file.finish("video/mp4");
  expect(blob.type).toBe("video/mp4");
  expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([
    9, 9, 1, 2, 3, 4, 7, 8, 6,
  ]);
});

test("a gap is an error, never a silently broken file", async () => {
  const w = pieces().writable.getWriter();
  await expect(
    w.write({ type: "write", data: bytes(1), position: 5 }),
  ).rejects.toThrow("Gap");
});
