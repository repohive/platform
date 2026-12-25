"use client";

import { useState } from "react";
import { Button, OptionsSelect } from "@repohive/ui-components";
import { adminApi, plans, type AdminTenant, type TenantPatch } from "@/lib/admin-api";
import { useAuth } from "@/lib/auth";
import type { Plan } from "@/lib/demo-data";
import { ActionDialog } from "../_ui";

export function TenantActions({ tenant, onSaved }: { tenant: AdminTenant; onSaved: () => void }) {
  const { session, refresh } = useAuth();
  const [editing, setEditing] = useState<"plan" | "status" | null>(null);
  const [plan, setPlan] = useState<Plan>(tenant.plan);
  const [reason, setReason] = useState("");
  const action = tenant.suspended ? "Unsuspend" : "Suspend";

  async function save(patch: TenantPatch) {
    await adminApi.updateTenant(tenant.id, patch);
    if (session?.tenant.id === tenant.id) await refresh();
    onSaved();
  }

  return (
    <div className="rh-display-flex-row rh-flex-wrap rh-gap-8">
      <Button type="button"
        onClick={() => {
          setPlan(tenant.plan);
          setEditing("plan");
        }}
>
        Change plan
      </Button>
      <Button type="button"
        onClick={() => {
          setReason("");
          setEditing("status");
        }}
>
        {action}
      </Button>
      {editing === "plan" && (
        <ActionDialog
          title={`Change plan for ${tenant.slug}`}
          submitLabel="Apply override"
          disabled={plan === tenant.plan}
          onSubmit={() => save({ plan })}
          onClose={() => setEditing(null)}
        >
          <label className="admin-field">
            Plan override
            <OptionsSelect
              optionCount={plans.length}
              emptyLabel="No plans available"
              className="rh-input"
              value={plan}
              onChange={(e) => setPlan(e.target.value as Plan)}
            >
              {plans.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </OptionsSelect>
          </label>
        </ActionDialog>
      )}
      {editing === "status" && (
        <ActionDialog
          title={`${action} ${tenant.slug}?`}
          submitLabel={`${action} workspace`}
          disabled={!tenant.suspended && !reason.trim()}
          onSubmit={() =>
            save(
              tenant.suspended ? { suspended: false } : { suspended: true, suspended_reason: reason.trim() },
            )
          }
          onClose={() => setEditing(null)}
        >
          {tenant.suspended ? (
            <p>Allow workspace changes and new runs again.</p>
          ) : (
            <>
              <p>Suspending this workspace blocks changes and new runs and cancels in-flight runs.</p>
              <label className="admin-field">
                Suspension reason
                <textarea
                  className="rh-input rh-textarea"
                  rows={3}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            </>
          )}
        </ActionDialog>
      )}
    </div>
  );
}
