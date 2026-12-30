export const CLOUD_SYNC_CONFIG = {
  supabaseUrl: 'https://sotsvcyukaxbxlzjousd.supabase.co/rest/v1/',
  supabaseAnonKey: 'sb_publishable_0_p9XC5IeylGdeZOuZl_xA_iLJnAnak',
  tableName: 'shop_sync_snapshots',
};

export function isCloudSyncConfigured(): boolean {
  return Boolean(CLOUD_SYNC_CONFIG.supabaseUrl.trim() && CLOUD_SYNC_CONFIG.supabaseAnonKey.trim());
}
