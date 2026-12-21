export type ShareResult = 'shared' | 'cancelled' | 'downloaded' | 'needs-tap';

/** Opens the share sheet with a file, or downloads it where sharing files is not supported. */
export async function shareFile(file: File): Promise<ShareResult> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      const name = (error as DOMException).name;
      if (name === 'AbortError') return 'cancelled';
      // Building the file took longer than iOS allows after a tap, so it needs a fresh one.
      if (name === 'NotAllowedError') return 'needs-tap';
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}

export const jsonFile = (name: string, data: unknown) =>
  new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });

export const safeFileName = (name: string) => name.replace(/[^\p{L}\p{N}\-_. ]+/gu, '').trim().replace(/\s+/g, '-') || 'program';
