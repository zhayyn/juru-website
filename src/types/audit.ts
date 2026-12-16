export type AuditCategory = 'umum' | 'peradilan_agama' | 'peradilan_umum';

export type AuditStrategy = 'COMBINED' | 'MOBILE' | 'DESKTOP';

export interface WafProtectionSignal {
  detected: boolean;
  provider: string | null;
  blockedProbe: boolean;
  bonusPoints: number;
  reason: string;
}

export interface DeviceScoreSnapshot {
  performance: number | null;
  accessibility: number | null;
  bestPractices: number | null;
  seo: number | null;
  overall: number | null;
  renderTimeMs: number | null;
  lcpMs: number | null;
  fcpMs: number | null;
  clsNum: number | null;
  tbtMs: number | null;
  speedIndex: string;
  source: 'pagespeed' | 'server_probe' | 'lighthouse_local';
}

export interface DualDeviceScores {
  mobile: DeviceScoreSnapshot;
  desktop: DeviceScoreSnapshot;
  combinedMethod: 'weighted_60_40' | 'mobile_only' | 'desktop_only' | 'unavailable';
}

export type CourtType = 'PA' | 'PTA' | 'MS' | 'PN' | 'PT';

export interface CourtDirectoryEntry {
  name: string;
  domain: string;
  type: CourtType;
  city: string;
  province: string;
  category: 'peradilan_agama' | 'peradilan_umum';
  score?: number | null;
  grade?: GradeLetter | null;
}

export interface DailyQuotaStatus {
  used: number;
  limit: number;
  remaining: number;
  limitReached: boolean;
  resetAt: string;
  timeZone: string;
  servedFromLastResult?: boolean;
}

export interface ContentVerificationResult {
  status: CheckStatus;
  evidenceUrl?: string;
  httpStatus?: number | null;
  discoveryLayer?: 'homepage_link' | 'sitemap' | 'fallback_path' | 'homepage_section';
  contentKind?: 'html' | 'pdf' | 'external' | 'none';
  textLength?: number;
  value?: string | null;
}

export type IndicatorStatus = 'Terpenuhi' | 'Sebagian' | 'Tidak Ditemukan' | 'Belum Diverifikasi';

export type PillarId = 'performance' | 'accessibility' | 'bestPractices' | 'seo' | 'security' | 'publicService';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'na';

export type GradeLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface ScoreCheck {
  id: string;
  status: CheckStatus;
  points: number | null;
  maxPoints: number;
  value?: string | number | boolean | null;
  evidenceUrl?: string;
}

export interface ScorePillar {
  id: PillarId;
  weight: number;
  score: number | null;
  checks: ScoreCheck[];
}

export interface Scorecard {
  version: 'juru-score-v2';
  category: AuditCategory;
  total: number | null;
  grade: GradeLetter | null;
  coverage: number;
  complete: boolean;
  normalizedByWaf?: boolean;
  pillars: ScorePillar[];
}

export type AuditStepId = 'resolve' | 'fetch' | 'security' | 'content' | 'lighthouse' | 'score' | 'save';

export type AuditErrorCode =
  | 'invalid_input'
  | 'rate_limited'
  | 'busy'
  | 'daily_quota'
  | 'target_failed'
  | 'host_forbidden'
  | 'cross_origin'
  | 'server_error';

export interface RankingPosition {
  rank: number;
  total: number;
  month: string;
}

export type AuditStreamEvent =
  | { type: 'step'; step: AuditStepId; status: 'running' | 'done' | 'skipped' | 'failed'; progress?: number; data?: Record<string, unknown> }
  | { type: 'report'; report: AuditReport; cached?: boolean; quota?: DailyQuotaStatus; rankingPosition?: RankingPosition | null }
  | { type: 'error'; code: AuditErrorCode; error: string }
  | { type: 'ping' };

export interface ChecklistEvidence { source: 'html' | 'headers' | 'lighthouse'; url: string; detail: string }

export interface ChecklistSummary {
  total: number; automatic: number; partial: number; manual: number;
  withEvidence: number; coveragePercent: number;
  statusCounts: Record<IndicatorStatus, number>; checkedAt?: string;
}

export interface SubIndicatorResult {
  id: string;
  name: string;
  status: IndicatorStatus;
  note: string;
  score: number | null;
  maxScore: number;
  evidence?: ChecklistEvidence[];
  checkMode?: 'automatic' | 'partial' | 'manual';
  ruleVersion?: string;
}

