/**
 * Batas waktu keras untuk operasi async yang mungkin menggantung (panggilan
 * jaringan SDK pihak ketiga yang tak punya deadline bawaan). SDK-agnostik.
 */
export function withDeadline<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer)) as Promise<T>;
}
