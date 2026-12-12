/**
 * The API-key diagnosis this plugin runs before any request.
 *
 * `assertUsableApiKey` used to live in `@deepseek-ai/dsh-llm`, beside the
 * `LlmError` it throws. DSH 0.3.0 removed it, together with `normalizeApiKey`,
 * and re-exported only `normalizeApiKey` from `@deepseek-ai/dsh-credentials`.
 * That re-export does not exist in 0.2.x, and this plugin still declares
 * `dsh >= 0.2.0-rc.1`: importing it would trade new-harness support for
 * old-harness support rather than add one to the other.
 *
 * The rule itself is four lines and has never changed — a key is an HTTP
 * header value, so it is trimmed and must land inside printable ASCII. Keeping
 * it here means no host export can disappear out from under the plugin again
 * without this file being the only thing to touch.
 *
 * @module dsh-opendesign-go/api-key
 */
import { INVALID_CREDENTIAL_CODE as INVALID_CREDENTIAL, LlmError } from '@deepseek-ai/dsh-llm'

/**
 * Every byte an HTTP header can carry, and nothing else.
 *
 * Latin-1 is excluded deliberately: a header could carry it, but no provider
 * issues such a key, so admitting it would replace a local, explained refusal
 * with an opaque 401.
 */
const LEGAL_API_KEY = /^[\x21-\x7E]+$/

/** Why a supplied key cannot be used, or the value that can. */
export type ApiKeyCheck =
  | { ok: true; value: string }
  | { ok: false; reason: 'empty' | 'illegalCharacters' }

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
export function normalizeApiKey(raw: string): ApiKeyCheck {
  const value = raw.trim()
  if (value.length === 0) return { ok: false, reason: 'empty' }
  if (!LEGAL_API_KEY.test(value)) return { ok: false, reason: 'illegalCharacters' }
  return { ok: true, value }
}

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
export function assertUsableApiKey(raw: string, pkg: string, ref: string): string {
  const checked = normalizeApiKey(raw)
  if (checked.ok) return checked.value
  throw new LlmError(
    checked.reason === 'empty'
      ? `${pkg}: the API key resolved from ${ref} is blank; set ${ref} to the raw key`
        + ' (the web Models page writes it) or export it in the launching environment'
      : `${pkg}: the API key resolved from ${ref} contains characters no HTTP header can carry;`
        + ` set ${ref} to the raw key alone (the web Models page writes it)`,
    INVALID_CREDENTIAL,
  )
}
