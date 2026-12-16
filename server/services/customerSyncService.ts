import { pool } from '../config/db.js';

export async function initPostgresSettingsAndUsers() {
  // 1. Inisialisasi tabel system_settings di PostgreSQL
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key VARCHAR(255) PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Cek apakah tabel system_settings di database sudah memiliki data
    const checkSetting = await pool.query("SELECT value FROM system_settings WHERE key = 'arabpay_client_id' LIMIT 1");
    if (checkSetting.rows.length === 0) {
      console.log('ℹ️ [POSTGRESQL CONFIG] Tabel system_settings KOSONG (Fresh Install). Menunggu input kredensial via Setup Wizard.');
    } else {
      console.log('✅ [POSTGRESQL CONFIG] Tabel system_settings sudah memiliki kredensial ArabPay yang tersimpan.');
    }
  } catch (err: any) {
    console.warn('[POSTGRESQL CONFIG] Notice system_settings:', err.message);
  }

  // 2. Cek status akun di tabel users
  try {
    const checkUsers = await pool.query('SELECT COUNT(*) as count FROM users');
    const userCount = parseInt(checkUsers.rows[0]?.count || '0', 10);
    if (userCount === 0) {
      console.log('ℹ️ [POSTGRESQL USERS] Tabel users KOSONG (Fresh Install). Menunggu pendaftaran / SSO ArabPay.');
    } else {
      console.log(`✅ [POSTGRESQL USERS] Tabel users memiliki ${userCount} user terdaftar.`);
    }
  } catch (err: any) {
    console.warn('[POSTGRESQL USERS] Notice users:', err.message);
  }
}
