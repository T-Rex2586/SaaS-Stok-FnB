const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const jakartaDateFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const jakartaDateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatRupiah(amount: number): string {
  return idrFormatter.format(Math.round(amount)).replace(/\u00a0/g, "");
}

export function formatTanggalWIB(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return jakartaDateFormatter.format(d);
}

export function formatWaktuWIB(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return `${jakartaDateTimeFormatter.format(d)} WIB`;
}

export function milliToRupiah(milli: bigint | number): number {
  const num = typeof milli === "bigint" ? Number(milli) : milli;
  return Math.round(num / 1000);
}

export function rupiahToMilli(rupiah: number): bigint {
  return BigInt(Math.round(rupiah * 1000));
}

export function toJsonSafe<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v))
  );
}

