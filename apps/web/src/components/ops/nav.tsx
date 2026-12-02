"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/lib/format";

export interface OpsNavGroup {
  title: string | null;
  items: Array<{ href: string; label: string }>;
}

function isActive(pathname: string, href: string): boolean {
  if (href === "/ops") return pathname === "/ops";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Sidebar navigation. The groups are already filtered on the server to what this staff member's roles can reach. */
export function OpsNav({ groups, onDark = true }: { groups: OpsNavGroup[]; onDark?: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Operations" className="space-y-5">
      {groups.map((group) => (
        <div key={group.title ?? "top"}>
          {group.title ? (
            <p className={cx("mb-1.5 px-3 font-display text-[0.6875rem] font-bold uppercase tracking-[0.12em]", onDark ? "text-white/55" : "text-muted-ink")}>
              {group.title}
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex min-h-[40px] items-center rounded-md px-3 text-[0.9375rem] font-semibold no-underline",
                      onDark
                        ? active
                          ? "bg-lime text-ink"
                          : "text-white/90 hover:bg-white/10"
                        : active
                          ? "bg-lavender text-ink"
                          : "text-ink hover:bg-grape-wash",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
