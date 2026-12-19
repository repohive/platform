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
          <p className="font-mono text-xs uppercase tracking-wider text-[#52514c]">
            Observability & Telemetry
          </p>
          <h1 className="font-display text-3xl text-[#141413] mt-1">
            Logs, Webhooks & Audit Trail
          </h1>
          <p className="text-sm text-[#52514c] mt-1">
            Inspect zero-credential sandbox execution logs, replay GitHub webhooks, and verify workspace audit events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-md border border-[#ddd8cc] bg-[#efece4] font-mono text-xs text-[#52514c]">
            Retention: <strong className="text-[#141413]">{retentionDays}d</strong> ({entitlements?.plan ?? "FREE"})
          </span>
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#c6bfb0] bg-white text-xs font-medium text-[#141413] hover:border-[#141413]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#0f766e]/30 bg-[#0f766e]/10 px-4 py-2.5 text-sm text-[#0f766e]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#c23e1b]/30 bg-[#c23e1b]/10 px-4 py-2.5 text-sm text-[#c23e1b]">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ddd8cc]">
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
                    ? "border-[#141413] text-[#141413]"
                    : "border-transparent text-[#52514c] hover:text-[#141413]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#efece4] text-[#52514c]">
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
                    ? "bg-[#0f766e] text-white border-[#0f766e]"
                    : "bg-white text-[#141413] border-[#c6bfb0] hover:border-[#141413]"
                }`}
              >
                <Radio className={`h-3.5 w-3.5 ${liveStream ? "animate-pulse" : ""}`} />
                {liveStream ? "Live SSE Streaming" : "Start Live SSE"}
              </button>
            ) : (
              <span className="font-mono text-[11px] text-[#52514c] px-2.5 py-1 rounded border border-[#ddd8cc] bg-[#efece4]">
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
              <Search className="h-4 w-4 text-[#52514c] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by repo, message, step kind..."
                className="w-full pl-9 pr-3 py-2 rounded-md border border-[#c6bfb0] bg-white text-sm"
              />
            </div>
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value)}
              className="px-3 py-2 rounded-md border border-[#c6bfb0] bg-white text-sm"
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
              className="px-3 py-2 rounded-md border border-[#c6bfb0] bg-white text-sm"
            >
              <option value="">All levels</option>
              <option value="INFO">INFO</option>
              <option value="WARN">WARN</option>
              <option value="ERROR">ERROR</option>
            </select>
          </div>

          <div className="rounded-xl border border-[#ddd8cc] bg-[#181816] text-[#f7f5f0] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#2e2e2a] flex items-center justify-between text-xs font-mono text-[#a8a49c]">
              <span>SANDBOX & EXECUTION LOG STREAM</span>
              <span>{loading ? "Loading..." : `${logs.length} events`}</span>
            </div>
            <div className="divide-y divide-[#262623] max-h-[520px] overflow-y-auto font-mono text-xs">
              {logs.length === 0 ? (
                <div className="p-8 text-center text-[#a8a49c]">
                  No log entries match your current filter.
                </div>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 py-3 hover:bg-[#22221f] transition-colors flex flex-col sm:flex-row sm:items-baseline gap-2"
                  >
                    <span className="text-[#8a867e] shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 ${
                        entry.level === "ERROR"
                          ? "bg-[#c23e1b]/25 text-[#ff8a6b]"
                          : entry.level === "WARN"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-[#0f766e]/25 text-[#5eead4]"
                      }`}
                    >
                      {entry.level}
                    </span>
                    <span className="text-[#d6d2c8] shrink-0">
                      [{entry.repo_full_name ?? "workspace"} · {entry.agent ?? entry.source}]
                    </span>
                    <span className="text-[#a8a49c] shrink-0">{entry.kind}</span>
                    <span className="text-[#f7f5f0] flex-1 break-words">{entry.message}</span>
                    {entry.cost_tokens > 0 && (
                      <span className="text-[#8a867e] shrink-0">{entry.cost_tokens} tok</span>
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
          <div className="lg:col-span-2 rounded-xl border border-[#ddd8cc] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#efece4] text-xs font-mono uppercase text-[#52514c] border-b border-[#ddd8cc]">
                  <tr>
                    <th className="px-4 py-3">Event</th>
                    <th className="px-4 py-3">Repository</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efece4]">
                  {webhooks.map((wh) => (
                    <tr
                      key={wh.id}
                      onClick={() => setSelectedWebhook(wh)}
                      className={`cursor-pointer hover:bg-[#faf8f4] ${
                        selectedWebhook?.id === wh.id ? "bg-[#f7f5f0]" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-[#141413]">
                          {wh.event}
                        </div>
                        <div className="font-mono text-[11px] text-[#52514c]">{wh.delivery_id}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#52514c]">
                        {wh.repo_full_name ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border font-mono text-[11px] ${
                            wh.status === "failed"
                              ? "bg-[#c23e1b]/10 text-[#c23e1b] border-[#c23e1b]/30"
                              : "bg-[#0f766e]/10 text-[#0f766e] border-[#0f766e]/30"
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
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#141413] text-xs font-medium text-[#141413] hover:bg-[#141413] hover:text-[#f7f5f0] disabled:opacity-50"
                          >
                            <RotateCw className="h-3 w-3" />
                            {busyId === wh.delivery_id ? "Replaying..." : "Replay"}
                          </button>
                        ) : (
                          <span className="font-mono text-[11px] text-[#52514c]">PRO</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-[#ddd8cc] bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm text-[#141413]">Payload Inspector</h3>
              <span className="font-mono text-[11px] text-[#52514c]">HMAC Verified</span>
            </div>
            {selectedWebhook ? (
              <pre className="rounded-lg bg-[#181816] text-[#f7f5f0] p-3 text-xs font-mono overflow-x-auto max-h-[360px]">
                {JSON.stringify(selectedWebhook.payload_json ?? {}, null, 2)}
              </pre>
            ) : (
              <p className="text-xs text-[#52514c]">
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
              <p className="text-sm text-[#52514c]">
                Immutable record of every workspace control change, rollback, approval, and beta toggle.
              </p>
              <div className="flex items-center gap-2">
                {canExport ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleExport("csv")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#c6bfb0] bg-white text-xs font-medium hover:border-[#141413]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport("json")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#c6bfb0] bg-white text-xs font-medium hover:border-[#141413]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export JSON
                    </button>
                  </>
                ) : (
                  <span className="font-mono text-xs text-[#52514c] px-2.5 py-1 rounded border border-[#ddd8cc] bg-[#efece4]">
                    CSV / SIEM Export requires ENTERPRISE
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#ddd8cc] bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#efece4] text-xs font-mono uppercase text-[#52514c] border-b border-[#ddd8cc]">
                    <tr>
                      <th className="px-4 py-3">Timestamp</th>
                      <th className="px-4 py-3">Actor</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#efece4]">
                    {audits.map((row) => (
                      <tr key={row.id} className="hover:bg-[#faf8f4]">
                        <td className="px-4 py-3 font-mono text-xs text-[#52514c] whitespace-nowrap">
                          {new Date(row.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#141413]">
                          {row.actor_email}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded bg-[#efece4] border border-[#ddd8cc] font-mono text-[11px] text-[#141413]">
                            {row.action}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-[#141413]">{row.summary}</td>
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
