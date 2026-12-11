import React, { useEffect, useState } from 'react';
import { Bot, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { api, getApiErrorMessage } from '../services/api';
import { useDataMode } from '../contexts/DataModeContext';
import { DrainAsset } from '../types';
import { PageHeader, ErrorBanner } from '../components/common/StateBlocks';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  mode?: string;
  disclaimer?: string;
  timestamp: string;
}

const SUGGESTED_PROMPTS = [
  'Explain the prototype risk score formula and INSUFFICIENT_DATA handling.',
  'Summarise current unresolved alerts and offline ESP32 devices.',
  'How are JSN-SR04T ultrasonic and rain sensor values calibrated?',
  'Walk me through the municipal field inspection workflow.',
];

export function AIAssistantPage() {
  const { dataMode } = useDataMode();
  const [drains, setDrains] = useState<DrainAsset[]>([]);
  const [focusedDrain, setFocusedDrain] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Welcome to the DRAINCAST AI Contextual Assistant. I explain risk-score factor contributions, current alert summaries, ESP32 sensor calibration, and municipal inspection procedures using live database context. I operate strictly in read-only advisory mode.',
      mode: 'RULE_BASED_DEMO_ADAPTER',
      disclaimer: 'Provider-independent adapter — never fabricates live telemetry or executes privileged admin actions.',
      timestamp: new Date().toISOString(),
    },
  ]);

  useEffect(() => {
    api
      .get('/drains', { params: { dataMode } })
      .then((res) => setDrains(res.data.data || []))
      .catch(() => {});
  }, [dataMode]);

  const sendQuestion = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed) return;
    setError(null);
    setQuestion('');
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: trimmed, timestamp: new Date().toISOString() },
    ]);
    setLoading(true);
    try {
      const res = await api.post('/ai/assistant', {
        question: trimmed,
        drainCode: focusedDrain || undefined,
      });
      const reply = res.data.data;
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: reply.answer,
          mode: reply.mode,
          disclaimer: reply.disclaimer,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Assistant query failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="DRAINCAST AI Assistant"
        subtitle="Contextual operational guidance grounded in verified platform telemetry, risk contributions, and workflows."
        actions={
          <select
            aria-label="Focus assistant on specific drain"
            value={focusedDrain}
            onChange={(e) => setFocusedDrain(e.target.value)}
            className="dc-input w-auto py-1.5 text-xs"
          >
            <option value="">Context: Entire Network</option>
            {drains.map((d) => (
              <option key={d.drainId} value={d.drainId}>
                Focus: {d.drainId} ({d.latestRiskCategory})
              </option>
            ))}
          </select>
        }
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-2.5 text-xs text-[#102A43]">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#1769AA] mt-0.5" />
        <span>
          <strong>Guardrail &amp; Adapter Notice:</strong> Uses a provider-independent adapter (transparent
          rule-based mode when no external API key is configured). Read-only: cannot execute privileged administrative actions.
        </span>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="dc-card flex flex-col h-[560px] overflow-hidden">
        {/* Chat Stream */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#1769AA] text-white'
                    : 'bg-slate-50 border border-slate-200 text-[#102A43]'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#0D9488]">
                    <Bot className="h-3.5 w-3.5" /> DRAINCAST AI &middot;{' '}
                    <span className="font-mono">{m.mode || 'ADAPTER'}</span>
                  </div>
                )}
                <p className="whitespace-pre-line">{m.text}</p>
                {m.disclaimer && (
                  <p className="mt-2 pt-2 border-t border-slate-200/80 text-[10px] text-slate-500">
                    {m.disclaimer}
                  </p>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="text-xs text-slate-500 italic">Analysing current platform context...</div>
          )}
        </div>

        {/* Suggested Prompts */}
        <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 flex flex-wrap gap-1.5">
          {SUGGESTED_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => sendQuestion(p)}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-[#102A43] hover:border-[#1769AA] hover:text-[#1769AA]"
            >
              <Sparkles className="h-3 w-3 text-[#16B8C4]" /> {p}
            </button>
          ))}
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(question);
          }}
          className="border-t border-slate-200 p-3 bg-white flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about risk factors, alerts, sensor calibration, or inspection steps..."
            className="dc-input text-xs"
          />
          <button type="submit" disabled={loading || !question.trim()} className="dc-btn-primary text-xs shrink-0">
            <Send className="h-3.5 w-3.5" /> Ask
          </button>
        </form>
      </div>
    </div>
  );
}
