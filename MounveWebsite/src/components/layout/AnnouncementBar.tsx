import { site } from "@/lib/site";

/** Configurable via NEXT_PUBLIC_ANNOUNCEMENT. Hidden when unset — never invent promotional claims. */
export function AnnouncementBar() {
  if (!site.announcement) return null;
  return (
    <aside className="announcement" aria-label="Store announcement">
      {site.announcement}
    </aside>
  );
}
