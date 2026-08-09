/**
 * frontend/src/lib/auth.ts
 * 
 * Authentication utilities for JWT handling with localStorage.
 * Uses @preact/signals for global authentication state.
 */

import { signal, computed } from '@preact/signals';

// Constants
const ACCESS_TOKEN_KEY = 'access_token';
const API_BASE_URL = '/api';

// RFC 7807 Problem Details type
export interface ProblemDetail {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  errors?: Array<Record<string, string>>;
}

// Token response from login
export interface TokenResponse {
  access_token: string;
  token_type: string;
}

// Authentication state signal
export const authState = signal<{
  isAuthenticated: boolean;
  token: string | null;
  username: string | null;
}>({
  isAuthenticated: false,
  token: localStorage.getItem(ACCESS_TOKEN_KEY),
  username: null,
});

// Computed signal for isAuthenticated
export const isAuthenticated = computed(() => authState.value.isAuthenticated);

/**
 * Save JWT token to localStorage and update auth state
 */
export function saveToken(token: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, token);
  authState.value = {
    ...authState.value,
    token,
    isAuthenticated: true,
  };
}

/**
 * Get JWT token from localStorage
 */
export function getToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

/**
 * Decode the current JWT and return the operator username (`sub` claim).
 * Returns null when no valid token is present. Used for analytics attribution.
 */
export function getOperatorUsername(): string | null {
  const token = getToken();
  if (!token) return null;
  try {
    const payload = token.split('.')[1];
    const decoded = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return decoded.sub ?? null;
  } catch {
    return null;
  }
}

/**
 * Remove JWT token from localStorage and clear auth state
 */
export function removeToken(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  authState.value = {
    isAuthenticated: false,
    token: null,
    username: null,
  };
}

/**
 * Login with username and password
 * Returns TokenResponse on success, throws ProblemDetail on failure
 */
export async function login(username: string, password: string): Promise<TokenResponse> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    const error: ProblemDetail = await response.json();
    throw error;
  }

  const data: TokenResponse = await response.json();
  saveToken(data.access_token);
  return data;
}

/**
 * Logout - remove token and clear state
 */
export function logout(): void {
  removeToken();
}

/**
 * Check if user is authenticated
 */
export function checkAuth(): boolean {
  const token = getToken();
  if (token) {
    authState.value = {
      ...authState.value,
      token,
      isAuthenticated: true,
    };
    return true;
  }
  return false;
}
