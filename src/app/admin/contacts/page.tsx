"use client";

import { useState } from "react";
import { OptionsSelect } from "@/components/OptionsSelect";
import {
  adminApi,
  contactStatuses,
  type AdminContact,
  type ContactPatch,
  type ContactStatus,
} from "@/lib/admin-api";
import {
  ActionDialog,
  Badge,
  dateTime,
  LoadState,
  Pagination,
  SearchFilter,
  readable,
  Table,
  useAdminList,
} from "../_ui";

function MessageReader({
  contact,
  onClose,
  onSaved,
}: {
  contact: AdminContact;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [notes, setNotes] = useState(contact.admin_notes ?? "");
  const [status, setStatus] = useState(contact.status);
  const changes: ContactPatch = {};
  if (notes !== (contact.admin_notes ?? "")) changes.admin_notes = notes;
  if (status !== contact.status) changes.status = status;

  return (
    <ActionDialog
      title={contact.topic}
      submitLabel="Save changes"
      disabled={!Object.keys(changes).length}
      onClose={onClose}
      onSubmit={async () => {
        await adminApi.updateContact(contact.id, changes);
        onSaved();
      }}
    >
      <div className="space-y-1 break-words">
        <p className="font-medium">
          {contact.name}
          {contact.company && ` · ${contact.company}`}
        </p>
        <p className="text-muted">{contact.email}</p>
        <p className="text-xs text-muted">{dateTime(contact.created_at)}</p>
      </div>
      <div className="whitespace-pre-wrap break-words rounded-lg bg-stone p-4">{contact.message}</div>
      <label className="admin-field">
        Status
        <OptionsSelect
          optionCount={contactStatuses.length}
          emptyLabel="No contact statuses available"
          className="admin-input"
          value={status}
          onChange={(e) => setStatus(e.target.value as ContactStatus)}
        >
          {contactStatuses.map((option) => (
            <option key={option} value={option}>
              {readable(option)}
            </option>
          ))}
        </OptionsSelect>
      </label>
      <label className="admin-field">
        Internal notes
        <textarea className="admin-input" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
    </ActionDialog>
  );
}

export default function ContactsPage() {
  const list = useAdminList(adminApi.contacts, { q: "", status: "" as ContactStatus | "" });
  const [selected, setSelected] = useState<AdminContact | null>(null);

  return (
    <>
      <h1 className="admin-title">Support inbox</h1>
      <div className="space-y-4">
        <SearchFilter label="Search contacts" onChange={(q) => list.filter({ q })} />
        <div
          role="group"
          aria-label="Filter by contact status"
          className="flex flex-wrap gap-1 border-b border-line"
        >
          {(["", ...contactStatuses] as const).map((status) => (
            <button
              key={status}
              aria-pressed={list.filters.status === status}
              onClick={() => list.filter({ status })}
              className={`border-b-2 px-3 py-2 text-sm ${list.filters.status === status ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {status ? readable(status) : "All"}
            </button>
          ))}
        </div>
      </div>
      {!list.data ? (
        <LoadState {...list} />
      ) : (
        <div className="admin-panel">
          {list.data.items.length ? (
            <Table label="Support messages" columns={["Topic", "Sender", "Status", "Received"]}>
              {list.data.items.map((contact) => (
                <tr key={contact.id}>
                  <td>
                    <button className="admin-link text-left" onClick={() => setSelected(contact)}>
                      {contact.topic}
                    </button>
                  </td>
                  <td>
                    {contact.name}
                    <div className="text-xs text-muted">{contact.email}</div>
                  </td>
                  <td>
                    <Badge value={contact.status} />
                  </td>
                  <td>{dateTime(contact.created_at)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="admin-empty">No messages match these filters.</p>
          )}
          <Pagination total={list.data.total} {...list} />
        </div>
      )}
      {selected && (
        <MessageReader
          key={selected.id}
          contact={selected}
          onClose={() => setSelected(null)}
          onSaved={list.reload}
        />
      )}
    </>
  );
}
