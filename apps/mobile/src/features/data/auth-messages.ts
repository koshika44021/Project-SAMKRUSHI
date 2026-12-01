/** Customer-safe auth messages: never show raw provider errors, codes or tokens. */
/** Supabase Auth errors → customer-safe messages (no codes or tokens shown). */
export function authMessage(error: unknown): string {
  const status = (error as { status?: number }).status;
  const message = String((error as { message?: string }).message ?? '').toLowerCase();
  if (status === 429 || message.includes('rate') || message.includes('security purposes')) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (message.includes('network') || message.includes('fetch')) {
    return 'No connection. Check your network and try again.';
  }
  return 'We could not send the code. Please try again.';
}

export function verifyMessage(error: unknown): string {
  const status = (error as { status?: number }).status;
  const message = String((error as { message?: string }).message ?? '').toLowerCase();
  if (status === 429 || message.includes('rate'))
    return 'Too many attempts. Please wait and try again.';
  // Supabase answers a wrong AND an expired code with "Token has expired or is
  // invalid", so the message must cover both.
  if (message.includes('expired') || message.includes('invalid')) {
    return "That code didn't work or has expired. Check it or ask for a new one.";
  }
  if (message.includes('network') || message.includes('fetch'))
    return 'No connection. Check your network and try again.';
  return "That code didn't work. Check it and try again.";
}
