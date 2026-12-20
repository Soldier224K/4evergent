import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ActivityDetail from '../ActivityDetail';

const { activityDetail, listAgentExecutions } = vi.hoisted(() => ({
  activityDetail: vi.fn(),
  listAgentExecutions: vi.fn(),
}));

vi.mock('../../api', () => ({ api: { activityDetail, listAgentExecutions } }));
vi.mock('../../agentNames', () => ({
  useAgentNames: () => ({}),
  resolveAgentName: (id: string) => id,
}));

const activity = {
  id: 'activity-old', agentId: 'agent-1', ownerId: 'owner-1',
  status: 'submitted', authorizationStatus: 'approved',
  intent: { type: 'payment', asset: 'XLM', amount: '10', destination: 'GTEST', reason: 'test' },
  policyDecision: null, simulationResult: null, txHash: null, error: null,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={['/agents/agent-1/activity/activity-old']}>
      <Routes>
        <Route path="/agents/:agentId/activity/:activityId" element={<ActivityDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ActivityDetail related executions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    activityDetail.mockResolvedValue({ activity });
  });

  it('shows the execution beyond the first 50 results', async () => {
    const executions = Array.from({ length: 60 }, (_, i) => ({
      id: `exec-${String(i).padStart(2, '0')}`,
      activityId: i === 59 ? activity.id : `other-${i}`,
      status: 'submitted', createdAt: '2026-01-01T00:00:00Z',
    }));
    listAgentExecutions.mockImplementation(async (_agent: string, limit: number, offset: number) => ({
      executions: executions.slice(offset, offset + limit),
      hasMore: offset + limit < executions.length,
    }));
    renderDetail();
    expect(await screen.findByText('exec-59')).toBeInTheDocument();
    expect(screen.getByText('Related Executions (1)')).toBeInTheDocument();
    expect(listAgentExecutions).toHaveBeenCalledTimes(2);
    expect(listAgentExecutions).toHaveBeenLastCalledWith('agent-1', 50, 50);
  });

  it('shows an explicit empty state after a complete lookup', async () => {
    listAgentExecutions.mockResolvedValue({ executions: [], hasMore: false });
    renderDetail();
    expect(await screen.findByText('No executions exist for this activity.')).toBeInTheDocument();
    expect(screen.getByText('Related Executions (0)')).toBeInTheDocument();
  });

  it('reports a failed page as incomplete and allows retry', async () => {
    listAgentExecutions.mockResolvedValueOnce({ executions: [{ id: 'other', activityId: 'other' }], hasMore: true })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ executions: [], hasMore: false });
    renderDetail();
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be completed');
    expect(screen.queryByText('No executions exist for this activity.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Retry lookup'));
    expect(await screen.findByText('No executions exist for this activity.')).toBeInTheDocument();
  });

  it('stops at the page bound without claiming no executions exist', async () => {
    listAgentExecutions.mockImplementation(async (_agent: string, _limit: number, offset: number) => ({
      executions: [{ id: `other-${offset}`, activityId: 'other' }], hasMore: true,
    }));
    renderDetail();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('could not be completed'));
    expect(listAgentExecutions).toHaveBeenCalledTimes(20);
    expect(screen.queryByText('No executions exist for this activity.')).not.toBeInTheDocument();
  });
});
