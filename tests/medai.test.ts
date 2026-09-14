import { describe, it, expect } from "vitest";
import {
  patients,
  appointments,
  clinicalNotes,
  intakeForms,
  prescriptions,
  metrics,
} from "@/lib/demo-data";
import type {
  Patient,
  Appointment,
  ClinicalNote,
  IntakeForm,
  Prescription,
  HealthcareMetric,
  ClinicalMedicationFactCheck,
} from "@/lib/types";

// 1. Patient count
describe("Patient Data", () => {
  it("should have exactly 12 patients", () => {
    expect(patients).toHaveLength(12);
  });

  it("should have at least 8 active patients", () => {
    const active = patients.filter((p: Patient) => p.status === "active");
    expect(active.length).toBeGreaterThanOrEqual(8);
  });

  it("every patient should have a valid email and phone", () => {
    for (const p of patients) {
      expect(p.email).toMatch(/^[\w.+-]+@[\w-]+\.[\w.]+$/);
      expect(p.phone).toMatch(/^555-/);
    }
  });
});

// 2. Appointment validation
describe("Appointment Data", () => {
  it("should have exactly 15 appointments", () => {
    expect(appointments).toHaveLength(15);
  });

  it("should have at least 6 appointments for 2026-06-09", () => {
    const today = appointments.filter(
      (a: Appointment) => a.date === "2026-06-09"
    );
    expect(today.length).toBeGreaterThanOrEqual(6);
  });

  it("every appointment should reference a valid patient", () => {
    const patientIds = new Set(patients.map((p: Patient) => p.id));
    for (const a of appointments) {
      expect(patientIds.has(a.patientId)).toBe(true);
    }
  });
});

