/** Writes one file in the browser's private storage. Works from Safari 15.2. */
type Handle = {
  write(data: Uint8Array, at: { at: number }): number;
  flush(): void;
  close(): void;
};
let handle: Handle | undefined;

self.onmessage = async ({ data: d }) => {
  try {
    if (d.type === "open") {
      const root = await navigator.storage.getDirectory();
      const file = await root.getFileHandle(d.name, { create: true });
      handle = await (
        file as unknown as { createSyncAccessHandle(): Promise<Handle> }
      ).createSyncAccessHandle();
    } else if (d.type === "write") {
      if (handle!.write(d.data, { at: d.position }) !== d.data.byteLength)
        throw Error("Storage is full");
    } else {
      handle?.flush();
      handle?.close();
      handle = undefined;
    }
    self.postMessage({});
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
