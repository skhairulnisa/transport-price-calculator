/**
 * Supabase Cloud Sync & Auth client for ColdTruck Express.
 * Uses the official publishable key (safe for browser clients; protected by Postgres RLS).
 */

export const SUPABASE_URL = 'https://wvxombfjttduzlxjlgwy.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  'sb_publishable_uGvXUTSh_xMkxDvShNG7eQ_DFk2-Pyu';
export const PUBLIC_APP_URL = 'https://coldtruck-express.vercel.app/';

let clientInstance = null;

export function getSupabaseClient() {
  if (clientInstance) return clientInstance;
  if (typeof window === 'undefined' || !window.supabase?.createClient) {
    return null;
  }
  clientInstance = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    }
  );
  return clientInstance;
}

export function isCloudAvailable() {
  return Boolean(getSupabaseClient());
}

// ==================== AUTH ====================
export async function getCloudSession() {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb.auth.getSession();
  if (error) return null;
  return data?.session || null;
}

export function onCloudAuthChange(callback) {
  const sb = getSupabaseClient();
  if (!sb) return () => {};
  const { data } = sb.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => data?.subscription?.unsubscribe?.();
}

export async function signUpCloud({ email, password, name }) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud connection unavailable');
  const redirectTo =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? `${window.location.origin}${window.location.pathname}`
      : PUBLIC_APP_URL;

  const { data, error } = await sb.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: { full_name: (name || '').trim() },
      emailRedirectTo: redirectTo,
    },
  });
  if (error) throw error;
  return data;
}

export async function signInCloud({ email, password }) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud connection unavailable');
  const { data, error } = await sb.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
  return data;
}

export async function signOutCloud() {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.auth.signOut();
}

// ==================== RATE CARD (LIVE SYNC) ====================
export async function fetchCloudRateCard() {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('rate_cards')
    .select('company, vehicles, rules, services, containers, container_rules, cold_room_items, zone_overrides, updated_at')
    .eq('id', 'default')
    .maybeSingle();

  if (error || !data) return null;
  return {
    company: data.company || {},
    vehicles: Array.isArray(data.vehicles) ? data.vehicles : [],
    rules: data.rules || {},
    services: Array.isArray(data.services) ? data.services : [],
    containers: Array.isArray(data.containers) ? data.containers : [],
    containerRules: data.container_rules || {},
    coldRoomItems: Array.isArray(data.cold_room_items) ? data.cold_room_items : [],
    zoneOverrides: Array.isArray(data.zone_overrides) ? data.zone_overrides : [],
    updatedAt: data.updated_at,
  };
}

export async function saveCloudRateCard(rateCard, userId = null) {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, reason: 'offline' };
  const payload = {
    id: 'default',
    company: rateCard.company || {},
    vehicles: rateCard.vehicles || [],
    rules: rateCard.rules || {},
    services: rateCard.services || [],
    containers: rateCard.containers || [],
    container_rules: rateCard.containerRules || {},
    cold_room_items: rateCard.coldRoomItems || [],
    zone_overrides: rateCard.zoneOverrides || [],
    updated_by: userId || null,
    updated_at: new Date().toISOString(),
  };

  const { error } = await sb
    .from('rate_cards')
    .upsert(payload, { onConflict: 'id' });

  if (error) return { ok: false, error };
  return { ok: true };
}

// ==================== TEAM MEMBERS & RBAC ====================
export async function fetchMyCloudMembership(userId, email = '') {
  const sb = getSupabaseClient();
  if (!sb || !userId) return null;

  const queryOnce = async () => {
    const { data, error } = await sb
      .from('team_members')
      .select('id, user_id, email, name, contact, role, status, invite_code, created_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (!error && data) return data;

    if (email) {
      const res2 = await sb
        .from('team_members')
        .select('id, user_id, email, name, contact, role, status, invite_code, created_at')
        .ilike('email', email.trim())
        .maybeSingle();
      if (!res2.error && res2.data) return res2.data;
    }
    return null;
  };

  let row = await queryOnce();
  if (!row) {
    // Brief wait for auth trigger to commit on brand-new signups
    await new Promise((r) => setTimeout(r, 450));
    row = await queryOnce();
  }
  return row;
}

export async function fetchCloudTeamMembers() {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('team_members')
    .select('id, user_id, email, name, contact, role, status, invite_code, created_at')
    .order('created_at', { ascending: true });

  if (error) return null;
  return data || [];
}

export async function inviteCloudMember({ name, email, contact, role, inviteCode, invitedBy }) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud connection unavailable');
  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await sb
    .from('team_members')
    .insert({
      name: name.trim(),
      email: cleanEmail,
      contact: (contact || cleanEmail).trim(),
      role,
      status: 'invited',
      invite_code: inviteCode,
      invited_by: invitedBy || null,
    })
    .select('id, user_id, email, name, contact, role, status, invite_code, created_at')
    .single();

  if (error) throw error;
  return data;
}

