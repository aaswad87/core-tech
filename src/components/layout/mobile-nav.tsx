"use client";

import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { HIRING_REQUEST_HREF, JOBS_HREF, siteConfig, type NavItem } from "@/config/site";

export function MobileNav({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon-lg" className="text-white hover:bg-white/10 hover:text-white lg:hidden" aria-label="Open menu">
          <MenuIcon className="size-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-[85%] max-w-xs">
        <SheetHeader className="border-b border-border">
          <SheetTitle asChild>
            <div>
              <Logo />
            </div>
          </SheetTitle>
          <SheetDescription>{siteConfig.tagline}</SheetDescription>
        </SheetHeader>
        <div className="grid gap-2 px-4">
          <Button asChild size="lg" className="h-12 rounded-full bg-gradient-to-r from-brand-400 to-teal text-base font-semibold text-night hover:opacity-95">
            <Link href={HIRING_REQUEST_HREF} onClick={() => setOpen(false)}>
              Hire talent
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="h-12 rounded-full text-base">
            <Link href={JOBS_HREF} onClick={() => setOpen(false)}>
              View jobs
            </Link>
          </Button>
        </div>
        <nav aria-label="Mobile" className="px-2">
          <ul className="flex flex-col">
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-3 py-3 text-base font-medium text-foreground hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
