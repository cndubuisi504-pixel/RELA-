"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavItem {
  label: string;
  href: string;
  icon?: string;
}

const navItems: NavItem[] = [
  { label: "Overview", href: "/partners/dashboard" },
  { label: "Clients", href: "/partners/clients" },
  { label: "Websites", href: "/partners/projects" },
  { label: "API Keys", href: "/partners/api-keys" },
  { label: "Wallet", href: "/partners/wallet" },
  { label: "Logs", href: "/partners/logs" },
  { label: "Docs", href: "/partners/docs" },
];

export function AgencyNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Agency navigation"
      className="relative flex items-center border-t border-line/60 bg-surface/80"
    >
      <div className="container-x flex w-full items-center gap-1.5 overflow-x-auto py-2 text-[13px] no-scrollbar -mx-1 px-4 sm:mx-0">
        {navItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/partners/dashboard" && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              className={[
                "whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-all min-h-[38px] flex items-center shrink-0",
                isActive
                  ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs font-semibold"
                  : "text-ink-2 hover:bg-surface-2 hover:text-ink active:scale-95",
              ].join(" ")}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
