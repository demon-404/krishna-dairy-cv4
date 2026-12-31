export const CLOUD_SYNC_CONFIG = {
  supabaseUrl: 'https://pmqssjfbckthkyzhrnxh.supabase.co/rest/v1/',
  supabaseAnonKey: 'sb_publishable_zZ1s80k4ga8rY0iBnLCRuQ_qFvKffgS',
  tableName: 'shop_sync_snapshots',
};

export function isCloudSyncConfigured(): boolean {
  return Boolean(CLOUD_SYNC_CONFIG.supabaseUrl.trim() && CLOUD_SYNC_CONFIG.supabaseAnonKey.trim());
}
