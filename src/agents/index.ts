export {
	type AgentDefinition,
	AgentOutputError,
	type AgentRegistry,
	createAgentRegistry,
	defineAgent,
} from "./agent";
export { codeAgent } from "./code.agent";
export { diagramAgent } from "./diagram.agent";
export { summaryAgent } from "./summary.agent";

import { codeAgent } from "./code.agent";
import { diagramAgent } from "./diagram.agent";
import { summaryAgent } from "./summary.agent";

export const defaultAgents = [summaryAgent, diagramAgent, codeAgent];