export interface PillarScore {
  id: string;
  name: string;
  weight: number; // e.g. 0.4, 0.3
  score: number | null; // null = belum diukur, bukan nol
  weightedContribution: number | null;
  summary: string;
  indicators: SubIndicatorResult[];
}

export interface FieldExperienceMetrics {
  inpMs: number | null;
  inpCategory: 'FAST' | 'AVERAGE' | 'SLOW' | null;
  lcpMs: number | null;
  clsNum: number | null;
  scope: 'page' | 'origin';
}

export interface PageSpeedMetrics {
  performanceScore: number | null;
  accessibilityScore: number | null;
  bestPracticesScore: number | null;
  seoScore: number | null;
  lcp: string;
  fcp: string;
  cls: string;
  tbt: string;
  speedIndex: string;
  lcpMs: number | null;
  fcpMs: number | null;
  clsNum: number | null;
  tbtMs: number | null;
  totalByteWeight?: number | null;
  fieldMetrics?: FieldExperienceMetrics | null;
  source: 'pagespeed' | 'server_probe' | 'lighthouse_local';
  lighthouseVersion?: string;
  measuredAt?: string;
  requestedUrl?: string;
  finalUrl?: string;
  fetchWarning?: string;
}

export interface ModernWebSignals {
  hasLangAttribute: boolean;
  hasMainLandmark: boolean;
  hasColorSchemeMeta: boolean;
  unverifiedExternalAssets: number;
  prefixedMaskWithoutStandard: boolean;
}

export interface TechnicalSignals {
  httpsValid: boolean;
  statusCode: number | null;
  title: string | null;
  hasViewportMeta: boolean;
  securityHeaders: {
    hsts: boolean;
    xFrameOptions: boolean;
    xContentTypeOptions: boolean;
    csp: boolean;
  };
  responseTimeMs: number | null;
  modernWeb?: ModernWebSignals;
  headerValues?: {
    hsts?: string;
    csp?: string;
    cspReportOnly?: string;
    xContentTypeOptions?: string;
    xFrameOptions?: string;
    referrerPolicy?: string;
    permissionsPolicy?: string;
    server?: string;
    xPoweredBy?: string;
    xGenerator?: string;
    accessControlAllowOrigin?: string;
    accessControlAllowCredentials?: string;
    crossOriginOpenerPolicy?: string;
    crossOriginResourcePolicy?: string;
  };
  metaDescription?: string | null;
  wafProtection?: WafProtectionSignal;
}

export interface AuditFinding {
  area: string;
  severity: 'Tinggi' | 'Sedang' | 'Rendah';
  issue: string;
  recommendation: string;
}

export interface ImprovementAction extends AuditFinding {
  id: string;
  source: 'Pengukuran' | 'Indikator' | 'AI — perlu konfirmasi';
  verification: string;
}


export interface GroundingSource {
  title: string;
  uri: string;
}

export interface TlsDiagnostic {
  protocol: string | null;
  authorized: boolean;
  issuer: string | null;
  validTo: string | null;
  daysRemaining: number | null;
}

export interface RobotsDiagnostic {
  status: number | null;
  present: boolean;
  allowsAll: boolean | null;
  sitemapCount: number;
}

export interface SitemapDiagnostic {
  status: number | null;
  present: boolean;
  urlCount: number | null;
}

export interface TransportDiagnostic {
  httpVersion: 'HTTP/3' | 'HTTP/2' | 'HTTP/1.1' | null;
  alpnProtocol: string | null;
  altSvcHttp3: boolean;
  compression: 'br' | 'zstd' | 'gzip' | 'deflate' | 'none' | null;
}

export interface CookieHygieneDiagnostic {
  count: number;
  secureCount: number;
  httpOnlyCount: number;
  sameSiteCount: number;
  allHardened: boolean | null;
}

export interface LlmsTxtDiagnostic {
  status: number | null;
  present: boolean;
  bytes: number | null;
}

export interface SecurityTxtDiagnostic {
  status: number | null;
  present: boolean;
  hasContact: boolean;
}

export type SecuritySeverity = 'Kritis' | 'Tinggi' | 'Sedang' | 'Rendah' | 'Info';

