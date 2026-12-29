export const API_VERSION = '0.1.0';
export const API_PREFIX = '/api';

export interface ApiSuccess<T> { ok: true; data: T; requestId: string; }
export interface ApiFailure { ok: false; error: { code: string; message: string; details?: unknown }; requestId: string; }
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
export interface HealthResponse { status: 'ok'; uptimeSeconds: number; version: string; }
export interface ReadyResponse { status: 'ready' | 'degraded'; database: 'connected' | 'unavailable'; version: string; }
export interface VersionResponse { version: string; service: string; environment: string; }
export * from './partnership-categories.js';
export * from './rbac.js';
export * from './partner.js';
export * from './crm-contracts.js';
