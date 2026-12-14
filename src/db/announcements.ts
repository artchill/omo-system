import "server-only";
import { execute, insertId, queryAll, queryOne } from "./index";

export type Announcement = {
  id: number;
  title: string;
  body: string;
  pinned: number;
  created_by: number | null;
  author_name: string | null;
  created_at: string;
  updated_at: string;
  /** For the person reading: true until they open the announcements page. */
  unread: boolean;
};

/** Newest first, pinned ones on top; marks which this person has not seen. */
export async function listAnnouncements(userId: number): Promise<Announcement[]> {
  return (await queryAll(
    `SELECT a.id, a.title, a.body, a.pinned, a.created_by, u.name AS author_name,
            a.created_at, a.updated_at,
            (r.user_id IS NULL) AS unread
       FROM announcements a
       LEFT JOIN users u ON u.id = a.created_by
       LEFT JOIN announcement_reads r ON r.announcement_id = a.id AND r.user_id = ?
      WHERE a.deleted_at IS NULL
      ORDER BY a.pinned DESC, a.created_at DESC, a.id DESC
      LIMIT 200`,
    userId,
  )) as Announcement[];
}

/** For the bell and the menu badge, on every page. */
export async function unreadAnnouncementCount(userId: number): Promise<number> {
  const row = (await queryOne(
    `SELECT COUNT(*)::integer AS n
       FROM announcements a
      WHERE a.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM announcement_reads r WHERE r.announcement_id = a.id AND r.user_id = ?)`,
    userId,
  )) as { n: number };
  return row.n;
}

export async function markAllAnnouncementsRead(userId: number) {
  await execute(
    `INSERT INTO announcement_reads (announcement_id, user_id, read_at)
     SELECT a.id, ?, ? FROM announcements a WHERE a.deleted_at IS NULL
     ON CONFLICT DO NOTHING`,
    userId,
    new Date().toISOString(),
  );
}

export async function insertAnnouncement(a: { title: string; body: string; pinned: boolean; created_by: number }) {
  const t = new Date().toISOString();
  const id = await insertId(
    `INSERT INTO announcements (title, body, pinned, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    a.title,
    a.body,
    a.pinned ? 1 : 0,
    a.created_by,
    t,
    t,
  );
  // The author has read their own announcement.
  await execute("INSERT INTO announcement_reads (announcement_id, user_id, read_at) VALUES (?, ?, ?)", id, a.created_by, t);
  return id;
}

export async function updateAnnouncement(id: number, a: { title: string; body: string; pinned: boolean }) {
  await execute(
    "UPDATE announcements SET title = ?, body = ?, pinned = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL",
    a.title,
    a.body,
    a.pinned ? 1 : 0,
    new Date().toISOString(),
    id,
  );
}

export async function deleteAnnouncement(id: number) {
  await execute("UPDATE announcements SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL", new Date().toISOString(), id);
}

export async function findAnnouncement(id: number) {
  return (await queryOne("SELECT id, title, body, pinned FROM announcements WHERE id = ? AND deleted_at IS NULL", id)) as
    | { id: number; title: string; body: string; pinned: number }
    | undefined;
}
