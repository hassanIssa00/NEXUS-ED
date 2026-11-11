function getProvisionedEmailVerificationAllowlist(): Set<string> {
  return new Set(
    (process.env.PROVISIONED_EMAIL_VERIFICATION_ALLOWLIST ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function requiresProvisionedEmailVerification(email: string | null | undefined): boolean {
  return typeof email === 'string'
    && getProvisionedEmailVerificationAllowlist().has(email.trim().toLowerCase());
}

\n