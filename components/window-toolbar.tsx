"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { XpIcon } from "@/components/xp-icon";

/** The Back, Forward and address row of a page window. */
export function WindowToolbar({ address }: { address: React.ReactNode }) {
  const router = useRouter();
  return (
    <div className="window-toolbar">
      <div className="toolbar-buttons">
        <button onClick={() => router.back()} type="button"><XpIcon name="back" size={22} /><span>Back</span></button>
        <button aria-label="Forward" onClick={() => router.forward()} title="Forward" type="button"><XpIcon name="forward" size={22} /></button>
        <i aria-hidden="true" />
        <Link href="/search" prefetch={false}><XpIcon name="search" size={20} /><span>Search</span></Link>
        <Link href="/library" prefetch={false}><XpIcon name="library" size={20} /><span>Library</span></Link>
      </div>
      <div className="address-bar"><span>Address</span><div>{address}</div></div>
    </div>
  );
}
