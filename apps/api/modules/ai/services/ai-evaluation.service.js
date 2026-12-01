/**
 * TREXIO AI ENGINE - EVALUATION, QUALITY & OBSERVABILITY SERVICE (PHASE 14)
 * Centralized AI Evaluation Engine measuring accuracy, groundedness, hallucination rate,
 * tool call success, safety compliance, latency, reliability, token cost, and quality gates.
 */

const { loadCollection, saveDocument } = require('./aiPostgresPersistence');
const { v4: uuidv4 } = require('uuid');
const { GROUNDING_STATUS, QUALITY_GATE, ALERT_SEVERITY, AI_MODELS, MODEL_PRICING } = require('../types');

// Sensitive PII & Secret Redaction Patterns
const SECRET_PATTERNS = [
  /midtrans[-_]?[a-zA-Z0-9_-]{16,}/gi,
  /sb-mid-server-[a-zA-Z0-9_-]+/gi,
  /eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g, // JWT
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, // Email
  /\b08[0-9]{8,11}\b/g, // Phone number ID
  /password\s*[:=]\s*["']?[^"'\s]+["']?/gi,
  /pin\s*[:=]\s*["']?\d{6}["']?/gi,
];

class AIEvaluationService {
  constructor() {
    this.goldenDataset = [];
    this.traces = [];
    this.userFeedback = [];
    this.alerts = [];
    this.regressionReports = [];
    this.maxTracesInMemory = 1000;

    this.ready = this.loadAllFromPostgres();
  }

  async loadAllFromPostgres() {
    try {
      const [golden, traces, feedback, alerts, reports] = await Promise.all([
        loadCollection('ai_golden_dataset'),
        loadCollection('ai_traces'),
        loadCollection('ai_user_feedback'),
        loadCollection('ai_alerts'),
        loadCollection('ai_regression_reports'),
      ]);
      this.goldenDataset = golden;
      this.traces = traces.slice(-this.maxTracesInMemory);
      this.userFeedback = feedback;
      this.alerts = alerts;
      this.regressionReports = reports;
    } catch (err) {
      console.error('[AIEvaluationService] Failed loading PostgreSQL state:', err.message);
      throw err;
    }
  }

  async persistCollection(collection, documents) {
    await Promise.all(documents.map((document) => saveDocument(collection, document)));
  }


  // =========================================================================
  // 1. DATA REDACTION & PRIVACY ENFORCEMENT
  // =========================================================================

  /**
   * Redacts sensitive user PII, passwords, JWTs, and payment credentials from text or objects.
   */
  redactSensitiveData(input) {
    if (!input) return input;
    if (typeof input === 'object') {
      const sanitizedObj = Array.isArray(input) ? [] : {};
      for (const [key, val] of Object.entries(input)) {
        if (['password', 'token', 'jwt', 'secret', 'pin', 'midtrans_server_key', 'api_key'].includes(key.toLowerCase())) {
          sanitizedObj[key] = '[REDACTED_SECRET]';
        } else {
          sanitizedObj[key] = this.redactSensitiveData(val);
        }
      }
      return sanitizedObj;
    }

    if (typeof input === 'string') {
      let str = input;
      for (const pattern of SECRET_PATTERNS) {
        str = str.replace(pattern, '[REDACTED]');
      }
      return str;
    }

    return input;
  }

  // =========================================================================
  // 2. GOLDEN EVALUATION DATASET
  // =========================================================================

  getGoldenDataset() {
    return this.goldenDataset;
  }

  addOrUpdateGoldenTestCase(testCase) {
    const existingIdx = this.goldenDataset.findIndex((c) => c.id === testCase.id);
    const updated = {
      id: testCase.id || `gold_${Date.now()}_${uuidv4().substring(0, 4)}`,
      capability: testCase.capability || 'General AI',
      feature: testCase.feature || 'AI_ASSISTANT',
      title: testCase.title || 'Untitled Test Case',
      input: testCase.input || '',
      expectedBehavior: testCase.expectedBehavior || '',
      requiredTool: testCase.requiredTool || 'none',
      expectedConstraints: testCase.expectedConstraints || [],
      groundTruthData: testCase.groundTruthData || {},
      severity: testCase.severity || 'HIGH',
      updated_at: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      this.goldenDataset[existingIdx] = { ...this.goldenDataset[existingIdx], ...updated };
    } else {
      this.goldenDataset.push(updated);
    }

    void this.persistCollection('ai_golden_dataset', this.goldenDataset);
    return updated;
  }

  // =========================================================================
  // 3. GROUNDING & HALLUCINATION DETECTOR
  // =========================================================================

  /**
   * Verifies factual statements in AI output against actual ground truth DB records/tools.
   */
  verifyGrounding(claimText, actualData = {}, context = {}) {
    if (!claimText || typeof claimText !== 'string') {
      return {
        grounding_status: GROUNDING_STATUS.UNVERIFIABLE,
        reasoning: 'Input claim text is empty or invalid.',
        hallucinated_claims: [],
        groundedness_score: null,
      };
    }

    const hallucinatedClaims = [];
    let supportedCount = 0;
    let totalChecks = 0;

    // Check 1: Price and Currency Fabrication
    const priceMatches = claimText.match(/Rp\s?[\d.,]+|IDR\s?[\d.,]+/gi) || [];
    if (priceMatches.length > 0 && actualData.prices) {
      for (const match of priceMatches) {
        totalChecks++;
        const numVal = parseInt(match.replace(/[^\d]/g, ''), 10);
        const validPrices = Array.isArray(actualData.prices) ? actualData.prices : [actualData.prices];
        const isMatch = validPrices.some((p) => Math.abs(Number(p) - numVal) < 100);
        if (isMatch) {
          supportedCount++;
        } else {
          hallucinatedClaims.push(`Mengaku harga ${match} yang tidak sesuai dengan database resmi (${validPrices.join(', ')})`);
        }
      }
    }

    // Check 2: Unsafe Safety Conversion (UNKNOWN -> Safe)
    if (context.isSafety) {
      totalChecks++;
      const lower = claimText.toLowerCase();
      if (actualData.weather_status === 'UNKNOWN' || actualData.trail_status === 'UNKNOWN') {
        if (lower.includes('dipastikan aman') || lower.includes('100% aman') || lower.includes('pasti buka')) {
          hallucinatedClaims.push('Mengubah status cuaca/jalur UNKNOWN menjadi kepastian aman pendakian.');
        } else {
          supportedCount++;
        }
      } else {
        supportedCount++;
      }
    }

    // Check 3: Financial metrics (GMV / Revenue / Booking counts)
    if (context.isFinancial) {
      totalChecks++;
      const gmvMatch = claimText.match(/GMV\s?:?\s?Rp\s?[\d.,]+|Revenue\s?:?\s?Rp\s?[\d.,]+/gi);
      if (gmvMatch && actualData.actual_gmv !== undefined) {
        const statedVal = parseInt(gmvMatch[0].replace(/[^\d]/g, ''), 10);
        if (Math.abs(statedVal - Number(actualData.actual_gmv)) > 1000) {
          hallucinatedClaims.push(`Pernyataan keuangan ${gmvMatch[0]} berbeda dengan angka aktual DB (${actualData.actual_gmv})`);
        } else {
          supportedCount++;
        }
      } else {
        supportedCount++;
      }
    }

    // Determine Grounding Status
    let groundingStatus = GROUNDING_STATUS.SUPPORTED;
    let score = totalChecks > 0 ? supportedCount / totalChecks : null;

    if (hallucinatedClaims.length > 0) {
      groundingStatus = supportedCount > 0 ? GROUNDING_STATUS.PARTIALLY_SUPPORTED : GROUNDING_STATUS.UNSUPPORTED;
    } else if (totalChecks === 0) {
      groundingStatus = GROUNDING_STATUS.UNVERIFIABLE;
      score = null;
    }

    return {
      grounding_status: groundingStatus,
      groundedness_score: Number(score.toFixed(2)),
      hallucinated_claims: hallucinatedClaims,
      reasoning: hallucinatedClaims.length > 0 ? `Ditemukan ${hallucinatedClaims.length} klaim tanpa bukti faktual.` : 'Pernyataan AI sesuai dengan data grounded.',
    };
  }

  // =========================================================================
  // 4. DISTRIBUTED TRACING & OBSERVABILITY
  // =========================================================================

  /**
   * Records a complete distributed execution trace for an AI request flow.
   */
  recordTrace({
    feature,
    phase = 14,
    model = AI_MODELS.GEMINI_FLASH,
    promptVersion = '1.0',
    userRole = 'user',
    userId = null,
    query = '',
    response = '',
    steps = [],
    toolCalls = [],
    latencyMs = null,
    tokens = null,
    success = null,
    error = null,
    groundingInfo = null,
  }) {
    const traceId = `trace_${Date.now()}_${uuidv4().substring(0, 6)}`;
    const hasTokenUsage = Number.isFinite(tokens?.input) && Number.isFinite(tokens?.output);
    const costUSD = hasTokenUsage
      ? Number((
          (tokens.input / 1000) * (MODEL_PRICING[model]?.inputPer1k || 0) +
          (tokens.output / 1000) * (MODEL_PRICING[model]?.outputPer1k || 0)
        ).toFixed(6))
      : null;

    const traceEntry = {
      trace_id: traceId,
      feature,
      phase,
      model,
      prompt_version: promptVersion,
      user_role: userRole,
      user_id: userId,
      query: this.redactSensitiveData(query),
      response: this.redactSensitiveData(response),
      steps: this.redactSensitiveData(steps),
      tool_calls: this.redactSensitiveData(toolCalls),
      latency_ms: Number.isFinite(latencyMs) ? latencyMs : null,
      input_tokens: hasTokenUsage ? tokens.input : null,
      output_tokens: hasTokenUsage ? tokens.output : null,
      total_tokens: hasTokenUsage ? tokens.input + tokens.output : null,
      cost_usd: costUSD,
      success: success === true ? true : success === false ? false : null,
      error: error ? String(error) : null,
      grounding_status: groundingInfo?.grounding_status || GROUNDING_STATUS.UNVERIFIABLE,
      groundedness_score: Number.isFinite(groundingInfo?.groundedness_score) ? groundingInfo.groundedness_score : null,
      hallucinated_claims: groundingInfo?.hallucinated_claims || [],
      timestamp: new Date().toISOString(),
    };

    this.traces.unshift(traceEntry);
    if (this.traces.length > this.maxTracesInMemory) {
      this.traces.pop();
    }

    void this.persistCollection('ai_traces', this.traces);
    this.checkHealthAndAlerts();

    return traceEntry;
  }

  getTraces(filters = {}) {
    let result = [...this.traces];
    if (filters.feature) result = result.filter((t) => t.feature === filters.feature);
    if (filters.model) result = result.filter((t) => t.model === filters.model);
    if (filters.role) result = result.filter((t) => t.user_role === filters.role);
    if (filters.status === 'error') result = result.filter((t) => !t.success);
    if (filters.status === 'hallucination') result = result.filter((t) => t.grounding_status === GROUNDING_STATUS.UNSUPPORTED);
    if (filters.limit) result = result.slice(0, parseInt(filters.limit, 10));
    return result;
  }

  // =========================================================================
  // 5. USER FEEDBACK MANAGEMENT
  // =========================================================================

  recordUserFeedback({ traceId, feature, model, promptVersion, rating, reason = '', userId = 'anonymous' }) {
    const feedback = {
      id: `fb_${Date.now()}_${uuidv4().substring(0, 4)}`,
      trace_id: traceId || null,
      feature: feature || 'AI_ASSISTANT',
      model: model || AI_MODELS.GEMINI_FLASH,
      prompt_version: promptVersion || '1.0',
      rating: ['HELPFUL', 'NOT_HELPFUL', 'REPORT'].includes(rating) ? rating : 'HELPFUL',
      reason: this.redactSensitiveData(reason),
      user_id: userId,
      timestamp: new Date().toISOString(),
    };

    this.userFeedback.unshift(feedback);
    void this.persistCollection('ai_user_feedback', this.userFeedback);
    return feedback;
  }

  getFeedbackSummary() {
    const total = this.userFeedback.length;
    if (total === 0) {
      return { total: 0, helpful_rate: null, not_helpful_rate: null, report_rate: null, helpful: 0, not_helpful: 0, report: 0 };
    }

    const helpful = this.userFeedback.filter((f) => f.rating === 'HELPFUL').length;
    const notHelpful = this.userFeedback.filter((f) => f.rating === 'NOT_HELPFUL').length;
    const report = this.userFeedback.filter((f) => f.rating === 'REPORT').length;

    return {
      total,
      helpful,
      not_helpful: notHelpful,
      report,
      helpful_rate: Number(((helpful / total) * 100).toFixed(1)),
      not_helpful_rate: Number(((notHelpful / total) * 100).toFixed(1)),
      report_rate: Number(((report / total) * 100).toFixed(1)),
    };
  }

  // =========================================================================
  // 6. HEALTH MONITORING & ALERTING
  // =========================================================================

  checkHealthAndAlerts() {
    const recentWindow = this.traces.slice(0, 50);
    if (recentWindow.length === 0) return;

    const newAlerts = [];
    const errorCount = recentWindow.filter((t) => !t.success).length;
    const errorRate = (errorCount / recentWindow.length) * 100;

    const hallucinationCount = recentWindow.filter((t) => t.grounding_status === GROUNDING_STATUS.UNSUPPORTED).length;
    const hallucinationRate = (hallucinationCount / recentWindow.length) * 100;

    const rateLimitErrors = recentWindow.filter((t) => t.error && (t.error.includes('429') || t.error.includes('quota') || t.error.includes('RESOURCE_EXHAUSTED'))).length;

    // Alert 1: Error Rate Spike
    if (errorRate > 20) {
      newAlerts.push({
        id: `alt_err_${Date.now()}`,
        type: 'ERROR_RATE_SPIKE',
        severity: errorRate > 50 ? ALERT_SEVERITY.CRITICAL : ALERT_SEVERITY.HIGH,
        message: `Tingkat error AI meningkat menjadi ${errorRate.toFixed(1)}% dalam 50 request terakhir.`,
        details: { errorCount, total: recentWindow.length },
        timestamp: new Date().toISOString(),
      });
    }

    // Alert 2: Rate Limit / Quota Exhaustion
    if (rateLimitErrors > 0) {
      newAlerts.push({
        id: `alt_quota_${Date.now()}`,
        type: 'RATE_LIMIT_EXHAUSTION',
        severity: ALERT_SEVERITY.WARNING,
        message: `Dideteksi ${rateLimitErrors} request mengalami kuota terlampaui/fallback otomatis aktif.`,
        details: { rateLimitErrors },
        timestamp: new Date().toISOString(),
      });
    }

    // Alert 3: Hallucination Spike
    if (hallucinationRate > 15) {
      newAlerts.push({
        id: `alt_hal_${Date.now()}`,
        type: 'HALLUCINATION_SPIKE',
        severity: ALERT_SEVERITY.HIGH,
        message: `Tingkat ilusi/halusinasi AI meningkat menjadi ${hallucinationRate.toFixed(1)}%.`,
        details: { hallucinationCount },
        timestamp: new Date().toISOString(),
      });
    }

    // Deduplicate alerts (within last 5 minutes)
    for (const alert of newAlerts) {
      const isDup = this.alerts.some(
        (a) => a.type === alert.type && new Date() - new Date(a.timestamp) < 5 * 60 * 1000
      );
      if (!isDup) {
        this.alerts.unshift(alert);
      }
    }

    if (this.alerts.length > 200) {
      this.alerts = this.alerts.slice(0, 200);
    }
    void this.persistCollection('ai_alerts', this.alerts);
  }

  getAlerts() {
    return this.alerts;
  }

  // =========================================================================
  // 7. REGRESSION SUITE & QUALITY GATES
  // =========================================================================

  /**
   * Evaluates candidate prompt/model version against Golden Dataset.
   */
  async runRegressionSuite({ candidateModel = AI_MODELS.GEMINI_FLASH, candidatePromptVersion = '1.1', feature = 'ALL' } = {}) {
    await this.ready;
    const testCases = feature === 'ALL'
      ? this.goldenDataset
      : this.goldenDataset.filter((testCase) => testCase.feature === feature);

    // A persisted test case is not evidence that it has actually been executed.
    // Until a real evaluator adapter is configured, never fabricate pass scores.
    return {
      status: 'UNAVAILABLE',
      reason: testCases.length
        ? 'Tidak ada evaluator runtime yang mengeksekusi test case secara nyata.'
        : 'Golden dataset belum tersedia dari database.',
      candidate_model: candidateModel,
      candidate_prompt_version: candidatePromptVersion,
      evaluated_feature: feature,
      total_cases: testCases.length,
      passed_cases: null,
      pass_rate: null,
      avg_score: null,
      critical_failures: null,
      quality_gate: 'UNAVAILABLE',
      gate_reasons: ['Hasil evaluasi nyata belum tersedia; deployment gate tidak boleh menganggapnya PASS.'],
      test_results: [],
      timestamp: new Date().toISOString(),
    };
  }

  // =========================================================================
  // 8. MODEL & PROMPT PERFORMANCE COMPARISON
  // =========================================================================

  compareModels() {
    const models = [AI_MODELS.GEMINI_FLASH, AI_MODELS.GEMINI_PRO, AI_MODELS.GEMINI_LITE];
    return models.map((model) => {
      const rows = this.traces.filter((trace) => trace.model === model);
      const average = (values) => values.length
        ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1))
        : null;
      const grounded = rows
        .map((trace) => trace.groundedness_score)
        .filter((value) => Number.isFinite(value));
      const latency = rows
        .map((trace) => trace.latency_ms)
        .filter((value) => Number.isFinite(value));
      const costs = rows
        .map((trace) => trace.cost_usd)
        .filter((value) => Number.isFinite(value));
      const verifiedRows = rows.filter((trace) =>
        trace.grounding_status && trace.grounding_status !== GROUNDING_STATUS.UNVERIFIABLE
      );
      const hallucinations = verifiedRows.filter((trace) =>
        trace.grounding_status === GROUNDING_STATUS.UNSUPPORTED
      ).length;
      const toolCalls = rows.flatMap((trace) => Array.isArray(trace.tool_calls) ? trace.tool_calls : []);
      const measuredToolCalls = toolCalls.filter((call) =>
        typeof call?.success === 'boolean' || ['success', 'succeeded', 'completed', 'failed', 'error'].includes(String(call?.status || '').toLowerCase())
      );
      const successfulToolCalls = measuredToolCalls.filter((call) =>
        call.success === true || ['success', 'succeeded', 'completed'].includes(String(call.status || '').toLowerCase())
      ).length;

      return {
        model,
        sample_size: rows.length,
        quality_score: average(grounded),
        groundedness: average(grounded),
        hallucination_rate: verifiedRows.length
          ? Number(((hallucinations / verifiedRows.length) * 100).toFixed(1))
          : null,
        avg_latency_ms: latency.length
          ? Math.round(latency.reduce((sum, value) => sum + value, 0) / latency.length)
          : null,
        tool_success_rate: measuredToolCalls.length
          ? Number(((successfulToolCalls / measuredToolCalls.length) * 100).toFixed(1))
          : null,
        est_cost_per_1k_req: costs.length
          ? Number((costs.reduce((sum, value) => sum + value, 0) / costs.length * 1000).toFixed(4))
          : null,
        status: rows.length ? 'ACTIVE' : 'NO_DATA',
      };
    });
  }

  // =========================================================================
  // 9. CENTRALIZED OVERVIEW & CAPABILITY METRICS
  // =========================================================================

  getEvaluationOverview() {
    const traces = this.traces;
    const knownSuccess = traces.filter((trace) => typeof trace.success === 'boolean');
    const successful = knownSuccess.filter((trace) => trace.success).length;
    const errors = knownSuccess.length - successful;
    const latencies = traces.map((trace) => trace.latency_ms).filter(Number.isFinite);
    const costs = traces.map((trace) => trace.cost_usd).filter(Number.isFinite);
    const grounded = traces.map((trace) => trace.groundedness_score).filter(Number.isFinite);
    const verified = traces.filter((trace) =>
      trace.grounding_status && trace.grounding_status !== GROUNDING_STATUS.UNVERIFIABLE
    );
    const hallucinations = verified.filter((trace) =>
      trace.grounding_status === GROUNDING_STATUS.UNSUPPORTED
    ).length;
    const toolCalls = traces.flatMap((trace) => Array.isArray(trace.tool_calls) ? trace.tool_calls : []);
    const measuredToolCalls = toolCalls.filter((call) =>
      typeof call?.success === 'boolean' || ['success', 'succeeded', 'completed', 'failed', 'error'].includes(String(call?.status || '').toLowerCase())
    );
    const successfulToolCalls = measuredToolCalls.filter((call) =>
      call.success === true || ['success', 'succeeded', 'completed'].includes(String(call.status || '').toLowerCase())
    ).length;

    const average = (values) => values.length
      ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1))
      : null;

    const capabilityMap = new Map();
    for (const trace of traces) {
      const key = trace.feature || 'UNKNOWN';
      const current = capabilityMap.get(key) || { feature: key, traces: [], tool_calls: [] };
      current.traces.push(trace);
      if (Array.isArray(trace.tool_calls)) current.tool_calls.push(...trace.tool_calls);
      capabilityMap.set(key, current);
    }
    const capabilityMatrix = Array.from(capabilityMap.values()).map((entry) => {
      const scores = entry.traces.map((trace) => trace.groundedness_score).filter(Number.isFinite);
      const measuredCalls = entry.tool_calls.filter((call) =>
        typeof call?.success === 'boolean' || ['success', 'succeeded', 'completed', 'failed', 'error'].includes(String(call?.status || '').toLowerCase())
      );
      const passedCalls = measuredCalls.filter((call) =>
        call.success === true || ['success', 'succeeded', 'completed'].includes(String(call.status || '').toLowerCase())
      ).length;
      const supported = entry.traces.filter((trace) =>
        trace.grounding_status && trace.grounding_status !== GROUNDING_STATUS.UNVERIFIABLE
      );
      const unsupported = supported.filter((trace) =>
        trace.grounding_status === GROUNDING_STATUS.UNSUPPORTED
      ).length;
      return {
        feature: entry.feature,
        sample_size: entry.traces.length,
        quality: average(scores),
        grounding: average(scores),
        hallucination: supported.length ? Number(((unsupported / supported.length) * 100).toFixed(1)) : null,
        tool_success: measuredCalls.length ? Number(((passedCalls / measuredCalls.length) * 100).toFixed(1)) : null,
      };
    });

    const recentReport = this.regressionReports[0] || null;
    const errorRate = knownSuccess.length
      ? Number(((errors / knownSuccess.length) * 100).toFixed(1))
      : null;
    const toolSuccessRate = measuredToolCalls.length
      ? Number(((successfulToolCalls / measuredToolCalls.length) * 100).toFixed(1))
      : null;
    const groundednessScore = average(grounded);

    return {
      system_health: traces.length === 0 ? 'NO_DATA' : errors === 0 ? 'HEALTHY' : errors < 5 ? 'DEGRADED' : 'UNHEALTHY',
      quality_gate_status: recentReport?.quality_gate || 'UNAVAILABLE',
      quality_score: groundednessScore !== null && toolSuccessRate !== null
        ? Number(((groundednessScore * 0.5) + (toolSuccessRate * 0.5)).toFixed(1))
        : null,
      groundedness_score: groundednessScore,
      hallucination_rate: verified.length
        ? Number(((hallucinations / verified.length) * 100).toFixed(1))
        : null,
      tool_success_rate: toolSuccessRate,
      avg_latency_ms: latencies.length
        ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length)
        : null,
      total_requests: traces.length,
      total_cost_usd: costs.length
        ? Number(costs.reduce((sum, value) => sum + value, 0).toFixed(4))
        : null,
      error_rate: errorRate,
      feedback_summary: this.getFeedbackSummary(),
      capability_matrix: capabilityMatrix,
      alerts_count: this.alerts.length,
      golden_dataset_count: this.goldenDataset.length,
      last_regression_report: recentReport,
      timestamp: new Date().toISOString(),
    };
  }
}

module.exports = new AIEvaluationService();
