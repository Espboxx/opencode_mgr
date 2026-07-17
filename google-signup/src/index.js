/**
 * google-signup public API
 */

export { SIGNUP, resolveProxy, isLive, STAGES, outDir } from './config.js';
export { generateAccountCandidate, toLineFormat } from './accountGen.js';
export {
  createPhoneProvider,
  NullPhoneProvider,
  StubPhoneProvider,
} from './phoneProvider.js';
export { SingleProxyPool, RoundRobinProxyPool } from './proxyPool.js';
export { mintSignupBotguard } from './bgSignupMint.js';
export {
  extractSignupWiz,
  extractSignupBgPack,
  detectNameStep,
  isSignupTokenShape,
} from './extract.js';
export { runSignup, persistAccountLine } from './signupProtocol.js';
export { runBatch } from './queue.js';
export { hasParentHttp } from './http.js';
export {
  RPC,
  GENDER,
  lifecycleBatch,
  lifecycleBatchUrl,
  lifecycleBatchBody,
  parseLifecycleWrb,
  buildSubmitNameParams,
  buildSubmitBirthdayParams,
  buildSubmitUsernameParams,
  buildSubmitPasswordParams,
  lifecycleStepUrl,
  classifySignupNext,
  isNonMophoneNext,
  isNoPhoneNoQrNext,
  classifyPasswordOutcome,
  buildBrowserInfoParams,
  postBrowserInfo,
} from './lifecycleRpc.js';
