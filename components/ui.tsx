import Image from "next/image";
import Link from "next/link";
import { Disc3, Music2, User } from "lucide-react";

import { Window } from "@/components/window";
import { WindowToolbar } from "@/components/window-toolbar";
import { iconFor, XpIcon, type IconName } from "@/components/xp-icon";
import { entityHref, formatNumber, formatRelativeDate } from "@/lib/format";
import type { EntityItem, RecentPlay } from "@/lib/data";

/** Title bar, optional information strip and window buttons around a section.
 * Pass `title` here, or put a SectionHeader first in the children. */
export function Surface({
  children,
  className = "",
  title,
  detail,
  href,
  icon,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  detail?: string;
  href?: string;
  icon?: IconName;
}) {
  return (
    <Window className={className}>
      {title ? <SectionHeader detail={detail} href={href} icon={icon} title={title} /> : null}
      {children}
    </Window>
  );
}

export function SectionHeader({
  title,
  detail,
  href,
  icon,
}: {
  title: string;
  detail?: string;
  href?: string;
  icon?: IconName;
}) {
  return (
    <div className="section-header">
      <div className="title-bar"><XpIcon name={icon ?? iconFor(title)} /><h2>{title}</h2></div>
      {detail || href ? (
        <div className="window-strip">
          {detail ? <p>{detail}</p> : null}
          {href ? <Link href={href}>View all</Link> : null}
        </div>
      ) : null}
    </div>
  );
}

/** The main window of a page, with a toolbar and an address bar. */
export function PageWindow({
  title,
  icon,
  address,
  home = false,
  className = "",
  children,
}: {
  title: string;
  icon: IconName;
  address: React.ReactNode;
  home?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Window className={`page-window ${className}`.trim()} home={home} page>
      <div className="section-header">
        <div className="title-bar"><XpIcon name={icon} /><span>{title}</span></div>
        <WindowToolbar address={address} />
      </div>
      {children}
    </Window>
  );
}

export function PageHeader({
  windowTitle,
  icon,
  title,
  description,
  action,
  children,
}: {
  windowTitle: string;
  icon: IconName;
  title: string;
  description?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <PageWindow address={`C:\\Music\\${windowTitle}`} icon={icon} title={windowTitle}>
      <header className="page-header">
        <XpIcon name={icon} size={48} />
        <div>
          <h1>{title}</h1>
          {description ? <p className="page-description">{description}</p> : null}
        </div>
        {action ? <div className="page-action">{action}</div> : null}
      </header>
      {children}
    </PageWindow>
  );
}

export function StatTile({
  label,
  value,
  detail,
  // Track and artist names need a smaller size than a play count does. At the
  // shared numeric size they clamp to two cramped lines and leave the row of
  // tiles visibly ragged next to the figures they sit beside.
  tone = "numeric",
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "numeric" | "text";
}) {
  return (
    <div className="stat-tile" data-tone={tone}>
      <span>{label}</span>
      {/* The value is clamped, so keep the full text reachable. */}
      <strong title={value}>{value}</strong>
      {detail ? <small>{detail}</small> : null}
    </div>
  );
}

export function Artwork({
  src,
  kind = "track",
  size = 48,
  loading,
  priority = false,
}: {
  src?: string | null;
  kind?: "artist" | "album" | "track";
  size?: number;
  loading?: "eager" | "lazy";
  priority?: boolean;
}) {
  if (src) {
    return (
      <Image
        alt=""
        className={kind === "artist" ? "artwork round" : "artwork"}
        height={size}
        // `priority` already implies eager loading, and passing both makes
        // next/image warn.
        loading={priority ? undefined : loading}
        priority={priority}
        sizes={`${size}px`}
        src={src}
        width={size}
      />
    );
  }

  const Icon = kind === "artist" ? User : kind === "album" ? Disc3 : Music2;
  return (
    <span
      className={kind === "artist" ? "artwork artwork-placeholder round" : "artwork artwork-placeholder"}
      style={{ height: size, width: size }}
    >
      <Icon aria-hidden="true" size={Math.max(16, size * 0.38)} strokeWidth={1.5} />
    </span>
  );
}

export function EntityList({
  items,
  kind,
  valueLabel = "plays",
  itemHref,
}: {
  valueLabel?: string;
  itemHref?: (item: EntityItem) => string;
  items: EntityItem[];
  kind: "artist" | "album" | "track";
}) {
  return (
    <div className="entity-list">
      {items.map((item, index) => (
        <Link
          className="entity-row"
          href={itemHref ? itemHref(item) : entityHref(kind, item.name, item.id)}
          key={`${item.id ?? item.name}-${item.secondary ?? ""}`}
        >
          <span className="rank">{index + 1}.</span>
          <Artwork kind={kind} src={item.imageUrl} />
          <span className="entity-copy">
            <strong>{item.name}</strong>
            {item.secondary ? <small>{item.secondary}</small> : null}
          </span>
          <span className="play-count">{formatNumber(item.plays)} {valueLabel}</span>
        </Link>
      ))}
    </div>
  );
}

export function RecentList({ items }: { items: RecentPlay[] }) {
  return (
    <div className="entity-list">
      {items.map((item, index) => (
        <Link
          className="entity-row"
          href={entityHref("track", item.trackName, item.spotifyId)}
          key={`${item.playedAt}-${index}`}
        >
          <Artwork src={item.imageUrl} />
          <span className="entity-copy">
            <strong>{item.trackName}</strong>
            <small>{item.artistName}</small>
          </span>
          <span className="play-count">{formatRelativeDate(item.playedAt)}</span>
        </Link>
      ))}
    </div>
  );
}

export function SegmentedControl({
  items,
  active,
}: {
  items: Array<{ label: string; href: string; value: string }>;
  active: string;
}) {
  return (
    <nav className="segmented" aria-label="View options">
      {items.map((item) => (
        <Link
          aria-current={active === item.value ? "page" : undefined}
          data-active={active === item.value || undefined}
          href={item.href}
          key={item.value}
          prefetch={false}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty-state">
      <Music2 aria-hidden="true" size={22} strokeWidth={1.5} />
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}
