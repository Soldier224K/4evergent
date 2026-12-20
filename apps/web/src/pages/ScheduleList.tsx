import { useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api';
import { describeApiError } from '../apiErrors';
import { useApiResource } from '../useApiResource';
import type { ScheduleRecord } from '../types';
import { PaginationFooter, Skeleton } from '../components';

interface ScheduleListProps {
  agentId: string;
  onError?: (msg: string) => void;
}

const PAGE_SIZE = 50;

export function ScheduleList({ agentId: propAgentId, onError }: ScheduleListProps) {
  const { agentId: routeAgentId } = useParams();
  const agentId = propAgentId ?? routeAgentId;
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const {
    data: schedules,
    setData: setSchedules,
    loading,
    error,
    setError,
    reload,
  } = useApiResource<ScheduleRecord[]>(
    async () => {
      const r = await api.listSchedules(agentId!, PAGE_SIZE, 0);
      setHasMore(r.hasMore);
      setNextOffset(r.schedules.length);
      return r.schedules;
    },
    [agentId],
    {
      enabled: Boolean(agentId),
      errorFallback: 'Failed to load schedules',
      onError,
    },
  );

  const loadMore = useCallback(() => {
    if (!agentId) return;
    setLoadingMore(true);
    api.listSchedules(agentId, PAGE_SIZE, nextOffset)
      .then((r) => {
        setSchedules((prev) => (prev ?? []).concat(r.schedules));
        setHasMore(r.hasMore);
        setNextOffset((prev) => prev + r.schedules.length);
      })
      .catch((e: unknown) => {
        const msg = describeApiError(e, 'Failed to load more schedules');
        setError(msg);
        onError?.(msg);
      })
      .finally(() => setLoadingMore(false));
  }, [agentId, nextOffset, onError, setError, setSchedules]);

  if (!agentId) return <div className="empty-state"><p>No agent specified.</p></div>;
  if (error) return <div className="error">{error}</div>;
  if (loading || schedules === null) return <Skeleton label="Loading schedules..." />;
  if (schedules.length === 0) {
    return (
      <div className="empty-state">
        <p>No schedules for this agent.</p>
      </div>
    );
  }

  const handleAction = async (scheduleId: string, action: 'pause' | 'resume' | 'disable') => {
    try {
      if (action === 'pause') await api.pauseSchedule(agentId, scheduleId);
      else if (action === 'resume') await api.resumeSchedule(agentId, scheduleId);
      else await api.disableSchedule(agentId, scheduleId);
      reload();
    } catch (e: unknown) {
      onError?.(describeApiError(e, 'Failed to update schedule'));
    }
  };

  return (
    <>
      <table>
        <thead>
          <tr><th>ID</th><th>Expression</th><th>Next Run</th><th>Status</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {schedules.map((s) => (
            <tr key={s.id}>
              <td><code>{s.id.slice(0, 8)}</code></td>
              <td>{s.scheduleExpression}</td>
              <td>{new Date(s.nextRunAt).toLocaleString()}</td>
              <td><StatusBadge status={s.status} /></td>
              <td>
                {s.status === 'active' && (
                  <>
                    <button onClick={() => handleAction(s.id, 'pause')}>Pause</button>
                    {' '}
                    <button onClick={() => handleAction(s.id, 'disable')}>Disable</button>
                  </>
                )}
                {s.status === 'paused' && (
                  <>
                    <button onClick={() => handleAction(s.id, 'resume')}>Resume</button>
                    {' '}
                    <button onClick={() => handleAction(s.id, 'disable')}>Disable</button>
                  </>
                )}
                {s.status === 'disabled' && (
                  <button onClick={() => handleAction(s.id, 'resume')}>Resume</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <PaginationFooter hasMore={hasMore} loadingMore={loadingMore} onLoadMore={loadMore} itemCount={schedules.length} />
    </>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls = status === 'active' ? 'badge-ok'
    : status === 'paused' ? 'badge-warn'
    : 'badge-err';
  return <span className={'badge ' + cls}>{status}</span>;
}
