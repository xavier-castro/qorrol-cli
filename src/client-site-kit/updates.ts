import {
  ClientSiteKitError,
  type ConfirmSendInput,
  type UpdateDraft,
  type UpdateDraftInput,
  type UpdateSendRecord,
} from "./types.js";

function coverageMatches(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

export function createUpdateDraft(input: UpdateDraftInput): UpdateDraft {
  const id = input.id.trim();
  const title = input.title.trim();
  if (!id) {
    throw new ClientSiteKitError("validation_error", "Update draft id is required.");
  }
  if (!title) {
    throw new ClientSiteKitError("validation_error", "Update draft title is required.");
  }

  const coverage = input.coverage.map((item) => item.trim()).filter(Boolean);
  const clientFacingText = (input.clientText ?? "").trim();
  const draft: UpdateDraft = {
    id,
    title,
    clientFacingText,
    coverage,
    status: "draft",
  };
  if (input.createdAt && input.createdAt.trim()) {
    draft.createdAt = input.createdAt;
  }
  if (input.privateNotes && input.privateNotes.trim()) {
    draft.privateNotes = input.privateNotes.trim();
  }
  if (input.nextFollowUp && input.nextFollowUp.trim()) {
    draft.nextFollowUp = input.nextFollowUp.trim();
  }
  return draft;
}

export function recordConfirmedSend(
  input: ConfirmSendInput,
): UpdateSendRecord {
  const confirmedAt = input.confirmedAt?.trim();
  if (!confirmedAt || Number.isNaN(new Date(confirmedAt).getTime())) {
    throw new ClientSiteKitError(
      "invalid_confirmation",
      "A valid explicit confirmedAt timestamp is required before an update can be marked sent.",
    );
  }

  const coverage = input.coverage
    ? input.coverage.map((item) => item.trim()).filter(Boolean)
    : [...input.draft.coverage];

  if (!coverageMatches(coverage, input.draft.coverage)) {
    throw new ClientSiteKitError(
      "invalid_confirmation",
      "Send coverage must match the draft coverage exactly.",
      {
        expected: input.draft.coverage,
        received: coverage,
      },
    );
  }

  const record: UpdateSendRecord = {
    updateId: input.draft.id,
    title: input.draft.title,
    status: "sent",
    confirmedAt,
    coverage: [...coverage],
  };
  if (input.confirmedBy && input.confirmedBy.trim()) {
    record.confirmedBy = input.confirmedBy.trim();
  }
  if (input.draft.nextFollowUp && input.draft.nextFollowUp.trim()) {
    record.nextFollowUp = input.draft.nextFollowUp.trim();
  }
  return record;
}
