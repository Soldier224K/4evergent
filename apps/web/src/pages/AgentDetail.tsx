import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api';
import { buildAgentNameMap } from '../agentNames';
import { describeApiError } from '../apiErrors';
import { useApiResource } from '../useApiResource';
import type { AgentRecord, ActivityRecord, PolicyRules } from '../types';
import { ScheduleManagement } from './ScheduleManagement';
import { ExecutionList } from './ExecutionList';
import { AgentName, StatusBadge, Skeleton, EmptyState } from '../components';
import { validateStellarAddressField, validateAssetCodeField } from '../validation';

type SpendingData = Record<string, { used: number; limit: string; remaining: number }>;

function SpendingCard({ asset, data }: { asset: string; data: SpendingData[string] }) {
  const limitNum = parseFloat(data.limit) || 0;
  const pct = limitNum > 0 ? Math.min(100, Math.round((data.used / limitNum) * 100)) : 0;
  return (
    <div className="spending-asset">
      <div className="spending-header">
        <span className="spending-asset-name">{asset}</span>
        <span className="spending-values">{data.used} / {data.limit}</span>
      </div>
      <div
        className="progress-bar"
        role="progressbar"
        aria-label={`Daily spending for ${asset}`}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="spending-remaining">Remaining: {data.remaining}</div>
    </div>
  );
}

