/** data: URL для встроенных изображений письма (без сети). */
export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as number[]);
  }
  return 'data:' + mime + ';base64,' + btoa(binary);
}

export function attachmentBytes(content: ArrayBuffer | Uint8Array | string, encoding: string | undefined): Uint8Array<ArrayBuffer> | null {
  if (typeof content === 'string') {
    if (encoding === 'base64') {
      try {
        const bin = atob(content);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      } catch {
        return null;
      }
    }
    return new TextEncoder().encode(content) as Uint8Array<ArrayBuffer>;
  }
  return content instanceof Uint8Array ? (content as Uint8Array<ArrayBuffer>) : new Uint8Array(content);
}
