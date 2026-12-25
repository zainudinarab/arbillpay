import { Router } from 'express';
import { 
  handleWhatsAppWebhook, 
  verifyWhatsAppWebhook, 
  sendDirectTestMessage,
  getGatewayConfigEndpoint,
  saveGatewayConfigEndpoint,
  getAiConfigEndpoint,
  saveAiConfigEndpoint,
  testAiEndpoint
} from '../controllers/whatsappBotController.js';

const router = Router();

// Webhook endpoints (mendukung integrasi WAHA, GoWA, WuzAPI, Fonnte, Wablas, Meta)
router.post('/webhook', handleWhatsAppWebhook);
router.get('/webhook', verifyWhatsAppWebhook);
router.post('/webhook/:provider', handleWhatsAppWebhook);
router.get('/webhook/:provider', verifyWhatsAppWebhook);

// Gateway Config (termasuk X-Device-Id GoWA)
router.get('/gateway-config', getGatewayConfigEndpoint);
router.post('/gateway-config', saveGatewayConfigEndpoint);

// Direct dispatch / test send
router.post('/send', sendDirectTestMessage);

// AI Assistant Configuration
router.get('/ai-config', getAiConfigEndpoint);
router.post('/ai-config', saveAiConfigEndpoint);
router.post('/ai-test', testAiEndpoint);

export default router;

