/** The result every form action returns. Safe to import from client components. */
export interface ActionState {
  ok: boolean;
  message?: string;
  fields?: Record<string, string>;
  /** Echoed back so inputs keep their values after a failed submit. */
  values?: Record<string, string>;
  /** Extra data for the client, for example recovery codes that are shown once. */
  data?: Record<string, unknown>;
}

export const IDLE: ActionState = { ok: false };

export type FormAction = (state: ActionState, formData: FormData) => Promise<ActionState>;
