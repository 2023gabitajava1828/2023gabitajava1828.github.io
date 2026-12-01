interface SchemaError {
  instancePath: string;
  schemaPath: string;
  keyword: string;
  params: Record<string, unknown>;
  message?: string;
}
interface FixedValidator {
  (value: unknown): boolean;
  errors?: readonly SchemaError[] | null;
}
export const checkScenario: FixedValidator;
export const checkGame: FixedValidator;
export const checkCommand: FixedValidator;
export const checkEvent: FixedValidator;
export const checkCreate: FixedValidator;
export const checkSetup: FixedValidator;
