/** Reads a fetch Response body, stopping as soon as it passes `max` bytes (declared or streamed). Null when too large. */
export async function readCappedBytes(res: Response, max: number): Promise<Buffer | null> {
  if (Number(res.headers.get("content-length") ?? 0) > max) return null;
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function readCappedResponse(res: Response, max: number): Promise<string | null> {
  return (await readCappedBytes(res, max))?.toString("utf8") ?? null;
}
