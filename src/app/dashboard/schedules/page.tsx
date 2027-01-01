"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock, Play, Trash2 } from "lucide-react";
import { Button, Select } from "@repohive/ui-components";
import { FeatureGate } from "@/components/FeatureGate";
import { useToastState } from "@/components/ToastScope";
import {
  createSchedule,
  deleteSchedule,
  fetchRepos,
  fetchSchedules,
  triggerSchedule,
  updateSchedule,
  type Repository,
  type ScheduleAgent,
  type ScheduledRunDTO,
} from "@/lib/api";

const AGENT_OPTIONS: Array<{ value: ScheduleAgent; label: string }> = [
  { value: "bump_deps", label: "bump_deps — Dependency Updates" },
  { value: "rebase", label: "rebase — Rebase Stale PRs" },
  { value: "triage", label: "triage — Issue Triage" },
  { value: "review", label: "review — Code Review" },
  { value: "fix", label: "fix — Automated Fix" },
];

const CRON_PRESETS = [
  { value: "0 2 * * *", label: "Daily at 02:00" },
  { value: "0 3 * * 1", label: "Weekly (Monday 03:00)" },
  { value: "0 6 * * 1-5", label: "Weekdays at 06:00" },
  { value: "0 4 1 * *", label: "Monthly (1st at 04:00)" },
  { value: "custom", label: "Custom 5-field cron..." },
];

