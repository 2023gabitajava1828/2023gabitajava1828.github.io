import { workshopScenario } from '../../data/workshop-scenario';
import type { ScenarioDefinition } from '../../domain/types';
import { scenarioKey } from './packages';

/** Only playable product scenarios belong in the public catalog. Development
 * exercises remain available by identity for existing saved drafts and links. */
export const projectScenarios: readonly ScenarioDefinition[] = [];
const legacyProjectScenarios: readonly ScenarioDefinition[] = [workshopScenario];
export const projectBuilderId = (s: ScenarioDefinition) => `project:${scenarioKey(s)}`;
export function findProjectScenario(id: string | undefined): ScenarioDefinition | undefined {
  return [...projectScenarios, ...legacyProjectScenarios].find(
    (s) => id === projectBuilderId(s) || id === scenarioKey(s),
  );
}
