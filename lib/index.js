// src/index.ts
import { launchEnvironmentOf as launchEnvironmentOf2 } from "@deepseek-ai/dsh-launch-environment";
import { credentialRef as credentialRef2 } from "@deepseek-ai/dsh-credentials";
import { LlmError as LlmError7 } from "@deepseek-ai/dsh-llm";

// src/adapter.ts
import {
  ACCOUNT_QUOTA_EXCEEDED_CODE as ACCOUNT_QUOTA_EXCEEDED_CODE2,
  IMAGE_OFFLOAD_REQUIRED_CODE,
  INVALID_CREDENTIAL_CODE as INVALID_CREDENTIAL2,
  LlmAdapter,
  LlmError as LlmError6,
  QUOTA_EXCEEDED_CODE as QUOTA_EXCEEDED_CODE2,
  ToolCallId as ToolCallId2,
  attributionHeaders,
  errorChain
} from "@deepseek-ai/dsh-llm";
import { ReasoningEffortId } from "@deepseek-ai/dsh-llm";

// src/config-contract.ts
var PROVIDER_ID = "dsh-opendesign-go";
var DISPLAY_NAME = "OpenDesign Go";
var PLUGIN_VERSION = "0.1.25";
var SETTINGS_NAMESPACE = "llm-opendesign-go";
var PROFILE_ENTRY_ID = "opendesign-go";
var DEFAULT_BASE_URL = "https://amr-link.open-design.ai/v1";
var ANTHROPIC_VERSION = "2023-06-01";
var DEFAULT_API_KEY_ENV = "OPENDESIGN_API_KEY";
var PROTOCOL_IDS = ["chat", "responses", "anthropic"];
var DEFAULT_PROTOCOL = "chat";

// src/accounts.ts
var MAX_ACCOUNTS = 20;
var ACCOUNT_REF_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
var MAX_ACCOUNT_NAME = 80;
function accountRefOf(config) {
  const ref = config.apiKeyEnv.trim();
  return ref.length === 0 ? DEFAULT_API_KEY_ENV : ref;
}
function moveAccountFirst(accounts, ref) {
  const index = accounts.findIndex((account) => account.apiKeyEnv === ref);
  if (index <= 0) return accounts;
  const head = accounts[index];
  if (head === void 0) return accounts;
  return [head, ...accounts.slice(0, index), ...accounts.slice(index + 1)];
}
function accountsOf(config) {
  const ref = accountRefOf(config);
  const accounts = config.accounts ?? [];
  if (accounts.some((account) => account.apiKeyEnv === ref)) return moveAccountFirst(accounts, ref);
  return [{ id: `legacy:${ref}`, name: "", apiKeyEnv: ref }, ...accounts];
}
function assertAccount(account) {
  if (typeof account.id !== "string" || account.id.length === 0 || account.id.length > 128) {
    throw new Error("\u8D26\u53F7 id \u65E0\u6548");
  }
  const isLegacy = account.id.startsWith("legacy:");
  if (isLegacy && account.id !== `legacy:${account.apiKeyEnv}`) {
    throw new Error("\u8D26\u53F7 id \u4E0E legacy \u6807\u8BB0\u4E0D\u4E00\u81F4");
  }
  if (typeof account.name !== "string" || account.name.length > MAX_ACCOUNT_NAME) {
    throw new Error("\u8D26\u53F7\u540D\u79F0\u8FC7\u957F");
  }
  if (!isLegacy && account.name.trim().length === 0) {
    throw new Error("\u8D26\u53F7\u540D\u79F0\u4E0D\u80FD\u4E3A\u7A7A");
  }
  if (!ACCOUNT_REF_PATTERN.test(account.apiKeyEnv)) {
    throw new Error(`\u8D26\u53F7\u51ED\u636E\u5F15\u7528\u540D\u65E0\u6548\uFF1A${account.apiKeyEnv}`);
  }
  if (account.workspaceId !== void 0 && account.workspaceId.trim().length === 0) {
    throw new Error("\u5DE5\u4F5C\u7A7A\u95F4 ID \u4E0D\u80FD\u4E3A\u7A7A\u5B57\u7B26\u4E32");
  }
}
function assertAccounts(accounts, selectedRef) {
  if (accounts === null) return;
  if (!Array.isArray(accounts)) throw new Error("\u8D26\u53F7\u5217\u8868\u683C\u5F0F\u65E0\u6548");
  if (accounts.length > MAX_ACCOUNTS) throw new Error(`\u6700\u591A\u652F\u6301 ${MAX_ACCOUNTS} \u4E2A\u8D26\u53F7`);
  const ids = /* @__PURE__ */ new Set();
  const refs = /* @__PURE__ */ new Set();
  for (const account of accounts) {
    assertAccount(account);
    if (ids.has(account.id)) throw new Error(`\u8D26\u53F7 id \u91CD\u590D\uFF1A${account.id}`);
    if (refs.has(account.apiKeyEnv)) throw new Error(`\u51ED\u636E\u5F15\u7528\u540D\u91CD\u590D\uFF1A${account.apiKeyEnv}`);
    ids.add(account.id);
    refs.add(account.apiKeyEnv);
  }
  if (accounts.length === MAX_ACCOUNTS && !refs.has(selectedRef)) {
    throw new Error(`\u5DF2\u8FBE ${MAX_ACCOUNTS} \u4E2A\u8D26\u53F7\u4E0A\u9650\uFF0C\u5F53\u524D\u9009\u4E2D\u7684\u8D26\u53F7\u5FC5\u987B\u5728\u5217\u8868\u4E2D`);
  }
}

// src/api-key.ts
import { INVALID_CREDENTIAL_CODE as INVALID_CREDENTIAL, LlmError } from "@deepseek-ai/dsh-llm";
var LEGAL_API_KEY = /^[\x21-\x7E]+$/;
function normalizeApiKey(raw) {
  const value = raw.trim();
  if (value.length === 0) return { ok: false, reason: "empty" };
  if (!LEGAL_API_KEY.test(value)) return { ok: false, reason: "illegalCharacters" };
  return { ok: true, value };
}
function assertUsableApiKey(raw, pkg, ref) {
  const checked = normalizeApiKey(raw);
  if (checked.ok) return checked.value;
  throw new LlmError(
    checked.reason === "empty" ? `${pkg}: the API key resolved from ${ref} is blank; set ${ref} to the raw key (the web Models page writes it) or export it in the launching environment` : `${pkg}: the API key resolved from ${ref} contains characters no HTTP header can carry; set ${ref} to the raw key alone (the web Models page writes it)`,
    INVALID_CREDENTIAL
  );
}

// src/model-params.ts
var MODEL_DEFAULTS = {
  // Anthropic: 1M context (widened from the earlier 200K) and 128K max output.
  // The context figure is independently confirmed: overflowing the endpoint
  // reports "maximum context length is 1000000 tokens".
  "claude-haiku-5.5": { contextWindow: 1e6, maxTokens: 128e3, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "max"] },
  // api-docs.deepseek.com/zh-cn/quick_start/pricing: 1M context, 384K output.
  // Its footnote 1 says both retired ids (`deepseek-v4-flash` and
  // `deepseek-v4-flash-vision-exp`) are still callable but now served by
  // DeepSeek-V4.1-Flash-1017 — so both inherit V4.1-Flash's limits *and* its
  // image support. Declaring only one of them image-capable described the same
  // backend two different ways and hid the capability behind the other id.
  "deepseek-v4-flash": { contextWindow: 1e6, maxTokens: 384e3, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "ultra", "max"] },
  "deepseek-v4-flash-vision-exp": { contextWindow: 1e6, maxTokens: 384e3, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "ultra", "max"] },
  // The same pricing table's 功能 row marks 图像理解 as 不支持 for V4-Pro.
  "deepseek-v4-pro": { contextWindow: 1e6, maxTokens: 384e3, inputModalities: ["text"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "ultra", "max"] },
  "deepseek-v4.1-flash": { contextWindow: 1e6, maxTokens: 384e3, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "ultra", "max"] },
  // The slow tier of the model above, so everything it inherits comes from the
  // same vendor table. DeepSeek documents neither the id nor its limits: the
  // name and the tier itself are OpenDesign's (https://open-design.ai/pricing/
  // lists "DeepSeek V4.1 Flash Eco" and https://open-design.ai/model-credits/
  // warns it "may respond more slowly at times", recommending it for batch
  // work). Everything else here was probed against the same gateway: every
  // effort base takes is accepted except `ultra`, which fails deterministically
  // with `[code=upstream_error]` in under a second across five rounds, so the
  // list stops at `max` without `ultra`; `max_tokens: 384000` is accepted; and
  // images are read correctly (a purple/yellow split answers "purple and
  // yellow"), making the gateway's `input_modalities: ["text"]` for this id
  // wrong in the same way its output_budget was.
  "deepseek-v4.1-flash-eco": { contextWindow: 1e6, maxTokens: 384e3, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "max"] },
  // docs.bigmodel.cn/cn/guide/models/vlm/glm-5.3-flash and its English mirror
  // docs.z.ai/guides/vlm/glm-5.3-flash both state 1M context, 128K max output.
  "glm-5.3-flash": { contextWindow: 1e6, maxTokens: 128e3, inputModalities: ["text", "image"], reasoningEfforts: ["low", "high", "max"] },
  "glm-5.3-flashx": { contextWindow: 1e6, maxTokens: 128e3, inputModalities: ["text", "image"], reasoningEfforts: ["low", "high", "max"] },
  // OpenAI: 1,050,000 total context, 922,000 max input, 128,000 max output.
  // The three figures are consistent — 922000 + 128000 = 1050000 — which is the
  // same shape as Hy4 Preview's 960000 + 64000. Note that a 1.5M-token prompt
  // was accepted without an error, so the endpoint does not enforce this bound
  // itself; the documented limit is the one used here.
  "gpt-6-luna": { contextWindow: 105e4, maxTokens: 128e3, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "ultra", "max"] },
  // tencentcloud.com/techpedia/148044: 1M context, 960K max input, 64K output.
  "hy4-preview": { contextWindow: 1e6, maxTokens: 64e3, inputModalities: ["text"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "max"] },
  // platform.kimi.com/docs/guide/kimi-k2-7-code-quickstart: 256K context, and
  // the endpoint reports "Range of max_tokens should be [1, 262144]".
  "kimi-k2.7-code": { contextWindow: 262144, maxTokens: 262144, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "max"] },
  // mimo.mi.com/docs/zh-CN/quick-start/summary/model: 1M context, 128K output.
  "mimo-v2.6-flash": { contextWindow: 1e6, maxTokens: 128e3, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "max"] },
  "mimo-v2.6-pro": { contextWindow: 1e6, maxTokens: 128e3, inputModalities: ["text", "image"], reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "max"] },
  // platform.minimax.io/docs/guides/text-generation: 1M context. The model always
  // thinks, so `none` is not an option — the gateway answers 400 every time it is
  // sent, which matches the vendor note that this id "requires adaptive thinking".
  // Its effort list is the only one in this table that starts at `minimal` while
  // still reaching `max`; `ultra` is rejected the same way. The 524,288 output
  // ceiling is measured, not documented: 524,288 is accepted and 524,289 is not.
  "minimax-m3.1-flash": { contextWindow: 1e6, maxTokens: 524288, inputModalities: ["text", "image"], reasoningEfforts: ["minimal", "low", "medium", "high", "xhigh", "max"] }
};
var GENERIC_DEFAULTS = Object.freeze({
  contextWindow: 1e6,
  maxTokens: 128e3,
  inputModalities: Object.freeze(["text", "image"]),
  reasoningEfforts: Object.freeze([
    "none",
    "minimal",
    "low",
    "medium",
    "high",
    "xhigh",
    "ultra",
    "max"
  ])
});
var MIN_CONTEXT_WINDOW = 1e3;
var MAX_CONTEXT_WINDOW = 1e7;
var MIN_MAX_TOKENS = 1;
var MAX_MAX_TOKENS = 1e6;
function parseModelParams(raw) {
  if (raw === void 0 || raw.length === 0) return {};
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const out = {};
  for (const [model, value] of Object.entries(parsed)) {
    if (value === null || typeof value !== "object") continue;
    const row = value;
    const entry = {
      ...typeof row.contextWindow === "number" ? { contextWindow: row.contextWindow } : {},
      ...typeof row.maxTokens === "number" ? { maxTokens: row.maxTokens } : {}
    };
    if (entry.contextWindow !== void 0 || entry.maxTokens !== void 0) out[model] = entry;
  }
  return out;
}
function paramsOf(model, overrides) {
  const base = MODEL_DEFAULTS[model] ?? GENERIC_DEFAULTS;
  const override = overrides?.[model];
  if (override === void 0) return base;
  return {
    contextWindow: clamp(override.contextWindow, base.contextWindow, MIN_CONTEXT_WINDOW, MAX_CONTEXT_WINDOW),
    maxTokens: clamp(override.maxTokens, base.maxTokens, MIN_MAX_TOKENS, MAX_MAX_TOKENS),
    inputModalities: base.inputModalities,
    reasoningEfforts: base.reasoningEfforts
  };
}
function clamp(value, fallback, min, max) {
  if (value === void 0 || !Number.isFinite(value)) return fallback;
  if (value < min || value > max) return fallback;
  return Math.round(value);
}
var REASONING_EFFORTS = [
  { id: "none", name: "\u5173\u95ED" },
  { id: "minimal", name: "\u6700\u4F4E" },
  { id: "low", name: "\u4F4E" },
  { id: "medium", name: "\u4E2D" },
  { id: "high", name: "\u9AD8" },
  { id: "xhigh", name: "\u8F83\u9AD8" },
  { id: "ultra", name: "\u6781\u9AD8" },
  { id: "max", name: "\u6700\u9AD8" }
];
var DEFAULT_REASONING_EFFORT = "medium";
function parseEnabledModels(raw) {
  if (raw === void 0 || raw.length === 0) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((id) => typeof id === "string" && id.length > 0);
}

// src/catalog.ts
var GO_DESIGN_PLAN_MODELS = [
  { id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" },
  { id: "deepseek-v4.1-flash-eco", name: "DeepSeek V4.1 Flash Eco" },
  { id: "deepseek-v4-flash", name: "DeepSeek V4 Flash" },
  { id: "deepseek-v4-flash-vision-exp", name: "DeepSeek V4 Flash Vision Exp" },
  { id: "deepseek-v4-pro", name: "DeepSeek V4 Pro" },
  { id: "claude-haiku-5.5", name: "Claude Haiku 5.5" },
  { id: "gpt-6-luna", name: "GPT-6 Luna" },
  { id: "glm-5.3-flash", name: "GLM-5.3 Flash" },
  { id: "glm-5.3-flashx", name: "GLM-5.3 Flash-X" },
  { id: "kimi-k2.7-code", name: "Kimi K2.7 Code" },
  { id: "mimo-v2.6-flash", name: "MiMo V2.6 Flash" },
  { id: "mimo-v2.6-pro", name: "MiMo V2.6 Pro" },
  { id: "minimax-m3.1-flash", name: "MiniMax M3.1 Flash" },
  { id: "hy4-preview", name: "Hunyuan H4 Preview" }
];
var KNOWN_IMAGE_MODEL_IDS = [
  "gpt-image-2",
  "gpt-image-2.6-flare",
  "nano-banana-2",
  "nano-banana-2-lite",
  "seedream-5.0",
  "seedream-5.0-pro"
];
function listSeedModels(provider) {
  return GO_DESIGN_PLAN_MODELS.map((model) => {
    const modalities = MODEL_DEFAULTS[model.id]?.inputModalities;
    return {
      provider,
      id: model.id,
      name: model.name,
      ...modalities === void 0 ? {} : { inputModalities: modalities }
    };
  });
}
var NAME_FIXES = Object.freeze({
  deepseek: "DeepSeek",
  gpt: "GPT",
  glm: "GLM",
  kimi: "Kimi",
  mimo: "MiMo",
  minimax: "MiniMax",
  openai: "OpenAI",
  claude: "Claude",
  gemini: "Gemini",
  grok: "Grok",
  qwen: "Qwen",
  hy: "Hunyuan",
  seed: "Seedream",
  nano: "Nano",
  banana: "Banana",
  image: "Image",
  seedream: "Seedream"
});
function displayNameOf(id) {
  const known = GO_DESIGN_PLAN_MODELS.find((model) => model.id === id);
  if (known !== void 0) return known.name;
  if (id.length === 0) return "";
  return id.split("-").map((part) => {
    const fix = NAME_FIXES[part.toLowerCase()];
    if (fix !== void 0) return fix;
    if (/^\d/u.test(part)) return part;
    return part.length === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1);
  }).join(" ");
}
function parseCatalog(raw) {
  if (raw === void 0 || raw.length === 0) return void 0;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return void 0;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return void 0;
  const row = parsed;
  const ids = row.ids;
  if (!Array.isArray(ids)) return void 0;
  const clean = ids.filter((id) => typeof id === "string" && id.length > 0);
  const rawImages = row.imageIds;
  const images = Array.isArray(rawImages) ? rawImages.filter((id) => typeof id === "string" && clean.includes(id)) : [];
  const source = row.source === "fallback" ? "fallback" : "gateway";
  return {
    asOf: typeof row.asOf === "string" && row.asOf.length > 0 ? row.asOf : void 0,
    source,
    ids: clean,
    imageIds: images,
    error: typeof row.error === "string" && row.error.length > 0 ? row.error : void 0
  };
}
function catalogRowsOf(snapshot) {
  if (snapshot === void 0) return GO_DESIGN_PLAN_MODELS;
  const images = new Set(snapshot.imageIds);
  return snapshot.ids.map((id) => {
    const row = { id, name: displayNameOf(id) };
    return images.has(id) ? { ...row, imageGeneration: true } : row;
  });
}
function isImageModel(id, outputModalities) {
  if (outputModalities !== void 0 && outputModalities.length > 0) {
    return !outputModalities.includes("text");
  }
  return KNOWN_IMAGE_MODEL_IDS.includes(id);
}