// 3. Clinical notes
describe("Clinical Notes", () => {
  it("should have exactly 10 clinical notes", () => {
    expect(clinicalNotes).toHaveLength(10);
  });

  it("every clinical note should have a non-empty AI summary", () => {
    for (const n of clinicalNotes) {
      expect(n.aiSummary.length).toBeGreaterThan(20);
    }
  });

  it("finalized notes should outnumber draft notes", () => {
    const finalized = clinicalNotes.filter(
      (n: ClinicalNote) => n.status === "finalized"
    ).length;
    const drafts = clinicalNotes.filter(
      (n: ClinicalNote) => n.status === "draft"
    ).length;
    expect(finalized).toBeGreaterThan(drafts);
  });

  it("draft notes with safety risk should require anchored clinician review", () => {
    const riskReviews = clinicalNotes.flatMap((n: ClinicalNote) =>
      n.aiSafetyReview ? [{ status: n.status, ...n.aiSafetyReview }] : []
    );

    expect(riskReviews.length).toBeGreaterThanOrEqual(2);
    for (const review of riskReviews) {
      expect(review.status).toBe("draft");
      expect(review.clinicianEdited).toBe(false);
      expect(review.errorReportStatus).toBe("queued");
      expect(review.sourceAnchors.length).toBeGreaterThanOrEqual(2);
      expect(review.reviewNote).toMatch(/clinician|sign-off|verification/i);
    }
  });

  it("every draft note should carry an AI safety review before clinician sign-off", () => {
    const draftNotes = clinicalNotes.filter(
      (n: ClinicalNote) => n.status === "draft"
    );
    expect(draftNotes.length).toBeGreaterThanOrEqual(3);
    for (const note of draftNotes) {
      expect(note.aiSafetyReview).toBeDefined();
      expect(note.aiSafetyReview!.riskLevel).toMatch(/low|moderate|high/);
      expect(note.aiSafetyReview!.clinicianEdited).toBe(false);
      expect(note.aiSafetyReview!.sourceAnchors.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("records revocable consent before ambient capture without retaining audio", () => {
    const riskReviews = clinicalNotes.flatMap((n: ClinicalNote) =>
      n.aiSafetyReview ? [n.aiSafetyReview] : []
    );

    for (const review of riskReviews) {
      const consent = review.ambientCaptureConsent;

      expect(consent.status).toBe("obtained");
      expect(consent.capturedAt).toMatch(
        /^2026-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
      );
      expect(["pre-visit", "rooming", "point-of-capture"]).toContain(
        consent.consentTouchpoint
      );
      expect(consent.disclosureLanguage.length).toBeGreaterThan(2);
      expect(consent.optOutExplained).toBe(true);
      expect(consent.captureMode).toBe("transcript-only");
      expect(consent.audioRetention).toBe("none");
      expect(consent.revocable).toBe(true);
    }
  });

  it("AI safety anchors should preserve source provenance for audit review", () => {
    const riskReviews = clinicalNotes.flatMap((n: ClinicalNote) =>
      n.aiSafetyReview ? [n.aiSafetyReview] : []
    );

    for (const review of riskReviews) {
      for (const anchor of review.sourceAnchors) {
        expect(["transcript", "lab-result", "vitals", "medication-container"]).toContain(anchor.sourceType);
        expect(anchor.timestamp.length).toBeGreaterThanOrEqual(5);
        expect(anchor.snippet.length).toBeGreaterThan(20);
        if (anchor.sourceType === "transcript") {
          expect(anchor.timestamp).toMatch(/^\d{2}:\d{2}:\d{2}$/);
          expect(anchor.speaker).toMatch(/patient|clinician|caregiver|interpreter/);
          expect(anchor.speakerAttribution).toMatch(
            /high-confidence|review-required/
          );
        } else {
          expect("speaker" in anchor).toBe(false);
          expect("speakerAttribution" in anchor).toBe(false);
        }
      }
    }
  });

  it("keeps uncertain speaker attribution in the pre-signoff review queue", () => {
    const notesWithAttributionFlags = clinicalNotes.filter((note: ClinicalNote) =>
      note.aiSafetyReview?.sourceAnchors.some(
        (anchor) =>
          anchor.sourceType === "transcript" &&
          anchor.speakerAttribution === "review-required"
      )
    );

    expect(notesWithAttributionFlags.length).toBeGreaterThanOrEqual(1);
    for (const note of notesWithAttributionFlags) {
      expect(note.status).toBe("draft");
      expect(
        note.aiSafetyReview!.reviewTasks.some(
          (task) => task.taskType === "verify-source-evidence"
        )
      ).toBe(true);
    }
  });

  it("AI safety reviews should label ambient-scribe note quality concerns", () => {
    const riskReviews = clinicalNotes.flatMap((n: ClinicalNote) =>
      n.aiSafetyReview ? [n.aiSafetyReview] : []
    );
    const concerns = riskReviews.flatMap((review) => review.qualityConcerns);

    expect(concerns).toContain("possible-omission");
    expect(concerns).toContain("note-bloat");
    expect(concerns).toContain("unsupported-recommendation");

    for (const review of riskReviews) {
      expect(review.qualityConcerns.length).toBeGreaterThan(0);
      for (const concern of review.qualityConcerns) {
        expect([
          "possible-omission",
          "note-bloat",
          "unsupported-recommendation",
          "source-conflict",
        ]).toContain(concern);
      }
    }
  });

  it("surfaces high-value clinical edit categories for targeted review", () => {
    const riskReviews = clinicalNotes.flatMap((n: ClinicalNote) =>
      n.aiSafetyReview ? [n.aiSafetyReview] : []
    );
    const focusCategories = new Set<string>();

    for (const review of riskReviews) {
      expect(review.editReviewFocus.length).toBeGreaterThanOrEqual(2);
      expect(new Set(review.editReviewFocus).size).toBe(
        review.editReviewFocus.length
      );
      for (const focus of review.editReviewFocus) {
        expect([
          "orders",
          "symptoms",
          "medication-prescriptions",
          "diagnosis-descriptions",
          "certainty-language",
        ]).toContain(focus);
        focusCategories.add(focus);
      }
    }

    expect(focusCategories).toEqual(
      new Set([
        "orders",
        "symptoms",
        "medication-prescriptions",
        "diagnosis-descriptions",
        "certainty-language",
      ])
    );
  });

  it("AI safety reviews should carry pre-signoff review tasks", () => {
    const riskReviews = clinicalNotes.flatMap((n: ClinicalNote) =>
      n.aiSafetyReview ? [n.aiSafetyReview] : []
    );

    for (const review of riskReviews) {
      expect(review.reviewTasks.length).toBeGreaterThanOrEqual(2);
      expect(review.reviewTasks.some((task) => task.owner === "clinician")).toBe(
        true
      );
      for (const task of review.reviewTasks) {
        expect([
          "verify-source-evidence",
          "resolve-omission",
          "confirm-medication-change",
          "patient-safety-escalation",
        ]).toContain(task.taskType);
        expect(["clinician", "scribe-reviewer", "care-team"]).toContain(
          task.owner
        );
        expect(task.dueBeforeSignoff).toBe(true);
        expect(task.note.length).toBeGreaterThan(50);
      }
    }
  });

  it("high-risk safety reviews should surface patient-safety escalation tasks", () => {
    const highRiskNotes = clinicalNotes.filter(
      (n: ClinicalNote) => n.aiSafetyReview?.riskLevel === "high"
    );

    expect(highRiskNotes.length).toBeGreaterThanOrEqual(1);
    for (const note of highRiskNotes) {
      const taskTypes = note.aiSafetyReview!.reviewTasks.map(
        (task) => task.taskType
      );
      expect(taskTypes).toContain("patient-safety-escalation");
      expect(taskTypes).toContain("confirm-medication-change");
    }
  });

  it("routes AI documentation risks to accountable escalation paths", () => {
    const riskReviews = clinicalNotes.flatMap((n: ClinicalNote) =>
      n.aiSafetyReview ? [n.aiSafetyReview] : []
    );

    expect(riskReviews.length).toBeGreaterThanOrEqual(3);
    for (const review of riskReviews) {
      expect(review.escalationPath.reason.length).toBeGreaterThan(70);
      expect(review.escalationPath.escalationDeadline).toMatch(
        /^2026-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/
      );
      expect([
        "attending-clinician",
        "clinical-safety-lead",
        "care-team",
      ]).toContain(review.escalationPath.accountableRole);

      if (review.riskLevel === "high") {
        expect(review.escalationPath.accountableRole).not.toBe(
          "attending-clinician"
        );
      }
    }
  });

  it("ties AI note reviews to patient-centered outcome monitoring", () => {
    const riskNotes = clinicalNotes.filter(
      (n: ClinicalNote) => n.aiSafetyReview
    );

    expect(riskNotes.length).toBeGreaterThanOrEqual(3);
    for (const note of riskNotes) {
      const monitor = note.aiSafetyReview!.outcomeMonitor;

      expect([
        "symptom-follow-up",
        "care-gap-check",
        "medication-response",
      ]).toContain(monitor.trackingSignal);
      expect(["clinician", "care-team", "quality-review"]).toContain(
        monitor.owner
      );
      expect(monitor.dueDate).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(monitor.expectedEvidence.length).toBeGreaterThanOrEqual(2);
      expect(monitor.reason).toMatch(/patient|outcome|follow-up|symptom/i);

      for (const evidence of monitor.expectedEvidence) {
        expect(evidence.length).toBeGreaterThan(55);
      }

      if (note.aiSafetyReview!.riskLevel === "high") {
        expect(monitor.owner).not.toBe("quality-review");
      }
    }
  });

  it("maps high-impact clinical facts to concrete source anchors", () => {
    const riskNotes = clinicalNotes.filter(
      (n: ClinicalNote) => n.aiSafetyReview
    );
    const verificationStates = new Set<string>();

    for (const note of riskNotes) {
      const review = note.aiSafetyReview!;
      expect(review.criticalFactChecks.length).toBeGreaterThanOrEqual(2);

      for (const check of review.criticalFactChecks) {
        expect([
          "medication-plan",
          "diagnostic-evidence",
          "follow-up-action",
        ]).toContain(check.factType);
        expect(check.claim.length).toBeGreaterThan(35);
        if (check.verificationStatus === "missing-evidence") {
          expect(check.sourceAnchorIndexes).toHaveLength(0);
        } else {
          expect(check.sourceAnchorIndexes.length).toBeGreaterThanOrEqual(1);
        }
        expect(["clinician", "care-team"]).toContain(check.reviewer);
        verificationStates.add(check.verificationStatus);

        for (const anchorIndex of check.sourceAnchorIndexes) {
          expect(Number.isInteger(anchorIndex)).toBe(true);
          expect(anchorIndex).toBeGreaterThanOrEqual(0);
          expect(anchorIndex).toBeLessThan(review.sourceAnchors.length);
        }
      }
    }

    expect(verificationStates).toEqual(
      new Set(["verified", "review-required", "missing-evidence"])
    );
  });

  it("reconciles medication plans across conversational and structured sources", () => {
    const medicationPlans = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks
        .filter((check) => check.factType === "medication-plan")
        .map((check) => ({ note, check })) ?? []
    );
    const statuses = new Set<string>();

    expect(medicationPlans.length).toBeGreaterThanOrEqual(2);
    for (const { check } of medicationPlans) {
      const reconciliation = check.medicationReconciliation;

      expect(reconciliation.comparedSources).toContain("patient-report");
      expect(reconciliation.comparedSources).toContain("ehr-medication-list");
      expect(["matched", "review-required", "discrepancy"]).toContain(
        reconciliation.status
      );
      expect(["confirmed", "not-available", "not-required"]).toContain(
        reconciliation.visualVerification
      );
      expect(reconciliation.note.length).toBeGreaterThan(100);
      statuses.add(reconciliation.status);
    }

    expect(statuses).toEqual(new Set(["matched", "review-required", "discrepancy"]));
  });

  it("links confirmed medication reconciliation to captured container evidence", () => {
    const visualMedicationPlans = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks
        .filter(
          (check): check is ClinicalMedicationFactCheck =>
            check.factType === "medication-plan" &&
            check.medicationReconciliation.visualVerification === "confirmed"
        )
        .map((check) => ({ note, check })) ?? []
    );

    expect(visualMedicationPlans.length).toBeGreaterThanOrEqual(1);
    for (const { note, check } of visualMedicationPlans) {
      const review = note.aiSafetyReview!;
      const linkedAnchors = check.sourceAnchorIndexes.map(
        (index) => review.sourceAnchors[index]
      );

      expect(note.status).toBe("draft");
      expect(check.medicationReconciliation.status).toBe("matched");
      expect(check.medicationReconciliation.comparedSources).toContain(
        "medication-container"
      );
      expect(
        linkedAnchors.some(
          (anchor) => anchor?.sourceType === "medication-container"
        )
      ).toBe(true);
    }
  });

  it("keeps unresolved medication reconciliation before sign-off", () => {
    const unresolvedMedicationPlans = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks
        .filter(
          (check): check is ClinicalMedicationFactCheck =>
            check.factType === "medication-plan" &&
            check.medicationReconciliation.status !== "matched"
        )
        .map((check) => ({ note, check })) ?? []
    );

    expect(unresolvedMedicationPlans.length).toBeGreaterThanOrEqual(2);
    for (const { note, check } of unresolvedMedicationPlans) {
      expect(note.status).toBe("draft");
      expect(check.medicationReconciliation.visualVerification).toBe(
        "not-available"
      );
      expect(
        note.aiSafetyReview!.reviewTasks.some(
          (task) => task.taskType === "confirm-medication-change"
        )
      ).toBe(true);
    }
  });

  it("assigns unresolved medication reconciliation to a named resolution path", () => {
    const unresolvedMedicationPlans = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks
        .filter(
          (check): check is ClinicalMedicationFactCheck =>
            check.factType === "medication-plan" &&
            check.medicationReconciliation.status !== "matched"
        )
        .map((check) => ({ note, check })) ?? []
    );
    const owners = new Set<string>();
    const nextSources = new Set<string>();

    expect(unresolvedMedicationPlans.length).toBeGreaterThanOrEqual(2);
    for (const { check } of unresolvedMedicationPlans) {
      const reconciliation = check.medicationReconciliation;

      expect(["clinician", "pharmacist", "care-team"]).toContain(
        reconciliation.resolutionOwner
      );
      expect([
        "patient-report",
        "ehr-medication-list",
        "pharmacy-record",
        "medication-container",
      ]).toContain(reconciliation.nextVerificationSource);
      expect(reconciliation.comparedSources).not.toContain(
        reconciliation.nextVerificationSource
      );
      owners.add(reconciliation.resolutionOwner);
      nextSources.add(reconciliation.nextVerificationSource);
    }

    expect([...owners]).toContain("pharmacist");
    expect([...nextSources]).toEqual(
      expect.arrayContaining(["medication-container", "pharmacy-record"])
    );
  });

  it("requires unresolved medication plans to name a new verification source", () => {
    const medicationPlans = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks
        .filter((check): check is ClinicalMedicationFactCheck =>
          check.factType === "medication-plan"
        )
        .map((check) => check.medicationReconciliation) ?? []
    );

    expect(medicationPlans.length).toBeGreaterThanOrEqual(2);
    for (const reconciliation of medicationPlans) {
      expect(reconciliation.comparedSources).toContain("patient-report");
      expect(reconciliation.comparedSources).toContain("ehr-medication-list");
      if (reconciliation.status !== "matched") {
        expect(reconciliation.comparedSources).not.toContain(
          reconciliation.nextVerificationSource
        );
      }
    }
  });

  it("keeps source disagreements blocked from clinician sign-off", () => {
    const discrepancyPlans = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks
        .filter((check): check is ClinicalMedicationFactCheck =>
          check.factType === "medication-plan" &&
          check.medicationReconciliation.status === "discrepancy"
        )
        .map((check) => ({ note, check })) ?? []
    );

    expect(discrepancyPlans.length).toBeGreaterThanOrEqual(1);
    for (const { note, check } of discrepancyPlans) {
      expect(note.status).toBe("draft");
      expect(check.verificationStatus).toBe("review-required");
      expect(check.medicationReconciliation.visualVerification).toBe(
        "not-available"
      );
      expect(
        note.aiSafetyReview!.reviewTasks.some(
          (task) => task.taskType === "confirm-medication-change"
        )
      ).toBe(true);
    }
  });

  it("keeps unresolved medication and follow-up claims before sign-off", () => {
    const unresolvedClaims = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks
        .filter(
          (check) =>
            check.verificationStatus !== "verified" &&
            ["medication-plan", "follow-up-action"].includes(check.factType)
        )
        .map((check) => ({ note, check })) ?? []
    );

    expect(unresolvedClaims.length).toBeGreaterThanOrEqual(3);
    for (const { note, check } of unresolvedClaims) {
      expect(note.status).toBe("draft");
      const taskTypes = note.aiSafetyReview!.reviewTasks.map(
        (task) => task.taskType
      );
      expect(taskTypes).toContain(
        check.factType === "medication-plan"
          ? "confirm-medication-change"
          : "resolve-omission"
      );
    }
  });

  it("routes unsupported critical claims without fabricated source links", () => {
    const missingEvidenceClaims = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks
        .filter((check) => check.verificationStatus === "missing-evidence")
        .map((check) => ({ note, check })) ?? []
    );

    expect(missingEvidenceClaims.length).toBeGreaterThanOrEqual(1);
    for (const { note, check } of missingEvidenceClaims) {
      expect(note.status).toBe("draft");
      expect(check.sourceAnchorIndexes).toHaveLength(0);
      expect(
        note.aiSafetyReview!.reviewTasks.some(
          (task) => task.taskType === "resolve-omission"
        )
      ).toBe(true);
    }
  });
  it("gates patient-facing after-visit summaries on clinician review", () => {
    const riskNotes = clinicalNotes.filter(
      (n: ClinicalNote) => n.aiSafetyReview
    );

    expect(riskNotes.length).toBeGreaterThanOrEqual(3);
    for (const note of riskNotes) {
      const release = note.aiSafetyReview!.patientSummaryRelease;

      expect([
        "pending-clinician-review",
        "approved-for-release",
        "held",
      ]).toContain(release.status);
      expect(["within-target", "too-complex", "not-checked"]).toContain(
        release.readingLevelCheck
      );
      expect(["matches-clinical-note", "review-required"]).toContain(
        release.instructionConsistency
      );
      expect(["clinician", "care-team"]).toContain(release.reviewer);
      expect(release.note.length).toBeGreaterThan(60);
      for (const flag of release.medicalJargonFlags) {
        expect(flag.length).toBeGreaterThanOrEqual(3);
      }

      // Unsigned drafts must never release patient-facing summaries
      if (note.status === "draft") {
        expect(release.status).not.toBe("approved-for-release");
      }
    }
  });

  it("keeps unresolved patient summaries out of portal release", () => {
    const unresolvedSummaries = clinicalNotes.filter((note: ClinicalNote) => {
      const release = note.aiSafetyReview?.patientSummaryRelease;
      return (
        release &&
        (release.status === "held" ||
          release.instructionConsistency === "review-required" ||
          release.readingLevelCheck !== "within-target")
      );
    });

    expect(unresolvedSummaries.length).toBeGreaterThanOrEqual(2);
    for (const note of unresolvedSummaries) {
      const release = note.aiSafetyReview!.patientSummaryRelease;
      expect(note.status).toBe("draft");
      expect(release.status).not.toBe("approved-for-release");
      // Unresolved instruction or readability states name concrete jargon to fix
      expect(release.medicalJargonFlags.length).toBeGreaterThanOrEqual(1);
    }

    // Non-vacuous held fixture: at least one summary is fully blocked from release
    const heldSummaries = clinicalNotes.filter(
      (note: ClinicalNote) =>
        note.aiSafetyReview?.patientSummaryRelease.status === "held"
    );
    expect(heldSummaries.length).toBeGreaterThanOrEqual(1);
    for (const note of heldSummaries) {
      expect(note.aiSafetyReview!.patientSummaryRelease.readingLevelCheck).toBe(
        "too-complex"
      );
    }
  });

  it("screens generated notes against transcript coverage for omission gaps", () => {
    const riskNotes = clinicalNotes.filter((n: ClinicalNote) => n.aiSafetyReview);
    expect(riskNotes.length).toBeGreaterThanOrEqual(3);
    const coverageTypes = new Set<string>();

    for (const note of riskNotes) {
      const screening = note.aiSafetyReview!.omissionScreening;
      expect(screening.coverageRate).toBeGreaterThanOrEqual(0);
      expect(screening.coverageRate).toBeLessThanOrEqual(100);
      expect(["passed", "review-required"]).toContain(screening.status);
      expect(screening.watchItems.length === 0).toBe(
        screening.status === "passed"
      );
      for (const item of screening.watchItems) {
        expect(item.transcriptTimestamp).toMatch(/^\d{2}:\d{2}:\d{2}$/);
        expect(item.transcriptContent.length).toBeGreaterThan(20);
        expect(["missing", "partial"]).toContain(item.noteCoverage);
        coverageTypes.add(item.noteCoverage);
      }
    }

    expect(coverageTypes).toEqual(new Set(["missing", "partial"]));
  });

  it("keeps notes with uncovered transcript content in the omission review queue", () => {
    const notesWithOmissions = clinicalNotes.filter((note: ClinicalNote) =>
      note.aiSafetyReview?.omissionScreening.watchItems.some(
        (item) => item.noteCoverage === "missing"
      )
    );

    expect(notesWithOmissions.length).toBeGreaterThanOrEqual(1);
    for (const note of notesWithOmissions) {
      expect(note.status).toBe("draft");
      expect(note.aiSafetyReview!.qualityConcerns).toContain("possible-omission");
      expect(
        note.aiSafetyReview!.reviewTasks.some(
          (task) => task.taskType === "resolve-omission"
        )
      ).toBe(true);
    }
  });

  it("routes partially reflected transcript findings for sign-off completion", () => {
    const notesWithPartialCoverage = clinicalNotes.filter(
      (note: ClinicalNote) =>
        note.aiSafetyReview?.omissionScreening.watchItems.some(
          (item) => item.noteCoverage === "partial"
        )
    );

    expect(notesWithPartialCoverage.length).toBeGreaterThanOrEqual(1);
    for (const note of notesWithPartialCoverage) {
      expect(note.status).toBe("draft");
      expect(
        note.aiSafetyReview!.omissionScreening.coverageRate
      ).toBeLessThan(100);
      expect(
        note.aiSafetyReview!.reviewTasks.some(
          (task) => task.taskType === "resolve-omission"
        )
      ).toBe(true);
    }
  });
  it("holds AI-suggested billing levels for clinician attestation", () => {
    const riskNotes = clinicalNotes.filter((n: ClinicalNote) => n.aiSafetyReview);
    const shifts = new Set<string>();
    const diagnosisSupport = new Set<string>();

    for (const note of riskNotes) {
      const billing = note.aiSafetyReview!.billingIntegrityReview;

      expect(["review-required", "released-for-billing"]).toContain(
        billing.status
      );
      expect(billing.suggestedEmLevel).toMatch(/^9921[2-5]$/);
      expect(billing.priorEmLevel).toMatch(/^9921[2-5]$/);
      expect(["stable", "increased", "not-applicable"]).toContain(
        billing.levelShift
      );
      expect(["supported", "review-required"]).toContain(
        billing.levelJustification
      );
      expect(["pending", "signed"]).toContain(billing.clinicianAttestation);
      expect(["clinician", "billing-review"]).toContain(billing.reviewer);
      expect(billing.auditReference.length).toBeGreaterThan(10);
      expect(billing.note.length).toBeGreaterThan(80);
      shifts.add(billing.levelShift);

      for (const check of billing.newDiagnosisChecks) {
        expect(check.icd10Code.length).toBeGreaterThanOrEqual(4);
        expect(check.icd10Label.length).toBeGreaterThan(5);
        expect(["supported", "review-required"]).toContain(
          check.documentedSupport
        );
        expect(check.note.length).toBeGreaterThan(40);
        diagnosisSupport.add(check.documentedSupport);
      }

      if (note.status === "draft") {
        expect(billing.status).toBe("review-required");
        expect(billing.clinicianAttestation).toBe("pending");
      }
    }

    expect(shifts).toContain("increased");
    expect(diagnosisSupport).toEqual(
      new Set(["supported", "review-required"])
    );
  });

  it("flags AI-introduced diagnosis codes that lack encounter support", () => {
    const unsupportedDiagnoses = clinicalNotes.flatMap(
      (note: ClinicalNote) =>
        note.aiSafetyReview?.billingIntegrityReview.newDiagnosisChecks
          .filter((check) => check.documentedSupport === "review-required")
          .map((check) => ({ note, check })) ?? []
    );

    expect(unsupportedDiagnoses.length).toBeGreaterThanOrEqual(1);
    for (const { note, check } of unsupportedDiagnoses) {
      expect(note.status).toBe("draft");
      expect(
        note.aiSafetyReview!.billingIntegrityReview.status
      ).toBe("review-required");
      expect(check.icd10Code).toMatch(/^[A-Z]\d{2}/);
    }
  });

  it("requires named billing review ownership for shifted E/M levels", () => {
    const shiftedNotes = clinicalNotes.filter(
      (note: ClinicalNote) =>
        note.aiSafetyReview?.billingIntegrityReview.levelShift === "increased"
    );

    expect(shiftedNotes.length).toBeGreaterThanOrEqual(1);
    for (const note of shiftedNotes) {
      const billing = note.aiSafetyReview!.billingIntegrityReview;
      expect(billing.reviewer).toBe("billing-review");
      expect(billing.levelJustification).toBe("review-required");
    }
  });
});

