export { readJsonFromStorage, safeLocalStorage, type SafeStorage } from "./local-store";
export {
  detectStorageSupport,
  getStorageStatus,
  isQuotaExceededError,
  requestPersistentStorage,
  type PersistenceState,
  type StorageEstimateInfo,
  type StorageStatus,
  type StorageSupport,
} from "./storage-status";
