/** A refused action, with a reason the UI can show. */
export type Refusal = { ok: false; reason: string };

/** The outcome of a rule that either succeeds with new values or is refused. */
export type Result<T extends object> = ({ ok: true } & T) | Refusal;

export const fail = (reason: string): Refusal => ({ ok: false, reason });
