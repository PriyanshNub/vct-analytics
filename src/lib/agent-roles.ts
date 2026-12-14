/**
 * Valorant agent -> role. Fixed game knowledge, not derived from this
 * project's data — a player's *role* on the profile page is inferred by
 * looking up their most-played agent (real, from their own history)
 * against this static map. Needs a manual update whenever a new agent
 * launches after this list was last checked.
 */
export const ROLES = ["Duelist", "Initiator", "Controller", "Sentinel"] as const;
export type Role = (typeof ROLES)[number];

export const AGENT_ROLES: Record<string, Role> = {
  jett: "Duelist",
  raze: "Duelist",
  phoenix: "Duelist",
  reyna: "Duelist",
  yoru: "Duelist",
  neon: "Duelist",
  iso: "Duelist",
  waylay: "Duelist",
  brimstone: "Controller",
  omen: "Controller",
  viper: "Controller",
  astra: "Controller",
  harbor: "Controller",
  clove: "Controller",
  sova: "Initiator",
  breach: "Initiator",
  skye: "Initiator",
  kayo: "Initiator",
  fade: "Initiator",
  gekko: "Initiator",
  tejo: "Initiator",
  sage: "Sentinel",
  cypher: "Sentinel",
  killjoy: "Sentinel",
  chamber: "Sentinel",
  deadlock: "Sentinel",
  vyse: "Sentinel",
};

export function roleForAgent(agent: string | null | undefined): string | null {
  if (!agent) return null;
  return AGENT_ROLES[agent.toLowerCase()] ?? null;
}
