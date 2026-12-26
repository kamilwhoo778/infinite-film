import type { StreamTargetChunk } from "mediabunny";

/**
 * Where a finished video is written while it is being encoded. iPadOS ends a
 * tab that uses too much memory, so the file goes to private disk storage
 * (OPFS) in small pieces. Browsers without it get a list of Blob pieces.
 */
export type Scratch = {
  writable: WritableStream<StreamTargetChunk>;
  finish: (type: string) => Promise<Blob>;
  discard: () => Promise<void>;
};
const PREFIX = "export-";
const STALE = 60 * 60 * 1000;

/** Removes finished exports from earlier visits. */
export async function sweep(now = Date.now()) {
  try {
    const root = await navigator.storage.getDirectory();
    const names: string[] = [];
    for await (const name of (
      root as unknown as { keys(): AsyncIterable<string> }
    ).keys())
      if (name.startsWith(PREFIX)) names.push(name);
    for (const name of names)
      if (now - Number(name.slice(PREFIX.length)) > STALE)
        await root.removeEntry(name).catch(() => {});
  } catch {
    // Private browsing has no disk storage. Nothing to clean up.
  }
}

async function onDisk(): Promise<Scratch | undefined> {
  let worker: Worker | undefined;
  try {
    const root = await navigator.storage.getDirectory();
    const name = PREFIX + Date.now();
    const disk = new Worker(new URL("./disk.worker.ts", import.meta.url), {
      type: "module",
    });
    worker = disk;
    const ask = (message: object, transfer: Transferable[] = []) =>
      new Promise<void>((resolve, reject) => {
        disk.onmessage = ({ data }) =>
          data.error ? reject(Error(data.error)) : resolve();
        disk.onerror = () => reject(Error("Storage stopped"));
        disk.postMessage(message, transfer);
      });
    await ask({ type: "open", name });
    return {
      // A stream runs one write at a time, so each answer belongs to its write.
      writable: new WritableStream<StreamTargetChunk>({
        write: ({ data, position }) =>
          ask({ type: "write", data, position }, [data.buffer]),
        close: () => ask({ type: "close" }),
      }),
      finish: async (type) => {
        disk.terminate();
        const file = await (await root.getFileHandle(name)).getFile();
        return new Blob([file], { type });
      },
      discard: async () => {
        disk.terminate();
        await root.removeEntry(name).catch(() => {});
      },
    };
  } catch {
    worker?.terminate();
    return;
  }
}

/** Joins pieces written in order; later writes to earlier bytes are patches. */
export function pieces(): Scratch {
  let parts: Blob[] = [],
    size = 0;
  return {
    writable: new WritableStream<StreamTargetChunk>({
      write({ data, position }) {
        if (position > size) throw Error("Gap in the exported file");
        if (position === size) parts.push(new Blob([data]));
        else {
          const all = new Blob(parts);
          parts = [
            all.slice(0, position),
            new Blob([data]),
            all.slice(Math.min(size, position + data.byteLength)),
          ];
        }
        size = Math.max(size, position + data.byteLength);
      },
    }),
    finish: async (type) => new Blob(parts, { type }),
    discard: async () => {
      parts = [];
    },
  };
}

let previous: Scratch | undefined;
/** Starts a new file. The one before it has been handed over, so it goes. */
export async function scratch() {
  await previous?.discard();
  return (previous = (await onDisk()) ?? pieces());
}