export type SecurityFindingCategory =
  | 'malware'
  | 'headers'
  | 'cors_cookies'
  | 'transport_content'
  | 'info_leak'
  | 'supply_chain';

export type SecurityPriorityBucket = 'immediate' | 'short_term' | 'hardening';

export type SecurityRiskLevel = 'safe' | 'attention' | 'high' | 'critical';

export interface SecurityAuditFinding {
  id: string;
  category: SecurityFindingCategory;
  severity: SecuritySeverity;
  priorityBucket: SecurityPriorityBucket;
  title: string;
  titleEn: string;
  evidence: string;
  evidenceEn: string;
  impact: string;
  impactEn: string;
  remediation: string;
  remediationEn: string;
  verification: string;
  verificationEn: string;
  configSnippet?: string;
  standardRef: string;
}

export interface PassiveSecurityAudit {
  version: 'passive-sec-v1';
  mode: 'passive';
  inspectedHtml: boolean;
  wafRestricted: boolean;
  riskLevel: SecurityRiskLevel;
  malwareStatus: 'clean_passive' | 'suspicious' | 'not_inspected';
  counts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
  };
  detectedStack: string[];
  findings: SecurityAuditFinding[];
  nextStepsSummary: string;
  nextStepsSummaryEn: string;
  disclaimer: string;
  disclaimerEn: string;
}

export interface DomDiagnostics {
  htmlBytes: number;
  canonicalUrl: string | null;
  h1Count: number;
  imagesTotal: number;
  imagesMissingAlt: number;
  modernImageCount?: number;
  legacyImageCount?: number;
  externalScripts: number;
  stylesheets: number;
  openGraph: {
    title: boolean;
    description: boolean;
    image: boolean;
    url: boolean;
  };
  twitterCard: boolean;
  structuredDataTypes: string[];
  faviconPresent: boolean;
}

export interface DeepDiagnostics {
  tls: TlsDiagnostic | null;
  httpRedirectsToHttps: boolean | null;
  robots: RobotsDiagnostic;
  sitemap: SitemapDiagnostic;
  dom: DomDiagnostics | null;
  transport?: TransportDiagnostic;
  cookieHygiene?: CookieHygieneDiagnostic | null;
  llmsTxt?: LlmsTxtDiagnostic;
  securityTxt?: SecurityTxtDiagnostic;
}

export interface PublicAppConfig {
  adsense: {
    enabled: boolean;
    clientId: string | null;
    autoAds: boolean;
    slots: {
      top: string | null;
      report: string | null;
      ranking: string | null;
      footer: string | null;
    };
  };
  contactEmail: string | null;
  publicReportsEnabled: boolean;
}

export interface AuditReport {
  id: string;
  url: string;
  domain: string;
  siteName: string;
  category: AuditCategory;
  strategy: AuditStrategy;
  auditedAt: string;
  totalScore: number | null;
  methodology?: string;
  rankingEligible?: boolean;
  rankingReason?: string;
  measurementCoverage?: number;
  aiStatus?: string;
  grade: string;
  pillarScores: PillarScore[];
  pageSpeed: PageSpeedMetrics;
  technicalSignals: TechnicalSignals;
  findings: AuditFinding[];
  executiveSummary: string;
  groundingSources: GroundingSource[];
  cloudSynced: boolean;
  cloudSyncError?: string;
  checklistVersion?: string;
  checklistSummary?: ChecklistSummary;
  scorecard?: Scorecard;
  deepDiagnostics?: DeepDiagnostics;
  deviceScores?: DualDeviceScores;
  renderTimeMs?: number | null;
  securityAudit?: PassiveSecurityAudit;
  storage?: { status: 'saved' | 'failed' | 'disabled'; backend?: 'sqlite'; message?: string };

}

export interface WebsiteRanking {
  id?: string;
  domain: string;
  site_name: string;
  category: AuditCategory;
  total_score: number;
  score_delta: number;
  grade: string;
  audit_count: number;
  last_audited_at: string;
  pillar_scores: Record<string, number> | PillarScore[];
  findings_summary: string;
}

export interface AuditHistoryEntry {
  id: string;
  domain: string;
  site_name?: string;
  category: AuditCategory;
  total_score: number;
  grade: string;
  pillar_scores: Record<string, number> | PillarScore[];
  findings_summary: string;
  audited_at: string;
}