function StatusControls({
  agentId,
  currentStatus,
  onStatusChange,
}: {
  agentId: string;
  currentStatus: string;
  onStatusChange: (newStatus: string) => void;
}) {
  const [mutating, setMutating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleChange = async (newStatus: string) => {
    if (mutating) return;
    setMutating(newStatus);
    setError(null);
    try {
      const res = await api.updateAgentStatus(agentId, newStatus);
      onStatusChange(res.status);
    } catch (e: any) {
      setError(describeApiError(e, 'Failed to update status'));
    } finally {
      setMutating(null);
    }
  };

  if (currentStatus === 'disabled') {
    return (
      <div className="status-controls">
        <span className="muted">Disabled agents cannot be re-enabled.</span>
        {error && <div className="error" role="alert">{error}</div>}
      </div>
    );
  }

  return (
    <div className="status-controls">
      {currentStatus === 'active' && (
        <>
          <button disabled={mutating !== null} onClick={() => handleChange('paused')}>
            {mutating === 'paused' ? 'Pausing...' : 'Pause'}
          </button>
          <button disabled={mutating !== null} onClick={() => handleChange('disabled')}>
            {mutating === 'disabled' ? 'Disabling...' : 'Disable'}
          </button>
        </>
      )}
      {currentStatus === 'paused' && (
        <>
          <button disabled={mutating !== null} onClick={() => handleChange('active')}>
            {mutating === 'active' ? 'Resuming...' : 'Resume'}
          </button>
          <button disabled={mutating !== null} onClick={() => handleChange('disabled')}>
            {mutating === 'disabled' ? 'Disabling...' : 'Disable'}
          </button>
        </>
      )}
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}

function AgentHeader({
  agent,
  onStatusChange,
}: {
  agent: AgentRecord;
  onStatusChange: (newStatus: string) => void;
}) {
  const statusClass = agent.status === 'active' ? 'badge-ok'
    : agent.status === 'paused' ? 'badge-warn'
    : 'badge-err';
  return (
    <div className="agent-header">
      <div className="agent-header-main">
        <h1>{agent.displayName}</h1>
        <div className="agent-header-meta">
          <span className={`badge ${statusClass}`}>{agent.status}</span>
          <span className="agent-address"><code>{agent.stellarAddress.slice(0, 12)}...</code><small className="muted">Display only — transactions use the shared server signer account.</small></span>
          <span className="muted">ID: {agent.id.slice(0, 8)}</span>
        </div>
      </div>
      <StatusControls agentId={agent.id} currentStatus={agent.status} onStatusChange={onStatusChange} />
    </div>
  );
}

const _DEFAULT_POLICY: PolicyRules = {
  maxTxAmount: { XLM: '100' },
  dailySpendingLimit: { XLM: '500' },
  allowedAssets: ['XLM'],
  allowedDestinations: [],
  allowedContractIds: [],
  txTypeRestrictions: {
    payment: true,
    trustline: true,
    contract_call: false,
    account_settings: false,
  },
  approvalThreshold: '50',
  requireHumanApprovalForAmountAbove: '50',
};

function deepClonePolicy(policy: PolicyRules): PolicyRules {
  return {
    maxTxAmount: { ...policy.maxTxAmount },
    dailySpendingLimit: { ...policy.dailySpendingLimit },
    allowedAssets: [...policy.allowedAssets],
    allowedDestinations: [...policy.allowedDestinations],
    allowedContractIds: [...policy.allowedContractIds],
    txTypeRestrictions: { ...policy.txTypeRestrictions },
    approvalThreshold: policy.approvalThreshold,
    requireHumanApprovalForAmountAbove: policy.requireHumanApprovalForAmountAbove,
  };
}

function PolicySummary({ agentId }: { agentId: string }) {
  const { data: policy, loading, error } = useApiResource<PolicyRules>(
    async () => {
      const res = await api.getPolicy(agentId);
      return res.policy;
    },
    [agentId],
    { errorFallback: 'Unknown error' },
  );

  if (loading) return <Skeleton label="Loading policy summary..." />;
  if (error) return <div className="error" role="alert">Failed to load policy summary: {error}</div>;
  if (!policy) return null;

  const limits = Object.entries(policy.maxTxAmount);
  const assets = Object.entries(policy.dailySpendingLimit);

  return (
    <div className="policy-summary">
      <div className="policy-summary-grid">
        {limits.map(([asset, amount]) => (
          <div key={`tx-${asset}`} className="policy-summary-item">
            <span className="policy-summary-label">Max Tx ({asset})</span>
            <span className="policy-summary-value">{amount}</span>
          </div>
        ))}
        <div className="policy-summary-item">
          <span className="policy-summary-label">Approval Threshold</span>
          {/* Engine enforces requireHumanApprovalForAmountAbove (packages/policy/src/engine.ts:173). */}
          <span className="policy-summary-value">{policy.requireHumanApprovalForAmountAbove}</span>
        </div>
        {assets.map(([asset, limit]) => (
          <div key={`daily-${asset}`} className="policy-summary-item">
            <span className="policy-summary-label">Daily Limit ({asset})</span>
            <span className="policy-summary-value">{limit}</span>
          </div>
        ))}
        <div className="policy-summary-item">
          <span className="policy-summary-label">Allowed Assets</span>
          <span className="policy-summary-value">{policy.allowedAssets.join(', ')}</span>
        </div>
        <div className="policy-summary-item">
          <span className="policy-summary-label">Destinations</span>
          <span className="policy-summary-value">
            {policy.allowedDestinations.length === 0 ? 'Any' : policy.allowedDestinations.length + ' whitelisted'}
          </span>
        </div>
      </div>
    </div>
  );
}

function PolicySettings({ agentId }: { agentId: string }) {
  const [policy, setPolicy] = useState<PolicyRules | null>(null);
  const [version, setVersion] = useState<number | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [form, setForm] = useState<PolicyRules | null>(null);
  const [destinationChipError, setDestinationChipError] = useState<string | null>(null);
  const [assetChipError, setAssetChipError] = useState<string | null>(null);

  const { loading, error: loadError } = useApiResource(
    () => api.getPolicy(agentId),
    [agentId],
    {
      errorFallback: 'Failed to load policy',
      onSuccess: (res) => {
        setPolicy(deepClonePolicy(res.policy));
        setForm(deepClonePolicy(res.policy));
        setVersion(res.version);
        setUpdatedAt(res.updatedAt);
        setSaveError(null);
      },
    },
  );
  const error = saveError ?? loadError;

  const updateForm = (patch: Partial<PolicyRules>) => {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateAmountField = (
    field: 'maxTxAmount' | 'dailySpendingLimit',
    asset: string,
    value: string,
  ) => {
    setForm((prev) => {
      if (!prev) return prev;
      const next = { ...prev[field] };
      if (value.trim() === '') {
        delete next[asset];
      } else {
        next[asset] = value;
      }
      return { ...prev, [field]: next };
    });
  };

  const addListItem = (field: 'allowedAssets' | 'allowedDestinations' | 'allowedContractIds', value: string): boolean => {
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (field === 'allowedDestinations') {
      const addrErr = validateStellarAddressField(trimmed, 'Destination address');
      if (addrErr) {
        setDestinationChipError(addrErr);
        return false;
      }
      setDestinationChipError(null);
    }
    if (field === 'allowedAssets') {
      const assetErr = validateAssetCodeField(trimmed, 'Allowed asset code');
      if (assetErr) {
        setAssetChipError(assetErr);
        return false;
      }
      setAssetChipError(null);
    }
    setForm((prev) => {
      if (!prev) return prev;
      if (prev[field].includes(trimmed)) return prev;
      return { ...prev, [field]: [...prev[field], trimmed] };
    });
    return true;
  };

  const removeListItem = (field: 'allowedAssets' | 'allowedDestinations' | 'allowedContractIds', value: string) => {
    setForm((prev) => {
      if (!prev) return prev;
      return { ...prev, [field]: prev[field].filter((v) => v !== value) };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    setSaveError(null);
    setSuccess(null);
    try {
      // #326: the policy engine only reads `requireHumanApprovalForAmountAbove`
      // (packages/policy/src/engine.ts:173). Send both fields with the same
      // value so a saved policy cannot carry two diverging thresholds.
      const enforced = form.requireHumanApprovalForAmountAbove;
      const payload: PolicyRules = {
        ...form,
        approvalThreshold: enforced,
        requireHumanApprovalForAmountAbove: enforced,
      };
      const res = await api.updatePolicy(agentId, payload);
      setPolicy(deepClonePolicy(res.policy));
      setForm(deepClonePolicy(res.policy));
      setVersion(res.version);
      setUpdatedAt(new Date().toISOString());
      setSuccess(`Policy updated (version ${res.version})`);
    } catch (e: unknown) {
      setSaveError(describeApiError(e, 'Failed to save policy'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Skeleton label="Loading policy..." />;
  if (error && !form) return <div className="error" role="alert">{error}</div>;
  if (!form) return <div className="error" role="alert">Unable to load policy</div>;

  const isDirty =
    policy && JSON.stringify(form) !== JSON.stringify(policy);

  const limitAssets = Array.from(
    new Set([
      'XLM',
      ...form.allowedAssets,
      ...Object.keys(form.maxTxAmount),
      ...Object.keys(form.dailySpendingLimit),
    ]),
  ).filter(
    (asset) =>
      form.allowedAssets.includes(asset) ||
      form.maxTxAmount[asset] !== undefined ||
      form.dailySpendingLimit[asset] !== undefined,
  );

  return (
    <form onSubmit={handleSave} className="policy-form">
      {error && <div className="error" role="alert">{error}</div>}
      {success && <div className="success" role="status">{success}</div>}

      <div className="policy-section">
        <h3>Limits</h3>
        <div className="form-grid">
          {limitAssets.map((asset) => {
            const slug = asset.toLowerCase();
            const hasMaxTx = Boolean(form.maxTxAmount[asset]?.trim());
            const hasDaily = Boolean(form.dailySpendingLimit[asset]?.trim());
            return (
              <div key={asset} className="policy-asset-limits" style={{ display: 'contents' }}>
                <label>
                  <span>Max Transaction Amount ({asset})</span>
                  <input
                    id={`policy-max-tx-${slug}`}
                    type="number"
                    step="0.0000001"
                    min="0"
                    value={form.maxTxAmount[asset] ?? ''}
                    onChange={(e) => updateAmountField('maxTxAmount', asset, e.target.value)}
                    placeholder={asset === 'XLM' ? '100' : 'Uncapped'}
                  />
                  <small>
                    {hasMaxTx
                      ? `Maximum ${asset} amount allowed for a single intent. Transactions above this are denied.`
                      : `No per-transaction cap set — ${asset} intents have no max transaction limit.`}
                  </small>
                </label>
                <label>
                  <span>Daily Spending Limit ({asset})</span>
                  <input
                    id={`policy-daily-limit-${slug}`}
                    type="number"
                    step="0.0000001"
                    min="0"
                    value={form.dailySpendingLimit[asset] ?? ''}
                    onChange={(e) => updateAmountField('dailySpendingLimit', asset, e.target.value)}
                    placeholder={asset === 'XLM' ? '500' : 'Uncapped'}
                  />
                  <small>
                    {hasDaily
                      ? `Aggregate daily ${asset} spending limit enforced by backend. Once reached, further intents are denied until the next day.`
                      : `No daily cap set — ${asset} daily spending is uncapped.`}
                  </small>
                </label>
              </div>
            );
          })}
          <label>
            <span>Require Human Approval Above (XLM)</span>
            <input
              id="policy-require-human-approval-above"
              type="number"
              step="0.0000001"
              min="0"
              value={form.requireHumanApprovalForAmountAbove}
              onChange={(e) => {
                const v = e.target.value;
                // Keep both fields in lockstep; only requireHumanApprovalForAmountAbove is enforced.
                updateForm({
                  approvalThreshold: v,
                  requireHumanApprovalForAmountAbove: v,
                });
              }}
              placeholder="50"
            />
            <small>Intents at or above this amount require human approval before execution.</small>
          </label>
        </div>
      </div>

      <div className="policy-section">
        <h3>Allowed Assets</h3>
        <div className="chip-list">
          {form.allowedAssets.map((asset) => (
            <span key={asset} className="chip">
              {asset}
              <button type="button" className="chip-remove" aria-label={`Remove allowed asset ${asset}`} onClick={() => removeListItem('allowedAssets', asset)}>&times;</button>
            </span>
          ))}
        </div>
        <div className="inline-input">
          <input
            type="text"
            aria-label="Add allowed asset"
            placeholder="Add asset (e.g. USDC)"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (addListItem('allowedAssets', (e.target as HTMLInputElement).value)) {
                  (e.target as HTMLInputElement).value = '';
                }
              }
            }}
          />
        </div>
        {assetChipError && <div className="field-error error" role="alert" data-testid="policy-asset-chip-error">{assetChipError}</div>}
        <small>Assets the agent is allowed to transact with.</small>
      </div>

      <div className="policy-section">
        <h3>Allowed Destinations</h3>
        <div className="chip-list">
          {form.allowedDestinations.length === 0 && <span className="muted">No restrictions (any destination allowed)</span>}
          {form.allowedDestinations.map((dest) => (
            <span key={dest} className="chip">
              {dest}
              <button type="button" className="chip-remove" aria-label={`Remove allowed destination ${dest}`} onClick={() => removeListItem('allowedDestinations', dest)}>&times;</button>
            </span>
          ))}
        </div>
        <div className="inline-input">
          <input
            type="text"
            aria-label="Add allowed destination"
            placeholder="Add destination (G...)"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (addListItem('allowedDestinations', (e.target as HTMLInputElement).value)) {
                  (e.target as HTMLInputElement).value = '';
                }
              }
            }}
          />
        </div>
        {destinationChipError && <div className="field-error error" role="alert" data-testid="policy-destination-chip-error">{destinationChipError}</div>}
        <small>Optional whitelist of allowed destination addresses. Empty means any destination is allowed.</small>
      </div>

      <div className="policy-section">
        <h3>Allowed Operations</h3>
        <div className="checkbox-grid">
          <label className="checkbox-label">
            <input
              id="policy-op-payment"
              type="checkbox"
              checked={form.txTypeRestrictions.payment ?? false}
              onChange={(e) => updateForm({ txTypeRestrictions: { ...form.txTypeRestrictions, payment: e.target.checked } })}
            />
            <span>Payment</span>
          </label>
          <label className="checkbox-label">
            <input
              id="policy-op-trustline"
              type="checkbox"
              checked={form.txTypeRestrictions.trustline ?? false}
              onChange={(e) => updateForm({ txTypeRestrictions: { ...form.txTypeRestrictions, trustline: e.target.checked } })}
            />
            <span>Trustline</span>
          </label>
          <label className="checkbox-label">
            <input
              id="policy-op-contract-call"
              type="checkbox"
              checked={form.txTypeRestrictions.contract_call ?? false}
              onChange={(e) => updateForm({ txTypeRestrictions: { ...form.txTypeRestrictions, contract_call: e.target.checked } })}
            />
            <span>Contract Call</span>
          </label>
          <label className="checkbox-label">
            <input
              id="policy-op-account-settings"
              type="checkbox"
              checked={form.txTypeRestrictions.account_settings ?? false}
              onChange={(e) => updateForm({ txTypeRestrictions: { ...form.txTypeRestrictions, account_settings: e.target.checked } })}
            />
            <span>Account Settings</span>
          </label>
        </div>
      </div>

      <div className="policy-meta">
        {version !== null && <span className="muted">Version: {version}</span>}
        {updatedAt && <span className="muted">Last updated: {new Date(updatedAt).toLocaleString()}</span>}
      </div>

      <div className="form-actions">
        <button type="submit" disabled={saving || !isDirty}>
          {saving ? 'Saving...' : 'Save Policy'}
        </button>
        {!isDirty && <span className="muted">No changes</span>}
      </div>
    </form>
  );
}

export default function AgentDetail() {
  const agentId = useParams<{ agentId: string }>().agentId ?? '';
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const { data: spending, error: spendingError } = useApiResource<SpendingData>(
    async () => {
      const res = await api.getAgentSpending(agentId);
      return res.spending;
    },
    [agentId],
    { errorFallback: 'Failed to load spending' },
  );

  const {
    data: agent,
    setData: setAgent,
    loading,
    error,
    reload: retry,
  } = useApiResource<AgentRecord>(
    () => api.getAgent(agentId),
    [agentId],
    { errorFallback: 'Failed to load agent' },
  );

  const {
    data: activity,
    error: activityError,
    reload: retryActivity,
  } = useApiResource<ActivityRecord[]>(
    async () => (await api.agentActivity(agentId, 20)).activity,
    [agentId],
    { errorFallback: 'Failed to load activity' },
  );

  if (loading) {
    return <Skeleton label="Loading agent..." />;
  }
  if (error) {
    return <EmptyState title="Failed to load agent" message={error} error={true} actionLabel="Retry" onAction={retry} />;
  }
  if (!agent) {
    return (
      <div className="empty-state">
        <h2>Agent not found</h2>
        <p>This agent does not exist or you do not have access.</p>
      </div>
    );
  }

  const handleStatusChange = (newStatus: string) => {
    setAgent((prev) =>
      prev ? { ...prev, status: newStatus as typeof prev.status } : prev,
    );
  };
  const agentNames = buildAgentNameMap([agent]);

  return (
    <section>
      <AgentHeader agent={agent} onStatusChange={handleStatusChange} />
      <div className="block">
        <h2>Financial Control</h2>
        {spending === null && spendingError === null ? (
          <Skeleton label="Loading spending..." />
        ) : spendingError ? (
          <div className="error" role="alert">{spendingError}</div>
        ) : spending && Object.keys(spending).length > 0 ? (
          <div className="spending-overview">
            {Object.entries(spending).map(([asset, data]) => (
              <SpendingCard key={asset} asset={asset} data={data} />
            ))}
          </div>
        ) : (
          <div className="empty-state"><p>No daily spending limits configured.</p></div>
        )}
      </div>
      <div className="block">
        <h2>Recent Activity</h2>
        {activity === null && activityError === null ? (
          <Skeleton label="Loading activity..." />
        ) : activityError ? (
          <div className="error-banner" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-sm)' }}>
            <span>{activityError}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={retryActivity}>Retry</button>
          </div>
        ) : activity && activity.length === 0 ? (
          <div className="empty-state">
            <p>This agent has no activity yet.</p>
          </div>
        ) : (
          <table>
            <thead>
              <tr><th>ID</th><th>Agent</th><th>Type</th><th>Amount</th><th>Status</th><th>Time</th></tr>
            </thead>
            <tbody>
              {(activity ?? []).map((r) => (
                <tr key={r.id}>
                  <td><code>{r.id.slice(0, 8)}</code></td>
                  <td><AgentName agentId={r.agentId} agentNames={agentNames} /></td>
                  <td>{r.intent.type}</td>
                  <td>{r.intent.amount || '-'} {r.intent.asset || ''}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td>{new Date(r.createdAt).toLocaleTimeString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="block">
        <h2>Schedules</h2>
        {scheduleError && <div className="error" role="alert">{scheduleError}</div>}
        <ScheduleManagement agentId={agentId} onError={setScheduleError} />
      </div>
      <div className="block">
        <h2>Executions</h2>
        <ExecutionList agentId={agentId} />
      </div>
      <div className="block">
        <h2>Policy</h2>
        <PolicySummary agentId={agentId} />
        <div className="policy-edit-section">
          <PolicySettings agentId={agentId} />
        </div>
      </div>
    </section>
  );
}
