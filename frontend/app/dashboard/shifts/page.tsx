"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { apiClient } from "@/lib/api";
import { User } from "@/lib/types";
import { hasPermission, Permission, UserRole } from "@/lib/permissions";

type WorkShift = {
  id: number;
  categoryId: number;
  name: string;
  startTime: string | null;
  endTime: string | null;
  isFlexible: boolean;
  gracePeriodMinutes: number;
  isActive: boolean;
  updatedByName?: string | null;
  updatedAt?: string;
};

type ShiftCategory = {
  id: number;
  name: string;
  description?: string | null;
  isActive: boolean;
  shifts: WorkShift[];
  updatedByName?: string | null;
  updatedAt?: string;
};

type AssignmentHistory = {
  id: number;
  previousCategory: string | null;
  newCategory: string;
  changedBy: string;
  changedAt: string;
};

const initialShiftForm = {
  name: "",
  startTime: "09:00",
  endTime: "17:00",
  isFlexible: false,
  gracePeriodMinutes: 10,
};

export default function ShiftManagementPage() {
  const [categories, setCategories] = useState<ShiftCategory[]>([]);
  const [employees, setEmployees] = useState<User[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [shiftForm, setShiftForm] = useState(initialShiftForm);
  const [editingCategory, setEditingCategory] = useState<ShiftCategory | null>(null);
  const [editingShift, setEditingShift] = useState<WorkShift | null>(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [assignmentCategoryId, setAssignmentCategoryId] = useState("");
  const [history, setHistory] = useState<AssignmentHistory[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authorized, setAuthorized] = useState<boolean | null>(null);

  const selectedCategory = useMemo(
    () => categories.find((category) => category.id === selectedCategoryId) || null,
    [categories, selectedCategoryId]
  );

  const load = async () => {
    const [categoryResponse, employeeResponse] = await Promise.all([
      apiClient.getShiftCategories(),
      apiClient.getEmployees(),
    ]);
    setCategories(categoryResponse.categories);
    setEmployees(employeeResponse);
    setSelectedCategoryId((current) =>
      current && categoryResponse.categories.some((category: ShiftCategory) => category.id === current)
        ? current
        : categoryResponse.categories[0]?.id || null
    );
  };

  useEffect(() => {
    const userText = localStorage.getItem("user");
    const role = userText ? (JSON.parse(userText).role as UserRole) : undefined;
    const canManage = hasPermission(role, Permission.MANAGE_SHIFTS);
    setAuthorized(canManage);
    if (canManage) {
      load().catch((loadError: Error) => setError(loadError.message));
    }
  }, []);

  const runAction = async (action: () => Promise<unknown>, successMessage: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      await load();
      setMessage(successMessage);
      return true;
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "The request failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const createCategory = (event: FormEvent) => {
    event.preventDefault();
    void runAction(
      () => apiClient.createShiftCategory({ name: categoryName, description: categoryDescription }),
      "Category created."
    ).then((succeeded) => {
      if (succeeded) {
        setCategoryName("");
        setCategoryDescription("");
      }
    });
  };

  const createShift = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedCategory) return;
    void runAction(
      () => apiClient.createWorkShift(selectedCategory.id, {
        ...shiftForm,
        startTime: shiftForm.isFlexible ? null : shiftForm.startTime,
        endTime: shiftForm.isFlexible ? null : shiftForm.endTime,
      }),
      "Shift created."
    ).then((succeeded) => { if (succeeded) setShiftForm(initialShiftForm); });
  };

  const updateCategory = (event: FormEvent) => {
    event.preventDefault();
    if (!editingCategory) return;
    void runAction(
      () => apiClient.updateShiftCategory(editingCategory.id, {
        name: editingCategory.name,
        description: editingCategory.description || null,
      }),
      "Category updated."
    ).then((succeeded) => { if (succeeded) setEditingCategory(null); });
  };

  const updateShift = (event: FormEvent) => {
    event.preventDefault();
    if (!editingShift) return;
    void runAction(
      () => apiClient.updateWorkShift(editingShift.id, {
        name: editingShift.name,
        startTime: editingShift.isFlexible ? null : editingShift.startTime,
        endTime: editingShift.isFlexible ? null : editingShift.endTime,
        isFlexible: editingShift.isFlexible,
        gracePeriodMinutes: editingShift.gracePeriodMinutes,
      }),
      "Shift updated."
    ).then((succeeded) => { if (succeeded) setEditingShift(null); });
  };

  const assignEmployee = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedEmployeeId || !assignmentCategoryId) return;
    void runAction(
      () => apiClient.assignEmployeeShiftCategory(Number(selectedEmployeeId), Number(assignmentCategoryId)),
      "Employee category assigned."
    );
  };

  const loadHistory = async () => {
    if (!selectedEmployeeId) return;
    setError(null);
    setHistory([]);
    try {
      const response = await apiClient.getEmployeeShiftCategoryHistory(Number(selectedEmployeeId));
      setHistory(response.history);
    } catch (historyError) {
      setError(historyError instanceof Error ? historyError.message : "Unable to load assignment history.");
    }
  };

  if (authorized === null) {
    return <div className="p-8 text-gray-600">Loading shift management…</div>;
  }
  if (!authorized) {
    return <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-800">You do not have permission to manage shifts.</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold text-gray-900">Shift Management</h1>
        <p className="mt-2 text-sm text-gray-600">
          Configure company shift categories, schedules, and employee assignments. Existing attendance records keep their original schedule snapshots.
        </p>
      </header>

      {(message || error) && (
        <div className={`rounded-lg border p-3 text-sm ${error ? "border-red-200 bg-red-50 text-red-800" : "border-green-200 bg-green-50 text-green-800"}`}>
          {error || message}
        </div>
      )}

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <form onSubmit={createCategory} className="space-y-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900">Add a category</h2>
          <input required maxLength={100} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Category name" className="w-full rounded-lg border border-gray-300 px-3 py-2" />
          <textarea value={categoryDescription} onChange={(event) => setCategoryDescription(event.target.value)} placeholder="Description (optional)" className="w-full rounded-lg border border-gray-300 px-3 py-2" rows={2} />
          <button disabled={busy} className="rounded-lg bg-[#9d6a0d] px-4 py-2 font-semibold text-white disabled:opacity-60">Create category</button>
        </form>

        <form onSubmit={createShift} className="space-y-3 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900">Add a shift</h2>
          <label className="block text-sm font-medium text-gray-700">
            Category
            <select required value={selectedCategoryId ?? ""} onChange={(event) => setSelectedCategoryId(Number(event.target.value) || null)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2">
              <option value="">Select category</option>
              {categories.filter((category) => category.isActive).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <input required maxLength={100} value={shiftForm.name} onChange={(event) => setShiftForm({ ...shiftForm, name: event.target.value })} placeholder="Shift name" className="w-full rounded-lg border border-gray-300 px-3 py-2" />
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={shiftForm.isFlexible} onChange={(event) => setShiftForm({ ...shiftForm, isFlexible: event.target.checked, gracePeriodMinutes: event.target.checked ? 0 : 10 })} />
            Flexible schedule (no fixed start/end)
          </label>
          {!shiftForm.isFlexible && (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm text-gray-700">Start <input required type="time" value={shiftForm.startTime} onChange={(event) => setShiftForm({ ...shiftForm, startTime: event.target.value })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
              <label className="text-sm text-gray-700">End <input required type="time" value={shiftForm.endTime} onChange={(event) => setShiftForm({ ...shiftForm, endTime: event.target.value })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
              <label className="text-sm text-gray-700">Grace (minutes) <input required min={0} max={240} type="number" value={shiftForm.gracePeriodMinutes} onChange={(event) => setShiftForm({ ...shiftForm, gracePeriodMinutes: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
            </div>
          )}
          <button disabled={busy || !selectedCategory} className="rounded-lg bg-[#9d6a0d] px-4 py-2 font-semibold text-white disabled:opacity-60">Create shift</button>
        </form>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Categories and shifts</h2>
        {categories.length === 0 ? <p className="text-sm text-gray-500">No shift categories are configured.</p> : (
          <div className="space-y-4">
            {categories.map((category) => (
              <div key={category.id} className={`rounded-xl border p-4 ${selectedCategoryId === category.id ? "border-amber-400 bg-amber-50/40" : "border-gray-200"}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button type="button" onClick={() => setSelectedCategoryId(category.id)} className="text-left">
                    <span className="font-semibold text-gray-900">{category.name}</span>
                    <span className={`ml-2 rounded-full px-2 py-1 text-xs ${category.isActive ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-600"}`}>{category.isActive ? "Active" : "Inactive"}</span>
                    {category.description && <span className="mt-1 block text-sm text-gray-500">{category.description}</span>}
                    {category.updatedAt && <span className="mt-1 block text-xs text-gray-400">Last updated by {category.updatedByName || "system"} · {new Date(category.updatedAt).toLocaleString()}</span>}
                  </button>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setEditingCategory(category)} className="rounded border px-3 py-1.5 text-sm">Edit</button>
                    <button type="button" disabled={busy} onClick={() => void runAction(() => apiClient.updateShiftCategory(category.id, { isActive: !category.isActive }), category.isActive ? "Category deactivated." : "Category activated.")} className="rounded border px-3 py-1.5 text-sm disabled:opacity-60">
                      {category.isActive ? "Deactivate" : "Activate"}
                    </button>
                  </div>
                </div>
                {editingCategory?.id === category.id && (
                  <form onSubmit={updateCategory} className="mt-3 grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                    <input required maxLength={100} value={editingCategory.name} onChange={(event) => setEditingCategory({ ...editingCategory, name: event.target.value })} className="rounded border px-3 py-2" />
                    <input value={editingCategory.description || ""} onChange={(event) => setEditingCategory({ ...editingCategory, description: event.target.value })} placeholder="Description" className="rounded border px-3 py-2" />
                    <button disabled={busy} className="rounded bg-slate-800 px-3 py-2 text-white">Save</button>
                  </form>
                )}
                <div className="mt-3 space-y-2">
                  {category.shifts.map((shift) => (
                    <div key={shift.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white p-3">
                      <div>
                        <span className="font-medium text-gray-800">{shift.name}</span>
                        <span className="ml-2 text-sm text-gray-600">{shift.isFlexible ? "Flexible" : `${shift.startTime}–${shift.endTime}`}</span>
                        {!shift.isFlexible && <span className="ml-2 text-xs text-gray-500">{shift.gracePeriodMinutes}m grace</span>}
                        <span className={`ml-2 text-xs ${shift.isActive ? "text-green-700" : "text-gray-500"}`}>{shift.isActive ? "Active" : "Inactive"}</span>
                        {shift.updatedAt && <span className="ml-2 text-xs text-gray-400">Updated by {shift.updatedByName || "system"} · {new Date(shift.updatedAt).toLocaleString()}</span>}
                      </div>
                      <div className="flex gap-2">
                        <button type="button" onClick={() => setEditingShift(shift)} className="rounded border px-3 py-1.5 text-sm">Edit</button>
                        <button type="button" disabled={busy} onClick={() => void runAction(() => apiClient.updateWorkShift(shift.id, { isActive: !shift.isActive }), shift.isActive ? "Shift deactivated." : "Shift activated.")} className="rounded border px-3 py-1.5 text-sm disabled:opacity-60">
                          {shift.isActive ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                      {editingShift?.id === shift.id && (
                        <form onSubmit={updateShift} className="grid w-full gap-2 border-t pt-3 sm:grid-cols-2">
                          <input required maxLength={100} value={editingShift.name} onChange={(event) => setEditingShift({ ...editingShift, name: event.target.value })} className="rounded border px-3 py-2" />
                          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editingShift.isFlexible} onChange={(event) => setEditingShift({ ...editingShift, isFlexible: event.target.checked, startTime: event.target.checked ? null : "09:00", endTime: event.target.checked ? null : "17:00", gracePeriodMinutes: event.target.checked ? 0 : 10 })} />Flexible schedule</label>
                          {!editingShift.isFlexible && <>
                            <label className="text-sm">Start <input required type="time" value={editingShift.startTime || ""} onChange={(event) => setEditingShift({ ...editingShift, startTime: event.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></label>
                            <label className="text-sm">End <input required type="time" value={editingShift.endTime || ""} onChange={(event) => setEditingShift({ ...editingShift, endTime: event.target.value })} className="mt-1 w-full rounded border px-3 py-2" /></label>
                            <label className="text-sm">Grace minutes <input required min={0} max={240} type="number" value={editingShift.gracePeriodMinutes} onChange={(event) => setEditingShift({ ...editingShift, gracePeriodMinutes: Number(event.target.value) })} className="mt-1 w-full rounded border px-3 py-2" /></label>
                          </>}
                          <div className="flex gap-2 sm:col-span-2">
                            <button disabled={busy} className="rounded bg-slate-800 px-3 py-2 text-white">Save shift</button>
                            <button type="button" onClick={() => setEditingShift(null)} className="rounded border px-3 py-2">Cancel</button>
                          </div>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Employee category assignment</h2>
        <form onSubmit={assignEmployee} className="grid gap-3 md:grid-cols-[2fr_2fr_auto]">
          <select required value={selectedEmployeeId} onChange={(event) => setSelectedEmployeeId(event.target.value)} className="rounded-lg border border-gray-300 px-3 py-2">
            <option value="">Select employee</option>
            {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name} ({employee.email})</option>)}
          </select>
          <select required value={assignmentCategoryId} onChange={(event) => setAssignmentCategoryId(event.target.value)} className="rounded-lg border border-gray-300 px-3 py-2">
            <option value="">Select active category</option>
            {categories.filter((category) => category.isActive).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <button disabled={busy || !selectedEmployeeId || !assignmentCategoryId} className="rounded-lg bg-[#9d6a0d] px-4 py-2 font-semibold text-white disabled:opacity-60">Assign</button>
        </form>
        <p className="mt-2 text-xs text-gray-500">Assignments are company-scoped, audited, and blocked while the employee has an open attendance session.</p>
        <button type="button" disabled={!selectedEmployeeId} onClick={() => void loadHistory()} className="mt-3 rounded border px-3 py-2 text-sm disabled:opacity-50">View assignment history</button>
        {history.length > 0 && (
          <ol className="mt-3 space-y-2">
            {history.map((item) => <li key={item.id} className="text-sm text-gray-600">
              {item.previousCategory || "Unassigned"} → {item.newCategory} by {item.changedBy} ({new Date(item.changedAt).toLocaleString()})
            </li>)}
          </ol>
        )}
      </section>
    </div>
  );
}
