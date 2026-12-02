/**
 * The single API client instance and the session token store.
 *
 * The token lives in the platform keychain/keystore via expo-secure-store and
 * in memory for the life of the process. It is never written to AsyncStorage,
 * logs or analytics.
 */
import { createApiClient } from "@afterclass/api-client";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { API_URL } from "./config";

const TOKEN_KEY = "afterclass.session";
let token: string | null = null;
const unauthenticatedListeners = new Set<() => void>();

/** SecureStore has no web implementation; on web the token is kept in memory only. */
const secureStoreAvailable = Platform.OS === "ios" || Platform.OS === "android";

export async function loadToken(): Promise<string | null> {
  if (secureStoreAvailable) {
    try {
      token = await SecureStore.getItemAsync(TOKEN_KEY);
    } catch {
      token = null;
    }
  }
  return token;
}

export async function saveToken(next: string): Promise<void> {
  token = next;
  if (secureStoreAvailable) {
    await SecureStore.setItemAsync(TOKEN_KEY, next, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  }
}

export async function clearToken(): Promise<void> {
  token = null;
  if (secureStoreAvailable) {
    try {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    } catch {
      // Nothing stored.
    }
  }
}

export function hasToken(): boolean {
  return token !== null;
}

export function onUnauthenticated(listener: () => void): () => void {
  unauthenticatedListeners.add(listener);
  return () => unauthenticatedListeners.delete(listener);
}

export async function readPreference(key: string): Promise<string | null> {
  if (!secureStoreAvailable) return null;
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function writePreference(key: string, value: string | null): Promise<void> {
  if (!secureStoreAvailable) return;
  try {
    if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  } catch {
    // Preferences are a convenience; failing to store one is not an error the user needs to see.
  }
}

export const api = createApiClient({
  baseUrl: API_URL,
  getToken: () => token,
  onUnauthenticated: () => {
    for (const listener of unauthenticatedListeners) listener();
  },
  clientName: "mobile",
});
