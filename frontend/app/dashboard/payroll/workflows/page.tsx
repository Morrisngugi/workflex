"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import {
  PayrollWorkflowApprovalPermission,
  PayrollWorkflowAssigneeOption,
  PayrollWorkflowDefinition,
  PayrollWorkflowDecisionRule,
  PayrollWorkflowStageInput,
} from "@/lib/types";

const APPROVAL_PERMISSIONS: PayrollWorkflowApprovalPermission[] = [
  "PAYROLL_REVIEW",
  "PAYROLL_APPROVE",
  "PAYROLL_FINANCIAL_APPROVAL",
];

type EditableStage = PayrollWorkflowStageInput;

export default function PayrollWorkflowsPage() {
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [definitions, setDefinitions] = useState<PayrollWorkflowDefinition[]>([]);
  const [assignees, setAssignees] = useState<PayrollWorkflowAssigneeOption[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [stages, setStages] = useState<EditableStage[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const selected = definitions.find((definition) => definition.id === selectedId) ?? null;

  useEffect(() => {
    void load();
  }, []);

  const load = async (keepSelectedId?: number) => {
    setLoading(true);
    setError("");
    try {
      const profile = await apiClient.getProfile();
      if (!profile.companyId) {
        setCompanyId(null);
        setDefinitions([]);
        setAssignees([]);
        setError("Your account is not associated with a company.");
        return;
      }
      const id = profile.companyId;
      setCompanyId(id);
      const [definitionResponse, assigneeResponse] = await Promise.all([
        apiClient.getPayrollWorkflowDefinitions(id),
        apiClient.getPayrollWorkflowAssignees(id),
      ]);
      setDefinitions(definitionResponse.definitions);
      setAssignees(assigneeResponse.assignees);
      setSelectedId((current) => {
        const wantedId = keepSelectedId ?? current;
        return definitionResponse.definitions.some((definition) => definition.id === wantedId)
          ? wantedId
          : definitionResponse.definitions[0]?.id ?? null;
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load payroll workflows.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selected) {
      setName("");
      setDescription("");
      setStages([]);
      return;
    }
    setName(selected.name);
    setDescription(selected.description ?? "");
    setStages(selected.stages.map((stage) => ({
      name: stage.name,
      decisionRule: stage.decisionRule,
      quorumThreshold: stage.quorumThreshold,
      requiredPermission: stage.requiredPermission,
      assigneeUserIds: stage.assignees.map((assignee) => assignee.userId),
    })));
  }, [selectedId, definitions]);

  const setStage = (index: number, patch: Partial<EditableStage>) => {
    setStages((current) => current.map((stage, stageIndex) =>
      stageIndex === index ? { ...stage, ...patch } : stage
    ));
  };

  const saveDraft = async (event: FormEvent) => {
    event.preventDefault();
    if (!companyId || !selected || selected.state !== "DRAFT") return;
    setSaving(true);
    setError("");
    try {
      const response = await apiClient.updatePayrollWorkflowDraft(companyId, selected.id, {
        expectedRevision: selected.revision,
        name,
        description,
        stages: stages.map((stage) => ({ ...stage })),
      });
      await load(response.definition.id);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save the workflow draft.");
    } finally {
      setSaving(false);
    }
  };

  const createDraft = async () => {
    if (!companyId) return;
    setSaving(true);
    setError("");
    try {
      const response = await apiClient.createPayrollWorkflow(companyId, {
        name: "New payroll workflow",
        description: "",
        stages: [],
      });
      await load(response.definition.id);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : "Unable to create a workflow draft.");
    } finally {
      setSaving(false);
    }
  };

  const runLifecycleAction = async (action: "activate" | "archive" | "version") => {
    if (!companyId || !selected) return;
    setSaving(true);
    setError("");
    try {
      const response = action === "activate"
        ? await apiClient.activatePayrollWorkflow(companyId, selected.id, selected.revision)
        : action === "archive"
          ? await apiClient.archivePayrollWorkflow(companyId, selected.id, selected.revision)
          : await apiClient.createPayrollWorkflowVersion(companyId, selected.workflowId);
      await load(response.definition.id);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Unable to update the workflow.");
    } finally {
      setSaving(false);
    }
  };

  const addStage = () => setStages((current) => [
    ...current,
    {
      name: `Stage ${current.length + 1}`,
      decisionRule: "ANY",
      quorumThreshold: null,
      requiredPermission: "PAYROLL_REVIEW",
      assigneeUserIds: [],
    },
  ]);

  const moveStage = (index: number, offset: -1 | 1) => {
    setStages((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeStage = (index: number) => setStages((current) =>
    current.filter((_, stageIndex) => stageIndex !== index)
  );

  return (
    <main className="mx-auto max-w-6xl p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Payroll workflows</h1>
          <p className="mt-1 text-sm text-gray-600">
            Manage versioned approval definitions. Decisions and stage execution are not available here.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/dashboard/payroll/runs" className="rounded border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
            Payroll runs
          </Link>
          <button
            type="button"
            onClick={() => void createDraft()}
            disabled={saving || !companyId}
            className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:bg-gray-400"
          >
            Create workflow
          </button>
        </div>
      </div>

      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {loading ? (
        <p className="text-sm text-gray-600">Loading workflows…</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
          <aside className="rounded-lg border border-gray-200 bg-white p-4">
            <h2 className="mb-3 font-semibold text-gray-900">Versions</h2>
            {definitions.length === 0 ? (
              <p className="text-sm text-gray-600">No workflow versions exist for this company.</p>
            ) : (
              <ul className="space-y-2">
                {definitions.map((definition) => (
                  <li key={definition.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(definition.id)}
                      className={`w-full rounded border p-3 text-left ${
                        selectedId === definition.id ? "border-indigo-500 bg-indigo-50" : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <span className="block font-medium text-gray-900">{definition.name}</span>
                      <span className="mt-1 block text-xs text-gray-600">
                        v{definition.version} · {definition.state}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section className="rounded-lg border border-gray-200 bg-white p-5">
            {!selected ? (
              <p className="text-sm text-gray-600">Create a workflow to configure ordered approval stages.</p>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">
                      {selected.name} · version {selected.version}
                    </h2>
                    <p className="text-sm text-gray-600">
                      {selected.state} · revision {selected.revision}
                      {selected.activatedAt ? ` · activated ${new Date(selected.activatedAt).toLocaleString()}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.state === "DRAFT" && (
                      <button type="submit" form="workflow-draft" disabled={saving} className="rounded bg-indigo-600 px-3 py-2 text-sm text-white disabled:bg-gray-400">
                        Save draft
                      </button>
                    )}
                    {selected.state === "DRAFT" && (
                      <button type="button" onClick={() => void runLifecycleAction("activate")} disabled={saving} className="rounded bg-green-700 px-3 py-2 text-sm text-white disabled:bg-gray-400">
                        Validate and activate
                      </button>
                    )}
                    {selected.state !== "DRAFT" && (
                      <button type="button" onClick={() => void runLifecycleAction("version")} disabled={saving} className="rounded border border-indigo-300 px-3 py-2 text-sm text-indigo-700 disabled:opacity-50">
                        Create next draft version
                      </button>
                    )}
                    {selected.state !== "ARCHIVED" && (
                      <button type="button" onClick={() => void runLifecycleAction("archive")} disabled={saving} className="rounded border border-gray-300 px-3 py-2 text-sm text-gray-700 disabled:opacity-50">
                        Archive
                      </button>
                    )}
                  </div>
                </div>

                {selected.state === "DRAFT" ? (
                  <form id="workflow-draft" onSubmit={(event) => void saveDraft(event)} className="space-y-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="text-sm font-medium text-gray-700">
                        Workflow name
                        <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
                      </label>
                      <label className="text-sm font-medium text-gray-700">
                        Description
                        <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
                      </label>
                    </div>
                    <div className="space-y-4">
                      {stages.map((stage, index) => {
                        const eligibleAssignees = assignees.filter((assignee) =>
                          assignee.permissions.includes(stage.requiredPermission)
                        );
                        return (
                          <fieldset key={`${selected.id}-${index}`} className="rounded border border-gray-200 p-4">
                            <legend className="px-1 text-sm font-semibold text-gray-900">Stage {index + 1}</legend>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <label className="text-sm text-gray-700">
                                Stage name
                                <input value={stage.name} onChange={(event) => setStage(index, { name: event.target.value })} required maxLength={120} className="mt-1 w-full rounded border border-gray-300 px-3 py-2" />
                              </label>
                              <label className="text-sm text-gray-700">
                                Decision rule
                                <select
                                  value={stage.decisionRule}
                                  onChange={(event) => {
                                    const rule = event.target.value as PayrollWorkflowDecisionRule;
                                    setStage(index, {
                                      decisionRule: rule,
                                      quorumThreshold: rule === "QUORUM" ? (stage.quorumThreshold ?? 1) : null,
                                    });
                                  }}
                                  className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                                >
                                  <option value="ANY">ANY — one assigned approver</option>
                                  <option value="ALL">ALL — every assigned approver</option>
                                  <option value="QUORUM">QUORUM — configured threshold</option>
                                </select>
                              </label>
                              <label className="text-sm text-gray-700">
                                Required permission
                                <select
                                  value={stage.requiredPermission}
                                  onChange={(event) => setStage(index, {
                                    requiredPermission: event.target.value as PayrollWorkflowApprovalPermission,
                                    assigneeUserIds: [],
                                  })}
                                  className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                                >
                                  {APPROVAL_PERMISSIONS.map((permission) => (
                                    <option key={permission} value={permission}>{permission.replaceAll("_", " ")}</option>
                                  ))}
                                </select>
                              </label>
                              {stage.decisionRule === "QUORUM" && (
                                <label className="text-sm text-gray-700">
                                  Required approvals
                                  <input
                                    type="number"
                                    min={1}
                                    max={eligibleAssignees.length || undefined}
                                    value={stage.quorumThreshold ?? 1}
                                    onChange={(event) => setStage(index, { quorumThreshold: Number(event.target.value) })}
                                    className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
                                  />
                                </label>
                              )}
                            </div>
                            <label className="mt-3 block text-sm text-gray-700">
                              Explicit assignees (only users with the selected active company grant are listed)
                              <select
                                multiple
                                value={stage.assigneeUserIds.map(String)}
                                onChange={(event) => setStage(index, {
                                  assigneeUserIds: Array.from(event.currentTarget.selectedOptions, (option) => Number(option.value)),
                                })}
                                className="mt-1 min-h-28 w-full rounded border border-gray-300 px-3 py-2"
                              >
                                {eligibleAssignees.map((assignee) => (
                                  <option key={assignee.userId} value={assignee.userId}>
                                    {assignee.displayName || `User ${assignee.userId}`}
                                    {assignee.employeeNumber ? ` (${assignee.employeeNumber})` : ""}
                                  </option>
                                ))}
                              </select>
                              {eligibleAssignees.length === 0 && (
                                <span className="mt-1 block text-amber-700">No active company users currently hold this permission.</span>
                              )}
                            </label>
                            <div className="mt-3 flex gap-2">
                              <button type="button" onClick={() => moveStage(index, -1)} disabled={index === 0} className="rounded border px-2 py-1 text-xs disabled:opacity-40">Move up</button>
                              <button type="button" onClick={() => moveStage(index, 1)} disabled={index === stages.length - 1} className="rounded border px-2 py-1 text-xs disabled:opacity-40">Move down</button>
                              <button type="button" onClick={() => removeStage(index)} className="rounded border border-red-200 px-2 py-1 text-xs text-red-700">Remove stage</button>
                            </div>
                          </fieldset>
                        );
                      })}
                    </div>
                    <button type="button" onClick={addStage} className="rounded border border-indigo-300 px-3 py-2 text-sm text-indigo-700">
                      Add approval stage
                    </button>
                    <p className="text-xs text-gray-500">
                      Activation is validated by the server, including current membership, permissions, stage order, and quorum feasibility.
                    </p>
                  </form>
                ) : (
                  <div className="space-y-4">
                    {selected.description && <p className="text-sm text-gray-600">{selected.description}</p>}
                    <ol className="list-decimal space-y-3 pl-5">
                      {selected.stages.map((stage) => (
                        <li key={`${selected.id}-${stage.stageOrder}`} className="text-sm text-gray-800">
                          <span className="font-medium">{stage.name}</span> · {stage.decisionRule}
                          {stage.decisionRule === "QUORUM" ? ` (${stage.quorumThreshold} required)` : ""}
                          <span className="block text-gray-600">
                            {stage.requiredPermission.replaceAll("_", " ")} · {stage.assignees.map((assignee) => assignee.displayName || `User ${assignee.userId}`).join(", ")}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
