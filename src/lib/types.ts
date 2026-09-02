// ── MedAI Platform: Core Types ──

export interface Patient {
  id: string;
  firstName: string;
  lastName: string;
  dob: string; // ISO date
  email: string;
  phone: string;
  status: "active" | "inactive" | "on-hold" | "discharged";
  primaryPhysician: string;
  lastVisit: string; // ISO date
  conditions: string[];
  insuranceProvider: string;
  insuranceId: string;
  intakeCompleted: boolean;
  createdAt: string;
}

export interface Appointment {
  id: string;
  patientId: string;
  patientName: string;
  type: "checkup" | "follow-up" | "specialist" | "urgent" | "telehealth";
  status: "scheduled" | "checked-in" | "in-progress" | "completed" | "cancelled" | "no-show";
  date: string; // ISO date
  time: string; // HH:MM
  duration: number; // minutes
  physician: string;
  reason: string;
  notesGenerated: boolean;
  createdAt: string;
}

export interface ClinicalNote {
  id: string;
  appointmentId: string;
  patientId: string;
  patientName: string;
  date: string;
  physician: string;
  transcriptPreview: string;
  aiSummary: string;
  diagnosis: string[];
  prescriptions: string[]; // Prescription IDs
  followUpNeeded: boolean;
  followUpDate: string | null;
  status: "draft" | "reviewed" | "finalized";
  aiSafetyReview?: AiClinicalSafetyReview;
  createdAt: string;
}

export type ClinicalNoteQualityConcern =
  | "possible-omission"
  | "note-bloat"
  | "unsupported-recommendation"
  | "source-conflict";

export type ClinicalEditReviewFocus =
  | "orders"
  | "symptoms"
  | "medication-prescriptions"
  | "diagnosis-descriptions"
  | "certainty-language";

export type ClinicalSafetyReviewTaskType =
  | "verify-source-evidence"
  | "resolve-omission"
  | "confirm-medication-change"
  | "patient-safety-escalation";

export interface ClinicalSafetyReviewTask {
  taskType: ClinicalSafetyReviewTaskType;
  owner: "clinician" | "scribe-reviewer" | "care-team";
  dueBeforeSignoff: boolean;
  note: string;
}

export type ClinicalSafetyEscalationRole =
  | "attending-clinician"
  | "clinical-safety-lead"
  | "care-team";

export interface ClinicalSafetyEscalationPath {
  accountableRole: ClinicalSafetyEscalationRole;
  escalationDeadline: string;
  reason: string;
}

export type ClinicalSafetyOutcomeSignal =
  | "symptom-follow-up"
  | "care-gap-check"
  | "medication-response";

export interface ClinicalSafetyOutcomeMonitor {
  trackingSignal: ClinicalSafetyOutcomeSignal;
  owner: "clinician" | "care-team" | "quality-review";
  dueDate: string;
  expectedEvidence: string[];
  reason: string;
}

export type ClinicalMedicationReconciliationSource =
  | "patient-report"
  | "ehr-medication-list"
  | "pharmacy-record"
  | "medication-container";

export type ClinicalMedicationReconciliationOwner =
  | "clinician"
  | "pharmacist"
  | "care-team";

export interface ClinicalMedicationReconciliation {
  status: "matched" | "review-required" | "discrepancy";
  comparedSources: ClinicalMedicationReconciliationSource[];
  visualVerification: "confirmed" | "not-available" | "not-required";
  resolutionOwner: ClinicalMedicationReconciliationOwner;
  nextVerificationSource: ClinicalMedicationReconciliationSource;
  note: string;
}

interface ClinicalCriticalFactCheckBase {
  claim: string;
  sourceAnchorIndexes: number[];
  verificationStatus: "verified" | "review-required" | "missing-evidence";
  reviewer: "clinician" | "care-team";
}

export interface ClinicalMedicationFactCheck
  extends ClinicalCriticalFactCheckBase {
  factType: "medication-plan";
  medicationReconciliation: ClinicalMedicationReconciliation;
}

export interface ClinicalNonMedicationFactCheck
  extends ClinicalCriticalFactCheckBase {
  factType: "diagnostic-evidence" | "follow-up-action";
}

export type ClinicalCriticalFactCheck =
  | ClinicalMedicationFactCheck
  | ClinicalNonMedicationFactCheck;

export interface AmbientCaptureConsent {
  status: "obtained" | "declined" | "withdrawn";
  capturedAt: string | null;
  consentTouchpoint: "pre-visit" | "rooming" | "point-of-capture";
  disclosureLanguage: string;
  optOutExplained: boolean;
  captureMode: "transcript-only" | "audio-retained";
  audioRetention: "none" | "encounter-only";
  revocable: boolean;
}

