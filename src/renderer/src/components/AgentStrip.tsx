import { closeAgentTab, openAgentTab } from '../hooks/useTmBoardActions'
import { useWorkspaceStore } from '../store/workspace'
import { type AgentHost, type AgentHostItem } from '../tmAgentStrip'
import { AGENT_STATE_LABELS } from '../tmBoardModel'
import { ProfileIcon } from './ProfileIcon'

interface AgentStripProps {
  projectId: string
  host: AgentHost
  activeTerminalId: string | null
}

/** Ana sekmenin altında açılan ajan satırı; izleme terminali ilk tıklamada başlar. */
export function AgentStrip({
  projectId,
  host,
  activeTerminalId
}: AgentStripProps): React.JSX.Element {
  const tmRuns = useWorkspaceStore((state) => state.tmRuns)

  const handleOpen = (item: AgentHostItem): void => {
    const run = tmRuns.find((entry) => entry.runId === item.runId)
    if (run) {
      void openAgentTab(projectId, run, item.agent)
    }
  }

  return (
    <div className="agent-strip" role="tablist" aria-label={`${host.title} ajanları`}>
      {host.items.map((item) => {
        const { agent, terminalId } = item
        const isActive = terminalId !== null && terminalId === activeTerminalId
        const stateLabel = AGENT_STATE_LABELS[agent.state]
        return (
          <div key={`${item.runId}::${agent.name}`} className="agent-strip__item">
            <button
              type="button"
              role="tab"
              id={terminalId ? `terminal-tab-${terminalId}` : undefined}
              aria-selected={isActive}
              aria-controls={terminalId ? `terminal-panel-${terminalId}` : undefined}
              className={[
                'agent-strip__tab',
                `agent-strip__tab--${item.tone}`,
                isActive ? 'agent-strip__tab--active' : '',
                item.closable ? 'agent-strip__tab--closable' : ''
              ]
                .filter(Boolean)
                .join(' ')}
              title={[agent.name, agent.model, stateLabel].filter(Boolean).join(' · ')}
              onClick={() => handleOpen(item)}
            >
              <span className="agent-strip__dot" role="img" aria-label={stateLabel} />
              <ProfileIcon profile={item.profile} size={14} className="agent-strip__icon" />
              <span className="agent-strip__name">{agent.name}</span>
            </button>
            {item.closable && terminalId ? (
              <button
                type="button"
                className="agent-strip__close"
                aria-label={`${agent.name} terminalini kapat`}
                onClick={() => closeAgentTab(terminalId)}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M18 6 6 18M6 6l12 12"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
