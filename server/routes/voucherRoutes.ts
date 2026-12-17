import { Router } from 'express';
import {
  listVouchers,
  generateBatchVouchers,
  removeBatchVouchers,
  listAvailableVouchers,
  getVoucherStatus,
  buyVoucher,
  listMyPurchasedVouchers,
  getFlashSaleBuyers,
  handleVoucherFirstLogin,
  handleVoucherLogout,
  syncVouchersToMikrotik,
  inspectMikrotikStatus,
  roamingLoginVoucher
} from '../controllers/voucherController.js';

const router = Router();

// Endpoint webhook on-login pertama kali dari MikroTik RouterOS (/tool fetch)
router.get('/first-login', handleVoucherFirstLogin);
router.post('/first-login', handleVoucherFirstLogin);

// Endpoint webhook on-logout / pembaruan kuota & uptime dari MikroTik RouterOS (/tool fetch)
router.get('/on-logout', handleVoucherLogout);
router.post('/on-logout', handleVoucherLogout);

router.get('/', listVouchers);
router.get('/status', getVoucherStatus);
router.get('/available', listAvailableVouchers);
router.get('/my-vouchers', listMyPurchasedVouchers);
router.get('/flash-sale/buyers', getFlashSaleBuyers);
router.post('/buy', buyVoucher);
router.post('/generate', generateBatchVouchers);
router.post('/sync', syncVouchersToMikrotik);
router.post('/roaming-login', roamingLoginVoucher);
router.post('/inspect-mikrotik', inspectMikrotikStatus);
router.delete('/batch/:batch_id', removeBatchVouchers);

export default router;