// src/output-budget.ts
var MAX_DECLARED_RESERVE_FRACTION = 0.5;
var MIN_OUTPUT_TOKENS = 1024;
function declaredOutputReservation(contextWindow, maxOutputTokens) {
  const ceiling = Math.floor(contextWindow * MAX_DECLARED_RESERVE_FRACTION);
  return Math.max(0, Math.min(maxOutputTokens, ceiling, contextWindow));
}
function fitMaxTokens(requested, contextWindow, estimatedInputTokens) {
  const room = contextWindow - estimatedInputTokens;
  if (!Number.isFinite(room)) return requested;
  if (room < MIN_OUTPUT_TOKENS) {
    return void 0;
  }
  return requested > room ? Math.floor(room) : requested;
}
function estimatePromptTokens(messages, tools, imageTokens = 1024) {
  let asciiChars = 0;
  let wideChars = 0;
  let images = 0;
  const walk = (value) => {
    if (typeof value === "string") {
      for (const char of value) {
        if (char.codePointAt(0) < 128) asciiChars += 1;
        else wideChars += 1;
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (value === null || typeof value !== "object") return;
    const record = value;
    if (record.type === "image_url" || record.type === "input_image" || record.type === "image") {
      images += 1;
      return;
    }
    for (const key of Object.keys(record)) walk(record[key]);
  };
  walk(messages);
  if (tools !== void 0) walk(tools);
  return Math.ceil(asciiChars / 3.5) + Math.ceil(wideChars / 2) + images * imageTokens;
}

// src/conversion.ts
import { LlmError as LlmError3, textOnlyImageText } from "@deepseek-ai/dsh-llm";

// src/gateway-error.ts
import {
  ACCOUNT_QUOTA_EXCEEDED_CODE,
  CONTEXT_WINDOW_EXCEEDED_CODE,
  EMPTY_RESPONSE_CODE,
  INVALID_CREDENTIAL_CODE,
  LlmError as LlmError2,
  QUOTA_EXCEEDED_CODE,
  isContextWindowExceededError,
  isQuotaExceededError
} from "@deepseek-ai/dsh-llm";
var GATEWAY_CODES = {
  auth: "AUTH",
  rateLimit: "RATE_LIMIT",
  server: "SERVER",
  timeout: "TIMEOUT",
  invalidRequest: "INVALID_REQUEST",
  unsupported: "UNSUPPORTED_OPTION"
};
function detailText(detail) {
  return [detail.code, detail.type, detail.message].filter((part) => part !== void 0).join(" ").toLowerCase();
}
function classifyGatewayFailure(detail) {
  const text = detailText(detail);
  const options = { cause: void 0 };
  if (isContextWindowExceededError(text)) {
    return new LlmError2(`OpenDesign rejected the request: context window exceeded (${detail.message})`, CONTEXT_WINDOW_EXCEEDED_CODE);
  }
  if (isQuotaExceededError(text)) {
    const code = text.includes("subscription") || text.includes("plan") ? ACCOUNT_QUOTA_EXCEEDED_CODE : QUOTA_EXCEEDED_CODE;
    return new LlmError2(`OpenDesign quota exhausted: ${detail.message}`, code);
  }
  if (detail.code === "missing_api_key" || detail.code === "invalid_api_key") {
    return new LlmError2(`OpenDesign rejected the credential: ${detail.message}`, INVALID_CREDENTIAL_CODE);
  }
  if (detail.status === 429) {
    return new LlmError2(`OpenDesign rate limit: ${detail.message}`, GATEWAY_CODES.rateLimit);
  }
  if (detail.status === 504) {
    return new LlmError2(`OpenDesign gateway timeout: ${detail.message}`, GATEWAY_CODES.timeout);
  }
  if (detail.status !== void 0 && detail.status >= 500) {
    return new LlmError2(`OpenDesign gateway error (${detail.status}): ${detail.message}`, GATEWAY_CODES.server);
  }
  if (detail.status === 401 || detail.status === 403) {
    return new LlmError2(`OpenDesign authentication failed (${detail.status}): ${detail.message}`, GATEWAY_CODES.auth);
  }
  return new LlmError2(`OpenDesign request failed${detail.status === void 0 ? "" : ` (${detail.status})`}: ${detail.message}`, GATEWAY_CODES.invalidRequest);
}
function emptyResponseFailure() {
  return new LlmError2("OpenDesign returned no content blocks", EMPTY_RESPONSE_CODE);
}

// src/conversion.ts
function unsupportedBlock(message) {
  return new LlmError3(message, GATEWAY_CODES.unsupported);
}
function partsOf(blocks, resolveImage) {
  let text = "";
  const images = [];
  for (const block of blocks) {
    switch (block.type) {
      case "text":
        text += block.text;
        break;
      case "reasoning":
      case "tool-call":
      case "tool-addition":
      case "tool-removal":
        break;
      case "image": {
        const url = block.offloaded === true ? void 0 : resolveImage?.(block.attachment);
        if (url === void 0) {
          const placeholder = textOnlyImageText(block.attachment);
          text += text.length > 0 ? "\n" + placeholder : placeholder;
        } else {
          images.push(url);
        }
        break;
      }
      case "file":
        throw unsupportedBlock(
          "OpenDesign receives files as text handles; a raw file block reached projection"
        );
      default:
        break;
    }
  }
  return { text, images };
}
function contentOf(text, images) {
  if (images.length === 0) return text;
  const parts = [];
  if (text.length > 0) parts.push({ type: "text", text });
  for (const url of images) parts.push({ type: "image_url", image_url: { url } });
  return parts;
}
function assistantText(blocks) {
  let text = "";
  for (const block of blocks) {
    if (block.type !== "text") continue;
    text += block.text;
  }
  return text;
}
function assistantReasoning(blocks) {
  let reasoning = "";
  for (const block of blocks) {
    if (block.type !== "reasoning") continue;
    reasoning += block.text;
  }
  return reasoning;
}
function assistantMessage(content, _resolveImage, replayReasoning) {
  const text = assistantText(content);
  const reasoning = replayReasoning ? assistantReasoning(content) : "";
  const toolCalls = [];
  for (const block of content) {
    if (block.type !== "tool-call") continue;
    toolCalls.push({
      id: block.id,
      type: "function",
      function: { name: block.name, arguments: block.arguments }
    });
  }
  if (text === "" && toolCalls.length === 0 && reasoning === "") return void 0;
  const message = toolCalls.length === 0 ? { role: "assistant", content: text } : { role: "assistant", content: text, tool_calls: toolCalls };
  return reasoning === "" ? message : { ...message, reasoning_content: reasoning };
}
var HOISTED_TOOL_IMAGES_NOTE = "(Image content from the preceding tool result.)";
function hoistedImages(images) {
  const parts = [
    { type: "text", text: HOISTED_TOOL_IMAGES_NOTE }
  ];
  for (const url of images) parts.push({ type: "image_url", image_url: { url } });
  return { role: "user", content: parts };
}
function toChatMessage(message, resolveImage, replayReasoning) {
  switch (message.role) {
    case "system": {
      const text = partsOf(message.content, void 0).text;
      return text === "" ? void 0 : { wire: { role: "system", content: text }, hoisted: [] };
    }
    case "developer": {
      const text = partsOf(message.content, void 0).text;
      return text === "" ? void 0 : { wire: { role: "system", content: text }, hoisted: [] };
    }
    case "user": {
      const { text, images } = partsOf(message.content, resolveImage);
      if (text === "" && images.length === 0) return void 0;
      return { wire: { role: "user", content: contentOf(text, images) }, hoisted: [] };
    }
    case "assistant": {
      const wire = assistantMessage(message.content, resolveImage, replayReasoning);
      return wire === void 0 ? void 0 : { wire, hoisted: [] };
    }
    case "tool": {
      const { text, images } = partsOf(message.content, resolveImage);
      return {
        wire: { role: "tool", tool_call_id: message.toolCallId, content: text },
        hoisted: images
      };
    }
  }
}
function mergeSystem(system, existing) {
  return existing === "" ? system : `${system}

${existing}`;
}
function toChatMessages(options, resolveImage, replayReasoning = false) {
  const messages = [];
  let lifted = [];
  const flushLifted = () => {
    if (lifted.length === 0) return;
    messages.push(hoistedImages(lifted));
    lifted = [];
  };
  for (const message of options.messages) {
    const converted = toChatMessage(message, resolveImage, replayReasoning);
    if (converted === void 0) continue;
    if (converted.wire.role !== "tool") flushLifted();
    messages.push(converted.wire);
    if (converted.hoisted.length > 0) lifted.push(...converted.hoisted);
  }
  flushLifted();
  const system = options.system;
  if (system !== void 0 && system.trim() !== "") {
    const first = messages[0];
    if (first !== void 0 && first.role === "system") {
      messages[0] = {
        role: "system",
        content: mergeSystem(system, typeof first.content === "string" ? first.content : "")
      };
    } else {
      messages.unshift({ role: "system", content: system });
    }
  }
  return messages;
}
function toChatTools(options) {
  const tools = options.tools;
  if (tools === void 0 || tools.length === 0) return void 0;
  return tools.map(toChatTool);
}
function toChatTool(tool) {
  return {
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters
    }
  };
}

// src/image-tool.ts
import { LlmError as LlmError5 } from "@deepseek-ai/dsh-llm";

// src/image-generation.ts
import { LlmError as LlmError4 } from "@deepseek-ai/dsh-llm";
function sniffMediaType(bytes) {
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) return "image/webp";
  if (bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70) return "image/gif";
  return "image/png";
}
function imagesOf(body) {
  const rows = Array.isArray(body) ? body : body !== null && typeof body === "object" ? body.data ?? body.images : void 0;
  if (!Array.isArray(rows)) return [];
  const images = [];
  for (const row of rows) {
    if (row === null || typeof row !== "object") continue;
    const record = row;
    const encoded = record.b64_json ?? record.b64Json ?? record.image;
    if (typeof encoded !== "string" || encoded.length === 0) continue;
    const data = new Uint8Array(Buffer.from(encoded, "base64"));
    if (data.byteLength === 0) continue;
    images.push({ data, mediaType: sniffMediaType(data) });
  }
  return images;
}
async function failureOf(response) {
  let raw = "";
  try {
    raw = await response.text();
  } catch {
    raw = "";
  }
  const fallback = raw.trim() === "" ? `HTTP ${response.status}` : raw.trim().slice(0, 500);
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return classifyGatewayFailure({ status: response.status, message: fallback });
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return classifyGatewayFailure({ status: response.status, message: fallback });
  }
  const error = parsed.error;
  if (error === null || typeof error !== "object" || Array.isArray(error)) {
    const message = parsed.message;
    return classifyGatewayFailure({
      status: response.status,
      message: typeof message === "string" ? message : fallback
    });
  }
  const fields = error;
  return classifyGatewayFailure({
    status: response.status,
    ...typeof fields.code === "string" ? { code: fields.code } : {},
    ...typeof fields.type === "string" ? { type: fields.type } : {},
    message: typeof fields.message === "string" ? fields.message : fallback
  });
}
function extensionOf(mediaType) {
  switch (mediaType) {
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "png";
  }
}
async function generateImages(request) {
  const body = { model: request.model, prompt: request.prompt, n: 1 };
  if (request.size !== void 0 && request.size.length > 0) body.size = request.size;
  let response;
  try {
    response = await (request.fetchImpl ?? fetch)(request.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${request.apiKey}`,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify(body),
      signal: request.signal
    });
  } catch (error) {
    if (request.signal.aborted) throw error;
    throw new LlmError4(`OpenDesign image request failed: ${String(error)}`, GATEWAY_CODES.server, { cause: error });
  }
  if (!response.ok) throw await failureOf(response);
  let parsed;
  try {
    parsed = await response.json();
  } catch (error) {
    throw new LlmError4(`OpenDesign image reply was not JSON: ${String(error)}`, GATEWAY_CODES.invalidRequest, { cause: error });
  }
  const images = imagesOf(parsed);
  if (images.length === 0) {
    throw new LlmError4(
      "OpenDesign returned no image bytes: the reply carried no base64 payload this route can store",
      GATEWAY_CODES.invalidRequest
    );
  }
  return images;
}

// src/image-tool.ts
var IMAGE_TOOL_NAME = "opendesign_generate_image";
function imageModelsOf(config) {
  const rows = catalogRowsOf(parseCatalog(config.catalogJson));
  const images = rows.filter((row) => row.imageGeneration === true);
  const enabled = config.enabledModels ?? [];
  if (enabled.length === 0) return images.map((row) => row.id);
  const chosen = images.filter((row) => enabled.includes(row.id));
  return (chosen.length === 0 ? images : chosen).map((row) => row.id);
}
function resolveImageModel(requested, config) {
  const available = imageModelsOf(config);
  if (requested !== void 0 && requested.length > 0) {
    if (available.includes(requested)) return requested;
    throw new LlmError5(
      `OpenDesign: ${requested} is not an image model this account may use` + (available.length === 0 ? " (it has none)" : `; choose one of ${available.join(", ")}`),
      GATEWAY_CODES.invalidRequest
    );
  }
  const first = available[0];
  if (first === void 0) {
    throw new LlmError5(
      "OpenDesign: this account grants no image-generation model, so nothing can be generated",
      GATEWAY_CODES.unsupported
    );
  }
  return first;
}
async function generateForTool(deps, args) {
  const config = deps.config();
  const store = deps.attachments();
  if (store?.saveImage === void 0) {
    throw new LlmError5(
      "OpenDesign: this host has no attachment store, so a generated image could not be kept",
      GATEWAY_CODES.unsupported
    );
  }
  const model = resolveImageModel(args.model, config);
  const baseURL = config.baseURL.replace(/\/+$/u, "");
  if (baseURL === "") throw new LlmError5("OpenDesign: baseURL is not configured", GATEWAY_CODES.invalidRequest);
  const ref = config.apiKeyEnv;
  const apiKey = await deps.resolveApiKey(ref);
  if (apiKey === void 0) {
    throw new LlmError5(
      `OpenDesign: no API key resolved for ${ref}; set it in the Models settings or the launching environment`,
      "MISSING_CREDENTIAL"
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, config.requestTimeoutMs);
  timer.unref?.();
  let generated;
  try {
    generated = await generateImages({
      model,
      prompt: args.prompt,
      ...args.size === void 0 || args.size.length === 0 ? {} : { size: args.size },
      // `baseURL` already ends in `/v1` (see `DEFAULT_BASE_URL`), so the surface
      // is the bare `/images/...` path. The chat path joins the same way, which is
      // why both land on `/v1/...` without a second version segment.
      url: `${baseURL}/images/generations`,
      apiKey,
      signal: controller.signal,
      ...deps.fetchImpl === void 0 ? {} : { fetchImpl: deps.fetchImpl }
    });
  } finally {
    clearTimeout(timer);
  }
  const images = [];
  for (const image of generated) {
    const saved = await store.saveImage({
      data: image.data,
      mediaType: image.mediaType,
      name: `${model}.${extensionOf(image.mediaType)}`
    });
    images.push({
      attachmentId: String(saved.attachmentId),
      mediaType: saved.mediaType,
      bytes: saved.bytes,
      width: saved.width,
      height: saved.height,
      name: `${model}.${extensionOf(image.mediaType)}`
    });
  }
  if (images.length === 0) {
    throw new LlmError5(
      "OpenDesign: the image reply carried no picture this route could store",
      GATEWAY_CODES.invalidRequest
    );
  }
  return { images, model };
}

// src/image-request-budget.ts
import { requiredImageOffload } from "@deepseek-ai/dsh-llm";
var MAX_REQUEST_IMAGE_BYTES = 20 * 1024 * 1024;
var IMAGE_OFFLOAD_BYTE_QUANTUM = 8 * 1024 * 1024;
var MAX_REQUEST_IMAGES = 60;
var IMAGE_OFFLOAD_COUNT_QUANTUM = 20;
var DEFAULT_IMAGE_REQUEST_BUDGET = Object.freeze({
  maxBytes: MAX_REQUEST_IMAGE_BYTES,
  maxImages: MAX_REQUEST_IMAGES,
  byteQuantum: IMAGE_OFFLOAD_BYTE_QUANTUM,
  countQuantum: IMAGE_OFFLOAD_COUNT_QUANTUM
});
function inlineBytesOf(encodedBytes) {
  if (!Number.isFinite(encodedBytes) || encodedBytes <= 0) return 0;
  return Math.ceil(encodedBytes / 3) * 4;
}
function base64BytesOf(block) {
  return inlineBytesOf(block.attachment.bytes);
}
function isBudgeted(message) {
  return message.role === "user" || message.role === "tool";
}
function planImageOffload(messages, bytesOf = base64BytesOf, budget = DEFAULT_IMAGE_REQUEST_BUDGET) {
  const eligible = messages.filter(isBudgeted);
  return requiredImageOffload(
    eligible,
    {
      representation: "base64",
      ...budget.maxBytes === void 0 ? {} : { maxBytes: budget.maxBytes },
      ...budget.maxImages === void 0 ? {} : { maxImages: budget.maxImages },
      ...budget.byteQuantum === void 0 ? {} : { byteQuantum: budget.byteQuantum },
      ...budget.countQuantum === void 0 ? {} : { countQuantum: budget.countQuantum }
    },
    bytesOf
  );
}

// src/request-images.ts
import { readFileSync as readFileSync2 } from "node:fs";

// src/image-bytes.ts
import { readFileSync } from "node:fs";
function mediaTypeOf(path) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return "image/png";
}
function imageResolverOf(storeOf, warn) {
  return (attachment) => {
    const store = storeOf();
    if (store === void 0 || typeof store.imageHostPath !== "function") return void 0;
    const path = store.imageHostPath(attachment);
    if (path === void 0 || path.length === 0) return void 0;
    try {
      return `data:${mediaTypeOf(path)};base64,${readFileSync(path).toString("base64")}`;
    } catch (error) {
      warn(`llm-opendesign-go: could not read image bytes (${String(error)})`);
      return void 0;
    }
  };
}

// src/request-images.ts
var DEFAULT_REQUEST_IMAGE_POLICY = Object.freeze({
  maxPixels: 4194304,
  maxBytes: 1048576
});
function requestImageDimensions(width, height, maxPixels) {
  if (!(width > 0) || !(height > 0) || !(maxPixels > 0)) return { width, height };
  const scale = Math.min(1, Math.sqrt(maxPixels / (width * height)));
  if (scale === 1) return { width, height };
  if (width >= height) {
    let nextWidth2 = Math.max(1, Math.floor(width * scale));
    let nextHeight2 = Math.max(1, Math.round(nextWidth2 * height / width));
    while (nextWidth2 * nextHeight2 > maxPixels && nextWidth2 > 1) {
      nextWidth2 -= 1;
      nextHeight2 = Math.max(1, Math.round(nextWidth2 * height / width));
    }
    return { width: nextWidth2, height: nextHeight2 };
  }
  let nextHeight = Math.max(1, Math.floor(height * scale));
  let nextWidth = Math.max(1, Math.round(nextHeight * width / height));
  while (nextWidth * nextHeight > maxPixels && nextHeight > 1) {
    nextHeight -= 1;
    nextWidth = Math.max(1, Math.round(nextHeight * width / height));
  }
  return { width: nextWidth, height: nextHeight };
}
function requestImageTarget(attachment, policy = DEFAULT_REQUEST_IMAGE_POLICY) {
  const { width, height } = requestImageDimensions(attachment.width, attachment.height, policy.maxPixels);
  return { width, height, maxBytes: policy.maxBytes };
}
function imageRefsOf(messages) {
  const seen = /* @__PURE__ */ new Set();
  const refs = [];
  for (const message of messages) {
    for (const block of message.content) {
      if (block.type !== "image") continue;
      if (block.offloaded === true) continue;
      const id = String(block.attachment.attachmentId);
      if (seen.has(id)) continue;
      seen.add(id);
      refs.push(block.attachment);
    }
  }
  return refs;
}
async function prepareRequestImages(messages, store, warn, signal, policy = DEFAULT_REQUEST_IMAGE_POLICY) {
  const refs = imageRefsOf(messages);
  const index = /* @__PURE__ */ new Map();
  for (const attachment of refs) {
    const prepared = await prepareOne(attachment, store, warn, signal, policy);
    if (prepared !== void 0) index.set(String(attachment.attachmentId), prepared);
  }
  return index;
}
async function prepareOne(attachment, store, warn, signal, policy) {
  if (typeof store.readImageRequest === "function") {
    try {
      const derived = await store.readImageRequest(attachment, requestImageTarget(attachment, policy), signal);
      const bytes = derived.data.byteLength;
      if (bytes > 0) {
        return {
          dataUrl: `data:${derived.mediaType};base64,${Buffer.from(derived.data).toString("base64")}`,
          bytes
        };
      }
      warn(`llm-opendesign-go: derived image ${String(attachment.attachmentId)} was empty; using the stored object`);
    } catch (error) {
      warn(`llm-opendesign-go: could not derive a request version (${String(error)}); using the stored object`);
    }
  }
  return readStored(attachment, store, warn);
}
function readStored(attachment, store, warn) {
  if (typeof store.imageHostPath !== "function") return void 0;
  let path;
  try {
    path = store.imageHostPath(attachment);
  } catch (error) {
    warn(`llm-opendesign-go: could not locate image bytes (${String(error)})`);
    return void 0;
  }
  if (path === void 0 || path.length === 0) return void 0;
  try {
    const data = readFileSync2(path);
    return {
      dataUrl: `data:${mediaTypeOf(path)};base64,${data.toString("base64")}`,
      bytes: data.byteLength
    };
  } catch (error) {
    warn(`llm-opendesign-go: could not read image bytes (${String(error)})`);
    return void 0;
  }
}

// src/stream-state.ts
import { ToolCallId } from "@deepseek-ai/dsh-llm";
function createStreamState() {
  return {
    nextIndex: 0,
    text: void 0,
    reasoning: void 0,
    toolCalls: /* @__PURE__ */ new Map(),
    openToolCalls: [],
    finishReason: void 0,
    usage: void 0,
    contentBlocks: 0
  };
}
function takeIndex(state) {
  const index = state.nextIndex;
  state.nextIndex += 1;
  return index;
}
function appendText(state, text, chunks) {
  if (text === "") return;
  if (state.text === void 0) {
    state.text = { index: takeIndex(state), text: "" };
    state.contentBlocks += 1;
    chunks.push({ type: "block-start", index: state.text.index, blockType: "text" });
  }
  state.text.text += text;
  chunks.push({ type: "text-delta", index: state.text.index, text });
}
function appendReasoning(state, text, chunks) {
  if (text === "") return;
  if (state.reasoning === void 0) {
    state.reasoning = { index: takeIndex(state), text: "" };
    state.contentBlocks += 1;
    chunks.push({ type: "block-start", index: state.reasoning.index, blockType: "reasoning" });
  }
  state.reasoning.text += text;
  chunks.push({ type: "reasoning-delta", index: state.reasoning.index, text });
}
function startToolCall(state, key, id, name2, chunks) {
  const call = { index: takeIndex(state), id, name: name2, arguments: "" };
  state.toolCalls.set(key, call);
  state.openToolCalls.push(call);
  state.contentBlocks += 1;
  chunks.push({ type: "block-start", index: call.index, blockType: "tool-call" });
  return call;
}
function closeOpenBlocks(state) {
  const open = [];
  if (state.reasoning !== void 0) {
    const index = state.reasoning.index;
    open.push({
      index,
      chunk: { type: "block-end", index, block: { type: "reasoning", text: state.reasoning.text } }
    });
    state.reasoning = void 0;
  }
  if (state.text !== void 0) {
    const index = state.text.index;
    open.push({ index, chunk: { type: "block-end", index, block: { type: "text", text: state.text.text } } });
    state.text = void 0;
  }
  for (const call of state.openToolCalls) {
    open.push({
      index: call.index,
      chunk: {
        type: "block-end",
        index: call.index,
        block: { type: "tool-call", id: call.id, name: call.name, arguments: call.arguments }
      }
    });
  }
  state.openToolCalls.length = 0;
  state.toolCalls.clear();
  open.sort((left, right) => left.index - right.index);
  return open.map((entry) => entry.chunk);
}
function toTokenUsage(usage) {
  const promptTokens = firstNumber(usage.prompt_tokens, usage.input_tokens);
  const completionTokens = firstNumber(usage.completion_tokens, usage.output_tokens);
  if (promptTokens === void 0 || completionTokens === void 0) return void 0;
  const promptDetails = isRecord(usage.prompt_tokens_details) ? usage.prompt_tokens_details : isRecord(usage.input_tokens_details) ? usage.input_tokens_details : void 0;
  const completionDetails = isRecord(usage.completion_tokens_details) ? usage.completion_tokens_details : isRecord(usage.output_tokens_details) ? usage.output_tokens_details : void 0;
  const cacheRead = firstNumber(
    promptDetails === void 0 ? void 0 : promptDetails.cached_tokens,
    promptDetails === void 0 ? void 0 : promptDetails.cached_read_tokens,
    usage.prompt_cache_hit_tokens
  ) ?? 0;
  const cacheWrite = firstNumber(
    promptDetails === void 0 ? void 0 : promptDetails.cache_write_tokens,
    usage.prompt_cache_write_tokens,
    usage.cache_creation_input_tokens
  ) ?? 0;
  const reasoningTokens = completionDetails === void 0 ? void 0 : numberValue(completionDetails.reasoning_tokens);
  return {
    inputTokens: Math.max(0, promptTokens - cacheRead - cacheWrite),
    outputTokens: completionTokens,
    // Both counters are aggregates, so their sum is the exact full-call total.
    totalTokens: promptTokens + completionTokens,
    ...cacheRead === 0 ? {} : { cacheReadTokens: cacheRead },
    ...cacheWrite === 0 ? {} : { cacheWriteTokens: cacheWrite },
    ...reasoningTokens === void 0 ? {} : { reasoningTokens }
  };
}
function numberValue(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
function firstNumber(...values) {
  for (const value of values) {
    const number = numberValue(value);
    if (number !== void 0) return number;
  }
  return void 0;
}
function isRecord(value) {
  return typeof value === "object" && value !== null;
}
function toolCallId(id) {
  return ToolCallId(id);
}

// src/responses.ts
function isCallItem(item) {
  return "type" in item;
}
function contentOf2(text, images) {
  if (images.length === 0) return text;
  const parts = [];
  if (text !== "") parts.push({ type: "input_text", text });
  for (const url of images) parts.push({ type: "input_image", image_url: url });
  return parts;
}
var HOISTED_TOOL_IMAGES_NOTE2 = "(Image content from the preceding tool result.)";
function toItems(message, resolveImage) {
  switch (message.role) {
    case "system":
    case "developer": {
      const text = partsOf(message.content, void 0).text;
      return text === "" ? { items: [], hoisted: [] } : { items: [{ role: "system", content: text }], hoisted: [] };
    }
    case "user": {
      const { text, images } = partsOf(message.content, resolveImage);
      if (text === "" && images.length === 0) return { items: [], hoisted: [] };
      return { items: [{ role: "user", content: contentOf2(text, images) }], hoisted: [] };
    }
    case "assistant": {
      const { text } = partsOf(message.content, void 0);
      const calls = [];
      for (const block of message.content) {
        if (block.type !== "tool-call") continue;
        calls.push({
          type: "function_call",
          call_id: block.id,
          name: block.name,
          arguments: block.arguments
        });
      }
      const items = [];
      if (text !== "") items.push({ role: "assistant", content: text });
      items.push(...calls);
      return { items, hoisted: [] };
    }
    case "tool": {
      const { text, images } = partsOf(message.content, resolveImage);
      return {
        items: [{ type: "function_call_output", call_id: message.toolCallId, output: text }],
        hoisted: images
      };
    }
  }
}
function toResponsesRequest(options, resolveImage) {
  const input = [];
  let leadingSystem = "";
  let lifted = [];
  const flushLifted = () => {
    if (lifted.length === 0) return;
    input.push({ role: "user", content: contentOf2(HOISTED_TOOL_IMAGES_NOTE2, lifted) });
    lifted = [];
  };
  for (const message of options.messages) {
    const converted = toItems(message, resolveImage);
    if (converted.items.length === 0) continue;
    const first = converted.items[0];
    const isToolResult = isCallItem(first) && first.type === "function_call_output";
    if (!isToolResult) flushLifted();
    for (const item of converted.items) input.push(item);
    if (converted.hoisted.length > 0) lifted.push(...converted.hoisted);
  }
  flushLifted();
  const [head, ...rest] = input;
  if (head !== void 0 && !isCallItem(head) && head.role === "system") {
    leadingSystem = typeof head.content === "string" ? head.content : "";
    input.length = 0;
    input.push(...rest);
  }
  const system = options.system;
  const instructions = system === void 0 || system.trim() === "" ? leadingSystem === "" ? void 0 : leadingSystem : mergeSystem(system, leadingSystem);
  const tools = toResponsesTools(options);
  return {
    ...instructions === void 0 ? {} : { instructions },
    input,
    ...tools === void 0 ? {} : { tools }
  };
}
function toResponsesTools(options) {
  const tools = options.tools;
  if (tools === void 0 || tools.length === 0) return void 0;
  return tools.map(toResponsesTool);
}
function toResponsesTool(tool) {
  return {
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters
  };
}
function reasoningDelta(event) {
  const delta = event.delta;
  return typeof delta === "string" && delta !== "" ? delta : void 0;
}
function itemKey(event) {
  const index = event.output_index;
  return typeof index === "number" && Number.isFinite(index) ? index : void 0;
}
function mapResponsesStop(status, incompleteReason, sawToolCall) {
  if (status === "incomplete" && incompleteReason === "length") return { kind: "max-tokens" };
  if (sawToolCall) return { kind: "tool-calls" };
  return { kind: "stop" };
}
function translateResponsesEvent(state, payload) {
  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return [];
  }
  if (!isRecord(event)) return [];
  const chunks = [];
  if (event.type === "response.failed") {
    const response = isRecord(event.response) ? event.response : void 0;
    const error = response !== void 0 && isRecord(response.error) ? response.error : void 0;
    throw classifyGatewayFailure(
      error === void 0 ? { message: "OpenDesign Responses stream reported a failure" } : {
        message: typeof error.message === "string" ? error.message : "OpenDesign Responses stream reported a failure",
        ...typeof error.code === "string" ? { code: error.code } : {},
        ...typeof error.type === "string" ? { type: error.type } : {}
      }
    );
  }
  if (event.type === "error") {
    const error = isRecord(event.error) ? event.error : event;
    throw classifyGatewayFailure({
      message: typeof error.message === "string" ? error.message : "OpenDesign Responses stream reported an error",
      ...typeof error.code === "string" ? { code: error.code } : {},
      ...typeof error.type === "string" ? { type: error.type } : {}
    });
  }
  switch (event.type) {
    case "response.output_text.delta": {
      const delta = event.delta;
      if (typeof delta === "string") appendText(state, delta, chunks);
      break;
    }
    case "response.reasoning_summary_text.delta": {
      const delta = reasoningDelta(event);
      if (delta !== void 0) appendReasoning(state, delta, chunks);
      break;
    }
    case "response.output_item.added": {
      const item = isRecord(event.item) ? event.item : void 0;
      if (item === void 0 || item.type !== "function_call") break;
      const key = itemKey(event);
      const callId = item.call_id;
      if (key === void 0 || typeof callId !== "string" || callId === "") break;
      const name2 = typeof item.name === "string" ? item.name : "";
      startToolCall(state, key, toolCallId(callId), name2, chunks);
      break;
    }
    case "response.function_call_arguments.delta": {
      const key = itemKey(event);
      if (key === void 0) break;
      const call = state.toolCalls.get(key);
      if (call === void 0) break;
      const delta = typeof event.delta === "string" ? event.delta : "";
      call.arguments += delta;
      chunks.push({
        type: "tool-call-delta",
        index: call.index,
        id: call.id,
        name: call.name,
        argumentsDelta: delta
      });
      break;
    }
    case "response.completed":
    case "response.incomplete": {
      const response = isRecord(event.response) ? event.response : void 0;
      if (response === void 0) break;
      if (isRecord(response.usage)) {
        const usage = toTokenUsage(response.usage);
        if (usage !== void 0) state.usage = usage;
      }
      if (state.finishReason !== void 0) break;
      const status = typeof response.status === "string" ? response.status : void 0;
      const details = isRecord(response.incomplete_details) ? response.incomplete_details : void 0;
      const reason = details !== void 0 && typeof details.reason === "string" ? details.reason : void 0;
      state.finishReason = mapResponsesStop(status, reason, state.toolCalls.size > 0);
      chunks.push(...closeOpenBlocks(state));
      break;
    }
    default:
      break;
  }
  return chunks;
}

// src/anthropic.ts
function splitDataUrl(url) {
  const match = /^data:([^;,]+);base64,(.*)$/su.exec(url);
  if (match === null) return void 0;
  const mediaType = match[1];
  const data = match[2];
  if (mediaType === void 0 || data === void 0 || data === "") return void 0;
  return { mediaType, data };
}
function contentPartsOf(text, images) {
  const parts = [];
  if (text !== "") parts.push({ type: "text", text });
  for (const url of images) {
    const split = splitDataUrl(url);
    if (split === void 0) continue;
    parts.push({
      type: "image",
      source: { type: "base64", media_type: split.mediaType, data: split.data }
    });
  }
  return parts;
}
var HOISTED_TOOL_IMAGES_NOTE3 = "(Image content from the preceding tool result.)";
function toMessage(message, resolveImage) {
  switch (message.role) {
    case "system":
    case "developer":
      return { message: void 0, system: partsOf(message.content, void 0).text, hoisted: [] };
    case "user": {
      const { text, images } = partsOf(message.content, resolveImage);
      const content = contentPartsOf(text, images);
      return content.length === 0 ? { message: void 0, system: "", hoisted: [] } : { message: { role: "user", content }, system: "", hoisted: [] };
    }
    case "assistant": {
      const { text } = partsOf(message.content, void 0);
      const content = [];
      if (text !== "") content.push({ type: "text", text });
      for (const block of message.content) {
        if (block.type !== "tool-call") continue;
        content.push({
          type: "tool_use",
          id: block.id,
          name: block.name,
          input: parseArguments(block.arguments)
        });
      }
      return content.length === 0 ? { message: void 0, system: "", hoisted: [] } : { message: { role: "assistant", content }, system: "", hoisted: [] };
    }
    case "tool": {
      const { text, images } = partsOf(message.content, resolveImage);
      return {
        message: {
          role: "user",
          content: [{ type: "tool_result", tool_use_id: message.toolCallId, content: text }]
        },
        system: "",
        hoisted: images
      };
    }
  }
}
function parseArguments(argumentsJson) {
  if (argumentsJson.trim() === "") return {};
  try {
    const parsed = JSON.parse(argumentsJson);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
function toAnthropicRequest(options, resolveImage) {
  const messages = [];
  const systemTexts = [];
  let lifted = [];
  const flushLifted = () => {
    if (lifted.length === 0) return;
    messages.push({
      role: "user",
      content: contentPartsOf(HOISTED_TOOL_IMAGES_NOTE3, lifted)
    });
    lifted = [];
  };
  for (const message of options.messages) {
    const converted = toMessage(message, resolveImage);
    if (converted.system.trim() !== "") systemTexts.push(converted.system);
    if (converted.message === void 0) continue;
    const isToolResult = converted.message.content.some((part) => part.type === "tool_result");
    if (isToolResult) {
      const previous = messages[messages.length - 1];
      const previousIsResults = previous !== void 0 && previous.role === "user" && previous.content.every((part) => part.type === "tool_result");
      if (previousIsResults) {
        messages[messages.length - 1] = {
          role: "user",
          content: [...previous.content, ...converted.message.content]
        };
      } else {
        messages.push(converted.message);
      }
    } else {
      flushLifted();
      messages.push(converted.message);
    }
    if (converted.hoisted.length > 0) lifted.push(...converted.hoisted);
  }
  flushLifted();
  const prompts = [];
  const oneShot = options.system;
  if (oneShot !== void 0 && oneShot.trim() !== "") prompts.push(oneShot);
  prompts.push(...systemTexts);
  let system = prompts[0] ?? "";
  for (const text of prompts.slice(1)) system = mergeSystem(system, text);
  const tools = toAnthropicTools(options);
  return {
    ...system === "" ? {} : { system },
    messages,
    ...tools === void 0 ? {} : { tools }
  };
}
function toAnthropicTools(options) {
  const tools = options.tools;
  if (tools === void 0 || tools.length === 0) return void 0;
  return tools.map(toAnthropicTool);
}
function toAnthropicTool(tool) {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters
  };
}
function mapAnthropicStop(stopReason, sawToolCall) {
  if (stopReason === "max_tokens") return { kind: "max-tokens" };
  if (stopReason === "tool_use" || sawToolCall) return { kind: "tool-calls" };
  return { kind: "stop" };
}
function translateAnthropicEvent(state, payload) {
  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return [];
  }
  if (!isRecord(event)) return [];
  const chunks = [];
  switch (event.type) {
    case "error": {
      const error = isRecord(event.error) ? event.error : event;
      throw classifyGatewayFailure({
        message: typeof error.message === "string" ? error.message : "OpenDesign Anthropic stream reported an error",
        ...typeof error.code === "string" ? { code: error.code } : {},
        ...typeof error.type === "string" ? { type: error.type } : {}
      });
    }
    case "content_block_start": {
      const block = isRecord(event.content_block) ? event.content_block : void 0;
      if (block === void 0 || block.type !== "tool_use") break;
      const key = blockIndex(event);
      const id = block.id;
      if (key === void 0 || typeof id !== "string" || id === "") break;
      const name2 = typeof block.name === "string" ? block.name : "";
      const seeded = isRecord(block.input) && Object.keys(block.input).length > 0 ? JSON.stringify(block.input) : "";
      const call = startToolCall(state, key, toolCallId(id), name2, chunks);
      call.arguments = seeded;
      break;
    }
    case "content_block_delta": {
      const delta = isRecord(event.delta) ? event.delta : void 0;
      if (delta === void 0) break;
      if (delta.type === "text_delta") {
        const text = delta.text;
        if (typeof text === "string") appendText(state, text, chunks);
        break;
      }
      if (delta.type === "thinking_delta") {
        const thinking = delta.thinking;
        if (typeof thinking === "string") appendReasoning(state, thinking, chunks);
        break;
      }
      if (delta.type === "input_json_delta") {
        const key = blockIndex(event);
        if (key === void 0) break;
        const call = state.toolCalls.get(key);
        if (call === void 0) break;
        const partial = typeof delta.partial_json === "string" ? delta.partial_json : "";
        if (partial === "") break;
        call.arguments += partial;
        chunks.push({
          type: "tool-call-delta",
          index: call.index,
          id: call.id,
          name: call.name,
          argumentsDelta: partial
        });
        break;
      }
      break;
    }
    case "message_delta": {
      const delta = isRecord(event.delta) ? event.delta : void 0;
      if (delta !== void 0 && typeof delta.stop_reason === "string" && state.finishReason === void 0) {
        state.finishReason = mapAnthropicStop(delta.stop_reason, state.openToolCalls.length > 0);
      }
      const usage = isRecord(event.usage) ? anthropicUsage(event.usage) : void 0;
      if (usage !== void 0) state.usage = usage;
      break;
    }
    case "message_stop": {
      if (state.finishReason === void 0) {
        state.finishReason = mapAnthropicStop(void 0, state.openToolCalls.length > 0);
      }
      chunks.push(...closeOpenBlocks(state));
      break;
    }
    default:
      break;
  }
  return chunks;
}
function blockIndex(event) {
  const index = event.index;
  return typeof index === "number" && Number.isFinite(index) ? index : void 0;
}
function anthropicUsage(usage) {
  const inputTokens = typeof usage.input_tokens === "number" ? usage.input_tokens : void 0;
  const outputTokens = typeof usage.output_tokens === "number" ? usage.output_tokens : void 0;
  if (inputTokens === void 0 || outputTokens === void 0) return void 0;
  const cacheRead = typeof usage.cache_read_input_tokens === "number" ? usage.cache_read_input_tokens : 0;
  const creation = isRecord(usage.cache_creation) ? usage.cache_creation : void 0;
  const cacheWrite = creation === void 0 ? 0 : (typeof creation.ephemeral_5m_input_tokens === "number" ? creation.ephemeral_5m_input_tokens : 0) + (typeof creation.ephemeral_1h_input_tokens === "number" ? creation.ephemeral_1h_input_tokens : 0);
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + cacheRead + cacheWrite + outputTokens,
    ...cacheRead === 0 ? {} : { cacheReadTokens: cacheRead },
    ...cacheWrite === 0 ? {} : { cacheWriteTokens: cacheWrite }
  };
}

// src/adapter.ts
var MISSING_CREDENTIAL = "MISSING_CREDENTIAL";
var PACKAGE_NAME = "dsh-opendesign-go";
function projectRow(provider, row, overrides) {
  const params = paramsOf(row.id, overrides);
  return {
    provider,
    id: row.id,
    name: row.name,
    inputModalities: params.inputModalities
  };
}
function reasoningFor(params) {
  const allowed = params.reasoningEfforts;
  const efforts = REASONING_EFFORTS.filter((effort) => allowed.includes(effort.id)).map((effort) => effort.id);
  const offered = efforts.length === 0 ? REASONING_EFFORTS.map((effort) => effort.id) : efforts;
  const fallback = offered.includes(DEFAULT_REASONING_EFFORT) ? DEFAULT_REASONING_EFFORT : offered[0];
  return {
    efforts: REASONING_EFFORTS.filter((effort) => offered.includes(effort.id)).map((effort) => ({ id: ReasoningEffortId(effort.id), name: effort.name })),
    defaultEffort: ReasoningEffortId(fallback)
  };
}
var OpenDesignAdapter = class extends LlmAdapter {
  #options;
  /**
   * @param options - configuration and credential accessors supplied by the plugin.
   */
  constructor(options) {
    super();
    this.#options = options;
  }
  /**
   * Describe the single route this adapter serves.
   * @param provider - registered provider route.
   * @returns display metadata whose id equals the route.
   */
  providerInfo(provider) {
    return { id: provider, name: DISPLAY_NAME };
  }
  /**
   * Advertise the models the user left enabled.
   *
   * An empty enabled list means "all", so a fresh install shows the full
   * catalog; hiding a model is opt-in. Filtering here rather than in the picker
   * means a disabled model is absent from every consumer, including the
   * composer, not merely hidden from one list.
   * @param provider - registered provider route.
   * @returns the enabled rows, in display order.
   */
  async listModels(provider) {
    const config = this.#options.config();
    const rows = catalogRowsOf(parseCatalog(config.catalogJson));
    const enabled = config.enabledModels ?? [];
    const visible = enabled.length === 0 ? rows : rows.filter((row) => enabled.includes(row.id));
    return visible.filter((row) => row.imageGeneration !== true).map((row) => projectRow(provider, row, config.modelParams));
  }
  /**
   * Resolve metadata for one exact model.
   *
   * Routing accepts ids outside the seed catalog, so an unknown id resolves to
   * itself instead of failing; the catalog stays advisory.
   *
   * The returned metadata is what the picker renders: `context` drives the
   * context-window display and truncation warnings, `defaultMaxTokens` caps
   * output, and `reasoning` is what makes a reasoning-effort selector appear at
   * all. Omitting any of them is why the selector was missing.
   * @param provider - registered provider route.
   * @param model - exact model id from the request.
   * @param _signal - cancellation for this lookup; the seed needs none.
   * @returns provider/model identity plus resolved parameters.
   */
  async resolveModel(provider, model, _signal) {
    const config = this.#options.config();
    const row = catalogRowsOf(parseCatalog(config.catalogJson)).find((entry) => entry.id === model);
    const params = paramsOf(model, config.modelParams);
    const reasoning = reasoningFor(params);
    if (row === void 0) {
      return {
        provider,
        id: model,
        name: model,
        inputModalities: params.inputModalities,
        context: { contextWindow: params.contextWindow },
        defaultMaxTokens: declaredOutputReservation(params.contextWindow, params.maxTokens),
        reasoning
      };
    }
    return {
      provider,
      id: row.id,
      name: row.name,
      // Modalities come from MODEL_DEFAULTS, never from the seed row. The seed
      // table carries only id and name, so reading it here left every model
      // declaring no input modality — and the host's image tool refuses to read
      // an image unless the resolved route names `image` explicitly, which made
      // "this model cannot see images" the reported symptom of a table mismatch.
      inputModalities: params.inputModalities,
      // The harness declares the window and the reservation separately, and
      // compaction-basic subtracts the reservation from it. Reporting the window
      // net of the reservation made that subtraction happen twice and pulled the
      // trigger from the intended ~75% of the input budget down to 58%.
      context: { contextWindow: params.contextWindow },
      defaultMaxTokens: declaredOutputReservation(params.contextWindow, params.maxTokens),
      reasoning
    };
  }
  /**
   * Stream one Chat Completions call.
   * @param options - fully assembled request.
   * @returns the translated chunk stream.
   * @throws LlmError - classified gateway failure, missing credential, or an
   * empty response.
   */
  /**
   * The image resolver to use for one model, if any.
   *
   * Gated on the declared modality: sending image parts to a text-only model is
   * an error at the provider, and the harness has a placeholder for exactly that
   * case, so gating here keeps the failure out of the request entirely.
   * @param model - exact model id.
   * @returns the resolver, or undefined when this model cannot take images.
   */
  #imageResolverFor(model) {
    const resolve = this.#options.imageDataUrl;
    if (resolve === void 0) return void 0;
    const params = paramsOf(model, this.#options.config().modelParams);
    if (!params.inputModalities.includes("image")) return void 0;
    return resolve;
  }
  /**
   * The dimensions and byte ceiling this route derives request images at.
   *
   * The harness calls this before serialization and hands the answer straight to
   * `attachments.readImageRequest`, so declaring it is what makes an image cost
   * the same here as on a bundled adapter. The default implementation returns the
   * stored dimensions unchanged, which is why every image used to be re-sent at
   * whatever size it was uploaded — the exact cause of the 413.
   * @param _provider - registered provider route.
   * @param _model - exact model id.
   * @param image - normalized image whose request projection is being resolved.
   * @returns the target used by request serialization.
   */
  imageRequestTarget(_provider, _model, image) {
    return requestImageTarget(image, this.#options.requestImagePolicy ?? DEFAULT_REQUEST_IMAGE_POLICY);
  }
  /**
   * Derive every image this request will send.
   *
   * Cached per call, not across calls: the store already caches derived versions
   * by (attachment, policy), and a per-request map would go stale the moment the
   * route changed.
   * @param options - the request being assembled.
   * @returns the projected images, keyed by attachment id.
   */
  async #prepareImages(options) {
    const store = this.#options.attachments?.();
    if (store === void 0) return void 0;
    const warn = this.#options.warn ?? (() => {
    });
    return await prepareRequestImages(
      options.messages,
      store,
      warn,
      options.signal,
      this.#options.requestImagePolicy ?? DEFAULT_REQUEST_IMAGE_POLICY
    );
  }
  /**
   * Whether this model answers with an image instead of text.
   *
   * Two sources agree here: the catalog snapshot, which is what the gateway
   * declared, and the known-id table, which covers ids the snapshot has not
   * seen. The snapshot wins when it carries the id, because a declared output
   * modality is authoritative — an entry that says `["text"]` is a chat model
   * even if its name looks generative.
   * @param model - exact model id from the request.
   * @returns true when the request belongs on the Images endpoint.
   */
  #isImageModel(model) {
    const rows = catalogRowsOf(parseCatalog(this.#options.config().catalogJson));
    const row = rows.find((entry) => entry.id === model);
    if (row !== void 0) return row.imageGeneration === true;
    return isImageModel(model);
  }
  /**
   * Refuse one generation model's chat request with the reason it cannot work.
   *
   * A generation model is not a chat model: the only surface that serves it is
   * `POST /images/generations`, which answers with pictures and no text, so there
   * is no reply to stream into a conversation turn. Generation is served by the
   * `opendesign_generate_image` tool instead, whose result is a tool result — the
   * one shape the harness carries a generated picture through.
   *
   * The branch exists rather than falling through because the alternative is a
   * confusing gateway error about an unknown model. Naming the tool is the whole
   * fix from the caller's side.
   * @param options - request that selected a generation model.
   * @throws LlmError - `INVALID_REQUEST`, naming the tool to call instead.
   */
  #refuseGenerationModel(options) {
    throw new LlmError6(
      `OpenDesign: ${options.model} generates pictures rather than chat text, so it cannot be the model of a conversation turn. Ask an ordinary model to call the ${IMAGE_TOOL_NAME} tool instead, which runs ${options.model} and returns the picture as a tool result.`,
      GATEWAY_CODES.invalidRequest
    );
  }
  async *stream(options) {
    const config = this.#options.config();
    const candidates = config.autoSwitch ? accountsOf(config).map((account) => account.apiKeyEnv) : [config.apiKeyEnv];
    if (this.#isImageModel(options.model)) this.#refuseGenerationModel(options);
    let prepared;
    const resolver = this.#imageResolverFor(options.model);
    if (resolver !== void 0) {
      prepared = await this.#prepareImages(options);
      const offload = planImageOffload(options.messages, preparedBytesOf(prepared));
      if (offload > 0) {
        throw new LlmError6(
          `OpenDesign: this request carries more inline image bytes than the route allows; ${offload} of the oldest images must be offloaded before it can be sent`,
          IMAGE_OFFLOAD_REQUIRED_CODE,
          { offloadImages: offload }
        );
      }
    }
    let lastFailure;
    for (const ref of candidates) {
      const apiKey = await this.#apiKey(ref);
      const response = await dispatch(options, config, apiKey, resolver, prepared);
      if (!response.ok) {
        lastFailure = classifyGatewayFailure(await readFailure(response));
        if (config.autoSwitch && isRetryableAccountFailure(lastFailure) && candidates.indexOf(ref) < candidates.length - 1) continue;
        throw lastFailure;
      }
      const body = response.body;
      if (body === null) throw emptyResponseFailure();
      let usage;
      for await (const chunk of consumeSse(body, config.protocol)) {
        if (chunk.type === "block-end") this.#options.onAccountSettled?.(ref);
        if (chunk.type === "usage") usage = chunk.usage;
        yield chunk;
      }
      if (usage !== void 0) this.#options.onUsage?.({ model: options.model, accountRef: ref, usage });
      return;
    }
    throw lastFailure ?? new LlmError6("OpenDesign: no usable account", MISSING_CREDENTIAL);
  }
  /**
   * Resolve and validate one account's API key.
   * @param ref - credential reference of the account.
   * @returns the trimmed, usable key.
   * @throws LlmError - `MISSING_CREDENTIAL` when nothing resolved, or the
   * harness's `INVALID_CREDENTIAL` when the value cannot be a header value.
   */
  async #apiKey(ref) {
    const raw = await this.#options.resolveApiKey(ref);
    if (raw === void 0) {
      throw new LlmError6(
        `OpenDesign: no API key resolved for ${ref}; set it in the Models settings or the launching environment`,
        MISSING_CREDENTIAL
      );
    }
    return assertUsableApiKey(raw, PACKAGE_NAME, ref);
  }
};
function isRetryableAccountFailure(failure) {
  if (!(failure instanceof LlmError6)) return false;
  return failure.code === INVALID_CREDENTIAL2 || failure.code === QUOTA_EXCEEDED_CODE2 || failure.code === ACCOUNT_QUOTA_EXCEEDED_CODE2;
}
async function dispatch(options, config, apiKey, resolver, prepared) {
  const baseURL = config.baseURL.replace(/\/+$/u, "");
  if (baseURL === "") throw new LlmError6("OpenDesign: baseURL is not configured", GATEWAY_CODES.invalidRequest);
  const anthropic = config.protocol === "anthropic";
  const header = {
    ...attributionHeaders(),
    // Anthropic Messages authenticates with its own header rather than a bearer
    // token, and refuses the request outright when `anthropic-version` is
    // absent (400, measured). Both facts are wire requirements, not preferences.
    ...anthropic ? { "x-api-key": apiKey } : { authorization: `Bearer ${apiKey}` },
    ...anthropic ? { "anthropic-version": ANTHROPIC_VERSION } : {},
    "content-type": "application/json",
    accept: "text/event-stream"
  };
  const signal = deadlineSignal(options.signal, config.requestTimeoutMs);
  const url = `${baseURL}/${SURFACE_PATHS[config.protocol]}`;
  const imageResolver = resolverOf(prepared, resolver);
  const body = config.protocol === "responses" ? chatBodyForResponses(options, config, imageResolver) : config.protocol === "anthropic" ? chatBodyForAnthropic(options, config, imageResolver) : chatBody(options, config, imageResolver);
  return await send(url, header, body, signal, config, options);
}
var SURFACE_PATHS = {
  chat: "chat/completions",
  responses: "responses",
  anthropic: "messages"
};
function resolverOf(prepared, fallback) {
  if (prepared === void 0) return fallback;
  return (attachment) => {
    if (attachment !== null && typeof attachment === "object") {
      const id = attachment.attachmentId;
      if (typeof id === "string") {
        const derived = prepared.get(id);
        if (derived !== void 0) return derived.dataUrl;
      }
    }
    return fallback?.(attachment);
  };
}
function preparedBytesOf(prepared) {
  return (block) => {
    const derived = prepared?.get(String(block.attachment.attachmentId));
    if (derived !== void 0) return inlineBytesOf(derived.bytes);
    return inlineBytesOf(block.attachment.bytes);
  };
}
function chatBody(options, config, resolver) {
  const body = {
    model: options.model,
    // Reasoning is replayed only when the user asked for it: the field is not
    // part of the OpenAI-compatible contract, so a gateway may reject it.
    messages: toChatMessages(options, resolver, config.chatReplayReasoning === true),
    stream: true,
    stream_options: { include_usage: true }
  };
  const tools = toChatTools(options);
  if (tools !== void 0) body.tools = tools;
  if (options.temperature !== void 0) body.temperature = options.temperature;
  const params = paramsOf(options.model, config.modelParams);
  const requested = options.maxTokens ?? params.maxTokens;
  const fitted = fitMaxTokens(requested, params.contextWindow, estimatePromptTokens(body.messages, tools));
  if (fitted !== void 0) body.max_tokens = fitted;
  if (options.reasoningEffort !== void 0) body.reasoning_effort = options.reasoningEffort;
  if (options.stop !== void 0 && options.stop.length > 0) body.stop = options.stop;
  return body;
}
function chatBodyForResponses(options, config, resolver) {
  const projected = toResponsesRequest(options, resolver);
  const body = {
    model: options.model,
    ...projected,
    stream: true
  };
  if (options.temperature !== void 0) body.temperature = options.temperature;
  const params = paramsOf(options.model, config.modelParams);
  const requested = options.maxTokens ?? params.maxTokens;
  const fitted = fitMaxTokens(requested, params.contextWindow, estimatePromptTokens(projected.input, projected.tools));
  if (fitted !== void 0) body.max_output_tokens = fitted;
  if (options.reasoningEffort !== void 0) body.reasoning = { effort: options.reasoningEffort };
  if (options.stop !== void 0 && options.stop.length > 0) body.stop = options.stop;
  return body;
}
function chatBodyForAnthropic(options, config, resolver) {
  const projected = toAnthropicRequest(options, resolver);
  const body = {
    model: options.model,
    ...projected,
    stream: true
  };
  if (options.temperature !== void 0) body.temperature = options.temperature;
  const params = paramsOf(options.model, config.modelParams);
  const requested = options.maxTokens ?? params.maxTokens;
  const fitted = fitMaxTokens(
    requested,
    params.contextWindow,
    estimatePromptTokens(projected.messages, projected.tools)
  );
  body.max_tokens = fitted ?? Math.min(requested, MIN_ANTHROPIC_MAX_TOKENS);
  if (options.reasoningEffort !== void 0) {
    body.thinking = options.reasoningEffort === "none" ? { type: "disabled" } : { type: "enabled", budget_tokens: ANTHROPIC_THINKING_BUDGET };
  }
  if (options.stop !== void 0 && options.stop.length > 0) body.stop_sequences = options.stop;
  return body;
}
var ANTHROPIC_THINKING_BUDGET = 4096;
var MIN_ANTHROPIC_MAX_TOKENS = 1024;
async function send(url, header, body, signal, config, options) {
  try {
    return await fetch(url, {
      method: "POST",
      headers: header,
      body: JSON.stringify(body),
      ...signal === void 0 ? {} : { signal }
    });
  } catch (cause) {
    if (options.signal?.aborted === true) throw cause;
    if (isAbortError(cause)) {
      throw new LlmError6(`OpenDesign request exceeded ${config.requestTimeoutMs}ms`, GATEWAY_CODES.timeout, { cause });
    }
    throw new LlmError6(`OpenDesign transport failure: ${errorChain(cause)}`, GATEWAY_CODES.server, { cause });
  }
}
function deadlineSignal(signal, timeoutMs) {
  const timeout = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : void 0;
  if (signal === void 0) return timeout;
  if (timeout === void 0) return signal;
  return AbortSignal.any([signal, timeout]);
}
async function readFailure(response) {
  let raw = "";
  try {
    raw = await response.text();
  } catch {
    raw = "";
  }
  const fallback = raw.trim() === "" ? `HTTP ${response.status}` : raw.trim().slice(0, 500);
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: response.status, message: fallback };
  }
  if (!isRecord(parsed)) return { status: response.status, message: fallback };
  const error = parsed.error;
  if (isRecord(error)) return { status: response.status, ...failureDetailFromError(error, fallback) };
  const message = typeof parsed.message === "string" ? parsed.message : fallback;
  return { status: response.status, message };
}
function failureDetailFromError(error, fallback) {
  const code = typeof error.code === "string" ? error.code : void 0;
  const type = typeof error.type === "string" ? error.type : void 0;
  const message = typeof error.message === "string" ? error.message : fallback;
  return {
    message,
    ...code === void 0 ? {} : { code },
    ...type === void 0 ? {} : { type }
  };
}
async function* consumeSse(body, protocol) {
  const state = createStreamState();
  const translate = protocol === "responses" ? translateResponsesEvent : protocol === "anthropic" ? translateAnthropicEvent : chatEvent;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let dataLines = [];
  let done = false;
  const flushEvent = () => {
    const payload = dataLines.join("\n");
    dataLines = [];
    if (payload === "") return [];
    if (payload === "[DONE]") {
      done = true;
      return [];
    }
    return translate(state, payload);
  };
  const consumeLine = (line) => {
    if (line === "") return flushEvent();
    if (line.startsWith(":")) return [];
    if (!line.startsWith("data:")) return [];
    dataLines.push(line.slice(5).replace(/^ /u, ""));
    return [];
  };
  try {
    while (!done) {
      const result = await reader.read();
      if (result.done) break;
      buffer += decoder.decode(result.value, { stream: true });
      let lineEnd = buffer.indexOf("\n");
      while (lineEnd !== -1) {
        const line = buffer.slice(0, lineEnd).replace(/\r$/u, "");
        buffer = buffer.slice(lineEnd + 1);
        for (const chunk of consumeLine(line)) yield chunk;
        if (done) break;
        lineEnd = buffer.indexOf("\n");
      }
    }
    if (!done) {
      buffer += decoder.decode();
      if (buffer !== "") {
        for (const chunk of consumeLine(buffer.replace(/\r$/u, ""))) yield chunk;
      }
      for (const chunk of flushEvent()) yield chunk;
    }
  } finally {
    await reader.cancel().catch(() => void 0);
  }
  if (state.contentBlocks === 0) throw emptyResponseFailure();
  for (const chunk of closeOpenBlocks(state)) yield chunk;
  if (state.usage !== void 0) yield { type: "usage", usage: state.usage };
  yield { type: "finish", reason: state.finishReason ?? { kind: "stop" } };
}
function chatEvent(state, payload) {
  let event;
  try {
    event = JSON.parse(payload);
  } catch {
    return [];
  }
  if (!isRecord(event)) return [];
  if (isRecord(event.error)) {
    throw classifyGatewayFailure(failureDetailFromError(event.error, "OpenDesign stream reported an error"));
  }
  if (isRecord(event.usage)) {
    const usage = toTokenUsage(event.usage);
    if (usage !== void 0) state.usage = usage;
  }
  const chunks = [];
  const choices = event.choices;
  if (!Array.isArray(choices)) return chunks;
  const choice = choices[0];
  if (!isRecord(choice)) return chunks;
  const delta = choice.delta;
  if (isRecord(delta)) collectDelta(state, delta, chunks);
  const finish = choice.finish_reason;
  if (typeof finish === "string" && finish !== "" && state.finishReason === void 0) {
    state.finishReason = mapFinishReason(finish);
    chunks.push(...closeOpenBlocks(state));
  }
  return chunks;
}
function reasoningText(delta) {
  const content = delta.reasoning_content;
  if (typeof content === "string" && content !== "") return content;
  const reasoning = delta.reasoning;
  if (typeof reasoning === "string" && reasoning !== "") return reasoning;
  const details = delta.reasoning_details;
  if (!Array.isArray(details)) return void 0;
  let text = "";
  for (const part of details) {
    if (!isRecord(part)) continue;
    const piece = part.text;
    if (typeof piece === "string") text += piece;
  }
  return text === "" ? void 0 : text;
}
function collectDelta(state, delta, chunks) {
  const content = delta.content;
  if (typeof content === "string" && content !== "") appendText(state, content, chunks);
  const reasoning = reasoningText(delta);
  if (reasoning !== void 0) appendReasoning(state, reasoning, chunks);
  const toolDeltas = delta.tool_calls;
  if (!Array.isArray(toolDeltas)) return;
  for (const item of toolDeltas) {
    if (!isRecord(item)) continue;
    const toolIndex = typeof item.index === "number" ? item.index : 0;
    const id = typeof item.id === "string" && item.id !== "" ? item.id : void 0;
    const fn = isRecord(item.function) ? item.function : void 0;
    const name2 = fn !== void 0 && typeof fn.name === "string" && fn.name !== "" ? fn.name : void 0;
    const argumentsDelta = fn !== void 0 && typeof fn.arguments === "string" ? fn.arguments : void 0;
    let call = state.toolCalls.get(toolIndex);
    if (call !== void 0 && id !== void 0 && call.id !== id) call = void 0;
    if (call === void 0) {
      if (id === void 0) continue;
      call = startToolCall(state, toolIndex, ToolCallId2(id), name2 ?? "", chunks);
    }
    if (name2 !== void 0) call.name = name2;
    const deltaArguments = argumentsDelta ?? "";
    call.arguments += deltaArguments;
    chunks.push({
      type: "tool-call-delta",
      index: call.index,
      id: call.id,
      ...name2 === void 0 ? {} : { name: name2 },
      argumentsDelta: deltaArguments
    });
  }
}
function mapFinishReason(reason) {
  switch (reason) {
    case "length":
      return { kind: "max-tokens" };
    case "tool_calls":
    case "function_call":
      return { kind: "tool-calls" };
    default:
      return { kind: "stop" };
  }
}
function isAbortError(value) {
  return value instanceof Error && value.name === "AbortError";
}

// src/config.ts
import z from "@deepseek-ai/schemastery";
var DEFAULT_REQUEST_TIMEOUT_MS = 18e5;
var DEFAULT_STREAM_IDLE_TIMEOUT_MS = 3e5;
var API_KEY_ENV_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
var AccountSchema = z.object({
  /** Stable local id; never sent upstream. */
  id: z.string().required(),
  /** User-visible label. */
  name: z.string().required(),
  /** Credential reference resolving this account's API key. */
  apiKeyEnv: z.string().required().role("credential-ref"),
  /** Console workspace id; needed only to read this account's quota. */
  workspaceId: z.string()
});
var AccountsSchema = z.array(AccountSchema).default([]);
var ProtocolSchema = z.union(PROTOCOL_IDS).default(DEFAULT_PROTOCOL);
function accountsOfConfig(accounts) {
  return accounts === void 0 || accounts === null || accounts.length === 0 ? null : accounts;
}
var PlainConfig = z.object({
  enabled: z.boolean().default(true),
  apiKeyEnv: z.string().default(DEFAULT_API_KEY_ENV),
  accounts: AccountsSchema,
  autoSwitch: z.boolean().default(false),
  composerUsage: z.boolean().default(true),
  sessionRef: z.string().default(""),
  workspaceId: z.string().default(""),
  usageJson: z.string().default(""),
  reportJson: z.string().default(""),
  useVelaCredential: z.boolean().default(false),
  diagnosticsJson: z.string().default(""),
  modelParamsJson: z.string().default(""),
  enabledModelsJson: z.string().default(""),
  planOverrides: z.string().default(""),
  alignBaselineJson: z.string().default(""),
  recoveredEnabled: z.boolean().default(false),
  recoveredProviders: z.string().default(""),
  refreshNonce: z.string().default(""),
  updateJson: z.string().default(""),
  catalogJson: z.string().default(""),
  protocol: ProtocolSchema,
  baseURL: z.string().default(DEFAULT_BASE_URL),
  requestTimeoutMs: z.number().default(DEFAULT_REQUEST_TIMEOUT_MS),
  streamIdleTimeoutMs: z.number().default(DEFAULT_STREAM_IDLE_TIMEOUT_MS),
  chatReplayReasoning: z.boolean().default(false)
});
var Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  apiKeyEnv: z.string().default(DEFAULT_API_KEY_ENV).volatile(),
  accounts: AccountsSchema.volatile(),
  autoSwitch: z.boolean().default(false).volatile(),
  composerUsage: z.boolean().default(true).volatile(),
  sessionRef: z.string().default("").volatile(),
  workspaceId: z.string().default("").volatile(),
  usageJson: z.string().default("").volatile(),
  reportJson: z.string().default("").volatile(),
  useVelaCredential: z.boolean().default(false).volatile(),
  diagnosticsJson: z.string().default("").volatile(),
  modelParamsJson: z.string().default("").volatile(),
  enabledModelsJson: z.string().default("").volatile(),
  planOverrides: z.string().default("").volatile(),
  alignBaselineJson: z.string().default("").volatile(),
  recoveredEnabled: z.boolean().default(false).volatile(),
  recoveredProviders: z.string().default("").volatile(),
  refreshNonce: z.string().default("").volatile(),
  updateJson: z.string().default("").volatile(),
  catalogJson: z.string().default("").volatile(),
  protocol: ProtocolSchema.volatile(),
  baseURL: z.string().default(DEFAULT_BASE_URL).volatile(),
  requestTimeoutMs: z.number().default(DEFAULT_REQUEST_TIMEOUT_MS).volatile(),
  streamIdleTimeoutMs: z.number().default(DEFAULT_STREAM_IDLE_TIMEOUT_MS).volatile(),
  chatReplayReasoning: z.boolean().default(false).volatile()
});
function readConfig(config) {
  return {
    enabled: config.enabled.get(),
    apiKeyEnv: config.apiKeyEnv.get(),
    accounts: accountsOfConfig(config.accounts.get()),
    autoSwitch: config.autoSwitch.get(),
    composerUsage: config.composerUsage.get(),
    sessionRef: config.sessionRef.get(),
    workspaceId: config.workspaceId.get(),
    usageJson: config.usageJson.get(),
    reportJson: config.reportJson.get(),
    useVelaCredential: config.useVelaCredential.get(),
    diagnosticsJson: config.diagnosticsJson.get(),
    modelParamsJson: config.modelParamsJson.get(),
    enabledModelsJson: config.enabledModelsJson.get(),
    planOverrides: config.planOverrides.get(),
    alignBaselineJson: config.alignBaselineJson.get(),
    recoveredEnabled: config.recoveredEnabled.get(),
    recoveredProviders: config.recoveredProviders.get(),
    refreshNonce: config.refreshNonce.get(),
    updateJson: config.updateJson.get(),
    catalogJson: config.catalogJson.get(),
    enabledModels: parseEnabledModels(config.enabledModelsJson.get()),
    modelParams: parseModelParams(config.modelParamsJson.get()),
    protocol: config.protocol.get(),
    baseURL: migrateGatewayBaseURL(config.baseURL.get()),
    requestTimeoutMs: config.requestTimeoutMs.get(),
    streamIdleTimeoutMs: config.streamIdleTimeoutMs.get(),
    chatReplayReasoning: config.chatReplayReasoning.get()
  };
}
function assertBaseURL(raw) {
  const candidate = raw.trim();
  if (candidate.length === 0) {
    throw new Error("baseURL must not be empty");
  }
  if (candidate.includes("?") || candidate.includes("#")) {
    throw new Error(`baseURL must not carry a query or fragment: ${raw}`);
  }
  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(`baseURL must be an absolute URL: ${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`baseURL must use http or https: ${raw}`);
  }
  return url.toString().replace(/\/+$/, "");
}
function assertApiKeyEnv(raw) {
  if (!API_KEY_ENV_PATTERN.test(raw)) {
    throw new Error(`apiKeyEnv must match ${API_KEY_ENV_PATTERN.source}: ${raw}`);
  }
}
function migrateGatewayBaseURL(baseURL) {
  return baseURL;
}

// src/catalog-fetch.ts
var MODELS_TIMEOUT_MS = 15e3;
function outputModalitiesOf(row) {
  const direct = row.output_modalities;
  if (Array.isArray(direct)) {
    const clean = direct.filter((value) => typeof value === "string" && value.length > 0);
    if (clean.length > 0) return clean;
  }
  const nested = row.architecture;
  if (nested !== null && typeof nested === "object" && !Array.isArray(nested)) {
    const declared = nested.output_modalities;
    if (Array.isArray(declared)) {
      const clean = declared.filter((value) => typeof value === "string" && value.length > 0);
      if (clean.length > 0) return clean;
    }
  }
  return void 0;
}
function entriesOf(body) {
  const rows = Array.isArray(body) ? body : body !== null && typeof body === "object" ? body.data ?? body.models : void 0;
  if (!Array.isArray(rows)) return void 0;
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  for (const row of rows) {
    if (row === null || typeof row !== "object") continue;
    const record = row;
    const id = record.id;
    if (typeof id !== "string" || id.length === 0) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const outputModalities = outputModalitiesOf(record);
    entries.push(outputModalities === void 0 ? { id } : { id, outputModalities });
  }
  return entries;
}
async function fetchGatewayModels(baseURL, apiKey, fetchImpl = fetch, timeoutMs = MODELS_TIMEOUT_MS) {
  const base = baseURL.replace(/\/+$/u, "");
  try {
    const response = await fetchImpl(`${base}/models`, {
      headers: { accept: "application/json", authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) return void 0;
    return entriesOf(await response.json());
  } catch {
    return void 0;
  }
}

// src/ledger-store.ts
import { appendFileSync, existsSync, mkdirSync, readFileSync as readFileSync3, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
var RETENTION_DAYS = 400;
var COMPACT_BYTES = 4 * 1024 * 1024;
var LedgerStore = class {
  #path;
  /** Parsed entries, loaded once and kept current. */
  #entries;
  /**
   * @param path - absolute path of the JSONL ledger.
   */
  constructor(path) {
    this.#path = path;
  }
  /**
   * Resolve the ledger path inside a DSH home.
   * @param dshHome - resolved DSH home directory.
   * @returns the ledger path for this plugin.
   */
  static pathIn(dshHome) {
    return join(dshHome, "dsh-opendesign-go", "usage.jsonl");
  }
  /**
   * Record one finished call and persist it.
   * @param entry - the call to append.
   */
  record(entry) {
    this.#load();
    this.#entries.push(entry);
    mkdirSync(dirname(this.#path), { recursive: true });
    appendFileSync(this.#path, `${JSON.stringify(entry)}
`, "utf8");
    if (this.#size() > COMPACT_BYTES) this.#compact();
  }
  /**
   * Every retained entry.
   * @returns the entries, oldest first.
   */
  all() {
    this.#load();
    return this.#entries;
  }
  /** Read and parse the file once. */
  #load() {
    if (this.#entries !== void 0) return;
    this.#entries = [];
    if (!existsSync(this.#path)) return;
    let raw = "";
    try {
      raw = readFileSync3(this.#path, "utf8");
    } catch {
      return;
    }
    for (const line of raw.split("\n")) {
      if (line.length === 0) continue;
      try {
        const parsed = JSON.parse(line);
        if (typeof parsed.at === "number" && typeof parsed.model === "string" && typeof parsed.inputTokens === "number" && typeof parsed.outputTokens === "number") {
          this.#entries.push({
            at: parsed.at,
            model: parsed.model,
            accountRef: typeof parsed.accountRef === "string" ? parsed.accountRef : "",
            inputTokens: parsed.inputTokens,
            outputTokens: parsed.outputTokens,
            cacheReadTokens: typeof parsed.cacheReadTokens === "number" ? parsed.cacheReadTokens : 0,
            cacheWriteTokens: typeof parsed.cacheWriteTokens === "number" ? parsed.cacheWriteTokens : 0,
            costUsd: typeof parsed.costUsd === "number" ? parsed.costUsd : null
          });
        }
      } catch {
      }
    }
  }
  /**
   * Current file size in bytes.
   * @returns the size, or 0 when absent.
   */
  #size() {
    try {
      return statSync(this.#path).size;
    } catch {
      return 0;
    }
  }
  /** Drop entries past retention and rewrite the file atomically. */
  #compact() {
    const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1e3;
    const kept = this.#entries.filter((entry) => entry.at >= cutoff);
    this.#entries = kept;
    const temp = `${this.#path}.tmp`;
    writeFileSync(temp, kept.map((entry) => `${JSON.stringify(entry)}
`).join(""), "utf8");
    renameSync(temp, this.#path);
  }
};

// src/usage-ledger.ts
function costOf(price, usage) {
  if (price === void 0) return null;
  const perMillion = (tokens, rate) => tokens > 0 && rate !== void 0 ? tokens / 1e6 * rate : 0;
  return perMillion(usage.inputTokens, price.input) + perMillion(usage.outputTokens, price.output) + perMillion(usage.cacheReadTokens ?? 0, price.cacheRead) + perMillion(usage.cacheWriteTokens ?? 0, price.cacheWrite);
}
function summarize(entries, since, until) {
  const byModel = /* @__PURE__ */ new Map();
  let input = 0;
  let output = 0;
  let cacheRead = 0;
  let cacheWrite = 0;
  let cost = 0;
  let unpriced = 0;
  for (const entry of entries) {
    if (entry.at < since || entry.at > until) continue;
    const row = byModel.get(entry.model) ?? {
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 0,
      unpricedCalls: 0
    };
    row.calls += 1;
    row.inputTokens += entry.inputTokens;
    row.outputTokens += entry.outputTokens;
    row.cacheReadTokens += entry.cacheReadTokens;
    row.cacheWriteTokens += entry.cacheWriteTokens;
    if (entry.costUsd === null) {
      row.unpricedCalls += 1;
      unpriced += 1;
    } else {
      row.costUsd += entry.costUsd;
      cost += entry.costUsd;
    }
    byModel.set(entry.model, row);
    input += entry.inputTokens;
    output += entry.outputTokens;
    cacheRead += entry.cacheReadTokens;
    cacheWrite += entry.cacheWriteTokens;
  }
  const models = [...byModel.entries()].map(([model, row]) => ({ model, ...row })).sort((a, b) => b.costUsd - a.costUsd || b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens));
  return {
    since,
    until,
    calls: entries.filter((entry) => entry.at >= since && entry.at <= until).length,
    inputTokens: input,
    outputTokens: output,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    costUsd: cost,
    unpricedCalls: unpriced,
    models,
    pricedAs: "base-tier"
  };
}

// src/pricing.ts
var BASE_PRICES = [
  { model: "claude-fable-5", input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
  { model: "claude-fable-5.1", input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 },
  { model: "claude-haiku-5.5", input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  { model: "claude-opus-4.8", input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  { model: "claude-opus-5", input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  { model: "claude-opus-5.5", input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  { model: "claude-sonnet-5", input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  { model: "claude-sonnet-5.5", input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  { model: "deepseek-v4.1-flash", input: 0.3, output: 1.2, cacheRead: 6e-3 },
  // The slow tier is priced identically to the model it mirrors; the endpoint
  // publishes the same input/output/cacheRead triple for both.
  { model: "deepseek-v4.1-flash-eco", input: 0.3, output: 1.2, cacheRead: 6e-3 },
  { model: "deepseek-v4-flash", input: 0.44, output: 1.32, cacheRead: 0.014 },
  { model: "deepseek-v4-flash-vision-exp", input: 0.44, output: 1.32, cacheRead: 0.014 },
  { model: "deepseek-v4-pro", input: 1.32, output: 3.96, cacheRead: 0.044 },
  { model: "gemini-3.7-flash", input: 0.75, output: 3.75, cacheRead: 0.075 },
  { model: "gemini-3.8-flash", input: 0.75, output: 3.75, cacheRead: 0.075, cacheWrite: 0.08333 },
  { model: "gemini-4-argon", input: 2, output: 10, cacheRead: 0.1 },
  { model: "glm-5.2", input: 1.4, output: 4.4, cacheRead: 0.26 },
  { model: "glm-5.3-flash", input: 0.075, output: 0.25, cacheRead: 0.015 },
  { model: "glm-5.3-flashx", input: 0.37, output: 1.25, cacheRead: 0.075 },
  { model: "gpt-5.6-luna", input: 0.2, output: 1.2, cacheRead: 0.02, cacheWrite: 0.25 },
  { model: "gpt-5.6-sol", input: 4, output: 20, cacheRead: 0.4, cacheWrite: 5 },
  { model: "gpt-5.6-terra", input: 2, output: 12, cacheRead: 0.2, cacheWrite: 2.5 },
  { model: "gpt-6.1-sol", input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  // Above 272,000 input tokens the endpoint prices this row higher (2 / 7.5 /
  // 0.1 / 2.5). Recorded at the base tier: see the module note.
  { model: "gpt-6.1-terra", input: 1, output: 5, cacheRead: 0.05, cacheWrite: 1.25 },
  { model: "gpt-6-astra", input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
  { model: "gpt-6-luna", input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  { model: "gpt-6-sol", input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  { model: "grok-4.5", input: 2, output: 6, cacheRead: 0.5 },
  { model: "grok-4.6", input: 2, output: 6, cacheRead: 0.5 },
  { model: "grok-4.7", input: 2, output: 6, cacheRead: 0.5 },
  { model: "hy4", input: 0.417, output: 1.2505, cacheRead: 0.021 },
  { model: "hy4-preview", input: 0.834, output: 2.501, cacheRead: 0.042 },
  { model: "kimi-k2.7-code", input: 0.95, output: 4, cacheRead: 0.19 },
  { model: "kimi-k3", input: 3, output: 15, cacheRead: 0.3 },
  { model: "kimi-k3.1-pro", input: 2, output: 10, cacheRead: 0.2 },
  { model: "mimo-v2.6-flash", input: 0.14, output: 0.28, cacheRead: 28e-4 },
  { model: "mimo-v2.6-pro", input: 0.435, output: 0.87, cacheRead: 36e-4 },
  { model: "minimax-m3.1-flash", input: 0.15, output: 0.6, cacheRead: 0.015 },
  { model: "muse-spark-1.3", input: 1.25, output: 4.25, cacheRead: 0.15 },
  { model: "muse-wonder", input: 4, output: 20, cacheRead: 0.2 },
  { model: "qwen3.7-max", input: 2.5, output: 7.5, cacheRead: 0.5, cacheWrite: 3.125 }
];
var BY_MODEL = new Map(BASE_PRICES.map((price) => [price.model, price]));
function priceOf(model) {
  return BY_MODEL.get(model);
}

// src/vela-locate.ts
import { existsSync as existsSync2 } from "node:fs";
import { homedir, platform } from "node:os";
import { join as join2 } from "node:path";
function installRoots() {
  const home = homedir();
  const roots = [];
  if (platform() === "win32") {
    const local = process.env.LOCALAPPDATA ?? join2(home, "AppData", "Local");
    roots.push(join2(local, "Programs", "Open Design", "resources", "open-design", "bin"));
  } else if (platform() === "darwin") {
    roots.push("/Applications/Open Design.app/Contents/Resources/open-design/bin");
  } else {
    roots.push(join2(home, ".local", "share", "open-design", "bin"));
  }
  return roots;
}
function binaryName() {
  return platform() === "win32" ? "vela.exe" : "vela";
}
function locateVela(env = process.env, exists = existsSync2, roots = installRoots()) {
  const override = (env.OPENDESIGN_VELA_PATH ?? "").trim();
  if (override.length > 0 && exists(override)) return { path: override, via: "env" };
  for (const root of roots) {
    const candidate = join2(root, binaryName());
    if (exists(candidate)) return { path: candidate, via: "open-design-install" };
  }
  const onPath = (env.PATH ?? "").split(platform() === "win32" ? ";" : ":").map((entry) => entry.trim()).filter((entry) => entry.length > 0).map((entry) => join2(entry, binaryName())).find((candidate) => exists(candidate));
  if (onPath !== void 0) return { path: onPath, via: "path" };
  return void 0;
}

// src/vela-billing.ts
import { execFile } from "node:child_process";

// src/client/usage-format.ts
function windowLabel(durationSeconds) {
  const days = durationSeconds / 86400;
  if (Number.isInteger(days) && days >= 1) return `${days} \u5929`;
  const hours = durationSeconds / 3600;
  if (Number.isInteger(hours) && hours >= 1) return `${hours} \u5C0F\u65F6`;
  return `${Math.round(durationSeconds / 60)} \u5206\u949F`;
}

// src/usage-contract.ts
function creditsToNumber(value) {
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function percentUsedOf(usedCredits, limitCredits) {
  const used = creditsToNumber(usedCredits);
  const limit = creditsToNumber(limitCredits);
  if (used === null || limit === null || limit <= 0) return null;
  return Math.min(100, Math.max(0, Math.round(used / limit * 100)));
}
function retainedReading(lastGood, failed) {
  return { ...lastGood, error: failed.error ?? "\u989D\u5EA6\u8BFB\u53D6\u5931\u8D25" };
}

// src/vela-billing.ts
var CALL_TIMEOUT_MS = 15e3;
function runJson(binary, args) {
  return new Promise((resolve, reject) => {
    execFile(binary, [...args], { timeout: CALL_TIMEOUT_MS, windowsHide: true }, (error, stdout) => {
      if (error !== null) {
        reject(new Error(`vela ${args.join(" ")} failed: ${error.message}`));
        return;
      }
      const text = String(stdout ?? "").trim();
      if (text.length === 0) {
        reject(new Error(`vela ${args.join(" ")} printed nothing`));
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error(`vela ${args.join(" ")} did not print JSON`));
      }
    });
  });
}
function looksLikeWorkspaceId(value) {
  return value !== void 0 && /^[a-z0-9]{16,32}$/.test(value.trim());
}
async function resolveWorkspaceId(binary, explicit) {
  if (looksLikeWorkspaceId(explicit)) return explicit.trim();
  try {
    const raw = await runJson(binary, ["team-projects", "list"]);
    const workspace = raw.workspaceId;
    if (typeof workspace === "string" && workspace.length > 0) return workspace;
  } catch {
  }
  return void 0;
}
function windowOf(raw) {
  const duration = raw.durationSeconds;
  const used = raw.usedCredits;
  const limit = raw.limitCredits;
  const remaining = raw.remainingCredits;
  const resetsAt = raw.resetsAt;
  if (typeof duration !== "number" || typeof used !== "string" || typeof limit !== "string" || typeof remaining !== "string" || typeof resetsAt !== "string") return void 0;
  return {
    status: "ok",
    durationSeconds: duration,
    usedCredits: used,
    limitCredits: limit,
    remainingCredits: remaining,
    percentUsed: percentUsedOf(used, limit),
    resetsAt
  };
}
var FALLBACK_CREDITS_PER_USD = 1e4;
async function readVelaUsage(binary, workspaceId) {
  const asOf = (/* @__PURE__ */ new Date()).toISOString();
  const empty = (error) => ({ asOf, tier: "", eligible: false, windows: [], error });
  const workspace = await resolveWorkspaceId(binary, workspaceId);
  if (workspace === void 0) {
    return empty(
      "\u672A\u80FD\u4ECE vela \u53D6\u5F97\u5DE5\u4F5C\u7A7A\u95F4 ID\u3002\u8BF7\u786E\u8BA4\u5DF2\u5728 OpenDesign \u684C\u9762\u7AEF\u767B\u5F55\uFF1B\u4E5F\u53EF\u5728\u4E0B\u65B9\u624B\u52A8\u586B\u5199\u5DE5\u4F5C\u7A7A\u95F4 ID \u8986\u76D6\u81EA\u52A8\u63A2\u6D4B\u3002"
    );
  }
  let funding;
  try {
    funding = await runJson(binary, [
      "billing",
      "funding-check",
      "--workspace-id",
      workspace,
      "--format",
      "json"
    ]);
  } catch (error) {
    return empty(error instanceof Error ? error.message : String(error));
  }
  const plan = funding.codingPlan;
  if (plan === void 0) return empty("vela \u672A\u8FD4\u56DE\u5957\u9910\u4FE1\u606F");
  const windows = (plan.windows ?? []).map(windowOf).filter((window) => window !== void 0);
  if (windows.length === 0) return empty("vela \u672A\u8FD4\u56DE\u4EFB\u4F55\u989D\u5EA6\u7A97\u53E3");
  let balanceUsd = funding.balanceUsd;
  let creditsPerUsd;
  try {
    const summary = await runJson(binary, ["billing", "summary", "--format", "json"]);
    if (typeof summary.creditsPerUsd === "number" && summary.creditsPerUsd > 0) {
      creditsPerUsd = summary.creditsPerUsd;
    }
    if (balanceUsd === void 0 && typeof summary.balanceUsd === "string") {
      balanceUsd = summary.balanceUsd;
    }
  } catch {
    creditsPerUsd = FALLBACK_CREDITS_PER_USD;
  }
  if (creditsPerUsd === void 0) creditsPerUsd = FALLBACK_CREDITS_PER_USD;
  if (balanceUsd === void 0) {
    try {
      const snapshot2 = await runJson(binary, [
        "billing",
        "workspace-snapshot",
        "--workspace-id",
        workspace,
        "--format",
        "json"
      ]);
      balanceUsd = snapshot2.wallet?.balanceUsd;
    } catch {
    }
  }
  const snapshot = {
    asOf: funding.generatedAt ?? asOf,
    tier: plan.tier ?? "",
    eligible: plan.eligible === true,
    windows,
    ...balanceUsd === void 0 ? {} : { wallet: { balanceUsd } },
    ...creditsPerUsd === void 0 ? {} : { creditsPerUsd }
  };
  return snapshot;
}

// src/index.ts
import { resolveDshHome } from "@deepseek-ai/dsh-home-paths";
import { join as join4 } from "node:path";

// src/session-usage.ts
import { existsSync as existsSync3, readFileSync as readFileSync4, readdirSync, statSync as statSync2 } from "node:fs";
import { join as join3 } from "node:path";
import { zstdDecompressSync } from "node:zlib";
var DEFAULT_RECOVERED_PROVIDERS = ["opendesign", "dsh-opendesign-go"];
var ZSTD_MAGIC = Buffer.from([40, 181, 47, 253]);
function parseRecoveredProviders(raw) {
  if (raw === void 0) return DEFAULT_RECOVERED_PROVIDERS;
  const providers = raw.split(",").map((entry) => entry.trim()).filter((entry) => entry.length > 0);
  return providers.length === 0 ? DEFAULT_RECOVERED_PROVIDERS : providers;
}
function frameStarts(bytes) {
  const starts = [];
  let offset = bytes.indexOf(ZSTD_MAGIC, 0);
  while (offset >= 0) {
    starts.push(offset);
    offset = bytes.indexOf(ZSTD_MAGIC, offset + 4);
  }
  return starts;
}
function decodeFrames(bytes, decompress = zstdDecompressSync) {
  const starts = frameStarts(bytes);
  if (starts.length === 0) {
    return bytes.toString("utf8");
  }
  let text = "";
  let index = 0;
  while (index < starts.length) {
    const start = starts[index];
    if (start === void 0) break;
    let decoded;
    let next = index + 1;
    while (next <= starts.length) {
      const end = next < starts.length ? starts[next] : bytes.length;
      if (end === void 0) break;
      try {
        decoded = decompress(bytes.subarray(start, end)).toString("utf8");
        break;
      } catch {
        next += 1;
      }
    }
    if (decoded === void 0) break;
    text += decoded;
    index = next;
  }
  return text;
}
function readSessionLog(path) {
  let bytes;
  try {
    bytes = readFileSync4(path);
  } catch {
    return void 0;
  }
  return decodeFrames(bytes);
}
function callsFromSessionText(text, providers = DEFAULT_RECOVERED_PROVIDERS) {
  const wanted = providerSetOf(providers);
  const needles = providers.filter((provider) => provider.length > 0);
  const calls = [];
  for (const line of text.split("\n")) {
    if (line.length === 0) continue;
    if (!line.includes('"assistant/message"')) continue;
    if (!needles.some((needle) => line.includes(needle))) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    if (row === null || typeof row !== "object") continue;
    const call = callOf(row, wanted);
    if (call !== void 0) calls.push(call);
  }
  return calls;
}
function providerSetOf(providers) {
  return new Set(providers.filter((provider) => provider.length > 0));
}
function callOf(row, providers) {
  const at = row.time;
  if (typeof at !== "number" || !Number.isFinite(at) || at < 0) return void 0;
  const data = row.data;
  if (data === null || typeof data !== "object") return void 0;
  const d = data;
  const message = d.message;
  if (message === null || typeof message !== "object") return void 0;
  const source = message.source;
  if (source === null || typeof source !== "object") return void 0;
  const src = source;
  const provider = src.provider;
  const model = src.model;
  if (typeof provider !== "string" || !providers.has(provider)) return void 0;
  if (typeof model !== "string" || model.length === 0) return void 0;
  const usage = d.usage;
  if (usage === null || typeof usage !== "object") return void 0;
  const u = usage;
  const num = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
  return {
    provider,
    model,
    inputTokens: num(u.inputTokens),
    outputTokens: num(u.outputTokens),
    cacheReadTokens: num(u.cacheReadTokens),
    cacheWriteTokens: num(u.cacheWriteTokens),
    at
  };
}
function scanSessions(root, options) {
  if (!existsSync3(root)) return [];
  const providers = options?.providers ?? DEFAULT_RECOVERED_PROVIDERS;
  const since = options?.since;
  const calls = [];
  let workspaces;
  try {
    workspaces = readdirSync(root);
  } catch {
    return [];
  }
  for (const workspace of workspaces) {
    const workspacePath = join3(root, workspace);
    try {
      if (!statSync2(workspacePath).isDirectory()) continue;
    } catch {
      continue;
    }
    let sessions;
    try {
      sessions = readdirSync(workspacePath);
    } catch {
      continue;
    }
    for (const session of sessions) {
      const logPath = join3(workspacePath, session, "session.v4.jsonl.zstd");
      if (!existsSync3(logPath)) continue;
      const text = readSessionLog(logPath);
      if (text === void 0) continue;
      for (const call of callsFromSessionText(text, providers)) {
        if (since !== void 0 && call.at < since) continue;
        calls.push(call);
      }
    }
  }
  return calls;
}

// src/quota-cadence.ts
var BACKOFF_SCHEDULE_MS = [5 * 6e4, 15 * 6e4, 60 * 6e4];
function backoffDelayMs(retries, maxRetries) {
  const step = Math.max(0, retries - maxRetries);
  if (step === 0) return BACKOFF_SCHEDULE_MS[0];
  if (step === 1) return BACKOFF_SCHEDULE_MS[1];
  return BACKOFF_SCHEDULE_MS[2];
}
function readDue(input) {
  if (input.changed) return true;
  if (!input.wantsUsage) return false;
  if (input.retries < input.maxRetries) return true;
  return input.sinceLastAttemptMs >= backoffDelayMs(input.retries, input.maxRetries);
}
function nextRetries(previous, usable) {
  return usable ? 0 : previous;
}

// src/update-check.ts
var PACKAGE_NAME2 = "dsh-opendesign-go";
var REGISTRY_LATEST_URL = `https://registry.npmjs.org/${PACKAGE_NAME2}/latest`;
var GITHUB_TAGS_URL = `https://api.github.com/repos/EliteOtaku/${PACKAGE_NAME2}/tags?per_page=30`;
function compareVersions(left, right) {
  const parse = (value) => (value.split("-")[0] ?? "").split(".").map((part) => {
    const parsed = Number.parseInt(part, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  });
  const a = parse(left);
  const b = parse(right);
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
function parseLatestRelease(body) {
  if (body === null || typeof body !== "object") return void 0;
  const row = body;
  const version = row.version;
  if (typeof version !== "string" || version.length === 0) return void 0;
  const homepage = typeof row.homepage === "string" ? row.homepage : void 0;
  return { version, homepage };
}
async function fetchLatestRelease(fetchImpl = fetch, timeoutMs = 15e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetchImpl(REGISTRY_LATEST_URL, {
      headers: { accept: "application/json" },
      signal: controller.signal
    });
    if (!response.ok) return void 0;
    return parseLatestRelease(await response.json());
  } catch {
    return void 0;
  } finally {
    clearTimeout(timer);
  }
}
function parseLatestTag(body) {
  if (!Array.isArray(body)) return void 0;
  let best;
  for (const entry of body) {
    if (entry === null || typeof entry !== "object") continue;
    const name2 = entry.name;
    if (typeof name2 !== "string") continue;
    const version = name2.replace(/^v/u, "");
    if (!/^\d+(?:\.\d+)*$/u.test(version)) continue;
    if (best === void 0 || compareVersions(version, best) > 0) best = version;
  }
  return best;
}
async function fetchLatestTag(fetchImpl = fetch, timeoutMs = 15e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetchImpl(GITHUB_TAGS_URL, {
      // GitHub rejects a request without a User-Agent, and this call carries no
      // credential, so the header is the whole access control.
      headers: { accept: "application/vnd.github+json", "user-agent": PACKAGE_NAME2 },
      signal: controller.signal
    });
    if (!response.ok) return void 0;
    return parseLatestTag(await response.json());
  } catch {
    return void 0;
  } finally {
    clearTimeout(timer);
  }
}
function snapshotOf(release, tag, now = /* @__PURE__ */ new Date(), current = PLUGIN_VERSION) {
  return JSON.stringify({
    current,
    ...release === void 0 ? {} : { npm: release.version },
    ...tag === void 0 ? {} : { github: tag },
    checkedAt: now.toISOString()
  });
}

// src/index.ts
import { homedir as homedir2 } from "node:os";

// src/host-settings.ts
var WAIT_ATTEMPTS = 12;
var WRITE_ATTEMPTS = 2;
var backoff = (attempt) => new Promise((resolve) => {
  setTimeout(resolve, Math.min(100 * (attempt + 1), 250));
});
function errorCodeOf(error) {
  if (typeof error !== "object" || error === null) return void 0;
  const code = error.code;
  return typeof code === "string" ? code : void 0;
}
var lastWritten = /* @__PURE__ */ new WeakMap();
function writtenFor(ctx) {
  const existing = lastWritten.get(ctx);
  if (existing !== void 0) return existing;
  const created = /* @__PURE__ */ new Map();
  lastWritten.set(ctx, created);
  return created;
}
function installHostSettings(ctx) {
  ctx.inject(["settings"], (settingsCtx) => {
    const settings = settingsCtx.settings;
    if (settings === void 0 || typeof settings.configure !== "function") {
      ctx.logger.warn(
        `llm-opendesign-go: no profile settings service; the page will stay read-only (entry "${PROFILE_ENTRY_ID}")`
      );
      return;
    }
    settingsCtx.effect(() => {
      const dispose = settings.configure({ auto: false }, ctx.fiber);
      const writable = settings.writable;
      const rows = typeof settings.describe === "function" ? settings.describe.call(settings) : [];
      const own = rows.find((row) => row.ns === PROFILE_ENTRY_ID);
      ctx.logger.info(
        `llm-opendesign-go: settings attached (writable=${String(writable)}, forms=${rows.length}, own=${own === void 0 ? "ABSENT" : `present(auto=${String(own.autoGenerate)})`}, ns=[${rows.map((row) => row.ns).join(", ")}])`
      );
      return dispose;
    });
  });
}
function fieldWriterOf(ctx) {
  const settingsOf = () => {
    const settings = ctx.get("settings");
    if (settings === void 0 || typeof settings.update !== "function" || typeof settings.describe !== "function" || settings.writable !== true) return void 0;
    return settings;
  };
  if (ctx.get("settings") === void 0) {
    ctx.logger.info("llm-opendesign-go: settings service not mounted at activation; each write will report its own outcome");
  }
  return async (field, json) => {
    const written = writtenFor(ctx);
    if (written.get(field) === json) return true;
    let ready = false;
    for (let attempt = 0; attempt < WAIT_ATTEMPTS; attempt += 1) {
      const settings = settingsOf();
      if (settings === void 0) {
        await backoff(attempt);
        continue;
      }
      if (settings.describe().find((candidate) => candidate.ns === PROFILE_ENTRY_ID) === void 0) {
        await backoff(attempt);
        continue;
      }
      ready = true;
      break;
    }
    if (!ready) {
      ctx.logger.warn(
        `llm-opendesign-go: no settings row for "${PROFILE_ENTRY_ID}"; ${field} was not cached`
      );
      return false;
    }
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      const settings = settingsOf();
      if (settings === void 0) {
        ctx.logger.warn(`llm-opendesign-go: settings service went away; ${field} was not cached`);
        return false;
      }
      const current = settings.describe().find((candidate) => candidate.ns === PROFILE_ENTRY_ID);
      if (current === void 0) {
        ctx.logger.warn(`llm-opendesign-go: settings row for "${PROFILE_ENTRY_ID}" vanished; ${field} was not cached`);
        return false;
      }
      if (current.value?.[field] === json || written.get(field) === json) return true;
      try {
        await settings.update(PROFILE_ENTRY_ID, { [field]: json }, current.revision);
        written.set(field, json);
        return true;
      } catch (error) {
        const code = errorCodeOf(error);
        if (code === "SETTINGS_CONFLICT") {
          continue;
        }
        ctx.logger.warn(`llm-opendesign-go: could not cache ${field} (${String(error)})`);
        return false;
      }
    }
    ctx.logger.warn(`llm-opendesign-go: gave up caching ${field} after a revision conflict`);
    return false;
  };
}

// src/throttle.ts
function createThrottle(options) {
  const { intervalMs, clock, publish } = options;
  let lastAt;
  let handle;
  let scheduled = false;
  return {
    request(force = false) {
      const now = clock.now();
      const earliest = lastAt === void 0 ? now : lastAt + intervalMs;
      if (force || now >= earliest) {
        if (scheduled) clock.clearTimer(handle);
        scheduled = false;
        handle = void 0;
        lastAt = now;
        publish();
        return;
      }
      if (scheduled) return;
      scheduled = true;
      handle = clock.setTimer(earliest - now, () => {
        scheduled = false;
        handle = void 0;
        lastAt = clock.now();
        publish();
      });
    },
    dispose() {
      if (scheduled) clock.clearTimer(handle);
      scheduled = false;
      handle = void 0;
    },
    get pending() {
      return scheduled;
    }
  };
}
var systemClock = {
  now: () => Date.now(),
  setTimer: (ms, callback) => setTimeout(callback, ms),
  clearTimer: (handle) => {
    clearTimeout(handle);
  }
};

// src/cache-retry.ts
function createCacheRetry(options) {
  const { delays, clock = systemClock, onRetry, onGiveUp } = options;
  let current = 0;
  let handle;
  let wake;
  let stored;
  const sleep = (ms) => new Promise((resolve) => {
    const done = () => {
      handle = void 0;
      wake = void 0;
      resolve();
    };
    wake = done;
    handle = clock.setTimer(ms, done);
  });
  const stop = () => {
    current += 1;
    if (handle !== void 0) clock.clearTimer(handle);
    handle = void 0;
    const pending = wake;
    wake = void 0;
    pending?.();
  };
  return {
    async publish(snapshot, store) {
      stop();
      const mine = current;
      for (let attempt = 0; ; attempt += 1) {
        if (mine !== current) return false;
        const { fingerprint, json } = snapshot();
        if (fingerprint === stored) return true;
        if (await store(json)) {
          stored = fingerprint;
          return true;
        }
        const delayMs = delays[attempt];
        if (delayMs === void 0) {
          onGiveUp?.(attempt + 1);
          return false;
        }
        onRetry?.(delayMs, attempt + 1);
        await sleep(delayMs);
      }
    },
    dispose() {
      stop();
    },
    get pending() {
      return handle !== void 0;
    }
  };
}

// src/usage.ts
import { credentialRef } from "@deepseek-ai/dsh-credentials";
import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";
var CONSOLE_BASE_URL = "https://amr-api.open-design.ai/api/v1";
var DEFAULT_SESSION_REF = "OPENDESIGN_SESSION";
function stringOf(value) {
  return typeof value === "string" && value.length > 0 ? value : void 0;
}
function windowOf2(raw, asOf) {
  const duration = typeof raw.durationSeconds === "number" && Number.isFinite(raw.durationSeconds) ? raw.durationSeconds : void 0;
  const used = stringOf(raw.usedCredits);
  const limit = stringOf(raw.limitCredits);
  const remaining = stringOf(raw.remainingCredits);
  if (duration === void 0 || used === void 0 || limit === void 0 || remaining === void 0) return void 0;
  return {
    status: "ok",
    durationSeconds: duration,
    usedCredits: used,
    limitCredits: limit,
    remainingCredits: remaining,
    percentUsed: percentUsedOf(used, limit),
    resetsAt: stringOf(raw.resetsAt) ?? asOf
  };
}
function consoleBase() {
  return CONSOLE_BASE_URL.replace(/\/+$/u, "");
}
var OpenDesignUsageService = class {
  options;
  /**
   * @param options - resolution hooks supplied by the plugin entry.
   */
  constructor(options) {
    this.options = options;
  }
  /**
   * Read quota for one account.
   *
   * A missing session or workspace yields `error` with no windows rather than
   * throwing: the page shows "not configured" and the user can fix it in the
   * settings page.
   * @param accountRef - credential reference of the account to read.
   * @returns the snapshot, always populated.
   */
  async read(accountRef) {
    const asOf = (/* @__PURE__ */ new Date()).toISOString();
    const ref = accountRef ?? this.options.activeRef();
    let session;
    try {
      session = await this.options.resolveSession();
    } catch {
      session = void 0;
    }
    if (session === void 0) {
      return { asOf, tier: "", eligible: false, windows: [], error: "console session not configured" };
    }
    const workspace = this.options.workspaceOf(ref);
    if (workspace === void 0) {
      return { asOf, tier: "", eligible: false, windows: [], error: "workspace id not configured for this account" };
    }
    const headers = { authorization: `Bearer ${session}`, accept: "application/json" };
    const [usage, wallet] = await Promise.all([
      this.#getJson(`${consoleBase()}/workspaces/${encodeURIComponent(workspace)}/billing/coding-plan-usage`, headers),
      this.#getJson(`${consoleBase()}/billing/summary?timeZone=${encodeURIComponent("Asia/Shanghai")}`, headers).catch(() => void 0)
    ]);
    if (!usage.ok) {
      return { asOf, tier: "", eligible: false, windows: [], error: usage.error };
    }
    const payload = usage.value;
    const windows = Array.isArray(payload.windows) ? payload.windows.map((row) => windowOf2(row, asOf)).filter((row) => row !== void 0) : [];
    if (windows.length === 0) {
      return { asOf, tier: stringOf(payload.tier) ?? "", eligible: payload.eligible === true, windows: [], error: "console returned no usable quota window" };
    }
    windows.sort((a, b) => a.durationSeconds - b.durationSeconds);
    const result = {
      asOf,
      tier: stringOf(payload.tier) ?? "",
      eligible: payload.eligible === true,
      windows
    };
    const walletSnapshot = wallet === void 0 || !wallet.ok ? void 0 : walletOf(wallet.value);
    return walletSnapshot === void 0 ? result : { ...result, wallet: walletSnapshot };
  }
  /**
   * Describe the windows for logging without leaking quota values.
   * @param snapshot - one reading.
   * @returns a one-line summary.
   */
  describe(snapshot) {
    if (snapshot.error !== void 0) return `usage unavailable: ${snapshot.error}`;
    return snapshot.windows.map((window) => `${windowLabel(window.durationSeconds)}=${window.percentUsed ?? "?"}%`).join(" ");
  }
  /**
   * Issue one GET and decode JSON without throwing.
   * @param url - absolute URL.
   * @param headers - request headers including the session.
   * @returns the decoded body, or an error string.
   */
  async #getJson(url, headers) {
    try {
      const response = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(15e3) });
      if (!response.ok) {
        const detail = response.status === 401 ? "console session expired or invalid" : `console HTTP ${response.status}`;
        return { ok: false, error: detail };
      }
      return { ok: true, value: await response.json() };
    } catch (error) {
      return { ok: false, error: `console request failed: ${error instanceof Error ? error.message : String(error)}` };
    }
  }
};
function walletOf(raw) {
  if (raw === null || typeof raw !== "object") return void 0;
  const row = raw;
  const balance = stringOf(row.balanceUsd) ?? stringOf(row.totalAvailableCreditsUsd);
  if (balance === void 0) return void 0;
  const periodEnd = stringOf(row.subscriptionCurrentPeriodEnd);
  return periodEnd === void 0 ? { balanceUsd: balance } : { balanceUsd: balance, subscriptionPeriodEnd: periodEnd };
}
function sessionResolverOf(ctx) {
  return async () => {
    const credentials = ctx.get("credentials");
    const hit = credentials !== void 0 ? (await credentials.resolve(credentialRef(DEFAULT_SESSION_REF)))?.value : launchEnvironmentOf(ctx).get(DEFAULT_SESSION_REF)?.value;
    return hit === void 0 || hit.length === 0 ? void 0 : hit.trim();
  };
}

// src/image-tool-register.ts
import { defineTool } from "@deepseek-ai/dsh-tools";
function imageBlocks(text, images) {
  const blocks = [{ type: "text", text }];
  for (const image of images) {
    const block = {
      type: "image",
      attachment: {
        attachmentId: image.attachmentId,
        mediaType: image.mediaType,
        bytes: image.bytes,
        width: image.width,
        height: image.height,
        ...image.name === void 0 ? {} : { name: image.name }
      }
    };
    blocks.push(block);
  }
  return blocks;
}
function renderImages(images, model) {
  const count = images.length === 1 ? "one picture" : `${images.length} pictures`;
  const shapes = images.map((image) => `${image.width}x${image.height}`).join(", ");
  const text = `Generated ${count} with ${model} (${shapes}). The result is attached below and already committed to the conversation; respond about it directly rather than calling read or other tools to locate it.`;
  return imageBlocks(text, images);
}
function createImageTool(deps) {
  return defineTool({
    name: IMAGE_TOOL_NAME,
    description: "Generate one picture with an OpenDesign image model (gpt-image-2, seedream-5.0, nano-banana-2, ...). Use it only when the user actually asks for a new picture: the call bills the OpenDesign account. The picture is committed to the conversation and returned to you in this tool result, so you can see it without reading any file. Do not offer a description instead of calling it, and do not call it to test whether it works.",
    parameters: {
      prompt: {
        type: "string",
        required: true,
        description: "Complete visual description: subject, composition, style, lighting, and any exact text that must appear in the picture. One self-contained instruction; the image model sees nothing else from the conversation."
      },
      model: {
        type: "string",
        description: "OMIT unless the user names a specific image model. Omission uses the first image model this account grants, which is right for almost every request."
      }
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          images: {
            type: "array",
            required: true,
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                attachmentId: { type: "string", required: true },
                mediaType: { type: "string", required: true },
                bytes: { type: "integer", required: true },
                width: { type: "integer", required: true },
                height: { type: "integer", required: true },
                name: { type: "string" }
              }
            }
          },
          model: { type: "string", required: true }
        }
      },
      render: (_args, value) => renderImages(value.images, value.model)
    },
    presentResult: (_args, result) => ({
      card: "generic",
      title: result.isError ? "Image generation failed" : "Generated image",
      // Straight from the projected result, so the card shows the same pictures
      // the model received rather than a second derivation of them.
      content: result.content
    }),
    async execute(args, exec) {
      exec.signal.throwIfAborted();
      return await generateForTool(deps, { prompt: args.prompt, ...args.model === void 0 ? {} : { model: args.model } });
    }
  });
}
function registerImageTool(ctx, deps) {
  return ctx.tools.register(createImageTool(deps));
}

// src/index.ts
var MAX_USAGE_RETRIES = 6;
var FAST_WATCH_MS = 1e3;
var SLOW_POLL_MS = 6e4;
var REPORT_WINDOW_MS = 30 * 24 * 60 * 60 * 1e3;
var PUBLISH_MIN_INTERVAL_MS = 5 * 60 * 1e3;
var CACHE_RETRY_MS = [3e3, 12e3, 3e4];
var VERSION_RECHECK_MS = 6e4;
var name = "llm-opendesign-go";
var inject = ["llm"];
var NS = SETTINGS_NAMESPACE;
function apply(ctx, raw) {
  const config = raw !== void 0 && typeof raw.enabled === "object" ? raw : Config(raw);
  const current = () => readConfig(config);
  const initial = current();
  assertBaseURL(initial.baseURL);
  assertApiKeyEnv(initial.apiKeyEnv);
  assertAccounts(initial.accounts, initial.apiKeyEnv);
  ctx.logger.info("llm-opendesign-go: mounted");
  installHostSettings(ctx);
  const diagnosticsRetry = createCacheRetry({
    delays: CACHE_RETRY_MS,
    onRetry: (delayMs, attempt) => {
      ctx.logger.info(`llm-opendesign-go: retrying diagnosticsJson in ${delayMs}ms (attempt ${attempt})`);
    },
    onGiveUp: (attempts) => {
      ctx.logger.warn(`llm-opendesign-go: diagnosticsJson is still not cached after ${attempts} attempts`);
    }
  });
  const updateRetry = createCacheRetry({
    delays: CACHE_RETRY_MS,
    onRetry: (delayMs, attempt) => {
      ctx.logger.info(`llm-opendesign-go: retrying updateJson in ${delayMs}ms (attempt ${attempt})`);
    },
    onGiveUp: (attempts) => {
      ctx.logger.warn(`llm-opendesign-go: updateJson is still not cached after ${attempts} attempts`);
    }
  });
  const catalogRetry = createCacheRetry({
    delays: CACHE_RETRY_MS,
    onRetry: (delayMs, attempt) => {
      ctx.logger.info(`llm-opendesign-go: retrying catalogJson in ${delayMs}ms (attempt ${attempt})`);
    },
    onGiveUp: (attempts) => {
      ctx.logger.warn(`llm-opendesign-go: catalogJson is still not cached after ${attempts} attempts`);
    }
  });
  ctx.effect(() => () => {
    diagnosticsRetry.dispose();
    updateRetry.dispose();
    catalogRetry.dispose();
  });
  const usage = new OpenDesignUsageService({
    resolveSession: async () => {
      const ref = current().sessionRef;
      if (ref.length === 0) return void 0;
      const resolve = sessionResolverOf(ctx);
      return await resolve();
    },
    workspaceOf: (accountRef) => {
      const config2 = current();
      const account = config2.accounts?.find((row) => row.apiKeyEnv === accountRef);
      const workspace = account?.workspaceId ?? (accountRef === config2.apiKeyEnv ? config2.workspaceId : void 0);
      return workspace !== void 0 && workspace.length > 0 ? workspace : void 0;
    },
    activeRef: () => current().apiKeyEnv
  });
  ctx.provide("openDesignGoUsage");
  ctx.set("openDesignGoUsage", usage);
  let pendingUsage;
  let lastGoodUsage;
  const usageSource = (config2) => [
    String(config2.useVelaCredential),
    config2.sessionRef,
    config2.workspaceId,
    config2.apiKeyEnv,
    ...(config2.accounts ?? []).map((account) => `${account.apiKeyEnv}:${account.workspaceId ?? ""}`)
  ].join("|");
  const usageThrottle = createThrottle({
    intervalMs: PUBLISH_MIN_INTERVAL_MS,
    clock: systemClock,
    publish: () => {
      const snapshot = pendingUsage;
      if (snapshot === void 0) return;
      pendingUsage = void 0;
      const write = fieldWriterOf(ctx);
      if (write === void 0) return;
      void write("usageJson", JSON.stringify(snapshot));
    }
  });
  ctx.effect(() => () => {
    usageThrottle.dispose();
  });
  const usable = (snapshot) => snapshot !== void 0 && snapshot.error === void 0 && snapshot.windows.length > 0;
  const refreshUsage = async (options = {}) => {
    const config2 = current();
    let snapshot;
    if (config2.useVelaCredential) {
      const vela = locateVela();
      if (vela === void 0) {
        snapshot = {
          asOf: (/* @__PURE__ */ new Date()).toISOString(),
          tier: "",
          eligible: false,
          windows: [],
          error: `\u672A\u627E\u5230 vela \u547D\u4EE4\u884C\u3002\uFF08home=${homedir2()} LOCALAPPDATA=${process.env.LOCALAPPDATA ?? "unset"}\uFF09\u5B89\u88C5\u5E76\u767B\u5F55 OpenDesign \u684C\u9762\u7AEF\u540E\u5373\u53EF\u81EA\u52A8\u8BFB\u53D6\u3002`
        };
      } else {
        ctx.logger.info(`llm-opendesign-go: reading quota via vela (${vela.via}) ${vela.path}`);
        snapshot = await readVelaUsage(vela.path, config2.workspaceId);
      }
    } else {
      snapshot = await usage.read();
    }
    if (usable(snapshot)) {
      lastGoodUsage = { source: usageSource(config2), snapshot };
    } else if (lastGoodUsage !== void 0 && lastGoodUsage.source === usageSource(config2)) {
      snapshot = retainedReading(lastGoodUsage.snapshot, snapshot);
    }
    snapshot = { ...snapshot, attemptedAt: (/* @__PURE__ */ new Date()).toISOString() };
    pendingUsage = snapshot;
    usageThrottle.request(options.force === true);
    ctx.logger.info(`llm-opendesign-go: quota ${usage.describe(snapshot)}`);
    return snapshot;
  };
  const wantsUsage = () => {
    const config2 = current();
    if (config2.useVelaCredential) return true;
    if (config2.sessionRef.length === 0) return false;
    return config2.workspaceId.length > 0 || config2.accounts?.some((row) => row.workspaceId) === true;
  };
  const refreshIfConfigured = async (options = {}) => {
    if (!wantsUsage()) return void 0;
    try {
      return await refreshUsage(options);
    } catch (error) {
      ctx.logger.warn(`llm-opendesign-go: quota refresh failed (${String(error)})`);
      return void 0;
    }
  };
  void refreshIfConfigured();
  const publishCatalog = async (ref) => {
    const write = fieldWriterOf(ctx);
    if (write === void 0) return;
    const baseURL = current().baseURL;
    const key = await resolveApiKey(ref).catch(() => void 0);
    if (key === void 0) return;
    const entries = await fetchGatewayModels(baseURL, key);
    const asOf = (/* @__PURE__ */ new Date()).toISOString();
    const split = entries === void 0 ? { ids: GO_DESIGN_PLAN_MODELS.map((model) => model.id), imageIds: [] } : {
      ids: entries.map((entry) => entry.id),
      imageIds: entries.filter((entry) => isImageModel(entry.id, entry.outputModalities)).map((entry) => entry.id)
    };
    const payload = entries === void 0 ? {
      asOf,
      source: "fallback",
      ids: split.ids,
      error: "\u672A\u80FD\u8BFB\u53D6\u7F51\u5173\u6A21\u578B\u76EE\u5F55\uFF0C\u6B63\u5728\u663E\u793A\u5185\u7F6E\u7684 Go \u5957\u9910\u5217\u8868"
    } : { asOf, source: "gateway", ids: split.ids, ...split.imageIds.length === 0 ? {} : { imageIds: split.imageIds } };
    ctx.logger.info(
      `llm-opendesign-go: catalog ${payload.source} (${split.ids.length} models, ${split.imageIds.length} image)`
    );
    const json = JSON.stringify(payload);
    void catalogRetry.publish(
      () => ({ fingerprint: json, json }),
      (value) => write("catalogJson", value)
    );
  };
  let versionRetryTimer;
  ctx.effect(() => () => {
    if (versionRetryTimer !== void 0) clearTimeout(versionRetryTimer);
  });
  const checkVersions = async () => {
    const started = Date.now();
    const [release, tag] = await Promise.all([fetchLatestRelease(), fetchLatestTag()]);
    ctx.logger.info(
      `llm-opendesign-go: version check npm=${release?.version ?? "miss"} github=${tag ?? "miss"} (${Date.now() - started}ms)`
    );
    const write = fieldWriterOf(ctx);
    if (write !== void 0) {
      const json = snapshotOf(release, tag);
      void updateRetry.publish(
        () => ({ fingerprint: json, json }),
        (value) => write("updateJson", value)
      );
    }
    return release !== void 0 && tag !== void 0;
  };
  void (async () => {
    if (await checkVersions()) return;
    versionRetryTimer = setTimeout(() => {
      void checkVersions();
    }, VERSION_RECHECK_MS);
  })();
  const quotaKey = (config2) => `${config2.useVelaCredential}|${config2.sessionRef}|${config2.workspaceId}|${config2.refreshNonce}`;
  let lastUsageKey = quotaKey(current());
  let retries = 0;
  let lastAttemptAt = Number.NEGATIVE_INFINITY;
  const tick = (force) => {
    const config2 = current();
    const key = quotaKey(config2);
    const changed = key !== lastUsageKey;
    if (changed) {
      lastUsageKey = key;
      retries = 0;
    }
    if (!force && !readDue({
      changed,
      retries,
      maxRetries: MAX_USAGE_RETRIES,
      wantsUsage: wantsUsage(),
      sinceLastAttemptMs: Date.now() - lastAttemptAt
    })) return;
    if (!changed) retries += 1;
    lastAttemptAt = Date.now();
    void refreshIfConfigured({ force: changed }).then((snapshot) => {
      retries = nextRetries(retries, usable(snapshot));
    });
  };
  ctx.effect(() => {
    let timer;
    const step = () => {
      tick(false);
      timer = setTimeout(step, SLOW_POLL_MS);
    };
    const watch = setInterval(() => {
      const config2 = current();
      if (quotaKey(config2) === lastUsageKey) return;
      if (timer !== void 0) {
        clearTimeout(timer);
        timer = void 0;
      }
      step();
    }, FAST_WATCH_MS);
    timer = setTimeout(step, SLOW_POLL_MS);
    return () => {
      if (timer !== void 0) clearTimeout(timer);
      clearInterval(watch);
    };
  });
  const ledger = new LedgerStore(LedgerStore.pathIn(resolveDshHome()));
  let recoveredCache;
  let recoveredKey = "";
  const recoveredSpend = () => {
    const config2 = current();
    if (!config2.recoveredEnabled) return void 0;
    const key = config2.recoveredProviders;
    if (recoveredCache !== void 0 && key === recoveredKey) return recoveredCache;
    let calls = 0;
    let costUsd = 0;
    let unpricedCalls = 0;
    let cacheReadTokens = 0;
    try {
      const since = Date.now() - REPORT_WINDOW_MS;
      const scan = {
        since,
        providers: parseRecoveredProviders(config2.recoveredProviders)
      };
      for (const call of scanSessions(join4(resolveDshHome(), "sessions"), scan)) {
        const price = priceOf(call.model);
        if (price === void 0) {
          unpricedCalls += 1;
          continue;
        }
        calls += 1;
        cacheReadTokens += call.cacheReadTokens;
        costUsd += (call.inputTokens * price.input + call.outputTokens * price.output + call.cacheReadTokens * (price.cacheRead ?? price.input)) / 1e6;
      }
    } catch (error) {
      ctx.logger.warn(`llm-opendesign-go: session history scan failed (${String(error)})`);
      return void 0;
    }
    recoveredCache = { calls, costUsd, unpricedCalls, cacheReadTokens };
    recoveredKey = key;
    return recoveredCache;
  };
  const reportThrottle = createThrottle({
    intervalMs: PUBLISH_MIN_INTERVAL_MS,
    clock: systemClock,
    publish: () => {
      const write = fieldWriterOf(ctx);
      if (write === void 0) return;
      const now = Date.now();
      const base = summarize(ledger.all(), now - REPORT_WINDOW_MS, now);
      const recovered = recoveredSpend();
      const report = recovered === void 0 ? base : { ...base, recovered };
      void write("reportJson", JSON.stringify(report));
    }
  });
  const publishReport = () => {
    reportThrottle.request();
  };
  ctx.effect(() => () => {
    reportThrottle.dispose();
  });
  const recordUsage = (call) => {
    const price = priceOf(call.model);
    ledger.record({
      at: Date.now(),
      model: call.model,
      accountRef: call.accountRef,
      inputTokens: call.usage.inputTokens,
      outputTokens: call.usage.outputTokens,
      cacheReadTokens: call.usage.cacheReadTokens ?? 0,
      cacheWriteTokens: call.usage.cacheWriteTokens ?? 0,
      costUsd: costOf(price, call.usage)
    });
    publishReport();
  };
  ctx.provide("openDesignGoUsageLedger");
  ctx.set("openDesignGoUsageLedger", { record: recordUsage, report: () => summarize(ledger.all(), Date.now() - REPORT_WINDOW_MS, Date.now()) });
  publishReport();
  const resolveApiKey = async (ref) => {
    const credentials = ctx.get("credentials");
    const hit = credentials !== void 0 ? (await credentials.resolve(credentialRef2(ref)))?.value : launchEnvironmentOf2(ctx).get(ref)?.value;
    if (hit === void 0 || hit.length === 0) return void 0;
    return assertUsableApiKey(hit, name, ref);
  };
  let registration;
  let routeCheck = 0;
  let attachments;
  const imageDataUrl = imageResolverOf(
    () => attachments,
    (message) => {
      ctx.logger.warn(message);
    }
  );
  ctx.inject(["attachments"], (attachmentCtx) => {
    attachments = attachmentCtx.get("attachments");
    ctx.logger.info(
      `llm-opendesign-go: attachment store ${attachments === void 0 ? "absent; images project to text" : "mounted"}`
    );
  });
  ctx.inject(["tools"], (toolCtx) => {
    if (toolCtx.get("tools") === void 0) return;
    toolCtx.effect(() => registerImageTool(toolCtx, {
      config: current,
      resolveApiKey,
      attachments: () => attachments
    }), "dsh-opendesign-go: image tool");
    ctx.logger.info(`llm-opendesign-go: image tool "${IMAGE_TOOL_NAME}" registered`);
  });
  const adapter = new OpenDesignAdapter({
    config: current,
    resolveApiKey,
    imageDataUrl,
    attachments: () => attachments,
    onAccountSettled: (ref) => {
      const config2 = current();
      if (config2.apiKeyEnv === ref) return;
      ctx.logger.info(`llm-opendesign-go: account settled on ${ref}`);
    },
    onUsage: recordUsage
  });
  const publishDiagnostics = (configured, triedRef, lastError) => {
    const write = fieldWriterOf(ctx);
    if (write === void 0) return;
    const snapshot = () => {
      const payload = {
        registered: registration !== void 0,
        enabled: current().enabled,
        credentialResolved: configured,
        triedRef,
        ...lastError === void 0 ? {} : { lastError },
        modelCount: listSeedModels(PROVIDER_ID).length,
        attachmentsMounted: attachments !== void 0,
        asOf: (/* @__PURE__ */ new Date()).toISOString()
      };
      const { asOf: _asOf, ...facts } = payload;
      return { fingerprint: JSON.stringify(facts), json: JSON.stringify(payload) };
    };
    void diagnosticsRetry.publish(snapshot, (json) => write("diagnosticsJson", json));
  };
  const applyRoute = (configured, triedRef = "") => {
    const enabled = current().enabled;
    if (configured && enabled && registration === void 0) {
      try {
        void publishCatalog(triedRef.length > 0 ? triedRef : current().apiKeyEnv);
        registration = ctx.llm.registerAdapter([PROVIDER_ID], adapter);
        ctx.logger.info(`llm-opendesign-go: route "${PROVIDER_ID}" registered as ${DISPLAY_NAME}`);
        publishDiagnostics(configured, triedRef);
      } catch (error) {
        ctx.logger.error(`llm-opendesign-go: not registering "${PROVIDER_ID}" (${String(error)})`);
        publishDiagnostics(configured, triedRef, String(error));
      }
      return;
    }
    if ((!configured || !enabled) && registration !== void 0) {
      registration();
      registration = void 0;
      if (!enabled) ctx.logger.info("llm-opendesign-go: disabled by configuration; the route is withdrawn");
      publishDiagnostics(configured, triedRef);
      return;
    }
    publishDiagnostics(configured, triedRef);
  };
  const syncRoute = (resolve = resolveApiKey) => {
    const check = ++routeCheck;
    const config2 = current();
    const refs = config2.autoSwitch ? accountsOf(config2).map((account) => account.apiKeyEnv) : [config2.apiKeyEnv];
    const anyRef = refs[0] ?? config2.apiKeyEnv;
    void resolve(anyRef).then((key) => {
      if (check !== routeCheck) return;
      applyRoute(key !== void 0, anyRef);
    }).catch((error) => {
      if (check !== routeCheck) return;
      if (error instanceof LlmError7 && error.code === "INVALID_CREDENTIAL") {
        ctx.logger.error(`llm-opendesign-go: ${error.message}`);
        applyRoute(false, anyRef);
        return;
      }
      ctx.logger.error(`llm-opendesign-go: credential resolution failed; keeping the previous route state (${String(error)})`);
    });
  };
  ctx.effect(() => () => {
    registration?.();
    registration = void 0;
  });
  ctx.inject(["credentials"], (credentialsCtx) => {
    const resolveVia = async (ref) => {
      const hit = (await credentialsCtx.credentials.resolve(credentialRef2(ref)))?.value;
      if (hit === void 0 || hit.length === 0) return void 0;
      return assertUsableApiKey(hit, name, ref);
    };
    credentialsCtx.on("credentials/reference-updated", (ref) => {
      if (ref === current().apiKeyEnv) syncRoute(resolveVia);
    });
    syncRoute(resolveVia);
  });
}
export {
  CONSOLE_BASE_URL,
  Config,
  DEFAULT_API_KEY_ENV,
  DEFAULT_BASE_URL,
  DISPLAY_NAME,
  GO_DESIGN_PLAN_MODELS,
  NS,
  OpenDesignAdapter,
  OpenDesignUsageService,
  PROVIDER_ID,
  PlainConfig,
  SETTINGS_NAMESPACE,
  apply,
  assertApiKeyEnv,
  assertBaseURL,
  inject,
  listSeedModels,
  name,
  percentUsedOf,
  readConfig,
  listSeedModels as seedCatalog,
  windowLabel
};
