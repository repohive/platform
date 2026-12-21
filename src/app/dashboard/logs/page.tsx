"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Download,
  Radio,
  RefreshCw,
  RotateCw,
  ScrollText,
  Search,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import {
  exportAuditLogs,
  fetchAuditLogs,
  fetchLogs,
  fetchWebhookDeliveries,
  getLogStreamUrl,
  replayWebhook,
  type AuditLogDTO,
  type LogEntryDTO,
  type WebhookDeliveryDTO,
} from "@/lib/api";
import { FeatureGate, useEntitlements } from "@/components/FeatureGate";

type LogsTab = "runs" | "webhooks" | "audit";

export default function LogsPage() {
  const { entitlements } = useEntitlements();
  const [tab, setTab] = useState<LogsTab>("runs");
  const [logs, setLogs] = useState<LogEntryDTO[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookDeliveryDTO[]>([]);
  const [audits, setAudits] = useState<AuditLogDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("");
  const [agent, setAgent] = useState("");
  const [liveStream, setLiveStream] = useState(false);
  const [selectedWebhook, setSelectedWebhook] = useState<WebhookDeliveryDTO | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const canAudit = entitlements?.features?.["gov.audit_log"]?.allowed ?? false;
  const canLive = entitlements?.features?.["ops.live_logs"]?.allowed ?? false;
  const canReplay = entitlements?.features?.["ops.webhook_replay"]?.allowed ?? false;
  const canExport = entitlements?.features?.["gov.audit_export"]?.allowed ?? false;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [l, w] = await Promise.all([
        fetchLogs({ q: query || undefined, level: level || undefined, agent: agent || undefined }),
        fetchWebhookDeliveries(),
      ]);
      setLogs(l);
      setWebhooks(w);
      if (canAudit) {
        const a = await fetchAuditLogs(query || undefined);
        setAudits(a);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load logs");
    } finally {
      setLoading(false);
    }
  }, [query, level, agent, canAudit]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!liveStream || !canLive) return;
    const es = new EventSource(getLogStreamUrl(), { withCredentials: true });
    es.addEventListener("log", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as LogEntryDTO;
        setLogs((prev) => {
          if (prev.some((p) => p.id === parsed.id)) return prev;
          return [parsed, ...prev].slice(0, 150);
        });
      } catch {
        // Ignore malformed event
      }
    });
    es.onerror = () => {
      es.close();
      setLiveStream(false);
    };
    return () => es.close();
  }, [liveStream, canLive]);

  async function handleReplay(deliveryId: string) {
    setBusyId(deliveryId);
    setNotice(null);
    setError(null);
    try {
      const updated = await replayWebhook(deliveryId);
      setWebhooks((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      if (selectedWebhook?.id === updated.id) setSelectedWebhook(updated);
      setNotice(`Replayed webhook ${updated.event} (${updated.delivery_id}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Replay failed");
    } finally {
      setBusyId(null);
    }
  }

  async function handleExport(fmt: "csv" | "json") {
    setError(null);
    try {
      const text = await exportAuditLogs(fmt);
      const blob = new Blob([text], {
        type: fmt === "csv" ? "text/csv;charset=utf-8" : "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `repohive-audit-log.${fmt}`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Exported audit log as ${fmt.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  }

  const retentionDays = entitlements?.limits?.log_retention_days ?? 7;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-muted">
            Observability & Telemetry
          </p>
          <h1 className="font-display text-3xl text-ink mt-1">
            Logs, Webhooks & Audit Trail
          </h1>
          <p className="text-sm text-muted mt-1">
            Inspect zero-credential sandbox execution logs, replay GitHub webhooks, and verify workspace audit events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-md border border-line bg-stone font-mono text-xs text-muted">
            Retention: <strong className="text-ink">{retentionDays}d</strong> ({entitlements?.plan ?? "FREE"})
          </span>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line-strong bg-surface text-xs font-medium text-ink hover:border-ink"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-ok/30 bg-ok/10 px-4 py-2.5 text-sm text-ok">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5 text-sm text-accent">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line">
        <div className="flex gap-1 min-w-0 max-w-full overflow-x-auto">
          {(
            [
              { id: "runs", label: "Run & Sandbox Logs", icon: ScrollText, count: logs.length },
              { id: "webhooks", label: "Webhook Deliveries", icon: Webhook, count: webhooks.length },
              { id: "audit", label: "Audit Trail", icon: ShieldCheck, count: audits.length },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                  active
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-stone text-muted">
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>

        {tab === "runs" && (
          <div className="pb-2">
            {canLive ? (
              <button
                type="button"
                onClick={() => setLiveStream((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  liveStream
                    ? "bg-ok text-white border-ok"
                    : "bg-surface text-ink border-line-strong hover:border-ink"
                }`}
              >
                <Radio className={`h-3.5 w-3.5 ${liveStream ? "animate-pulse" : ""}`} />
                {liveStream ? "Live SSE Streaming" : "Start Live SSE"}
              </button>
            ) : (
              <span className="font-mono text-[11px] text-muted px-2.5 py-1 rounded border border-line bg-stone">
                Live SSE requires PRO
              </span>
            )}
          </div>
        )}
      </div>

      {/* TAB 1: Run & Sandbox Logs */}
      {tab === "runs" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2 relative">
              <Search className="h-4 w-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by repo, message, step kind..."
                className="w-full pl-9 pr-3 py-2 rounded-md border border-line-strong bg-surface text-sm"
              />
            </div>
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value)}
              className="px-3 py-2 rounded-md border border-line-strong bg-surface text-sm"
            >
              <option value="">All agents</option>
              <option value="triage">triage</option>
              <option value="fix">fix</option>
              <option value="review">review</option>
              <option value="rebase">rebase</option>
              <option value="bump_deps">bump_deps</option>
              <option value="plan">plan</option>
              <option value="build">build</option>
            </select>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="px-3 py-2 rounded-md border border-line-strong bg-surface text-sm"
            >
              <option value="">All levels</option>
              <option value="INFO">INFO</option>
              <option value="WARN">WARN</option>
              <option value="ERROR">ERROR</option>
            </select>
          </div>

          <div className="rounded-xl border border-line bg-panel text-panel-fg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-panel-line flex items-center justify-between text-xs font-mono text-panel-faint">
              <span>SANDBOX & EXECUTION LOG STREAM</span>
              <span>{loading ? "Loading..." : `${logs.length} events`}</span>
            </div>
            <div className="divide-y divide-panel-line max-h-[520px] overflow-y-auto font-mono text-xs">
              {logs.length === 0 ? (
                <div className="p-8 text-center text-panel-faint">
                  No log entries match your current filter.
                </div>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 py-3 hover:bg-panel-raised transition-colors flex flex-col sm:flex-row sm:items-baseline gap-2"
                  >
                    <span className="text-panel-faint shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 ${
                        entry.level === "ERROR"
                          ? "bg-accent/25 text-accent"
                          : entry.level === "WARN"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-ok/25 text-ok-bright"
                      }`}
                    >
                      {entry.level}
                    </span>
                    <span className="text-panel-muted shrink-0">
                      [{entry.repo_full_name ?? "workspace"} · {entry.agent ?? entry.source}]
                    </span>
                    <span className="text-panel-faint shrink-0">{entry.kind}</span>
                    <span className="text-panel-fg flex-1 break-words">{entry.message}</span>
                    {entry.cost_tokens > 0 && (
                      <span className="text-panel-faint shrink-0">{entry.cost_tokens} tok</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Webhook Deliveries */}
      {tab === "webhooks" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-xl border border-line bg-surface overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-stone text-xs font-mono uppercase text-muted border-b border-line">
                  <tr>
                    <th className="px-4 py-3">Event</th>
                    <th className="px-4 py-3">Repository</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone">
                  {webhooks.map((wh) => (
                    <tr
                      key={wh.id}
                      onClick={() => setSelectedWebhook(wh)}
                      className={`cursor-pointer hover:bg-surface ${
                        selectedWebhook?.id === wh.id ? "bg-paper" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-ink">
                          {wh.event}
                        </div>
                        <div className="font-mono text-[11px] text-muted">{wh.delivery_id}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted">
                        {wh.repo_full_name ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border font-mono text-[11px] ${
                            wh.status === "failed"
                              ? "bg-accent/10 text-accent border-accent/30"
                              : "bg-ok/10 text-ok border-ok/30"
                          }`}
                        >
                          {wh.status}
                          {wh.replayed_count > 0 ? ` (×${wh.replayed_count})` : ""}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        {canReplay ? (
                          <button
                            type="button"
                            disabled={busyId === wh.delivery_id}
                            onClick={() => handleReplay(wh.delivery_id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-ink text-xs font-medium text-ink hover:bg-contrast hover:text-contrast-fg disabled:opacity-50"
                          >
                            <RotateCw className="h-3 w-3" />
                            {busyId === wh.delivery_id ? "Replaying..." : "Replay"}
                          </button>
                        ) : (
                          <span className="font-mono text-[11px] text-muted">PRO</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm text-ink">Payload Inspector</h3>
              <span className="font-mono text-[11px] text-muted">HMAC Verified</span>
            </div>
            {selectedWebhook ? (
              <pre className="rounded-lg bg-panel text-panel-fg p-3 text-xs font-mono overflow-x-auto max-h-[360px]">
                {JSON.stringify(selectedWebhook.payload_json ?? {}, null, 2)}
              </pre>
            ) : (
              <p className="text-xs text-muted">
                Select any webhook delivery row to inspect its raw GitHub payload and replay status.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Audit Trail */}
      {tab === "audit" && (
        <FeatureGate feature="gov.audit_log">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">
                Immutable record of every workspace control change, rollback, approval, and beta toggle.
              </p>
              <div className="flex items-center gap-2">
                {canExport ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleExport("csv")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line-strong bg-surface text-xs font-medium hover:border-ink"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport("json")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-line-strong bg-surface text-xs font-medium hover:border-ink"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export JSON
                    </button>
                  </>
                ) : (
                  <span className="font-mono text-xs text-muted px-2.5 py-1 rounded border border-line bg-stone">
                    CSV / SIEM Export requires ENTERPRISE
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-line bg-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-stone text-xs font-mono uppercase text-muted border-b border-line">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone">
                    {audits.map((row) => (
                      <tr key={row.id} className="hover:bg-surface">
                        <td className="px-4 py-3 font-mono text-xs text-muted whitespace-nowrap">
                          {new Date(row.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink">
                          {row.actor_email}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded bg-stone border border-line font-mono text-[11px] text-ink">
                            {row.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-ink">{row.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </FeatureGate>
      )}
    </div>
  );
}
