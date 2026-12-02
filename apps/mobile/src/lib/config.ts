import { Platform } from "react-native";

/**
 * Where the shared backend lives. Set EXPO_PUBLIC_API_URL for anything other
 * than a simulator talking to `npm run dev` on the same machine:
 *   - Android emulator reaches the host at 10.0.2.2 (the default below);
 *   - iOS simulator and web reach it at localhost;
 *   - a physical device needs your computer's LAN address, e.g. http://192.168.1.20:3000/api/v1
 */
const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim();

export const API_URL = (fromEnv && fromEnv.length > 0 ? fromEnv : Platform.OS === "android" ? "http://10.0.2.2:3000/api/v1" : "http://localhost:3000/api/v1").replace(/\/+$/, "");

/** The website that serves the same backend: policies, simulated checkout and password reset live there. */
export const WEB_URL = API_URL.replace(/\/api\/v1$/, "");

export const webLink = (path: string) => `${WEB_URL}${path.startsWith("/") ? path : `/${path}`}`;
