/**
 * Database migrations, applied in order, each exactly once.
 * Plain SQLite SQL, so it also works on Cloudflare D1 later.
 * NEVER edit a migration that has shipped; add a new one with the next id.
 */
export const MIGRATIONS: { id: number; sql: string }[] = [
  {
    id: 1,
    sql: `
      CREATE TABLE users (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        name          TEXT    NOT NULL,
        password_hash TEXT    NOT NULL,
        role          TEXT    NOT NULL CHECK (role IN ('admin','sales','assistant')),
        locale        TEXT             CHECK (locale IN ('zh-Hant','en')),
        active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
        created_at    TEXT    NOT NULL,
        updated_at    TEXT    NOT NULL
      );

      -- Only a SHA-256 hash of the session token is stored, never the token.
      CREATE TABLE sessions (
        id         TEXT    PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT    NOT NULL,
        created_at TEXT    NOT NULL
      );
      CREATE INDEX sessions_user ON sessions(user_id);

      CREATE TABLE login_failures (
        id    INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL COLLATE NOCASE,
        at    TEXT NOT NULL
      );
      CREATE INDEX login_failures_email_at ON login_failures(email, at);
    `,
  },
  {
    id: 2,
    sql: `
      -- Lead sources (e.g. 官網, FB廣告, 轉介). Managed by admin.
      CREATE TABLE sources (
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        name    TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        grade   TEXT    NOT NULL DEFAULT '',
        active  INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
        sort    INTEGER NOT NULL DEFAULT 0
      );

      -- Seed default sources from the data dictionary
      INSERT INTO sources (name, grade, sort) VALUES
        ('官網',       'A', 1),
        ('社群',       'A', 2),
        ('電話進線',   'A', 3),
        ('FB廣告',     'C', 4),
        ('庫存名單',   '庫', 5),
        ('部落客',     '',  6),
        ('轉介',       'B', 7),
        ('線上轉介',   'B', 8),
        ('線上轉線下', '轉', 9),
        ('續約',       '續&M', 10);

      -- Leads: the core entity
      CREATE TABLE leads (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_date       TEXT    NOT NULL,
        cycle_start      TEXT,
        source_id        INTEGER REFERENCES sources(id),
        sub_source       TEXT    NOT NULL DEFAULT '',
        assistant_id     INTEGER REFERENCES users(id),
        sales_id         INTEGER REFERENCES users(id),
        status           TEXT    NOT NULL DEFAULT 'pending_contact',
        name             TEXT    NOT NULL DEFAULT '',
        phone            TEXT    NOT NULL DEFAULT '',
        email            TEXT    NOT NULL DEFAULT '' COLLATE NOCASE,
        line_id          TEXT    NOT NULL DEFAULT '',
        age_group        TEXT    NOT NULL DEFAULT '',
        need             TEXT    NOT NULL DEFAULT '',
        student_type     TEXT    NOT NULL DEFAULT '',
        note             TEXT    NOT NULL DEFAULT '',
        expected_depart  TEXT,
        expected_weeks   INTEGER,
        next_contact     TEXT,
        data_error_flag  INTEGER NOT NULL DEFAULT 0 CHECK (data_error_flag IN (0,1)),
        created_at       TEXT    NOT NULL,
        updated_at       TEXT    NOT NULL,
        archived_at      TEXT
      );
      CREATE INDEX leads_status     ON leads(status);
      CREATE INDEX leads_assistant  ON leads(assistant_id);
      CREATE INDEX leads_sales      ON leads(sales_id);
      CREATE INDEX leads_source     ON leads(source_id);
      CREATE INDEX leads_next_contact ON leads(next_contact);

      -- Multiple submissions can feed one lead (duplicate handling)
      CREATE TABLE lead_submissions (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id      INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        submitted_at TEXT    NOT NULL,
        source_id    INTEGER REFERENCES sources(id),
        note         TEXT    NOT NULL DEFAULT ''
      );
      CREATE INDEX lead_submissions_lead ON lead_submissions(lead_id);

      -- Contact log: each call, message, etc.
      CREATE TABLE contact_logs (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id   INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        user_id   INTEGER NOT NULL REFERENCES users(id),
        channel   TEXT    NOT NULL,
        result    TEXT    NOT NULL,
        note      TEXT    NOT NULL DEFAULT '',
        logged_at TEXT    NOT NULL
      );
      CREATE INDEX contact_logs_lead ON contact_logs(lead_id);

      -- Stage events: 有效 / 諮詢 / 預約試聽 / 試聽
      CREATE TABLE stage_events (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id    INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        user_id    INTEGER NOT NULL REFERENCES users(id),
        stage      TEXT    NOT NULL CHECK (stage IN ('valid','consult','invite_trial','trial')),
        event_date TEXT    NOT NULL,
        note       TEXT    NOT NULL DEFAULT ''
      );
      CREATE INDEX stage_events_lead ON stage_events(lead_id);

      -- Consult invites: invitations to consultation sessions
      CREATE TABLE consult_invites (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id       INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        invited_by    INTEGER NOT NULL REFERENCES users(id),
        invited_at    TEXT    NOT NULL,
        scheduled_at  TEXT,
        attendance    TEXT    NOT NULL DEFAULT 'pending' CHECK (attendance IN ('pending','attended','absent')),
        absent_reason TEXT    NOT NULL DEFAULT ''
      );
      CREATE INDEX consult_invites_lead ON consult_invites(lead_id);

      -- Deals: won leads with financial details
      CREATE TABLE deals (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id         INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        deal_date       TEXT    NOT NULL,
        lodging         TEXT    NOT NULL DEFAULT '' CHECK (lodging IN ('','homestay','dormitory')),
        program_type    TEXT    NOT NULL DEFAULT '' CHECK (program_type IN ('','regular','camp')),
        plan            TEXT    NOT NULL DEFAULT '',
        campus          TEXT    NOT NULL DEFAULT '',
        depart_date     TEXT,
        return_date     TEXT,
        weeks           INTEGER,
        quote_usd       REAL,
        fx_rate         REAL,
        amount_twd      REAL,
        reg_fee_usd     REAL    NOT NULL DEFAULT 100,
        commission_rate REAL    NOT NULL DEFAULT 0.35,
        net_usd         REAL,
        net_twd         REAL,
        paid_currency   TEXT    NOT NULL DEFAULT 'TWD' CHECK (paid_currency IN ('TWD','USD')),
        paid_amount     REAL,
        key_points      TEXT    NOT NULL DEFAULT '',
        note            TEXT    NOT NULL DEFAULT '',
        created_at      TEXT    NOT NULL,
        updated_at      TEXT    NOT NULL
      );
      CREATE INDEX deals_lead ON deals(lead_id);

      -- Audit log: immutable record of changes
      CREATE TABLE audit_log (
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id),
        lead_id INTEGER REFERENCES leads(id),
        entity  TEXT    NOT NULL,
        action  TEXT    NOT NULL,
        changes TEXT    NOT NULL DEFAULT '{}',
        at      TEXT    NOT NULL
      );
      CREATE INDEX audit_log_lead ON audit_log(lead_id);
      CREATE INDEX audit_log_at   ON audit_log(at);

      -- Key-value settings
      CREATE TABLE settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      -- Seed default settings
      INSERT INTO settings (key, value) VALUES
        ('peak_months',       '1,2,7,8'),
        ('countdown_new',     '3'),
        ('countdown_grace',   '1'),
        ('countdown_active',  '10'),
        ('countdown_consult', '30'),
        ('default_reg_fee',   '100'),
        ('default_rate_normal', '0.35'),
        ('default_rate_camp',   '0.25'),
        ('default_rate_day',    '0.20'),
        ('dashboard_visibility', 'admin,sales');
    `,
  },
  {
    id: 3,
    sql: `
      -- New lead columns: lead_note (list-level memo), season (peak/off), deleted_at (admin soft-delete)
      ALTER TABLE leads ADD COLUMN lead_note       TEXT NOT NULL DEFAULT '';
      ALTER TABLE leads ADD COLUMN season          TEXT NOT NULL DEFAULT '' CHECK (season IN ('','peak','off'));
      ALTER TABLE leads ADD COLUMN deleted_at       TEXT;

      -- Deals: bonus share columns
      ALTER TABLE deals ADD COLUMN assistant_share_pct REAL;
      ALTER TABLE deals ADD COLUMN sales_bonus        REAL;
      ALTER TABLE deals ADD COLUMN assistant_bonus     REAL;

      -- Attendance: clock-in / clock-out records
      CREATE TABLE attendance (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        date       TEXT    NOT NULL,
        check_in   TEXT,
        check_out  TEXT,
        note       TEXT    NOT NULL DEFAULT '',
        created_at TEXT    NOT NULL,
        UNIQUE(user_id, date)
      );
      CREATE INDEX attendance_user_date ON attendance(user_id, date);

      -- Shifts: submitted schedules, approved by admin
      CREATE TABLE shifts (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        date            TEXT    NOT NULL,
        start_time      TEXT    NOT NULL,
        end_time        TEXT    NOT NULL,
        shift_type      TEXT    NOT NULL DEFAULT 'regular' CHECK (shift_type IN ('regular','day_off','leave')),
        status          TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected')),
        approved_by     INTEGER REFERENCES users(id),
        rejected_reason TEXT    NOT NULL DEFAULT '',
        note            TEXT    NOT NULL DEFAULT '',
        created_at      TEXT    NOT NULL
      );
      CREATE INDEX shifts_user_date   ON shifts(user_id, date);
      CREATE INDEX shifts_status      ON shifts(status);

      -- Commission rules (settings-based for now; v1 uses fixed rates)
      INSERT OR IGNORE INTO settings (key, value) VALUES
        ('default_assistant_share_pct', '0'),
        ('bonus_settlement_day',        '1');
    `,
  },
  {
    // 4 — lead entry time and consultation notes
    id: 4,
    sql: `
      -- 進單時間: the clock time a lead reached us, beside the existing 進單日.
      -- Kept separate from entry_date so imports can carry the real enquiry
      -- time while existing rows stay valid with an empty time.
      ALTER TABLE leads ADD COLUMN entry_time TEXT NOT NULL DEFAULT '';

      -- 諮詢筆記: free-text notes staff add by hand on the lead page. Separate
      -- from the 狀態紀錄 feed, which is built from events the system records.
      CREATE TABLE lead_notes (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id    INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
        user_id    INTEGER NOT NULL REFERENCES users(id),
        body       TEXT    NOT NULL,
        created_at TEXT    NOT NULL,
        updated_at TEXT    NOT NULL
      );
      CREATE INDEX lead_notes_lead ON lead_notes(lead_id, created_at);
    `,
  },
  {
    // 5 — give existing leads a 進單時間 so the column is never half empty
    id: 5,
    sql: `
      -- The list shows 進單時間 as a date and a time. Rows created before
      -- entry_time existed have only a date, so fill the time from when the
      -- record was created, which is when the lead reached the system.
      -- +8 hours because created_at is UTC and the team works in Taipei,
      -- which has no daylight saving, so the offset is constant.
      UPDATE leads
         SET entry_time = strftime('%H:%M', datetime(created_at, '+8 hours'))
       WHERE entry_time = ''
         AND created_at IS NOT NULL;
    `,
  },
  {
    // 6 — team member profile details
    id: 6,
    sql: `
      -- Everything here is optional, so each column defaults to an empty
      -- string. ALTER TABLE ADD COLUMN cannot carry a CHECK constraint in
      -- SQLite, so employment_type is validated in the server action and
      -- only ever written from the EMPLOYMENT_TYPES list.
      ALTER TABLE users ADD COLUMN employee_no     TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN job_title       TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN phone           TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN line_id         TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN employment_type TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN hired_at        TEXT NOT NULL DEFAULT '';
      ALTER TABLE users ADD COLUMN note            TEXT NOT NULL DEFAULT '';

      -- An employee number identifies one person, so two people must not
      -- share one. The WHERE clause keeps the blanks out of the index, so
      -- any number of members can be left without a number.
      CREATE UNIQUE INDEX users_employee_no
          ON users(employee_no) WHERE employee_no <> '';
    `,
  },
  {
    // 7 — student types reduced to 直收 / 線上轉線下
    id: 7,
    sql: `
      -- None of the six retired codes (new, returning, referral, transfer,
      -- day_student, other) means either of the two that replace them, so
      -- there is nothing honest to convert them to. They are cleared rather
      -- than left behind as codes that no label, filter or export can show.
      UPDATE leads
         SET student_type = ''
       WHERE student_type NOT IN ('', 'direct', 'online');
    `,
  },
  {
    // 8 — sources get sub-sources and a new list; sort order gives way to grade
    id: 8,
    sql: `
      -- A source's sub-sources. Names are unique within their source, not
      -- across sources: two sources may well both have "其他".
      CREATE TABLE sub_sources (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
        name      TEXT    NOT NULL COLLATE NOCASE,
        active    INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
        UNIQUE (source_id, name)
      );

      -- Replaces the free-text leads.sub_source, which stays as it was: it
      -- still holds what was typed or imported before this, and is read once
      -- below to link those leads to the matching sub-source.
      ALTER TABLE leads ADD COLUMN sub_source_id INTEGER REFERENCES sub_sources(id);

      -- Grade "-" is "deliberately no grade", as on the source list; "" stays
      -- "not set yet", which is how a source created by an import arrives.
      -- The seven sources, created where missing. INSERT OR IGNORE keeps one
      -- that already exists (OMO-Meta廣告, from the W+ import) and its id.
      INSERT OR IGNORE INTO sources (name) VALUES
        ('OMO-Meta廣告'),
        ('OMO-MGM'),
        ('OMO-社群'),
        ('OMO-官網'),
        ('OMO-續約'),
        ('無業績成交'),
        ('Winning學校');
      UPDATE sources SET grade = 'C', active = 1 WHERE name = 'OMO-Meta廣告';
      UPDATE sources SET grade = 'MGM', active = 1 WHERE name = 'OMO-MGM';
      UPDATE sources SET grade = 'A', active = 1 WHERE name = 'OMO-社群';
      UPDATE sources SET grade = 'A', active = 1 WHERE name = 'OMO-官網';
      UPDATE sources SET grade = '續', active = 1 WHERE name = 'OMO-續約';
      UPDATE sources SET grade = '-', active = 1 WHERE name = '無業績成交';
      UPDATE sources SET grade = '-', active = 1 WHERE name = 'Winning學校';

      -- Leads (and form submissions) on an old source move to the new one it
      -- became. FB廣告 → OMO-Meta廣告 also undoes the stand-in the W+ import
      -- file used before W+'s own source names were adopted.
      UPDATE leads SET source_id = (SELECT id FROM sources WHERE name = 'OMO-Meta廣告')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('FB廣告'));
      UPDATE lead_submissions SET source_id = (SELECT id FROM sources WHERE name = 'OMO-Meta廣告')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('FB廣告'));
      UPDATE leads SET source_id = (SELECT id FROM sources WHERE name = 'OMO-MGM')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('轉介', '線上轉介'));
      UPDATE lead_submissions SET source_id = (SELECT id FROM sources WHERE name = 'OMO-MGM')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('轉介', '線上轉介'));
      UPDATE leads SET source_id = (SELECT id FROM sources WHERE name = 'OMO-社群')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('社群'));
      UPDATE lead_submissions SET source_id = (SELECT id FROM sources WHERE name = 'OMO-社群')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('社群'));
      UPDATE leads SET source_id = (SELECT id FROM sources WHERE name = 'OMO-官網')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('官網'));
      UPDATE lead_submissions SET source_id = (SELECT id FROM sources WHERE name = 'OMO-官網')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('官網'));
      UPDATE leads SET source_id = (SELECT id FROM sources WHERE name = 'OMO-續約')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('續約', '線上轉線下'));
      UPDATE lead_submissions SET source_id = (SELECT id FROM sources WHERE name = 'OMO-續約')
       WHERE source_id IN (SELECT id FROM sources WHERE name IN ('續約', '線上轉線下'));

      -- Every other source: removed when nothing points at it any more (the
      -- mapped ones above, now empty), otherwise kept but switched off, so a
      -- lead from 電話進線 still says so while new leads can't pick it. The
      -- old grade scale (庫, 轉, 續&M) is retired with it.
      DELETE FROM sources
       WHERE name NOT IN ('OMO-Meta廣告', 'OMO-MGM', 'OMO-社群', 'OMO-官網', 'OMO-續約', '無業績成交', 'Winning學校')
         AND id NOT IN (SELECT source_id FROM leads            WHERE source_id IS NOT NULL)
         AND id NOT IN (SELECT source_id FROM lead_submissions WHERE source_id IS NOT NULL);
      UPDATE sources SET active = 0, grade = '' WHERE name NOT IN ('OMO-Meta廣告', 'OMO-MGM', 'OMO-社群', 'OMO-官網', 'OMO-續約', '無業績成交', 'Winning學校');

      -- Each source's sub-sources.
      INSERT INTO sub_sources (source_id, name) SELECT id, '名單表單-Autoturn' FROM sources WHERE name = 'OMO-Meta廣告';
      INSERT INTO sub_sources (source_id, name) SELECT id, '人脈轉介' FROM sources WHERE name = 'OMO-MGM';
      INSERT INTO sub_sources (source_id, name) SELECT id, '舊生轉介' FROM sources WHERE name = 'OMO-MGM';
      INSERT INTO sub_sources (source_id, name) SELECT id, 'Meta私訊' FROM sources WHERE name = 'OMO-社群';
      INSERT INTO sub_sources (source_id, name) SELECT id, 'LINE私訊' FROM sources WHERE name = 'OMO-社群';
      INSERT INTO sub_sources (source_id, name) SELECT id, 'WES官網' FROM sources WHERE name = 'OMO-官網';
      INSERT INTO sub_sources (source_id, name) SELECT id, '線上轉線下補費用' FROM sources WHERE name = 'OMO-續約';
      INSERT INTO sub_sources (source_id, name) SELECT id, '線上轉線下多買課' FROM sources WHERE name = 'OMO-續約';
      INSERT INTO sub_sources (source_id, name) SELECT id, '線下學生續線下課' FROM sources WHERE name = 'OMO-續約';
      INSERT INTO sub_sources (source_id, name) SELECT id, '轉讓方案接收' FROM sources WHERE name = '無業績成交';
      INSERT INTO sub_sources (source_id, name) SELECT id, '共享方案接收' FROM sources WHERE name = '無業績成交';
      INSERT INTO sub_sources (source_id, name) SELECT id, '其他' FROM sources WHERE name = '無業績成交';
      INSERT INTO sub_sources (source_id, name) SELECT id, 'Winning學校' FROM sources WHERE name = 'Winning學校';
      INSERT INTO sub_sources (source_id, name) SELECT id, 'OMO名單' FROM sources WHERE name = 'Winning學校';

      -- Link leads whose stored text names one of their source's sub-sources.
      -- Matched on how the text ends, which covers both a bare name
      -- ("名單表單-Autoturn") and the converted import's "大類 / 細項" pair.
      UPDATE leads
         SET sub_source_id = (
               SELECT ss.id FROM sub_sources ss
                WHERE ss.source_id = leads.source_id
                  AND length(leads.sub_source) >= length(ss.name)
                  AND substr(leads.sub_source, -length(ss.name)) = ss.name
                ORDER BY length(ss.name) DESC
                LIMIT 1)
       WHERE sub_source <> '' AND source_id IS NOT NULL;
    `,
  },
  {
    // 9 — when a lead was handed to its current assistant
    id: 9,
    sql: `
      -- Set whenever the assistant changes, cleared when nobody is assigned.
      -- Kept apart from contact logs on purpose: "processed" means "has a
      -- contact log", and an assignment entry there would mark every
      -- assigned lead processed.
      ALTER TABLE leads ADD COLUMN assistant_assigned_at TEXT;

      -- Existing leads: the latest audit entry that gave the lead its current
      -- assistant (an edit or a quick-assign), otherwise the moment the lead
      -- was created, which is when an assistant chosen on the form was set.
      UPDATE leads
         SET assistant_assigned_at = COALESCE(
               (SELECT a.at FROM audit_log a
                 WHERE a.lead_id = leads.id
                   AND json_valid(a.changes)
                   AND json_extract(a.changes, '$.assistant_id[1]') = leads.assistant_id
                 ORDER BY a.id DESC LIMIT 1),
               leads.created_at)
       WHERE assistant_id IS NOT NULL;
    `,
  },
  {
    // 10 — sales assistants see the home dashboard too
    id: 10,
    sql: `
      -- Added to whatever is stored, so a setting an admin already changed
      -- keeps its other roles. Can be switched off again in Settings.
      UPDATE settings
         SET value = value || ',assistant'
       WHERE key = 'dashboard_visibility'
         AND (',' || replace(value, ' ', '') || ',') NOT LIKE '%,assistant,%';
    `,
  },
];