// 4. Prescriptions
describe("Prescriptions", () => {
  it("should have exactly 13 prescriptions", () => {
    expect(prescriptions).toHaveLength(13);
  });

  it("should have at least 10 active prescriptions", () => {
    const active = prescriptions.filter(
      (r: Prescription) => r.status === "active"
    );
    expect(active.length).toBeGreaterThanOrEqual(10);
  });

  it("every active prescription should have refills remaining", () => {
    const active = prescriptions.filter(
      (r: Prescription) => r.status === "active"
    );
    for (const r of active) {
      expect(r.refillsRemaining).toBeGreaterThan(0);
    }
  });
});

// 5. Intake forms
describe("Intake Forms", () => {
  it("should have at least 4 intake forms", () => {
    expect(intakeForms.length).toBeGreaterThanOrEqual(4);
  });

  it("at least one form should need review", () => {
    const needsReview = intakeForms.filter(
      (f: IntakeForm) => f.status === "needs-review"
    );
    expect(needsReview.length).toBeGreaterThanOrEqual(1);
  });
});

// 6. Metrics
describe("Clinic Metrics", () => {
  it("should have exactly 11 healthcare metrics", () => {
    expect(metrics).toHaveLength(11);
  });

  it("AI draft hold metric should reflect unsigned notes awaiting clinician review", () => {
    const reviewMetric = metrics.find(
      (metric: HealthcareMetric) => metric.label === "AI Drafts Held for Review"
    );
    const unsignedNotes = clinicalNotes.filter(
      (note: ClinicalNote) => note.status === "draft"
    );

    expect(reviewMetric).toBeDefined();
    expect(reviewMetric!.value).toBe(unsignedNotes.length);
    expect(reviewMetric!.unit).toBe("notes");
    expect(reviewMetric!.period).toBe("month");
    expect(reviewMetric!.trend).toBe("stable");
    expect(reviewMetric!.change).toBe(0);
  });

  it("active patients metric should be above 2000", () => {
    const activeMetric = metrics.find(
      (m: HealthcareMetric) => m.label === "Active Patients"
    );
    expect(activeMetric).toBeDefined();
    expect(activeMetric!.value).toBeGreaterThan(2000);
  });

  it("average wait time should be under 30 minutes", () => {
    const waitMetric = metrics.find(
      (m: HealthcareMetric) => m.label === "Average Wait Time"
    );
    expect(waitMetric).toBeDefined();
    expect(waitMetric!.value).toBeLessThan(30);
  });

  it("provider edit rate should be present and show month-over-month trend", () => {
    const editRateMetric = metrics.find(
      (m: HealthcareMetric) => m.label === "Provider Edit Rate"
    );
    expect(editRateMetric).toBeDefined();
    expect(editRateMetric!.value).toBeGreaterThan(0);
    expect(editRateMetric!.value).toBeLessThan(100);
    expect(editRateMetric!.unit).toBe("%");
    expect(editRateMetric!.period).toBe("month");
    expect(editRateMetric!.trend).toMatch(/up|down|stable/);
  });

  it("provider edit rate should carry a coherent month-over-month trend series", () => {
    const editRateMetric = metrics.find(
      (m: HealthcareMetric) => m.label === "Provider Edit Rate"
    );
    expect(editRateMetric).toBeDefined();
    const trend = editRateMetric!.monthlyTrend;

    expect(trend).toBeDefined();
    expect(trend!.length).toBeGreaterThanOrEqual(6);

    // ISO month labels in strict chronological order
    const months = trend!.map((point) => point.month);
    for (const month of months) {
      expect(month).toMatch(/^2026-(0[1-9]|1[0-2])$/);
    }
    expect(months).toEqual([...months].sort());

    // Values stay within percentage bounds and decline as note quality improves
    for (const point of trend!) {
      expect(point.value).toBeGreaterThan(0);
      expect(point.value).toBeLessThan(100);
    }
    for (let i = 1; i < trend!.length; i++) {
      expect(trend![i].value).toBeLessThanOrEqual(trend![i - 1].value);
    }

    // Latest point matches the headline value and the MoM change is coherent
    const latest = trend![trend!.length - 1];
    const prior = trend![trend!.length - 2];
    expect(latest.value).toBe(editRateMetric!.value);
    const computedChange = ((latest.value - prior.value) / prior.value) * 100;
    expect(computedChange).toBeCloseTo(editRateMetric!.change, 1);
    expect(editRateMetric!.trend).toBe("down");
  });

  it("documentation time saved should be present and show steady adoption growth", () => {
    const timeSavedMetric = metrics.find(
      (m: HealthcareMetric) => m.label === "Documentation Time Saved"
    );
    expect(timeSavedMetric).toBeDefined();
    expect(timeSavedMetric!.value).toBeGreaterThan(100);
    expect(timeSavedMetric!.unit).toBe("hours/month");
    expect(timeSavedMetric!.period).toBe("month");
    expect(timeSavedMetric!.trend).toBe("up");

    const trend = timeSavedMetric!.monthlyTrend;
    expect(trend).toBeDefined();
    expect(trend!.length).toBeGreaterThanOrEqual(6);

    const months = trend!.map((point) => point.month);
    for (const month of months) {
      expect(month).toMatch(/^2026-(0[1-9]|1[0-2])$/);
    }
    expect(months).toEqual([...months].sort());

    for (const point of trend!) {
      expect(point.value).toBeGreaterThan(50);
    }
    for (let i = 1; i < trend!.length; i++) {
      expect(trend![i].value).toBeGreaterThanOrEqual(trend![i - 1].value);
    }

    const latest = trend![trend!.length - 1];
    const prior = trend![trend!.length - 2];
    expect(latest.value).toBe(timeSavedMetric!.value);
    const computedChange = ((latest.value - prior.value) / prior.value) * 100;
    expect(computedChange).toBeCloseTo(timeSavedMetric!.change, 1);
  });

  it("E/M shift surveillance should track monthly coding-intensity reviews", () => {
    const shiftMetric = metrics.find(
      (m: HealthcareMetric) => m.label === "E/M Shift Reviews"
    );
    expect(shiftMetric).toBeDefined();
    expect(shiftMetric!.value).toBe(2);
    expect(shiftMetric!.unit).toBe("notes");
    expect(shiftMetric!.period).toBe("month");
    expect(shiftMetric!.trend).toBe("down");

    const trend = shiftMetric!.monthlyTrend;
    expect(trend).toBeDefined();
    expect(trend!.length).toBeGreaterThanOrEqual(6);

    const latest = trend![trend!.length - 1];
    const prior = trend![trend!.length - 2];
    expect(latest.value).toBe(shiftMetric!.value);
    expect(latest.value).toBeLessThan(prior.value);
    const computedChange = ((latest.value - prior.value) / prior.value) * 100;
    expect(computedChange).toBeCloseTo(shiftMetric!.change, 1);
  });

  it("medication reconciliation exceptions should track unresolved plan checks", () => {
    const reconciliationMetric = metrics.find(
      (metric: HealthcareMetric) =>
        metric.label === "Medication Reconciliation Exceptions"
    );
    const unresolvedChecks = clinicalNotes.flatMap((note: ClinicalNote) =>
      note.aiSafetyReview?.criticalFactChecks.filter(
        (check) =>
          check.factType === "medication-plan" &&
          check.medicationReconciliation.status !== "matched"
      ) ?? []
    );

    expect(reconciliationMetric).toBeDefined();
    expect(reconciliationMetric!.value).toBe(unresolvedChecks.length);
    expect(reconciliationMetric!.unit).toBe("checks");
    expect(reconciliationMetric!.period).toBe("month");
    expect(reconciliationMetric!.trend).toBe("down");
    expect(reconciliationMetric!.monthlyTrend).toBeDefined();
    expect(reconciliationMetric!.monthlyTrend!.at(-1)?.value).toBe(
      reconciliationMetric!.value
    );
  });
});

// 7. Cross-entity referential integrity
describe("Referential Integrity", () => {
  it("appointment notesGenerated flag should match existence of clinical notes", () => {
    const noteAppointmentIds = new Set(
      clinicalNotes.map((n: ClinicalNote) => n.appointmentId)
    );
    for (const a of appointments) {
      if (a.notesGenerated) {
        expect(noteAppointmentIds.has(a.id)).toBe(true);
      }
    }
  });

  it("patient names in appointments should match patient records", () => {
    const nameMap = new Map(
      patients.map((p: Patient) => [p.id, `${p.firstName} ${p.lastName}`])
    );
    for (const a of appointments) {
      expect(nameMap.get(a.patientId)).toBe(a.patientName);
    }
  });
});
