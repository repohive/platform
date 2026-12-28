"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@repohive/ui-components";
import { FeatureGate } from "@/components/FeatureGate";
import { useToastState } from "@/components/ToastScope";
import {
  createScimToken,
  fetchScimTokens,
  fetchSsoConfig,
  revokeScimToken,
  updateSsoConfig,
  type ScimTokenDTO,
  type SsoConfigDTO,
} from "@/lib/api";

function CopyBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="flex items-center gap-2">
        <input
          type="text"
          readOnly
          value={value}
          className="rh-input rh-width-full rh-font-mono text-xs"
        />
        <Button type="button" size="sm" onClick={() => void copy()} aria-label={`Copy ${label}`}>
          {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
        </Button>
      </div>
    </div>
  );
}

function SsoScimInner() {
  const [cfg, setCfg] = useState<SsoConfigDTO | null>(null);
  const [tokens, setTokens] = useState<ScimTokenDTO[]>([]);
  const [providerName, setProviderName] = useState("Okta");
  const [idpEntityId, setIdpEntityId] = useState("");
  const [idpSsoUrl, setIdpSsoUrl] = useState("");
  const [idpCert, setIdpCert] = useState("");
  const [domainsText, setDomainsText] = useState("");
  const [enforceSso, setEnforceSso] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  const [newTokenName, setNewTokenName] = useState("");
  const [minting, setMinting] = useState(false);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    try {
      const [sso, scim] = await Promise.all([fetchSsoConfig(), fetchScimTokens()]);
      setCfg(sso);
      setTokens(scim);
      setProviderName(sso.provider_name || "Custom SAML");
      setIdpEntityId(sso.idp_entity_id || "");
      setIdpSsoUrl(sso.idp_sso_url || "");
      setIdpCert(sso.idp_x509_cert || "");
      setDomainsText((sso.domains || []).join(", "));
      setEnforceSso(sso.enforce_sso);
      setEnabled(sso.enabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load SSO & SCIM settings.");
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveSso(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const domains = domainsText
        .split(",")
        .map((d) => d.trim())
        .filter(Boolean);
      const updated = await updateSsoConfig({
        provider_name: providerName.trim(),
        idp_entity_id: idpEntityId.trim(),
        idp_sso_url: idpSsoUrl.trim(),
        idp_x509_cert: idpCert.trim(),
        domains,
        enforce_sso: enforceSso,
        enabled,
      });
      setCfg(updated);
      setNotice("SAML 2.0 SSO configuration saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save SAML SSO configuration.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    setMinting(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createScimToken(newTokenName.trim());
      setRevealedToken(created.token);
      setNewTokenName("");
      await load();
      setNotice("SCIM v2 bearer token created. Copy it now — it will not be shown again.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create SCIM token.");
    } finally {
      setMinting(false);
    }
  }

  async function handleRevokeToken(tok: ScimTokenDTO) {
    try {
      await revokeScimToken(tok.id);
      await load();
      setNotice(`Revoked SCIM token "${tok.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke SCIM token.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-line bg-surface p-6 space-y-4">
        <h2 className="font-semibold text-base flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent" />
          Service Provider (SP) Endpoints
        </h2>
        <p className="text-xs text-muted">
          Paste these values into Okta, Microsoft Entra ID, Google Workspace, or any SAML 2.0 Identity Provider.
        </p>
        {cfg && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <CopyBox label="SP Metadata XML URL" value={cfg.sp_metadata_url} />
            <CopyBox label="ACS (Assertion Consumer Service) URL" value={cfg.acs_url} />
            <CopyBox label="SP Entity ID" value={cfg.sp_entity_id} />
            <CopyBox label="SCIM v2 Base URL" value={cfg.scim_base_url} />
          </div>
        )}
      </div>

      <form onSubmit={handleSaveSso} className="rounded-xl border border-line bg-surface p-6 space-y-4">
        <h2 className="font-semibold text-base">Identity Provider (IdP) Configuration</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="sso-provider" className="block text-sm font-medium">
              Provider Name
            </label>
            <input
              id="sso-provider"
              type="text"
              required
              value={providerName}
              onChange={(e) => setProviderName(e.target.value)}
              placeholder="Okta"
              className="rh-input rh-width-full"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sso-domains" className="block text-sm font-medium">
              Verified Email Domains (comma-separated)
            </label>
            <input
              id="sso-domains"
              type="text"
              value={domainsText}
              onChange={(e) => setDomainsText(e.target.value)}
              placeholder="acme.com, acme.io"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sso-entity" className="block text-sm font-medium">
              IdP Entity ID / Issuer
            </label>
            <input
              id="sso-entity"
              type="text"
              required
              value={idpEntityId}
              onChange={(e) => setIdpEntityId(e.target.value)}
              placeholder="http://www.okta.com/exk..."
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sso-url" className="block text-sm font-medium">
              IdP Single Sign-On URL
            </label>
            <input
              id="sso-url"
              type="url"
              required
              value={idpSsoUrl}
              onChange={(e) => setIdpSsoUrl(e.target.value)}
              placeholder="https://acme.okta.com/app/repohive/sso/saml"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sso-cert" className="block text-sm font-medium">
            IdP X.509 Signing Certificate (PEM)
          </label>
          <textarea
            id="sso-cert"
            rows={5}
            required
            value={idpCert}
            onChange={(e) => setIdpCert(e.target.value)}
            placeholder="-----BEGIN CERTIFICATE-----"
            className="rh-input rh-width-full rh-font-mono text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Enable SAML 2.0 SSO</span>
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={enforceSso}
              onChange={(e) => setEnforceSso(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Enforce SSO for verified domains</span>
          </label>
        </div>

        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving..." : "Save SAML SSO Settings"}
        </Button>
      </form>

      <div className="rounded-xl border border-line bg-surface p-6 space-y-4">
        <h2 className="font-semibold text-base flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-accent" />
          SCIM v2 Provisioning Tokens
        </h2>
        <form onSubmit={handleCreateToken} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[220px] space-y-1.5">
            <label htmlFor="scim-name" className="block text-sm font-medium">
              Token Label
            </label>
            <input
              id="scim-name"
              type="text"
              required
              value={newTokenName}
              onChange={(e) => setNewTokenName(e.target.value)}
              placeholder="Okta Directory Sync"
              className="rh-input rh-width-full"
            />
          </div>
          <Button type="submit" variant="primary" disabled={minting}>
            {minting ? "Generating..." : "Generate SCIM Token"}
          </Button>
        </form>

        {revealedToken && (
          <div className="rounded-lg border border-ok/40 bg-ok/10 p-4 space-y-2">
            <div className="text-xs font-medium text-ok">
              Copy this SCIM bearer token now — it is shown only once.
            </div>
            <CopyBox label="Bearer Token" value={revealedToken} />
          </div>
        )}

        <div className="divide-y divide-line border border-line rounded-lg">
          {tokens.length === 0 ? (
            <div className="p-4 text-sm text-muted">No SCIM tokens generated yet.</div>
          ) : (
            tokens.map((tok) => (
              <div
                key={tok.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{tok.name}</span>
                    <span className="font-mono text-xs text-muted">{tok.token_prefix}...</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                        tok.revoked_at
                          ? "border-warn/40 bg-warn/10 text-warn"
                          : "border-ok/40 bg-ok/10 text-ok"
                      }`}
                    >
                      {tok.revoked_at ? "revoked" : "active"}
                    </span>
                  </div>
                  <div className="text-xs text-muted mt-0.5">
                    Created {new Date(tok.created_at).toLocaleDateString()}
                    {tok.last_used_at &&
                      ` · Last used ${new Date(tok.last_used_at).toLocaleString()}`}
                  </div>
                </div>
                {!tok.revoked_at && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleRevokeToken(tok)}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    Revoke
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function SsoScimPanel() {
  return (
    <FeatureGate feature="gov.sso_saml">
      <SsoScimInner />
    </FeatureGate>
  );
}
