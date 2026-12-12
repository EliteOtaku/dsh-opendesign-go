/** Why a supplied key cannot be used, or the value that can. */
export type ApiKeyCheck = {
    ok: true;
    value: string;
} | {
    ok: false;
    reason: 'empty' | 'illegalCharacters';
};
/**
 * Judge one supplied API key, trimming surrounding whitespace first.
 *
 * Trimming is silent because a padded key has one unambiguous reading; every
 * other defect is reported. Absence is a configuration state this function
 * never sees, so callers decide whether a value was supplied before asking.
 *
 * @param raw - the key exactly as configured, stored, or typed.
 * @returns the trimmed key, or why it cannot be used.
 */
export declare function normalizeApiKey(raw: string): ApiKeyCheck;
/**
 * Return the usable key, or fail with the harness's own credential diagnosis.
 *
 * The text is kept byte-identical to what `@deepseek-ai/dsh-llm` used to throw,
 * so a user hitting this sees the same instruction as before the upgrade. The
 * key itself never enters the message: `ref` names where to fix it, and echoing
 * any part of a secret into a log or a UI is the failure this check avoids.
 *
 * @param raw - the credential exactly as supplied.
 * @param pkg - the refusing package name, prefixed to the diagnostic.
 * @param ref - the credential reference the value resolved through.
 * @returns the trimmed, usable key.
 * @throws LlmError - `INVALID_CREDENTIAL` when the value cannot be a header value.
 */
export declare function assertUsableApiKey(raw: string, pkg: string, ref: string): string;
