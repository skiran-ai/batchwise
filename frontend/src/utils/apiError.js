/**
 * Safely extracts a clean, human-readable message from an Axios/DRF error response
 * while rejecting raw HTML error pages or oversized payloads.
 */
export function extractApiError(err, fallback = 'Something went wrong. Please try again.') {
  const data = err?.response?.data;
  if (typeof data === 'string') {
    const trimmed = data.trim();
    if (trimmed && !trimmed.startsWith('<') && trimmed.length <= 240) {
      return trimmed;
    }
    return 'Something went wrong on the server. Please try again in a moment.';
  }
  if (!data || typeof data !== 'object') return fallback;

  if (data.error) return data.error;
  if (Array.isArray(data.non_field_errors) && data.non_field_errors[0]) {
    return data.non_field_errors[0];
  }

  for (const field of ['phone_number', 'merchant_upi_vpa', 'username', 'email', 'password', 'detail']) {
    const val = data[field];
    if (!val) continue;
    const msg = Array.isArray(val) ? val[0] : val;
    if (typeof msg === 'string' && msg) {
      if (field === 'username' || field === 'email' || field === 'password') {
        const label = field.charAt(0).toUpperCase() + field.slice(1);
        return `${label} error: ${msg}`;
      }
      return msg;
    }
  }

  return fallback;
}
