"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Modal } from "@/components/Modal";

export type ViewUser = {
  id: number;
  name: string;
  email: string;
  roleLabel: string;
  roleTone: string;
  active: boolean;
  employeeNo: string;
  jobTitle: string;
  phone: string;
  lineId: string;
  employmentLabel: string;
  hiredAt: string;
  note: string;
  createdAt: string;
};

export type ViewLabels = {
  view: string;
  close: string;
  email: string;
  role: string;
  active: string;
  inactive: string;
  employeeNo: string;
  jobTitle: string;
  phone: string;
  lineId: string;
  employmentType: string;
  hiredAt: string;
  note: string;
  createdAt: string;
  notSet: string;
};

function Row({ label, value }: { label: string; value: string }) {
  const empty = value.trim() === "";
  return (
    <div className="grid grid-cols-1 gap-0.5 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-xs font-medium text-muted sm:pt-0.5">{label}</dt>
      <dd
        className={`min-w-0 text-sm break-words ${empty ? "text-muted/60" : ""}`}
      >
        {empty ? "—" : value}
      </dd>
    </div>
  );
}

/** Read-only profile. Everything here is also editable from the edit modal. */
export function ViewUserModal({
  user,
  labels,
}: {
  user: ViewUser;
  labels: ViewLabels;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex rounded-md p-1.5 text-muted transition-colors hover:bg-surface-strong hover:text-accent"
        title={labels.view}
        aria-label={`${labels.view}: ${user.name}`}
      >
        <Icon name="eye" />
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={user.name}>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className={`tone rounded-full px-2.5 ${user.roleTone}`}>
            {user.roleLabel}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 text-xs ${user.active ? "text-good" : "text-bad"}`}
          >
            <span
              className={`size-1.5 rounded-full ${user.active ? "bg-good" : "bg-bad"}`}
            />
            {user.active ? labels.active : labels.inactive}
          </span>
        </div>

        <dl className="divide-y divide-edge">
          <Row label={labels.email} value={user.email} />
          <Row label={labels.employeeNo} value={user.employeeNo} />
          <Row label={labels.jobTitle} value={user.jobTitle} />
          <Row label={labels.employmentType} value={user.employmentLabel} />
          <Row label={labels.hiredAt} value={user.hiredAt} />
          <Row label={labels.phone} value={user.phone} />
          <Row label={labels.lineId} value={user.lineId} />
          <Row label={labels.note} value={user.note} />
          <Row label={labels.createdAt} value={user.createdAt} />
        </dl>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="btn btn-ghost"
          >
            {labels.close}
          </button>
        </div>
      </Modal>
    </>
  );
}
