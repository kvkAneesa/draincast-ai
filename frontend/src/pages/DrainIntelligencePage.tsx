import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Activity,
  Cpu,
  WifiOff,
  Sliders,
  AlertTriangle,
  CheckCircle2,
  Radio,
  Save,
  Info,
} from 'lucide-react';
import { api, getApiErrorMessage } from '../services/api';
import { getSocket } from '../services/socket';
import { useDataMode } from '../contexts/DataModeContext';
import { useAuth } from '../contexts/AuthContext';
import { DrainAsset } from '../types';
import { PageHeader, LoadingState, ErrorBanner } from '../components/common/StateBlocks';
import { ConnectivityBadge, ProvenanceBadge, RiskBadge } from '../components/common/Badges';

export function DrainIntelligencePage() {
  const { dataMode } = useDataMode();
  const { hasRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [drains, setDrains] = useState<DrainAsset[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>(searchParams.get('drain') || '');
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Calibration & threshold edit state
  const [mountHeight, setMountHeight] = useState(150);
  const [warnCm, setWarnCm] = useState(95);
  const [critCm, setCritCm] = useState(125);
  const [rainDry, setRainDry] = useState(4095);
  const [rainWet, setRainWet] = useState(800);
  const [savingCal, setSavingCal] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const canConfigure = hasRole('SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'TECHNICAL_OPERATOR');

  const loadDrains = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/drains', { params: { dataMode } });
      const list: DrainAsset[] = res.data.data || [];
      setDrains(list);
      if (list.length > 0 && (!selectedCode || !list.some((d) => d.drainId === selectedCode))) {
        setSelectedCode(list[0].drainId);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch drainage nodes.'));
    } finally {
      setLoading(false);
    }
  }, [dataMode, selectedCode]);

  const loadDetail = useCallback(async (code: string) => {
    if (!code) return;
    try {
      const res = await api.get(`/drains/${code}`);
      const d = res.data.data;
      setDetail(d);
      setWarnCm(d.drain.warningLevelCm);
      setCritCm(d.drain.criticalLevelCm);
      if (d.device?.calibration) {
        setMountHeight(d.device.calibration.sensorMountHeightCm);
        setRainDry(d.device.calibration.rainDryBaseline);
        setRainWet(d.device.calibration.rainWetBaseline);
      }
    } catch {
      setDetail(null);
    }
  }, []);

  useEffect(() => {
    loadDrains();
  }, [loadDrains]);

  useEffect(() => {
    if (selectedCode) {
      loadDetail(selectedCode);
      setSearchParams({ drain: selectedCode });
    }
  }, [selectedCode, loadDetail, setSearchParams]);

  useEffect(() => {
    const sock = getSocket();
    setSocketConnected(sock.connected);
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    const onReading = (payload: any) => {
      if (!selectedCode || payload.drainCode === selectedCode) {
        loadDetail(selectedCode);
      }
    };

    sock.on('connect', onConnect);
    sock.on('disconnect', onDisconnect);
    sock.on('sensor:reading', onReading);
    sock.on('device:heartbeat', onReading);
    if (selectedCode) sock.emit('subscribe:drain', selectedCode);

    return () => {
      sock.off('connect', onConnect);
      sock.off('disconnect', onDisconnect);
      sock.off('sensor:reading', onReading);
      sock.off('device:heartbeat', onReading);
      if (selectedCode) sock.emit('unsubscribe:drain', selectedCode);
    };
  }, [selectedCode, loadDetail]);

  const saveCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.drain) return;
    setSavingCal(true);
    setSaveMsg(null);
    try {
      await api.patch(`/drains/${detail.drain.drainId}`, {
        warningLevelCm: Number(warnCm),
        criticalLevelCm: Number(critCm),
      });
      if (detail.device?.id) {
        await api.patch(`/devices/${detail.device.id}`, {
          calibration: {
            sensorMountHeightCm: Number(mountHeight),
            rainDryBaseline: Number(rainDry),
            rainWetBaseline: Number(rainWet),
          },
        });
      }
      setSaveMsg('Calibration & alert thresholds saved and audit-logged.');
      await loadDetail(detail.drain.drainId);
    } catch (err) {
      setSaveMsg(getApiErrorMessage(err, 'Failed to save calibration settings.'));
    } finally {
      setSavingCal(false);
    }
  };

  const chartData = (detail?.recentReadings || []).map((r: any) => ({
    time: new Date(r.recordedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    waterDepthCm: r.derivedWaterDepthCm,
    fillPercent: r.waterFillPercent,
    rainRaw: r.rainSensorRaw,
    anomaly: r.anomalyFlag,
  }));

  const latestReading = detail?.recentReadings?.[detail.recentReadings.length - 1] || null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Drain Intelligence & ESP32 Telemetry"
        subtitle="Calibrated ultrasonic depth derivation, moisture indicators, anomaly baselines, and device health."
        actions={
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold">
            <Radio className={`h-3.5 w-3.5 ${socketConnected ? 'text-[#16A36A]' : 'text-slate-400'}`} />
            Socket.IO: {socketConnected ? 'Live Connected' : 'Standby'}
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadDrains} />}

      {loading ? (
        <LoadingState message="Loading drain telemetry directory..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Asset Directory */}
          <div className="lg:col-span-4 xl:col-span-3 space-y-2.5">
            {drains.map((d) => (
              <button
                key={d.drainId}
                onClick={() => setSelectedCode(d.drainId)}
                className={`w-full text-left dc-card p-3.5 transition-all ${
                  selectedCode === d.drainId
                    ? 'ring-2 ring-[#1769AA] border-[#1769AA]'
                    : 'hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#1769AA]">{d.drainId}</span>
                  <ConnectivityBadge status={d.connectivity} />
                </div>
                <div className="mt-1 text-xs font-semibold text-[#102A43] line-clamp-1">{d.name}</div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                  <RiskBadge category={d.latestRiskCategory} score={d.latestRiskScore} />
                  <ProvenanceBadge provenance={d.provenance} />
                </div>
              </button>
            ))}
          </div>

          {/* Right Sensor Workspace */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-5">
            {!detail ? (
              <LoadingState message="Select a drainage asset to inspect sensor telemetry..." />
            ) : (
              <>
                {/* Offline / Insufficient Data Safeguard Banners */}
                {detail.offlineBanner && (
                  <div className="flex items-center gap-3 rounded-xl border border-[#DC4545]/40 bg-red-50 px-4 py-3 text-xs font-semibold text-[#991B1B]">
                    <WifiOff className="h-4 w-4 shrink-0" />
                    <span>{detail.offlineBanner} — Live telemetry halted until ESP32 reconnects.</span>
                  </div>
                )}

                {detail.drain.latestRiskCategory === 'INSUFFICIENT_DATA' && (
                  <div className="flex items-center gap-3 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-xs font-semibold text-slate-800">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-slate-600" />
                    <span>INSUFFICIENT DATA FOR RISK ASSESSMENT — Waiting for authenticated sensor packets.</span>
                  </div>
                )}

                {/* Sensor Telemetry Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="dc-card p-4">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">Derived Water Depth</div>
                    <div className="mt-1.5 text-2xl font-bold font-mono text-[#102A43]">
                      {latestReading ? `${latestReading.derivedWaterDepthCm} cm` : '—'}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {latestReading
                        ? `${latestReading.waterFillPercent}% of ${detail.drain.depthCm}cm (raw dist: ${latestReading.waterLevelDistanceCm}cm)`
                        : 'No reading available'}
                    </div>
                  </div>

                  <div className="dc-card p-4">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">Rain Moisture Sensor</div>
                    <div className="mt-1.5 text-xl font-bold font-mono text-[#0D9488]">
                      {latestReading ? latestReading.rainIndicatorLevel.replace(/_/g, ' ') : '—'}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {latestReading
                        ? `Raw ADC: ${latestReading.rainSensorRaw} (uncalibrated proxy)`
                        : 'No reading available'}
                    </div>
                  </div>

                  <div className="dc-card p-4">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">Behaviour Status</div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-sm font-bold">
                      {latestReading?.anomalyFlag ? (
                        <span className="text-[#DC4545] flex items-center gap-1">
                          <AlertTriangle className="h-4 w-4" /> ABNORMAL
                        </span>
                      ) : latestReading ? (
                        <span className="text-[#16A36A] flex items-center gap-1">
                          <CheckCircle2 className="h-4 w-4" /> NORMAL
                        </span>
                      ) : (
                        <span className="text-slate-400">NO DATA</span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 line-clamp-2">
                      {latestReading?.anomalyReason || 'Within expected drainage baseline'}
                    </div>
                  </div>

                  <div className="dc-card p-4">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">ESP32 Hardware</div>
                    <div className="mt-1.5 font-mono text-sm font-bold text-[#102A43]">
                      {detail.device?.deviceId || 'Unassigned'}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {detail.device
                        ? `${detail.device.hardwareType} · FW ${detail.device.firmwareVersion}`
                        : 'No device linked'}
                    </div>
                  </div>
                </div>

                {/* Historical Graph */}
                <div className="dc-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-sm font-bold text-[#102A43] flex items-center gap-2">
                        <Activity className="h-4 w-4 text-[#1769AA]" /> Historical Water Depth &amp; Thresholds
                      </h2>
                      <p className="text-xs text-slate-500">
                        Warning threshold: {detail.drain.warningLevelCm} cm &middot; Critical threshold:{' '}
                        {detail.drain.criticalLevelCm} cm
                      </p>
                    </div>
                    <ProvenanceBadge provenance={detail.drain.provenance} />
                  </div>
                  <div className="h-64 w-full">
                    {chartData.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">
                        No historical readings recorded for this device yet.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#64748B' }} />
                          <YAxis domain={[0, detail.drain.depthCm]} unit="cm" tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <ReferenceLine
                            y={detail.drain.warningLevelCm}
                            stroke="#E9A23B"
                            strokeDasharray="4 4"
                            label={{ value: 'Warning', fill: '#9A5B06', fontSize: 10 }}
                          />
                          <ReferenceLine
                            y={detail.drain.criticalLevelCm}
                            stroke="#DC4545"
                            strokeDasharray="4 4"
                            label={{ value: 'Critical', fill: '#B42323', fontSize: 10 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="waterDepthCm"
                            name="Water Depth (cm)"
                            stroke="#1769AA"
                            strokeWidth={2.5}
                            dot={{ r: 3 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {/* Measurement Methodology & Calibration Form */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                  <div className="dc-card p-5 xl:col-span-5 space-y-3">
                    <h3 className="text-sm font-bold text-[#102A43] flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-[#0D9488]" /> Measurement &amp; Calibration Method
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {detail.device?.calibration?.measurementMethodNote ||
                        'Ultrasonic sensor distance is converted using sensor mount height. Rain ADC values are uncalibrated moisture proxies.'}
                    </p>
                    <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 text-[11px] text-[#102A43] space-y-1">
                      <div className="font-semibold flex items-center gap-1">
                        <Info className="h-3.5 w-3.5 text-[#1769AA]" /> Engineering Safeguards
                      </div>
                      <p>&bull; Raw JSN-SR04T ultrasonic distance is NOT assumed to equal water depth.</p>
                      <p>&bull; Raw rain sensor analog ADC (0–4095) is NOT reported as rainfall in mm.</p>
                      <p>&bull; ESP32 Echo pin requires a 5V-to-3.3V voltage divider or level shifter.</p>
                    </div>
                  </div>

                  <form onSubmit={saveCalibration} className="dc-card p-5 xl:col-span-7 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#102A43] flex items-center gap-2">
                        <Sliders className="h-4 w-4 text-[#1769AA]" /> Threshold &amp; Calibration Settings
                      </h3>
                      {!canConfigure && (
                        <span className="text-[11px] text-slate-500">Read-only for your role</span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="dc-label">Mount Height (cm)</label>
                        <input
                          type="number"
                          value={mountHeight}
                          onChange={(e) => setMountHeight(Number(e.target.value))}
                          disabled={!canConfigure}
                          className="dc-input font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="dc-label">Warning Depth (cm)</label>
                        <input
                          type="number"
                          value={warnCm}
                          onChange={(e) => setWarnCm(Number(e.target.value))}
                          disabled={!canConfigure}
                          className="dc-input font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="dc-label">Critical Depth (cm)</label>
                        <input
                          type="number"
                          value={critCm}
                          onChange={(e) => setCritCm(Number(e.target.value))}
                          disabled={!canConfigure}
                          className="dc-input font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="dc-label">Rain Dry ADC</label>
                        <input
                          type="number"
                          value={rainDry}
                          onChange={(e) => setRainDry(Number(e.target.value))}
                          disabled={!canConfigure}
                          className="dc-input font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="dc-label">Rain Wet ADC</label>
                        <input
                          type="number"
                          value={rainWet}
                          onChange={(e) => setRainWet(Number(e.target.value))}
                          disabled={!canConfigure}
                          className="dc-input font-mono text-xs"
                        />
                      </div>
                    </div>
                    {saveMsg && <p className="text-xs font-medium text-[#0D9488]">{saveMsg}</p>}
                    {canConfigure && (
                      <button type="submit" disabled={savingCal} className="dc-btn-primary text-xs">
                        <Save className="h-3.5 w-3.5" /> {savingCal ? 'Saving...' : 'Save Calibration'}
                      </button>
                    )}
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
