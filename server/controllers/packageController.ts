import { Request, Response } from 'express';
import { getAllPackages, createPackage, updatePackage, deletePackage } from '../models/packageModel.js';
import { pool } from '../config/db.js';

export async function listPackages(req: Request, res: Response) {
  try {
    const packages = await getAllPackages();
    res.json({ success: true, packages });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function syncPackageRouterProfiles(
  pkg: any,
  rawRouterIds: any,
  removeUnchecked: boolean
): Promise<{ createdCount: number; pushedCount: number; removedCount: number }> {
  const targetRouterIds = Array.isArray(rawRouterIds)
    ? Array.from(new Set(rawRouterIds.map((id: any) => String(id || '').trim()).filter(Boolean)))
    : [];

  let removedCount = 0;
  if (removeUnchecked && pkg?.id) {
    if (targetRouterIds.length === 0) {
      const delRes = await pool.query(`DELETE FROM router_profiles WHERE package_id = $1`, [pkg.id]);
      removedCount = delRes.rowCount || 0;
    } else {
      const delRes = await pool.query(
        `DELETE FROM router_profiles WHERE package_id = $1 AND NOT (router_id = ANY($2::text[]))`,
        [pkg.id, targetRouterIds]
      );
      removedCount = delRes.rowCount || 0;
    }
  }

  let createdCount = 0;
  let pushedCount = 0;
  if (targetRouterIds.length === 0 || !pkg?.id) {
    return { createdCount, pushedCount, removedCount };
  }

  const { executePushProfileToMikrotik } = await import('./mikrotikController.js');
  const profileType = pkg.type === 'pppoe' ? 'pppoe' : 'hotspot';
  const profileName = String(pkg.name || '').trim();
  const rateLimit = pkg.speed_limit ? String(pkg.speed_limit).trim() : null;

  for (let i = 0; i < targetRouterIds.length; i++) {
    const rId = targetRouterIds[i];
    try {
      const alreadyLinked = await pool.query(
        `SELECT id, is_synced FROM router_profiles WHERE router_id = $1 AND package_id = $2 LIMIT 1`,
        [rId, pkg.id]
      );
      if (alreadyLinked.rows.length > 0) {
        await pool.query(`UPDATE router_profiles SET is_active = true WHERE id = $1`, [alreadyLinked.rows[0].id]);
        continue;
      }

      const existingSameName = await pool.query(
        `SELECT id FROM router_profiles WHERE router_id = $1 AND LOWER(name) = LOWER($2) AND type = $3 LIMIT 1`,
        [rId, profileName, profileType]
      );
      let rpId = '';
      if (existingSameName.rows.length > 0) {
        rpId = existingSameName.rows[0].id;
        await pool.query(
          `UPDATE router_profiles SET rate_limit = $1, package_id = $2, is_active = true WHERE id = $3`,
          [rateLimit, pkg.id, rpId]
        );
      } else {
        rpId = `rp-${Date.now().toString(36)}-${i}`;
        await pool.query(
          `INSERT INTO router_profiles (id, router_id, name, type, rate_limit, package_id, local_address_mode, is_synced, on_router, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, 'manual', false, false, true)`,
          [rpId, rId, profileName, profileType, rateLimit, pkg.id]
        );
      }
      createdCount++;
      // executePushProfileToMikrotik mengecek /profile/print di MikroTik dulu (jika sudah ada -> update, jika belum -> add)
      const pushRes = await executePushProfileToMikrotik(rpId);
      if (pushRes.success) pushedCount++;
    } catch (rpErr: any) {
      console.warn(`[syncPackageRouterProfiles] Failed for router ${rId}:`, rpErr?.message);
    }
  }

  return { createdCount, pushedCount, removedCount };
}

export async function addPackage(req: Request, res: Response) {
  const { name, price, type, auto_create_router_ids } = req.body;
  if (!name || !price || !type) {
    return res.status(400).json({ success: false, message: 'Nama paket, tipe, dan harga wajib diisi.' });
  }

  try {
    const pkg = await createPackage(req.body);

    if (Array.isArray(auto_create_router_ids) && auto_create_router_ids.length > 0) {
      const { createdCount, pushedCount } = await syncPackageRouterProfiles(pkg, auto_create_router_ids, false);
      return res.json({
        success: true,
        message: `Paket "${name}" berhasil dibuat & profil otomatis dibuat di ${createdCount} router (${pushedCount} aktif di MikroTik)!`,
        package: pkg
      });
    }

    res.json({
      success: true,
      message: `Paket Internet "${name}" berhasil dibuat!`,
      package: pkg
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
}

export async function editPackage(req: Request, res: Response) {
  const { id } = req.params;
  const { name, price, type, auto_create_router_ids } = req.body;

  if (!name || !price || !type) {
    return res.status(400).json({ success: false, message: 'Nama paket, tipe, dan harga wajib diisi.' });
  }

  try {
    const pkg = await updatePackage(id, req.body);
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Paket Internet tidak ditemukan.' });
    }

    let extraMsg = '';
    if (Array.isArray(auto_create_router_ids)) {
      const { createdCount, pushedCount, removedCount } = await syncPackageRouterProfiles(pkg, auto_create_router_ids, true);
      if (createdCount > 0 || removedCount > 0) {
        const parts: string[] = [];
        if (createdCount > 0) parts.push(`${createdCount} profil ditambahkan (${pushedCount} aktif di MikroTik)`);
        if (removedCount > 0) parts.push(`${removedCount} tautan profil dihapus dari database (MikroTik aman)`);
        extraMsg = ` (${parts.join(', ')})`;
      }
    }

    res.json({
      success: true,
      message: `Paket Internet "${name}" berhasil diperbarui!${extraMsg}`,
      package: pkg
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
}

export async function togglePackageStatus(req: Request, res: Response) {
  const { id } = req.params;
  const { is_active } = req.body;
  try {
    const result = await pool.query(
      'UPDATE packages SET is_active = $1 WHERE id = $2 RETURNING id, name, is_active',
      [Boolean(is_active), id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Paket tidak ditemukan.' });
    }
    const updated = result.rows[0];
    res.json({
      success: true,
      message: `Paket "${updated.name}" berhasil di-${updated.is_active ? 'aktifkan' : 'nonaktifkan'}!`,
      package: updated
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
}

export async function removePackage(req: Request, res: Response) {
  const { id } = req.params;
  try {
    const pkg = await deletePackage(id);
    if (!pkg) {
      return res.status(404).json({ success: false, message: 'Paket Internet tidak ditemukan.' });
    }

    res.json({
      success: true,
      message: 'Paket Internet berhasil dihapus!'
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
}

