import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { seedDemoData } from '../services/demoSeedService';
import { Alert } from '../models/Alert';

const app = createApp();
let adminToken = '';
let citizenToken = '';
let officerToken = '';
let registeredDeviceKey = '';
let registeredDeviceId = 'DRAIN-ESP32-TEST-99';

// Minimal valid 1x1 PNG buffer for upload testing
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

beforeAll(async () => {
  await connectDatabase();
  await seedDemoData(true);
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('DRAINCAST AI Backend Integration Suite', () => {
  it('1. Health endpoint returns healthy status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.service).toBe('draincast-ai-backend');
  });

  it('2. Authentication: rejects invalid credentials and authenticates valid roles', async () => {
    const bad = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@draincast.demo', password: 'WrongPassword123' });
    expect(bad.status).toBe(401);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@draincast.demo', password: 'DrainCast@Demo2026!' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.data.token).toBeTruthy();
    adminToken = adminLogin.body.data.token;

    const officerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'officer@draincast.demo', password: 'DrainCast@Demo2026!' });
    expect(officerLogin.status).toBe(200);
    officerToken = officerLogin.body.data.token;

    const citizenLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'citizen@draincast.demo', password: 'DrainCast@Demo2026!' });
    expect(citizenLogin.status).toBe(200);
    citizenToken = citizenLogin.body.data.token;
  });

  it('3. RBAC permissions: blocks Citizen from Officer Workspace and Audit Logs', async () => {
    const taskAttempt = await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(taskAttempt.status).toBe(403);

    const auditAttempt = await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(auditAttempt.status).toBe(403);

    const adminAudit = await request(app)
      .get('/api/audit')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.data.securityPosture.rbacEnforced).toBe(true);
  });

  it('4. ESP32 Device Registration, Device Auth, Sensor Ingestion & Alert Deduplication', async () => {
    // Register a production test drain and device
    const drainRes = await request(app)
      .post('/api/drains')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        drainId: 'DRN-TEST-99',
        name: 'Test Integration Culvert',
        zone: 'Test Zone',
        ward: 'Ward 1',
        address: 'Integration Test Site',
        latitude: 12.97,
        longitude: 77.6,
        coordinateProvenance: 'CONFIGURED_FIELD_COORDINATES',
        depthCm: 150,
        warningLevelCm: 95,
        criticalLevelCm: 120,
        historicalVulnerabilityScore: 60,
      });
    expect(drainRes.status).toBe(201);

    const devRes = await request(app)
      .post('/api/devices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        deviceId: registeredDeviceId,
        name: 'Test ESP32 Node 99',
        hardwareType: 'ESP32_DEVKIT_V1',
        drainCode: 'DRN-TEST-99',
      });
    expect(devRes.status).toBe(201);
    registeredDeviceKey = devRes.body.data.oneTimeApiKey;
    expect(registeredDeviceKey).toBeTruthy();

    // Unauthenticated reading must be rejected
    const unauthReading = await request(app).post('/api/iot/readings').send({
      deviceId: registeredDeviceId,
      waterLevelDistanceCm: 20,
      rainSensorRaw: 1000,
    });
    expect(unauthReading.status).toBe(401);

    // Wrong API key must be rejected
    const badKeyReading = await request(app)
      .post('/api/iot/readings')
      .set('x-device-api-key', 'invalid-key')
      .send({
        deviceId: registeredDeviceId,
        waterLevelDistanceCm: 20,
        rainSensorRaw: 1000,
      });
    expect(badKeyReading.status).toBe(401);

    // Valid reading 1: triggers CRITICAL water level alert (150 - 20 = 130cm >= 120cm)
    const r1 = await request(app)
      .post('/api/iot/readings')
      .set('x-device-api-key', registeredDeviceKey)
      .send({
        deviceId: registeredDeviceId,
        waterLevelDistanceCm: 20,
        rainSensorRaw: 1000,
      });
    expect(r1.status).toBe(201);
    expect(r1.body.data.derivedWaterDepthCm).toBe(130);
    expect(r1.body.data.provenance).toBe('IOT_DEVICE');

    // Valid reading 2 (same condition): must DEDUPLICATE alert instead of creating a duplicate
    const r2 = await request(app)
      .post('/api/iot/readings')
      .set('x-device-api-key', registeredDeviceKey)
      .send({
        deviceId: registeredDeviceId,
        waterLevelDistanceCm: 18,
        rainSensorRaw: 980,
      });
    expect(r2.status).toBe(201);

    const waterCritAlerts = await Alert.find({ conditionKey: 'WATER_CRITICAL:DRN-TEST-99' }).lean();
    expect(waterCritAlerts).toHaveLength(1);
    expect(waterCritAlerts[0].occurrenceCount).toBe(2);
  });

  it('5. Citizen Report submission protects private reporter contact', async () => {
    const submitRes = await request(app)
      .post('/api/reports')
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({
        title: 'Water pooling near Test Integration Culvert',
        description: 'Observed steady rainwater accumulation across the drain opening during evening commute.',
        category: 'WATERLOGGING',
        drainCode: 'DRN-TEST-99',
        locationText: 'Test Site Corner',
        latitude: 12.97,
        longitude: 77.6,
        gpsConsentGranted: true,
        reporterContactPrivate: '+91-99999-00000',
      });
    expect(submitRes.status).toBe(201);
    const reportId = submitRes.body.data.reportId;

    // Public tracking endpoint must NOT leak private contact details
    const trackRes = await request(app).get(`/api/reports/track/${reportId}`);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.data.reporterContactPrivate).toBeUndefined();
    expect(trackRes.body.data.reporterRef).toBeUndefined();
  });

  it('6. Municipal Inspection Task creation and validated status transitions', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Inspect Test Integration Culvert Grate',
        description: 'Verify ultrasonic reading and inspect grate for surface debris.',
        priority: 'HIGH',
        drainCode: 'DRN-TEST-99',
      });
    expect(createRes.status).toBe(201);
    const taskId = createRes.body.data._id;

    // Invalid jump OPEN -> FIELD_VERIFIED should fail
    const badJump = await request(app)
      .patch(`/api/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ status: 'FIELD_VERIFIED' });
    expect(badJump.status).toBe(400);

    // Valid transition OPEN -> IN_PROGRESS -> FIELD_VERIFIED -> RESOLVED
    const step1 = await request(app)
      .patch(`/api/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ status: 'IN_PROGRESS', reason: 'Officer arrived on site' });
    expect(step1.status).toBe(200);
    expect(step1.body.data.statusHistory).toHaveLength(2);

    const step2 = await request(app)
      .patch(`/api/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ status: 'FIELD_VERIFIED', reason: 'Grate cleared' });
    expect(step2.status).toBe(200);

    const step3 = await request(app)
      .patch(`/api/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ status: 'RESOLVED', resolutionRemarks: 'Drain flow restored' });
    expect(step3.status).toBe(200);
    expect(step3.body.data.completedAt).toBeTruthy();
  });

  it('7. Image upload validation rejects invalid MIME types and accepts valid PNG', async () => {
    const invalidUpload = await request(app)
      .post('/api/ai/image-inspection')
      .set('Authorization', `Bearer ${officerToken}`)
      .attach('image', Buffer.from('not-an-image'), { filename: 'exploit.exe', contentType: 'application/octet-stream' });
    expect(invalidUpload.status).toBe(400);

    const validUpload = await request(app)
      .post('/api/ai/image-inspection')
      .set('Authorization', `Bearer ${officerToken}`)
      .field('drainCode', 'DRN-TEST-99')
      .attach('image', ONE_PIXEL_PNG, { filename: 'drain_debris_sample.png', contentType: 'image/png' });
    expect(validUpload.status).toBe(201);
    expect(validUpload.body.data.isSimulatedInference).toBe(true);
    expect(validUpload.body.data.inferenceModeLabel).toContain('SIMULATED');
  });
});
