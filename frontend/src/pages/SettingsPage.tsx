import React, { useEffect, useState, useCallback } from 'react';
import { User, Cpu, MapPin, Sliders, RotateCcw, Copy, Check, Shield } from 'lucide-react';
import { api, getApiErrorMessage } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { PageHeader, ErrorBanner, LoadingState } from '../components/common/StateBlocks';

export function SettingsPage() {
  const { user, refreshUser, hasRole } = useAuth();
  const isAdmin = hasRole('SUPER_ADMIN', 'MUNICIPAL_ADMIN');
  const canManageInfra = hasRole('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'TECHNICAL_OPERATOR');

  const [settings, setSettings] = useState<any[]>([]);
  const [sysInfo, setSysInfo] = useState<any>(null);
  const [drains, setDrains] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Profile
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileDept, setProfileDept] = useState(user?.department || '');

  // Risk Weights
  const [weights, setWeights] = useState({ W: 0.3, D: 0.25, Rf: 0.2, H: 0.15, C: 0.1 });

  // Register Drain
  const [drainForm, setDrainForm] = useState({
    drainId: '',
    name: '',
    zone: '',
    ward: '',
    address: '',
    latitude: '12.9716',
    longitude: '77.5946',
    depthCm: '150',
  });

  // Register ESP32 Device
  const [deviceForm, setDeviceForm] = useState({
    deviceId: '',
    name: '',
    hardwareType: 'ESP32_DEVKIT_V1',
    drainCode: '',
  });
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [setRes, drainRes] = await Promise.all([api.get('/settings'), api.get('/drains')]);
      const list = setRes.data.data.settings || [];
      setSettings(list);
      setSysInfo(setRes.data.data.systemInfo);
      setDrains(drainRes.data.data || []);

      const rw = list.find((s: any) => s.key === 'risk_weights');
      if (rw?.value) setWeights(rw.value);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load settings.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.patch('/users/me', { name: profileName, department: profileDept });
      await refreshUser();
      setNotice('Profile updated successfully.');
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const saveRiskWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.patch('/settings/risk_weights', { value: weights });
      setNotice('Risk model weights updated and logged.');
      await loadSettings();
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const registerDrain = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.post('/drains', {
        ...drainForm,
        latitude: Number(drainForm.latitude),
        longitude: Number(drainForm.longitude),
        depthCm: Number(drainForm.depthCm),
        coordinateProvenance: 'CONFIGURED_FIELD_COORDINATES',
      });
      setNotice(`Drainage asset ${drainForm.drainId.toUpperCase()} registered.`);
      setDrainForm({
        drainId: '',
        name: '',
        zone: '',
        ward: '',
        address: '',
        latitude: '12.9716',
        longitude: '77.5946',
        depthCm: '150',
      });
      await loadSettings();
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const registerDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreatedKey(null);
    try {
      const res = await api.post('/devices', deviceForm);
      setCreatedKey(res.data.data.oneTimeApiKey);
      setNotice(`ESP32 Device ${res.data.data.deviceId} registered. Copy the one-time API key below.`);
      setDeviceForm({ deviceId: '', name: '', hardwareType: 'ESP32_DEVKIT_V1', drainCode: '' });
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const resetDemoData = async () => {
    setError(null);
    setNotice(null);
    try {
      await api.post('/settings/reset-demo');
      setNotice('Demo dataset reset cleanly. Production records were preserved untouched.');
      await loadSettings();
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const copyKey = () => {
    if (!createdKey) return;
    navigator.clipboard.writeText(createdKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Settings & Provisioning"
        subtitle="Manage user profile, ESP32 sensor registration, drainage assets, risk weights, and demo controls."
      />

      {error && <ErrorBanner message={error} />}
      {notice && (
        <div className="rounded-xl border border-[#16A36A]/40 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          {notice}
        </div>
      )}

      {loading ? (
        <LoadingState message="Loading platform configuration..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Profile */}
          <form onSubmit={saveProfile} className="dc-card p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#102A43] flex items-center gap-2">
              <User className="h-4 w-4 text-[#1769AA]" /> User Profile &amp; Role
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="dc-label">Full Name</label>
                <input value={profileName} onChange={(e) => setProfileName(e.target.value)} className="dc-input" />
              </div>
              <div>
                <label className="dc-label">Department</label>
                <input value={profileDept} onChange={(e) => setProfileDept(e.target.value)} className="dc-input" />
              </div>
            </div>
            <div className="text-xs text-slate-600 flex items-center gap-2">
              <Shield className="h-3.5 w-3.5 text-[#0D9488]" /> Assigned Role:{' '}
              <span className="font-mono font-bold text-[#102A43]">{user?.role}</span>
            </div>
            <button type="submit" className="dc-btn-primary text-xs">
              Save Profile
            </button>
          </form>

          {/* System Information & Demo Reset */}
          <div className="dc-card p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#102A43]">System Information &amp; Demo Controls</h2>
            {sysInfo && (
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
                  <div className="text-[10px] uppercase text-slate-500">Platform</div>
                  <div className="font-bold text-[#102A43]">{sysInfo.platformName} v{sysInfo.version}</div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
                  <div className="text-[10px] uppercase text-slate-500">Team</div>
                  <div className="font-bold text-[#1769AA]">{sysInfo.teamName}</div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
                  <div className="text-[10px] uppercase text-slate-500">Database Mode</div>
                  <div className="font-mono font-semibold text-[#102A43]">{sysInfo.databaseMode}</div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-200/70">
                  <div className="text-[10px] uppercase text-slate-500">Demo Mode</div>
                  <div className="font-mono font-semibold text-[#102A43]">
                    {sysInfo.demoModeEnabled ? 'ENABLED' : 'DISABLED'}
                  </div>
                </div>
              </div>
            )}
            {isAdmin && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-600">Reset only DEMO_SIMULATED records (keeps production data).</span>
                <button type="button" onClick={resetDemoData} className="dc-btn-secondary text-xs">
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Demo Data
                </button>
              </div>
            )}
          </div>

          {/* ESP32 Device Registration */}
          {canManageInfra && (
            <form onSubmit={registerDevice} className="dc-card p-5 space-y-4">
              <h2 className="text-sm font-bold text-[#102A43] flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#0D9488]" /> Register ESP32 Sensor Node
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="dc-label">Device ID</label>
                  <input
                    required
                    placeholder="DRAIN-ESP32-010"
                    value={deviceForm.deviceId}
                    onChange={(e) => setDeviceForm({ ...deviceForm, deviceId: e.target.value })}
                    className="dc-input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="dc-label">Hardware Board</label>
                  <select
                    value={deviceForm.hardwareType}
                    onChange={(e) => setDeviceForm({ ...deviceForm, hardwareType: e.target.value })}
                    className="dc-input text-xs"
                  >
                    <option value="ESP32_DEVKIT_V1">ESP32 DevKit V1</option>
                    <option value="ESP32_S3">ESP32-S3</option>
                  </select>
                </div>
                <div>
                  <label className="dc-label">Friendly Name</label>
                  <input
                    required
                    placeholder="Zone North Culvert Sensor"
                    value={deviceForm.name}
                    onChange={(e) => setDeviceForm({ ...deviceForm, name: e.target.value })}
                    className="dc-input text-xs"
                  />
                </div>
                <div>
                  <label className="dc-label">Link to Drain</label>
                  <select
                    value={deviceForm.drainCode}
                    onChange={(e) => setDeviceForm({ ...deviceForm, drainCode: e.target.value })}
                    className="dc-input text-xs"
                  >
                    <option value="">-- Optional Drain --</option>
                    {drains.map((d) => (
                      <option key={d.drainId} value={d.drainId}>
                        {d.drainId}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {createdKey && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs space-y-1.5">
                  <div className="font-bold text-amber-950">One-Time ESP32 API Key (Copy Now):</div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded bg-white px-2 py-1 font-mono text-[11px] break-all border border-amber-200">
                      {createdKey}
                    </code>
                    <button type="button" onClick={copyKey} className="dc-btn-secondary py-1 px-2 text-xs">
                      {copied ? <Check className="h-3.5 w-3.5 text-[#16A36A]" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              )}
              <button type="submit" className="dc-btn-primary text-xs">
                Provision ESP32 &amp; Generate API Key
              </button>
            </form>
          )}

          {/* Register Drainage Asset */}
          {canManageInfra && (
            <form onSubmit={registerDrain} className="dc-card p-5 space-y-4">
              <h2 className="text-sm font-bold text-[#102A43] flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#1769AA]" /> Register Drainage Asset
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="dc-label">Drain ID</label>
                  <input
                    required
                    placeholder="DRN-CITY-001"
                    value={drainForm.drainId}
                    onChange={(e) => setDrainForm({ ...drainForm, drainId: e.target.value })}
                    className="dc-input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="dc-label">Depth (cm)</label>
                  <input
                    required
                    type="number"
                    value={drainForm.depthCm}
                    onChange={(e) => setDrainForm({ ...drainForm, depthCm: e.target.value })}
                    className="dc-input font-mono text-xs"
                  />
                </div>
                <div className="col-span-2">
                  <label className="dc-label">Location Name</label>
                  <input
                    required
                    placeholder="Sector 4 Main Stormwater Culvert"
                    value={drainForm.name}
                    onChange={(e) => setDrainForm({ ...drainForm, name: e.target.value })}
                    className="dc-input text-xs"
                  />
                </div>
                <div>
                  <label className="dc-label">Zone</label>
                  <input
                    required
                    placeholder="Zone North"
                    value={drainForm.zone}
                    onChange={(e) => setDrainForm({ ...drainForm, zone: e.target.value })}
                    className="dc-input text-xs"
                  />
                </div>
                <div>
                  <label className="dc-label">Ward</label>
                  <input
                    required
                    placeholder="Ward 12"
                    value={drainForm.ward}
                    onChange={(e) => setDrainForm({ ...drainForm, ward: e.target.value })}
                    className="dc-input text-xs"
                  />
                </div>
                <div className="col-span-2">
                  <label className="dc-label">Address</label>
                  <input
                    required
                    placeholder="Street / intersection"
                    value={drainForm.address}
                    onChange={(e) => setDrainForm({ ...drainForm, address: e.target.value })}
                    className="dc-input text-xs"
                  />
                </div>
                <div>
                  <label className="dc-label">Latitude</label>
                  <input
                    required
                    type="number"
                    step="any"
                    value={drainForm.latitude}
                    onChange={(e) => setDrainForm({ ...drainForm, latitude: e.target.value })}
                    className="dc-input font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="dc-label">Longitude</label>
                  <input
                    required
                    type="number"
                    step="any"
                    value={drainForm.longitude}
                    onChange={(e) => setDrainForm({ ...drainForm, longitude: e.target.value })}
                    className="dc-input font-mono text-xs"
                  />
                </div>
              </div>
              <button type="submit" className="dc-btn-primary text-xs">
                Register Field Asset
              </button>
            </form>
          )}

          {/* Configurable Risk Weights */}
          {isAdmin && (
            <form onSubmit={saveRiskWeights} className="dc-card p-5 lg:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#102A43] flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-[#1769AA]" /> Explainable Risk Model Weights (Must Sum to 1.00)
                </h2>
                <span className="font-mono text-xs font-semibold text-slate-600">
                  Sum:{' '}
                  {(
                    Number(weights.W) +
                    Number(weights.D) +
                    Number(weights.Rf) +
                    Number(weights.H) +
                    Number(weights.C)
                  ).toFixed(2)}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {(['W', 'D', 'Rf', 'H', 'C'] as const).map((k) => (
                  <div key={k}>
                    <label className="dc-label">Weight {k}</label>
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="1"
                      value={weights[k]}
                      onChange={(e) => setWeights({ ...weights, [k]: Number(e.target.value) })}
                      className="dc-input font-mono text-xs"
                    />
                  </div>
                ))}
              </div>
              <button type="submit" className="dc-btn-primary text-xs">
                Save Risk Weights
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
