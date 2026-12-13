"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpenCheck,
  Building2,
  Camera,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings,
  ShieldAlert,
  ShoppingBag,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth/session";
import { Badge } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

const DAILY_OPS_NAV: NavItem[] = [
  { href: "/", label: "Ringkasan HPP", shortLabel: "Beranda", icon: LayoutDashboard },
  { href: "/struk", label: "Nota Suplier", shortLabel: "Nota", icon: ReceiptText },
  { href: "/bahan", label: "Stok Bahan", shortLabel: "Bahan", icon: Package },
  { href: "/menu", label: "Resep & Harga", shortLabel: "Resep", icon: BookOpenCheck },
  { href: "/penjualan", label: "Penjualan", shortLabel: "Jualan", icon: ShoppingBag },
];

const ADMIN_NAV: NavItem[] = [
  {
    href: "/pengaturan",
    label: "Usaha & Langganan",
    shortLabel: "Pengaturan",
    icon: Settings,
  },
];

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        mobileTriggerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  async function handleLogout() {
    await fetch("/api/auth/me", { method: "DELETE" });
    router.push("/masuk");
    router.refresh();
  }

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  }

  const mobilePrimaryTabs = DAILY_OPS_NAV.slice(0, 4);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 pb-20 md:pb-0">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-emerald-700 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>

      <header className="sticky top-0 z-30 border-b border-slate-300 bg-white shadow-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2.5 min-w-0 rounded-lg py-1 pr-2"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-700 font-mono text-sm font-bold text-white">
                HP
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 leading-none">
                    HPPin
                  </span>
                  <Badge tone={user.role === "OWNER" ? "success" : "info"}>
                    {user.role}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs font-medium text-slate-600 truncate max-w-[160px] sm:max-w-xs">
                  {user.tenantName}
                </p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/struk/upload"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 active:bg-emerald-900"
            >
              <Camera className="h-4 w-4" aria-hidden={true} />
              <span>Scan Nota</span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Keluar dari akun"
              className="hidden sm:inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-500 bg-white text-slate-700 hover:bg-slate-100 active:bg-slate-200"
            >
              <LogOut className="h-4 w-4" aria-hidden={true} />
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1">
        <aside
          aria-label="Menu samping desktop"
          className={cn(
            "hidden md:flex md:shrink-0 md:flex-col md:border-r md:border-slate-300 md:bg-white md:p-3 transition-[width] duration-150",
            collapsed ? "md:w-20" : "md:w-64"
          )}
        >
          <div className="flex items-center justify-between px-2 pb-2">
            {!collapsed && (
              <span className="text-xs font-bold text-slate-600">
                Operasional Dapur
              </span>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Bentangkan navigasi samping" : "Ciutkan navigasi samping"}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden={true} />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden={true} />
              )}
            </button>
          </div>

          <nav aria-label="Menu operasional" className="space-y-1">
            {DAILY_OPS_NAV.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                    collapsed ? "justify-center" : "",
                    active
                      ? "bg-emerald-50 text-emerald-800 font-bold ring-1 ring-emerald-700/40"
                      : "text-slate-700 font-medium hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden={true} />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}
          </nav>

          <div className="my-3 receipt-rule" />

          {!collapsed && (
            <span className="px-2 pb-1.5 text-xs font-bold text-slate-600">
              Administrasi SaaS
            </span>
          )}

          <nav aria-label="Menu administrasi" className="space-y-1">
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                    collapsed ? "justify-center" : "",
                    active
                      ? "bg-emerald-50 text-emerald-800 font-bold ring-1 ring-emerald-700/40"
                      : "text-slate-700 font-medium hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden={true} />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
            })}

            {user.isSuperAdmin && (
              <Link
                href="/superadmin"
                aria-current={isActive("/superadmin") ? "page" : undefined}
                aria-label={collapsed ? "Backoffice Platform" : undefined}
                title={collapsed ? "Backoffice Platform" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                  collapsed ? "justify-center" : "",
                  isActive("/superadmin")
                    ? "bg-slate-900 text-white font-bold"
                    : "text-slate-700 font-medium hover:bg-slate-100 hover:text-slate-900"
                )}
              >
                <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden={true} />
                {!collapsed && <span>Backoffice Platform</span>}
              </Link>
            )}
          </nav>

          {!collapsed && (
            <div className="mt-auto rounded-xl border border-slate-300 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-900">
                <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
                <span className="truncate">{user.fullName}</span>
              </div>
              <div className="truncate text-slate-600">{user.email}</div>
            </div>
          )}
        </aside>

        <div className="flex flex-1 flex-col min-w-0">
          <main
            id="main-content"
            className="flex-1 px-4 py-5 sm:px-6 lg:px-8 max-w-full overflow-x-hidden"
          >
            {children}
          </main>

          <footer className="border-t border-slate-200 bg-white px-4 py-4 text-xs text-slate-600 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>HPPin Indonesia: Buku Kas HPP & Stok Kuliner</span>
              <div className="flex flex-wrap gap-4">
                <Link href="/ketentuan" className="font-medium text-slate-700 underline hover:text-slate-900">
                  Syarat Layanan
                </Link>
                <Link href="/privasi" className="font-medium text-slate-700 underline hover:text-slate-900">
                  Kebijakan Privasi
                </Link>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi lengkap"
          className="fixed inset-0 z-40 flex flex-col justify-end bg-slate-900/50 md:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMobileMenuOpen(false);
            }
          }}
        >
          <div className="rounded-t-2xl border-t border-slate-300 bg-white p-4 pb-8 shadow-lg space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-sm font-bold text-slate-900">{user.fullName}</p>
                <p className="text-xs text-slate-600">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  mobileTriggerRef.current?.focus();
                }}
                aria-label="Tutup menu"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-400 text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden={true} />
              </button>
            </div>

            <div className="grid gap-1.5">
              <Link
                href="/penjualan"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
              >
                <ShoppingBag className="h-5 w-5" aria-hidden={true} />
                Rekap Penjualan & CSV
              </Link>
              <Link
                href="/pengaturan"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Settings className="h-5 w-5" aria-hidden={true} />
                Pengaturan Usaha, Tim & Paket
              </Link>
              {user.isSuperAdmin && (
                <Link
                  href="/superadmin"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
                >
                  <ShieldAlert className="h-5 w-5" aria-hidden={true} />
                  Backoffice Platform
                </Link>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-rose-700 hover:bg-rose-50"
              >
                <LogOut className="h-5 w-5" aria-hidden={true} />
                Keluar dari Akun
              </button>
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Navigasi utama bawah"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-300 bg-white md:hidden"
      >
        <div className="grid grid-cols-5 h-16 px-1">
          {mobilePrimaryTabs.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg text-xs",
                  active
                    ? "text-emerald-800 font-bold bg-emerald-50/80"
                    : "text-slate-600 font-medium"
                )}
              >
                <Icon className="h-5 w-5" aria-hidden={true} />
                <span>{item.shortLabel}</span>
              </Link>
            );
          })}
          <button
            ref={mobileTriggerRef}
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-label="Buka menu lainnya"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className={cn(
              "flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg text-xs",
              mobileMenuOpen ||
                isActive("/penjualan") ||
                isActive("/pengaturan") ||
                isActive("/superadmin")
                ? "text-emerald-800 font-bold bg-emerald-50/80"
                : "text-slate-600 font-medium"
            )}
          >
            <MenuIcon className="h-5 w-5" aria-hidden={true} />
            <span>Lainnya</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