export type PatientSummaryReleaseStatus =
  | "pending-clinician-review"
  | "approved-for-release"
  | "held";

export interface PatientSummaryReleaseReview {
  status: PatientSummaryReleaseStatus;
  readingLevelCheck: "within-target" | "too-complex" | "not-checked";
  instructionConsistency: "matches-clinical-note" | "review-required";
  medicalJargonFlags: string[];
  reviewer: "clinician" | "care-team";
  note: string;
}

export type ClinicalOmissionNoteCoverage = "missing" | "partial";

export interface ClinicalOmissionWatchItem {
  transcriptTimestamp: string; // HH:MM:SS
  transcriptContent: string;
  noteCoverage: ClinicalOmissionNoteCoverage;
}

export interface ClinicalOmissionScreening {
  status: "passed" | "review-required";
  coverageRate: number; // percentage of material transcript segments represented in the note
  watchItems: ClinicalOmissionWatchItem[];
}

export type ClinicalBillingReviewStatus =
  | "review-required"
  | "released-for-billing";

export type ClinicalBillingDiagnosisSupport = "supported" | "review-required";

export interface ClinicalBillingDiagnosisCheck {
  icd10Code: string;
  icd10Label: string;
  documentedSupport: ClinicalBillingDiagnosisSupport;
  note: string;
}

export interface ClinicalBillingIntegrityReview {
  status: ClinicalBillingReviewStatus;
  suggestedEmLevel: string;
  priorEmLevel: string;
  levelShift: "stable" | "increased" | "not-applicable";
  levelJustification: ClinicalBillingDiagnosisSupport;
  newDiagnosisChecks: ClinicalBillingDiagnosisCheck[];
  clinicianAttestation: "pending" | "signed";
  reviewer: "clinician" | "billing-review";
  auditReference: string;
  note: string;
}

export interface AiClinicalSafetyReview {
  riskLevel: "low" | "moderate" | "high";
  clinicianEdited: boolean;
  errorReportStatus: "not-needed" | "queued" | "reported";
  ambientCaptureConsent: AmbientCaptureConsent;
  qualityConcerns: ClinicalNoteQualityConcern[];
  editReviewFocus: ClinicalEditReviewFocus[];
  omissionScreening: ClinicalOmissionScreening;
  criticalFactChecks: ClinicalCriticalFactCheck[];
  sourceAnchors: ClinicalSourceAnchor[];
  escalationPath: ClinicalSafetyEscalationPath;
  outcomeMonitor: ClinicalSafetyOutcomeMonitor;
  patientSummaryRelease: PatientSummaryReleaseReview;
  billingIntegrityReview: ClinicalBillingIntegrityReview;
  reviewTasks: ClinicalSafetyReviewTask[];
  reviewNote: string;
}

export type ClinicalSourceAnchor =
  | ClinicalTranscriptSourceAnchor
  | ClinicalStructuredSourceAnchor
  | ClinicalMedicationContainerSourceAnchor;

export interface ClinicalTranscriptSourceAnchor {
  sourceType: "transcript";
  speaker: "patient" | "clinician" | "caregiver" | "interpreter";
  speakerAttribution: "high-confidence" | "review-required";
  timestamp: string;
  snippet: string;
}

export interface ClinicalStructuredSourceAnchor {
  sourceType: "lab-result" | "vitals";
  timestamp: string;
  snippet: string;
}

export interface ClinicalMedicationContainerSourceAnchor {
  sourceType: "medication-container";
  timestamp: string;
  snippet: string;
}

export interface IntakeForm {
  id: string;
  patientId: string;
  patientName: string;
  status: "pending" | "in-progress" | "completed" | "needs-review";
  submittedDate: string | null;
  sections: IntakeSection[];
  aiFlagged: boolean;
  flaggedItems: string[];
  createdAt: string;
}

export interface IntakeSection {
  name: string;
  label: string;
  completed: boolean;
}

export interface Prescription {
  id: string;
  patientId: string;
  patientName: string;
  medication: string;
  dosage: string;
  frequency: string;
  duration: string;
  prescribedBy: string;
  prescribedDate: string;
  status: "active" | "completed" | "discontinued";
  refillsRemaining: number;
  pharmacy: string;
  notes: string;
  createdAt: string;
}

export interface HealthcareMetricTrendPoint {
  month: string; // ISO month, e.g. "2026-06"
  value: number;
}

export interface HealthcareMetric {
  id: string;
  label: string;
  value: number;
  unit: string;
  change: number; // percentage change
  period: "today" | "week" | "month" | "year";
  trend: "up" | "down" | "stable";
  monthlyTrend?: HealthcareMetricTrendPoint[]; // month-over-month series, oldest first
  updatedAt: string;
}
