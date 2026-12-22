/** Roles accepted by the server as prior conversation history. */
export type AgentChatRole = 'user' | 'assistant';

/** One prior turn, as sent to POST /agent/chat (mirrors the server's ChatHistoryMessage). */
export interface IAgentHistoryMessage {
  role: AgentChatRole;
  content: string;
}

/** Request body for POST /agent/chat. */
export interface IAgentChatDto {
  message: string;
  history: IAgentHistoryMessage[];
}

/** A tool the agent called while producing its reply (mirrors the server's ToolCallTrace). */
export interface IAgentToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

/** `data` payload of POST /agent/chat (mirrors the server's AgentChatResult). */
export interface IAgentChatResult {
  reply: string;
  toolCalls: IAgentToolCall[];
}

/** Delivery state of a message shown in the chat window (client-only). */
export type AgentMessageStatus = 'sent' | 'pending' | 'failed';

/** A message rendered in the chat window (client-only view model). */
export interface IAgentChatMessage {
  id: number;
  role: AgentChatRole;
  content: string;
  status: AgentMessageStatus;
  createdAt: Date;
}

/** Limits enforced by the server's agentChatSchema (Joi). */
export const AGENT_MAX_MESSAGE_LENGTH = 2000;
export const AGENT_MAX_HISTORY_TURNS = 10;
