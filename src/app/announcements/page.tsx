import { getLocale, getTranslations } from "next-intl/server";
import { Shell } from "@/components/Header";
import { listAnnouncements } from "@/db/announcements";
import { can } from "@/domain/roles";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { AnnouncementForm } from "./AnnouncementForm";
import { AnnouncementItem } from "./AnnouncementItem";
import { MarkRead } from "./MarkRead";

export default async function AnnouncementsPage() {
  const user = await requireUser();
  const [t, locale, items] = await Promise.all([getTranslations("Announcements"), getLocale(), listAnnouncements(user.id)]);
  const canManage = can(user.role, "announcements.manage");
  const unread = items.filter((a) => a.unread).length;

  return (
    <Shell title={t("title")} subtitle={t("subtitle")} narrow>
      <MarkRead unread={unread} />
      <div className="space-y-6">
        {canManage && (
          <details className="glass p-5" open={items.length === 0}>
            <summary className="cursor-pointer text-base font-semibold">{t("newPost")}</summary>
            <div className="mt-4">
              <AnnouncementForm />
            </div>
          </details>
        )}

        {items.length === 0 ? (
          <p className="glass p-6 text-sm text-muted">{t("empty")}</p>
        ) : (
          <div className="space-y-4">
            {items.map((a) => (
              <AnnouncementItem
                key={a.id}
                id={a.id}
                title={a.title}
                body={a.body}
                pinned={a.pinned === 1}
                unread={Boolean(a.unread)}
                canManage={canManage}
                meta={`${a.author_name ?? "—"} · ${formatDateTime(a.created_at, locale)}${
                  a.updated_at !== a.created_at ? ` · ${t("edited")}` : ""
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </Shell>
  );
}
