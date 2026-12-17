import { Router } from 'express';
import { 
  listRouters, testConnection, testSnmp, enableSnmpOnMikrotik, addRouter, editRouter, toggleRouterTrafficSampling, toggleRouterQuotaSync, triggerRouterQuotaSync, deleteRouter,
  listProfiles, addProfile, editProfile, deleteProfile, toggleProfileStatus, pushProfileToMikrotik, copyProfileToRouters, getRouterProfiles, linkPackage, syncProfilesFromMikrotik,
  listIpPools, addIpPool, editIpPool, deleteIpPool, syncIpPoolsFromMikrotik, pushIpPoolToMikrotik,
  getPppActiveUsers, getPppoeConnectionLogs, importPppSecrets, importHotspotUsers,
  getIsolirStatus, setupIsolirOnMikrotik, syncIsolirComponent, getIsolirScript, getIsolatedCustomers,
  getWalledGardenStatus, setupWalledGarden, removeWalledGarden,
  getRouterHotspotSettingJs, deployHotspotPortalToMikrotik,
  getRouterInterfaces, toggleInterfaceMonitoring, linkInterfaceToFtthNode, getInterfaceTrafficSamples,
  getInterfaceTrafficHistory, triggerManualTrafficRollup
} from '../controllers/mikrotikController.js';

const router = Router();

// Routers
router.get('/routers', listRouters);
router.post('/routers/test-connection', testConnection);
router.post('/routers/test-snmp', testSnmp);
router.post('/routers/:id/enable-snmp', enableSnmpOnMikrotik);
router.post('/routers', addRouter);
router.put('/routers/:id', editRouter);
router.post('/routers/:id/toggle-traffic-sampling', toggleRouterTrafficSampling);
router.post('/routers/:id/toggle-quota-sync', toggleRouterQuotaSync);
router.post('/routers/:id/sync-ppp-quota', triggerRouterQuotaSync);
router.delete('/routers/:id', deleteRouter);

// Router Live Interface Monitoring & Inspection
router.get('/routers/:id/interfaces', getRouterInterfaces);
router.get('/routers/:id/interfaces/:interface_name/samples', getInterfaceTrafficSamples);
router.get('/routers/:id/interfaces/:interface_name/history', getInterfaceTrafficHistory);
router.post('/routers/:id/interfaces/toggle-monitor', toggleInterfaceMonitoring);
router.post('/routers/:id/interfaces/link-node', linkInterfaceToFtthNode);
router.post('/traffic/rollup-now', triggerManualTrafficRollup);

// Router Profiles
router.get('/router-profiles', listProfiles);
router.post('/router-profiles', addProfile);
router.put('/router-profiles/:id', editProfile);
router.put('/router-profiles/:id/toggle-status', toggleProfileStatus);
router.delete('/router-profiles/:id', deleteProfile);
router.post('/router-profiles/:id/push-to-mikrotik', pushProfileToMikrotik);
router.post('/router-profiles/:id/copy-to-routers', copyProfileToRouters);
router.get('/routers/:id/profiles', getRouterProfiles);
router.put('/router-profiles/:id/link-package', linkPackage);
router.post('/routers/:id/sync', syncProfilesFromMikrotik);

// IP Pools
router.get('/ip-pools', listIpPools);
router.post('/ip-pools', addIpPool);
router.put('/ip-pools/:id', editIpPool);
router.delete('/ip-pools/:id', deleteIpPool);
router.post('/routers/:id/sync-ip-pools', syncIpPoolsFromMikrotik);
router.post('/ip-pools/:id/push-to-mikrotik', pushIpPoolToMikrotik);

// Live Active Sessions, Event Logs & Imports
router.get('/routers/ppp-active-users', getPppActiveUsers);
router.get('/routers/pppoe-connection-logs', getPppoeConnectionLogs);
router.post('/routers/:id/import-ppp-secrets', importPppSecrets);
router.post('/routers/:id/import-hotspot-users', importHotspotUsers);

// Sistem Isolir MikroTik
router.get('/routers/:id/isolir-status', getIsolirStatus);
router.post('/routers/:id/setup-isolir', setupIsolirOnMikrotik);
router.post('/routers/:id/sync-isolir-component', syncIsolirComponent);
router.get('/routers/:id/isolir-script', getIsolirScript);
router.get('/routers/:id/isolated-customers', getIsolatedCustomers);

// Hotspot Walled Garden (Bypass Billing & Wallet ArabPay)
router.get('/routers/:id/walled-garden-status', getWalledGardenStatus);
router.post('/routers/:id/setup-walled-garden', setupWalledGarden);
router.post('/routers/:id/remove-walled-garden', removeWalledGarden);

// Hotspot Portal Template Deploy (Upload & Aktifkan Portal arbill1 ke MikroTik)
router.get('/routers/:id/hotspot-setting.js', getRouterHotspotSettingJs);
router.post('/routers/:id/deploy-hotspot-portal', deployHotspotPortalToMikrotik);

export default router;
