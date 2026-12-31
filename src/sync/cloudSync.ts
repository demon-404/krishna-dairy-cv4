import { exportBackupJson, importBackupJson } from '../db';
import { CLOUD_SYNC_CONFIG, isCloudSyncConfigured } from './config';

const KEY_SHOP_CODE = 'cv4_sync_shop_code';
const KEY_SHOP_PIN = 'cv4_sync_shop_pin';
const KEY_LAST_SYNC = 'cv4_last_sync_at';

export function getSavedShopCredentials(): { shopCode: string; pin: string } {
  return {
    shopCode: localStorage.getItem(KEY_SHOP_CODE) ?? '',
    pin: localStorage.getItem(KEY_SHOP_PIN) ?? '',
  };
}

export function saveShopCredentials(shopCode: string, pin: string): void {
  localStorage.setItem(KEY_SHOP_CODE, shopCode.trim().toUpperCase());
  localStorage.setItem(KEY_SHOP_PIN, pin.trim());
}

export async function saveLocalSnapshot(): Promise<void> {
  try {
    const snapshot = await exportBackupJson();
    localStorage.setItem('cv4_auto_snapshot', snapshot);
    localStorage.setItem('cv4_auto_snapshot_at', new Date().toISOString());
  } catch {
    // ignore quota errors if photos are large
  }
}

export async function silentPushCloudSync(): Promise<{ ok: boolean; reason?: string }> {
  void saveLocalSnapshot();
  if (!isCloudSyncConfigured()) return { ok: false, reason: 'not_configured' };
  if (!navigator.onLine) return { ok: false, reason: 'offline' };
  const { shopCode, pin } = getSavedShopCredentials();
  if (!shopCode || !pin) return { ok: false, reason: 'no_shop_code' };

  try {
    const snapshot = await exportBackupJson();
    const baseRoot = CLOUD_SYNC_CONFIG.supabaseUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
    const url = `${baseRoot}/rest/v1/${CLOUD_SYNC_CONFIG.tableName}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: CLOUD_SYNC_CONFIG.supabaseAnonKey,
        Authorization: `Bearer ${CLOUD_SYNC_CONFIG.supabaseAnonKey}`,
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        shop_code: shopCode,
        pin_hash: btoa(pin),
        payload: JSON.parse(snapshot),
        updated_at: new Date().toISOString(),
      }),
    });
    if (res.ok) {
      localStorage.setItem(KEY_LAST_SYNC, new Date().toISOString());
    }
    return { ok: res.ok };
  } catch {
    return { ok: false, reason: 'network_error' };
  }
}

export async function silentPullCloudSync(): Promise<{ ok: boolean; reason?: string }> {
  if (!isCloudSyncConfigured()) return { ok: false, reason: 'not_configured' };
  if (!navigator.onLine) return { ok: false, reason: 'offline' };
  const { shopCode, pin } = getSavedShopCredentials();
  if (!shopCode || !pin) return { ok: false, reason: 'no_shop_code' };

  try {
    const baseRoot = CLOUD_SYNC_CONFIG.supabaseUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
    const base = `${baseRoot}/rest/v1/${CLOUD_SYNC_CONFIG.tableName}`;
    const url = `${base}?shop_code=eq.${encodeURIComponent(shopCode)}&pin_hash=eq.${encodeURIComponent(btoa(pin))}&select=payload`;
    const res = await fetch(url, {
      headers: {
        apikey: CLOUD_SYNC_CONFIG.supabaseAnonKey,
        Authorization: `Bearer ${CLOUD_SYNC_CONFIG.supabaseAnonKey}`,
      },
    });
    if (!res.ok) return { ok: false, reason: 'http_error' };
    const rows = (await res.json()) as Array<{ payload?: unknown }>;
    if (!rows.length || !rows[0].payload) return { ok: false, reason: 'empty' };
    await importBackupJson(JSON.stringify(rows[0].payload));
    localStorage.setItem(KEY_LAST_SYNC, new Date().toISOString());
    return { ok: true };
  } catch {
    return { ok: false, reason: 'network_error' };
  }
}

export async function checkRemoteSyncAvailable(): Promise<boolean> {
  if (!isCloudSyncConfigured() || !navigator.onLine) return false;
  const { shopCode, pin } = getSavedShopCredentials();
  if (!shopCode || !pin) return false;
  try {
    const baseRoot = CLOUD_SYNC_CONFIG.supabaseUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
    const url = `${baseRoot}/rest/v1/${CLOUD_SYNC_CONFIG.tableName}?shop_code=eq.${encodeURIComponent(shopCode)}&pin_hash=eq.${encodeURIComponent(btoa(pin))}&select=updated_at`;
    const res = await fetch(url, {
      headers: {
        apikey: CLOUD_SYNC_CONFIG.supabaseAnonKey,
        Authorization: `Bearer ${CLOUD_SYNC_CONFIG.supabaseAnonKey}`,
      },
    });
    if (!res.ok) return false;
    const rows = (await res.json()) as Array<{ updated_at?: string }>;
    if (!rows.length || !rows[0].updated_at) return false;
    const lastLocal = localStorage.getItem(KEY_LAST_SYNC) ?? '';
    return !lastLocal || rows[0].updated_at > lastLocal;
  } catch {
    return false;
  }
}