const TIMEZONE_OPTIONS = [
  { value: "UTC", label: "UTC" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" },
  { value: "America/New_York", label: "America/New_York (ET)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles (PT)" },
  { value: "Europe/London", label: "Europe/London (UK)" },
];

function SchedulesContent() {
  const [schedules, setSchedules] = useState<ScheduledRunDTO[]>([]);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [loading, setLoading] = useState(true);
  const [repoId, setRepoId] = useState("");
  const [agent, setAgent] = useState<ScheduleAgent>("bump_deps");
  const [name, setName] = useState("");
  const [preset, setPreset] = useState("0 3 * * 1");
  const [cronExpr, setCronExpr] = useState("0 3 * * 1");
  const [timezone, setTimezone] = useState("UTC");
  const [saving, setSaving] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [scheds, repoRes] = await Promise.all([fetchSchedules(), fetchRepos()]);
      const repoList = repoRes.data ?? [];
      setSchedules(scheds);
      setRepos(repoList);
      if (repoList.length > 0 && !repoId) {
        setRepoId(repoList[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load schedules.");
    } finally {
      setLoading(false);
    }
  }, [repoId, setError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!repoId) {
      setError("Connect an active repository first.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createSchedule({
        repo_id: repoId,
        agent,
        name: name.trim(),
        cron_expr: cronExpr.trim(),
        timezone,
        enabled: true,
      });
      setSchedules((prev) => [created, ...prev]);
      setName("");
      setNotice(`Created schedule "${created.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create schedule.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(sched: ScheduledRunDTO) {
    try {
      const updated = await updateSchedule(sched.id, { enabled: !sched.enabled });
      setSchedules((prev) => prev.map((s) => (s.id === sched.id ? updated : s)));
      setNotice(`Schedule "${updated.name}" ${updated.enabled ? "enabled" : "paused"}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update schedule.");
    }
  }

  async function handleTrigger(sched: ScheduledRunDTO) {
    setRunningId(sched.id);
    setError(null);
    setNotice(null);
    try {
      const res = await triggerSchedule(sched.id);
      await load();
      setNotice(`Queued run ${res.run_id.slice(0, 8)} for "${sched.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to trigger schedule.");
    } finally {
      setRunningId(null);
    }
  }

  async function handleDelete(sched: ScheduledRunDTO) {
    try {
      await deleteSchedule(sched.id);
      setSchedules((prev) => prev.filter((s) => s.id !== sched.id));
      setNotice(`Deleted schedule "${sched.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete schedule.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
          <Clock className="h-5 w-5 text-accent" />
          Scheduled Maintenance Runs
        </h1>
        <p className="text-sm text-muted mt-1">
          Automate recurring dependency bumps, PR rebases, and triage sweeps on a cron schedule.
        </p>
      </div>

      <FeatureGate
        feature="scheduled_runs"
        title="Scheduled Maintenance Runs"
        description="Run Triage, Bump Deps, Rebase, Review, or Fix on a recurring cron schedule. Upgrade your plan or opt into the beta program in Billing to unlock."
      >
      <div className="space-y-6">
      <form
        noValidate
        onSubmit={handleCreate}
        className="rounded-xl border border-line bg-surface p-6 space-y-4"
      >
        <h2 className="font-semibold text-base">New Maintenance Schedule</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="sched-name" className="block text-sm font-medium">
              Schedule Name
            </label>
            <input
              id="sched-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Weekly Dependency Bump"
              className="rh-input rh-width-full"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sched-repo" className="block text-sm font-medium">
              Repository
            </label>
            <Select
              id="sched-repo"
              aria-label="Repository"
              emptyMessage="No active repositories"
              fullWidth
              value={repoId}
              onValueChange={(v) => {
                if (v) setRepoId(v);
              }}
              options={repos.map((r) => ({ value: r.id, label: r.full_name }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sched-agent" className="block text-sm font-medium">
              Agent
            </label>
            <Select
              id="sched-agent"
              aria-label="Agent"
              emptyMessage="No agents"
              fullWidth
              value={agent}
              onValueChange={(v) => {
                if (v) setAgent(v as ScheduleAgent);
              }}
              options={AGENT_OPTIONS}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="sched-preset" className="block text-sm font-medium">
              Cadence Preset
            </label>
            <Select
              id="sched-preset"
              aria-label="Cadence Preset"
              emptyMessage="No presets"
              fullWidth
              value={preset}
              onValueChange={(v) => {
                if (!v) return;
                setPreset(v);
                if (v !== "custom") setCronExpr(v);
              }}
              options={CRON_PRESETS}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sched-cron" className="block text-sm font-medium">
              Cron Expression (5-field)
            </label>
            <input
              id="sched-cron"
              type="text"
              required
              value={cronExpr}
              onChange={(e) => {
                setCronExpr(e.target.value);
                setPreset("custom");
              }}
              placeholder="0 3 * * 1"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sched-tz" className="block text-sm font-medium">
              Timezone
            </label>
            <Select
              id="sched-tz"
              aria-label="Timezone"
              emptyMessage="No timezones"
              fullWidth
              value={timezone}
              onValueChange={(v) => {
                if (v) setTimezone(v);
              }}
              options={TIMEZONE_OPTIONS}
            />
          </div>
        </div>

        <Button type="submit" variant="primary" disabled={saving || !repoId}>
          {saving ? "Creating..." : "Create schedule"}
        </Button>
      </form>

      <div className="rounded-xl border border-line bg-surface divide-y divide-line">
        {loading ? (
          <div className="p-6 text-sm font-mono text-muted">Loading schedules...</div>
        ) : schedules.length === 0 ? (
          <div className="p-6 text-sm text-muted">
            No maintenance schedules configured yet. Create your first cron schedule above.
          </div>
        ) : (
          schedules.map((sched) => (
            <div
              key={sched.id}
              className="p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm">{sched.name}</span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono border border-line bg-stone text-ink">
                    {sched.agent}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                      sched.enabled
                        ? "border-ok/40 bg-ok/10 text-ok"
                        : "border-line bg-stone text-muted"
                    }`}
                  >
                    {sched.enabled ? "enabled" : "paused"}
                  </span>
                </div>
                <div className="text-xs font-mono text-muted">
                  {sched.repo_full_name ?? sched.repo_id} · <code>{sched.cron_expr}</code> ({sched.timezone})
                </div>
                <div className="text-xs text-muted">
                  Next run:{" "}
                  <span className="font-mono text-ink">
                    {sched.next_run_at ? new Date(sched.next_run_at).toLocaleString() : "paused"}
                  </span>
                  {sched.last_run_at && (
                    <>
                      {" "}
                      · Last run:{" "}
                      <span className="font-mono text-ink">
                        {new Date(sched.last_run_at).toLocaleString()}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleTrigger(sched)}
                  disabled={runningId === sched.id}
                >
                  <Play className="h-3.5 w-3.5 mr-1.5" />
                  {runningId === sched.id ? "Queueing..." : "Run Now"}
                </Button>
                <Button type="button" size="sm" onClick={() => void handleToggle(sched)}>
                  {sched.enabled ? "Pause" : "Enable"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleDelete(sched)}
                  aria-label={`Delete ${sched.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
      </div>
      </FeatureGate>
    </div>
  );
}

export default function SchedulesPage() {
  return (
    <FeatureGate feature="ops.scheduled_runs">
      <SchedulesContent />
    </FeatureGate>
  );
}
