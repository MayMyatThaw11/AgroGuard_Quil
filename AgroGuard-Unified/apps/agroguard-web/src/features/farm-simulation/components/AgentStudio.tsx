import React, { useCallback, useEffect, useState } from 'react';
import { activeSession } from '../lib/session';
import { Play, RefreshCw } from 'lucide-react';
import type { CrewMember, Proposal } from '../data/ops/types';
import { getProposals, runWatch } from '../lib/api';
import {
  AGENT_TOOLS,
  INITIAL_AI_AGENTS,
  decide,
  runAgentTool,
  type AgentRun,
  type AgentToolId,
} from '../lib/agents/agentSystem';

interface AgentStudioProps {
  farmId: string;
  script: string;
  selection: string;
}

const errorOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const AgentStudio: React.FC<AgentStudioProps> = ({ farmId, script, selection }) => {
  const manager=activeSession()?.roles.includes('manager');
  const [crew, setCrew] = useState<CrewMember[] | null>(null);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [busy, setBusy] = useState<AgentToolId | null>(null);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [updating, setUpdating] = useState(true);
  const agent = INITIAL_AI_AGENTS.find(member => member.id === selection);
  const member = crew?.find(item => item.id === selection);
  const tools = AGENT_TOOLS.filter(tool => !agent || agent.activeTools.includes(tool.id));

  const refresh = useCallback(async (action?: () => Promise<unknown>) => {
    setUpdating(true);
    setProposalError(null);
    try {
      await action?.();
      const rows=(await getProposals(farmId)).proposals;
      if(rows.some(row=>row.farm_id!==farmId))throw Error('Proposal belongs to another farm. Refresh the list.');
      setProposals(rows);
    } catch (error) {
      setProposals([]);
      setProposalError(errorOf(error));
    } finally {
      setUpdating(false);
    }
  }, [farmId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (tool: AgentToolId) => {
    setBusy(tool);
    const result = await runAgentTool(tool, farmId, script);
    setRuns((prev) => [result, ...prev].slice(0, 20));
    if (result.crew) setCrew(result.crew);
    setBusy(null);
  };

  const onDecide = (proposal: Proposal, decision: 'approved' | 'rejected') => refresh(async () => {
    const message = await decide(proposal, decision);
    setMessages(prev => ({ ...prev, [proposal.proposal_id]: message }));
  });

  return (
    <section className="wb-page">
      <div className="wb-content">
        <small>Farm account · {farmId}</small>
        <h1>{agent?.name ?? 'Farm tools'}</h1>
        <p>{agent?.currentObjective ?? 'Select a crew member to narrow the tools, or run a check below.'}</p>
        {member && <p>{member.task_count} jobs in the last plan</p>}
        <div className="wb-tools">
          {tools.map(tool => (
            <button className="wb-button" key={tool.id} disabled={busy !== null} title={tool.source}
              onClick={() => void run(tool.id)}>
              <Play size={15} />{busy === tool.id ? 'Running…' : tool.label}
            </button>
          ))}
        </div>
        <section className="wb-results" aria-label="Tool history" aria-live="polite">
          {runs.map(item => (
            <details key={item.id} open={item === runs[0]}>
              <summary>{AGENT_TOOLS.find(tool => tool.id === item.tool)?.label} · {item.at.slice(11, 19)} UTC</summary>
              {item.error ? <p data-tone="error">{item.error}</p> :
                <dl className="wb-facts">{item.lines.map((line, index) =>
                  <div key={index}><dt>{line.label}</dt><dd>{line.value}</dd></div>)}</dl>}
            </details>
          ))}
        </section>
        <div className="wb-section">
          <h2>Farm proposals</h2>
          <button className="wb-button" disabled={updating} onClick={() => void refresh()}>Refresh list</button>
          {manager && <button className="wb-button" disabled={updating} onClick={() => void refresh(() => runWatch(farmId))}>
            <RefreshCw size={15} /> {updating ? 'Checking…' : 'Run watch and save proposals'}
          </button>}
        </div>
        <p>Proposals cover the entire farm. Approval records a decision and never moves equipment.</p>
        {proposalError && <p data-tone="error" role="alert">{proposalError}</p>}
        {!updating && !proposalError && proposals.length === 0 && <p>No proposals for this farm yet.</p>}
        {proposals.map(proposal => (
          <article className="wb-proposal" key={proposal.proposal_id}>
            <h3>{proposal.task.title ?? proposal.proposal_id} · {proposal.status}</h3>
            <p>{proposal.text}</p>
            {proposal.agri_patch && <p>{proposal.agri_patch.path} · {proposal.agri_patch.from} → {proposal.agri_patch.to}</p>}
            <p>Expires {proposal.expires_at}</p>
            {manager && proposal.status === 'proposed' && (
              <div className="wb-actions">
                <button className="wb-primary" disabled={updating || !!proposalError}
                  onClick={() => void onDecide(proposal, 'approved')}>Approve</button>
                <button className="wb-button" disabled={updating || !!proposalError}
                  onClick={() => void onDecide(proposal, 'rejected')}>Reject</button>
              </div>
            )}
            {messages[proposal.proposal_id] && <p role="status">{messages[proposal.proposal_id]}</p>}
          </article>
        ))}
      </div>
    </section>
  );
};
