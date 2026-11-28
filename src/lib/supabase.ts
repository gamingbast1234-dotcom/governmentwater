import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabasePublishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();

let browserClient: SupabaseClient | null = null;

export function isValidBrowserSupabaseUrl(url: string): boolean {
  if (!url || url.startsWith('sb_publishable_') || url.startsWith('sb_secret_')) {
    return false;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function hasBrowserSupabaseConfig(): boolean {
  return isValidBrowserSupabaseUrl(supabaseUrl) && supabasePublishableKey.length > 0;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!hasBrowserSupabaseConfig()) {
    return null;
  }
  if (!browserClient) {
    browserClient = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return browserClient;
}
