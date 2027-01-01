"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, Send, Trash2 } from "lucide-react";
import { Button, Select } from "@repohive/ui-components";
import { FeatureGate } from "@/components/FeatureGate";
import { useToastState } from "@/components/ToastScope";
import {
  createAlertChannel,
  deleteAlertChannel,
  fetchAlertChannels,
  testAlertChannel,
  updateAlertChannel,
  type AlertChannelDTO,
  type AlertProvider,
} from "@/lib/api";

const EVENT_OPTIONS = [
  { key: "run_failed", label: "Run Failed" },
  { key: "approval_required", label: "Approval Required" },
  { key: "rollback_executed", label: "Rollback Executed" },
  { key: "kill_switch_toggled", label: "Kill Switch Toggled" },
] as const;

const PROVIDER_OPTIONS: Array<{ value: AlertProvider; label: string }> = [
  { value: "slack", label: "Slack (Block Kit Webhook)" },
  { value: "discord", label: "Discord (Embed Webhook)" },
];

function AlertsContent() {
  const [channels, setChannels] = useState<AlertChannelDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [provider, setProvider] = useState<AlertProvider>("slack");
  const [name, setName] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [events, setEvents] = useState<string[]>(EVENT_OPTIONS.map((e) => e.key));
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setChannels(await fetchAlertChannels());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load alert channels.");
    } finally {
      setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleFormEvent(key: string) {
    setEvents((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createAlertChannel({
        provider,
        name: name.trim(),
        webhook_url: webhookUrl.trim(),
        events,
        enabled: true,
      });
      setChannels((prev) => [created, ...prev]);
      setName("");
      setWebhookUrl("");
      setNotice(`Added ${created.provider} alert channel "${created.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create alert channel.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(ch: AlertChannelDTO) {
    try {
      const updated = await updateAlertChannel(ch.id, { enabled: !ch.enabled });
      setChannels((prev) => prev.map((c) => (c.id === ch.id ? updated : c)));
      setNotice(`${updated.name} ${updated.enabled ? "enabled" : "paused"}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update channel.");
    }
  }

  async function handleToggleChannelEvent(ch: AlertChannelDTO, key: string) {
    const next = ch.events.includes(key)
      ? ch.events.filter((e) => e !== key)
      : [...ch.events, key];
    if (next.length === 0) {
      setError("Keep at least one event enabled on the channel.");
      return;
    }
    try {
      const updated = await updateAlertChannel(ch.id, { events: next });
      setChannels((prev) => prev.map((c) => (c.id === ch.id ? updated : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update channel events.");
    }
  }

  async function handleTest(ch: AlertChannelDTO) {
    setTestingId(ch.id);
    setError(null);
    setNotice(null);
    try {
      const res = await testAlertChannel(ch.id);
      await load();
      if (res.ok) {
        setNotice(`Test alert delivered to "${ch.name}".`);
      } else {
        setError(res.error || `Test alert to "${ch.name}" failed.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send test alert.");
    } finally {
      setTestingId(null);
    }
  }

  async function handleDelete(ch: AlertChannelDTO) {
    try {
      await deleteAlertChannel(ch.id);
      setChannels((prev) => prev.filter((c) => c.id !== ch.id));
      setNotice(`Deleted "${ch.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete alert channel.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Bell className="h-5 w-5 text-accent" />
            Incident Alerts
          </h1>
          <p className="text-sm text-muted mt-1">
            Route run failures, approval gates, rollbacks, and kill-switch events to Slack or Discord.
          </p>
        </div>
      </div>

      <form
        noValidate
        onSubmit={handleCreate}
        className="rounded-xl border border-line bg-surface p-6 space-y-4"
      >
        <h2 className="font-semibold text-base">Add Webhook Channel</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="alert-provider" className="block text-sm font-medium">
              Provider
            </label>
            <Select
              id="alert-provider"
              aria-label="Alert Provider"
              emptyMessage="No providers"
              fullWidth
              value={provider}
              onValueChange={(v) => {
                if (v) setProvider(v as AlertProvider);
              }}
              options={PROVIDER_OPTIONS}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="alert-name" className="block text-sm font-medium">
              Channel Name
            </label>
            <input
              id="alert-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="#eng-incidents"
              className="rh-input rh-width-full"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="alert-url" className="block text-sm font-medium">
              Incoming Webhook URL
            </label>
            <input
              id="alert-url"
              type="url"
              required
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-sm font-medium">Events to notify</div>
          <div className="flex flex-wrap gap-2">
            {EVENT_OPTIONS.map((ev) => {
              const active = events.includes(ev.key);
              return (
                <button
                  key={ev.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleFormEvent(ev.key)}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
                    active
                      ? "border-accent bg-accent/10 text-ink"
                      : "border-line bg-stone text-muted hover:text-ink"
                  }`}
                >
                  {ev.label}
                </button>
              );
            })}
          </div>
        </div>

        <Button type="submit" variant="primary" disabled={saving || events.length === 0}>
          {saving ? "Saving..." : "Add alert channel"}
        </Button>
      </form>

      <div className="rounded-xl border border-line bg-surface divide-y divide-line">
        {loading ? (
          <div className="p-6 text-sm font-mono text-muted">Loading alert channels...</div>
        ) : channels.length === 0 ? (
          <div className="p-6 text-sm text-muted">
            No incident alert channels configured yet. Add a Slack or Discord webhook above.
          </div>
        ) : (
          channels.map((ch) => (
            <div key={ch.id} className="p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{ch.name}</span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono uppercase border border-line bg-stone text-muted">
                      {ch.provider}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                        ch.enabled
                          ? "border-ok/40 bg-ok/10 text-ok"
                          : "border-line bg-stone text-muted"
                      }`}
                    >
                      {ch.enabled ? "active" : "paused"}
                    </span>
                    {ch.last_status && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                          ch.last_status === "ok"
                            ? "border-ok/40 bg-ok/10 text-ok"
                            : "border-warn/40 bg-warn/10 text-warn"
                        }`}
                      >
                        last: {ch.last_status}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-muted mt-1 truncate">
                    {ch.webhook_url_masked}
                  </div>
                  {ch.last_error && (
                    <div className="text-xs font-mono text-warn mt-1">{ch.last_error}</div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleTest(ch)}
                    disabled={testingId === ch.id}
                  >
                    <Send className="h-3.5 w-3.5 mr-1.5" />
                    {testingId === ch.id ? "Sending..." : "Send Test Alert"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleToggleEnabled(ch)}
                  >
                    {ch.enabled ? "Pause" : "Enable"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleDelete(ch)}
                    aria-label={`Delete ${ch.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {EVENT_OPTIONS.map((ev) => {
                  const active = ch.events.includes(ev.key);
                  return (
                    <button
                      key={ev.key}
                      type="button"
                      onClick={() => void handleToggleChannelEvent(ch, ev.key)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                        active
                          ? "border-accent/50 bg-accent/10 text-ink"
                          : "border-line bg-stone text-muted"
                      }`}
                    >
                      {ev.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default function AlertsPage() {
  return (
    <FeatureGate feature="ops.slack_alerts">
      <AlertsContent />
    </FeatureGate>
  );
}
