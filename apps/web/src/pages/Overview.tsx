import { Link } from 'react-router-dom';
import { api } from '../api';
import { buildAgentNameMap } from '../agentNames';
import { useApiResource } from '../useApiResource';
import { AgentName, Card, Skeleton, EmptyState, StatusBadge, Section } from '../components';
import type { AgentRecord, ActivityRecord, ApprovalRecord } from '../types';

interface AttentionCounts {
  pendingApprovals: number;
  failedExecutions: number;
  deadLetterExecutions: number;
  retryingExecutions: number;
  stuckExecutions: number;
}

export default function Overview() {
  const {
    data: health,
    loading: healthLoading,
    error: healthError,
    reload: retryHealth,
  } = useApiResource<string>(
    async () => (await api.health()).signerAccountId,
    [],
    { errorFallback: 'Could not reach the API server. Check your network connection and verify the API URL.' },
  );

  const {
    data: agents,
    loading: agentsLoading,
    error: agentsError,
    reload: retryAgents,
  } = useApiResource<AgentRecord[]>(
    async () => (await api.listAllAgents()).agents,
    [],
    { errorFallback: 'Failed to load agents' },
  );

  const {
    data: approvals,
    loading: approvalsLoading,
    error: approvalsError,
    reload: retryApprovals,
  } = useApiResource<ApprovalRecord[]>(
    async () => (await api.listApprovals('pending_approval')).approvals,
    [],
    { errorFallback: 'Failed to load approvals' },
  );

  const {
    data: activity,
    loading: activityLoading,
    error: activityError,
    reload: retryActivity,
  } = useApiResource<ActivityRecord[]>(
    async () => (await api.listActivity()).activity,
    [],
    { errorFallback: 'Failed to load recent activity' },
  );

  const anyPrimaryLoaded = Boolean(health !== null || agents !== null || approvals !== null || activity !== null);
  const allPrimaryLoading = healthLoading && agentsLoading && approvalsLoading && activityLoading;
  const allPrimaryFailed =
    !healthLoading &&
    !agentsLoading &&
    !approvalsLoading &&
    !activityLoading &&
    Boolean(healthError && agentsError && approvalsError && activityError);

  const { data: attention, error: attentionError, reload: retryAttention } = useApiResource<AttentionCounts>(
    () => api.getOverviewAttention(),
    [anyPrimaryLoaded],
    {
      enabled: anyPrimaryLoaded,
      errorFallback: 'Failed to load operational status',
    },
  );

  const retryAll = () => {
    retryHealth();
    retryAgents();
    retryApprovals();
    retryActivity();
  };

  if (allPrimaryLoading && !anyPrimaryLoaded) return <Skeleton label="Connecting to API..." />;
  if (allPrimaryFailed) {
    return (
      <EmptyState
        title="API Unavailable"
        message={healthError ?? 'Could not reach the API server.'}
        error={true}
        actionLabel="Retry"
        onAction={retryAll}
      />
    );
  }

  const agentList = agents ?? [];
  const activeAgents = agentList.filter((a) => a.status === 'active').length;
  const pausedAgents = agentList.filter((a) => a.status === 'paused').length;
  const disabledAgents = agentList.filter((a) => a.status === 'disabled').length;
  const pendingApprovals = approvals?.length ?? 0;

  const hasAttention = attention && (
    attention.pendingApprovals > 0 ||
    attention.failedExecutions > 0 ||
    attention.deadLetterExecutions > 0 ||
    attention.retryingExecutions > 0 ||
    attention.stuckExecutions > 0
  );

  const recentActivity = (activity ?? []).slice(0, 10);
  const hasRecentActivity = recentActivity.length > 0;
  const agentNames = buildAgentNameMap(agentList);

  return (
    <section>
      <div className="page-header">
        <div>
          <h1>Overview</h1>
          <p className="muted">What needs your attention right now.</p>
        </div>
      </div>

      {healthError && (
        <div className="error-banner" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-sm)' }}>
          <span>Signer health: {healthError}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={retryHealth}>Retry</button>
        </div>
      )}
      {agentsError && (
        <div className="error-banner" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-sm)' }}>
          <span>Agents: {agentsError}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={retryAgents}>Retry</button>
        </div>
      )}
      {approvalsError && (
        <div className="error-banner" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-sm)' }}>
          <span>Approvals: {approvalsError}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={retryApprovals}>Retry</button>
        </div>
      )}

      <div className="card-grid">
        <Card title="Signer Account" value={healthError ? 'Unavailable' : health ? health.slice(0, 12) + '...' : 'unknown'} />
        <Card title="Active Agents" value={agentsError ? '-' : String(activeAgents)} />
        <Card title="Paused Agents" value={agentsError ? '-' : String(pausedAgents)} />
        <Card title="Disabled Agents" value={agentsError ? '-' : String(disabledAgents)} />
        <Card title="Pending Approvals" value={approvalsError ? '-' : String(pendingApprovals)} />
      </div>

      <Section title="Needs Attention">
        {attention === null && !attentionError ? (
          <Skeleton label="Loading operational status..." />
        ) : attentionError ? (
          <div className="error-banner" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-sm)' }}>
            <span>{attentionError}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={retryAttention}>Retry</button>
          </div>
        ) : hasAttention ? (
          <table className="table">
            <thead>
              <tr><th>Issue</th><th>Count</th><th>Action</th></tr>
            </thead>
            <tbody>
              {attention!.pendingApprovals > 0 && (
                <tr>
                  <td>Pending approvals</td>
                  <td>{attention!.pendingApprovals}</td>
                  <td><Link to="/approvals" className="btn btn-ghost btn-sm">Review</Link></td>
                </tr>
              )}
              {attention!.failedExecutions > 0 && (
                <tr>
                  <td>Failed executions</td>
                  <td>{attention!.failedExecutions}</td>
                  <td><Link to="/executions" className="btn btn-ghost btn-sm">Review</Link></td>
                </tr>
              )}
              {attention!.retryingExecutions > 0 && (
                <tr>
                  <td>Retrying executions</td>
                  <td>{attention!.retryingExecutions}</td>
                  <td><Link to="/executions" className="btn btn-ghost btn-sm">Review</Link></td>
                </tr>
              )}
              {attention!.deadLetterExecutions > 0 && (
                <tr>
                  <td>Dead-letter executions</td>
                  <td>{attention!.deadLetterExecutions}</td>
                  <td><Link to="/executions" className="btn btn-ghost btn-sm">Review</Link></td>
                </tr>
              )}
              {attention!.stuckExecutions > 0 && (
                <tr>
                  <td>Stuck executions</td>
                  <td>{attention!.stuckExecutions}</td>
                  <td><Link to="/executions" className="btn btn-ghost btn-sm">Review</Link></td>
                </tr>
              )}
            </tbody>
          </table>
        ) : (
          <div className="empty-state">
            <h3>All systems operational</h3>
            <p>No pending approvals or failed executions.</p>
          </div>
        )}
      </Section>

      {activityError ? (
        <Section title="Recent Activity">
          <div className="error-banner" role="alert" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--space-sm)' }}>
            <span>{activityError}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={retryActivity}>Retry</button>
          </div>
        </Section>
      ) : hasRecentActivity && (
        <Section title="Recent Activity">
          <div className="table-wrapper">
            <table className="table">
              <thead>
                <tr><th>Activity</th><th>Agent</th><th>Status</th><th>Time</th></tr>
              </thead>
              <tbody>
                {recentActivity.map((a) => (
                  <tr key={a.id}>
                    <td><code>{a.id.slice(0, 8)}</code></td>
                    <td><AgentName agentId={a.agentId} agentNames={agentNames} /></td>
                    <td><StatusBadge status={a.status} /></td>
                    <td className="muted">{new Date(a.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </section>
  );
}