export async function updateCloudMember(id, patch) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud connection unavailable');
  const { data, error } = await sb
    .from('team_members')
    .update(patch)
    .eq('id', id)
    .select('id, user_id, email, name, contact, role, status, invite_code, created_at')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCloudMember(id) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud connection unavailable');
  const { error } = await sb.from('team_members').delete().eq('id', id);
  if (error) throw error;
}

// ==================== SAVED QUOTES ====================
export async function fetchCloudQuotes() {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('saved_quotes')
    .select('id, quote_number, vehicle_name, total_trip_km, grand_total, input, created_by_name, created_at')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return null;
  return (data || []).map((row) => ({
    id: row.id,
    quoteNumber: row.quote_number,
    vehicleName: row.vehicle_name,
    totalTripKm: Number(row.total_trip_km) || 0,
    grandTotal: Number(row.grand_total) || 0,
    input: row.input || {},
    createdByName: row.created_by_name || '',
    createdAt: row.created_at,
    isCloud: true,
  }));
}

export async function insertCloudQuote({ quoteNumber, vehicleName, totalTripKm, grandTotal, input, createdByName }) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud connection unavailable');
  const { data, error } = await sb
    .from('saved_quotes')
    .insert({
      quote_number: quoteNumber,
      vehicle_name: vehicleName,
      total_trip_km: totalTripKm,
      grand_total: grandTotal,
      input,
      created_by_name: createdByName || '',
    })
    .select('id, quote_number, vehicle_name, total_trip_km, grand_total, input, created_by_name, created_at')
    .single();

  if (error) throw error;
  return {
    id: data.id,
    quoteNumber: data.quote_number,
    vehicleName: data.vehicle_name,
    totalTripKm: Number(data.total_trip_km) || 0,
    grandTotal: Number(data.grand_total) || 0,
    input: data.input || {},
    createdByName: data.created_by_name || '',
    createdAt: data.created_at,
    isCloud: true,
  };
}

export async function deleteCloudQuote(id) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud connection unavailable');
  const { error } = await sb.from('saved_quotes').delete().eq('id', id);
  if (error) throw error;
}

// ==================== ISSUE SCREENSHOTS STORAGE ====================
async function compressImageIfNeeded(file) {
  if (!file || file.size <= 1200 * 1024 || file.type === 'image/gif') {
    return file;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const maxW = 1600;
    const scale = bitmap.width > maxW ? maxW / bitmap.width : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.84)
    );
    if (blob && blob.size < file.size) {
      return new File([blob], `${(file.name || 'screenshot').replace(/\.[^.]+$/, '')}.jpg`, {
        type: 'image/jpeg',
      });
    }
  } catch {
    // Fall back to original file
  }
  return file;
}

export async function uploadIssueScreenshot(file) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error('Cloud storage unavailable');
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type)) {
    throw new Error('Only PNG, JPG, WebP, or GIF images are supported.');
  }

  const readyFile = await compressImageIfNeeded(file);
  if (readyFile.size > 5 * 1024 * 1024) {
    throw new Error('Image is larger than 5 MB even after compression.');
  }

  const ext =
    readyFile.type === 'image/png'
      ? 'png'
      : readyFile.type === 'image/webp'
      ? 'webp'
      : readyFile.type === 'image/gif'
      ? 'gif'
      : 'jpg';
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `issues/${Date.now()}-${rand}.${ext}`;

  const { error } = await sb.storage
    .from('issue-screenshots')
    .upload(path, readyFile, {
      contentType: readyFile.type,
      cacheControl: '31536000',
      upsert: false,
    });

  if (error) throw error;

  const { data } = sb.storage.from('issue-screenshots').getPublicUrl(path);
  return data.publicUrl;
}
