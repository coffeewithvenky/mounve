export const API_PORT = 4100;
export const ADMIN_PORT = 3101;
export const PAYMENTS_PORT = 4199;
/** Emptied on every run, so never point it at a database you care about. */
export const databaseUrl = "postgresql://mounve:mounve@127.0.0.1:5442/mounve_e2e";
export const REDIS_URL = "redis://127.0.0.1:6389/9";
export const PASSWORD = "E2e-password-1";
/** Each browser project changes its own data, so the two can run side by side. */
/** Signing out ends every session of that account, so the sign-out test has one to itself. */
export const staffEmail = (project: string, purpose = "staff") => `${project}-${purpose}@example.com`;
