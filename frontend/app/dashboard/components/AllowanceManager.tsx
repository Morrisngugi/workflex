'use client';

import { useState, useEffect } from 'react';
import { apiClient } from '@/lib/api';
import { AllowanceType, EmployeeAllowance } from '@/lib/types';

interface AllowanceManagerProps {
  employeeId?: number; // Optional for create mode
  onAllowancesChange?: (allowances: Array<{ allowanceType: AllowanceType; amount: number; customAllowanceName?: string; description?: string }>) => void;
  initialAllowances?: Array<{ allowanceType: AllowanceType; amount: number; customAllowanceName?: string; description?: string }>;
  mode: 'create' | 'edit'; // Create mode: store in state, Edit mode: API calls
}

interface AllowanceTypeOption {
  value: string;
  label: string;
}

export default function AllowanceManager({ employeeId, onAllowancesChange, initialAllowances = [], mode }: AllowanceManagerProps) {
  const [allowanceTypes, setAllowanceTypes] = useState<AllowanceTypeOption[]>([]);
  const [allowances, setAllowances] = useState<any[]>(initialAllowances);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Form state for adding new allowance
  const [selectedType, setSelectedType] = useState('');
  const [amount, setAmount] = useState('');
  const [customName, setCustomName] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    fetchAllowanceTypes();
    if (mode === 'edit' && employeeId) {
      fetchEmployeeAllowances();
    }
  }, [employeeId, mode]);

  const fetchAllowanceTypes = async () => {
    try {
      const response = await apiClient.getAllowanceTypes();
      setAllowanceTypes(response.allowanceTypes);
    } catch (err) {
      console.error('Error fetching allowance types:', err);
      setError('Failed to load allowance types');
    }
  };

  const fetchEmployeeAllowances = async () => {
    if (!employeeId) return;
    
    try {
      setLoading(true);
      const response = await apiClient.getEmployeeAllowances(employeeId);
      setAllowances(response.allowances);
    } catch (err) {
      console.error('Error fetching allowances:', err);
      setError('Failed to load allowances');
    } finally {
      setLoading(false);
    }
  };

  const handleAddAllowance = async () => {
    if (!selectedType || !amount) {
      setError('Please select allowance type and enter amount');
      return;
    }

    if (selectedType === AllowanceType.OTHER && !customName) {
      setError('Please provide a name for custom allowance');
      return;
    }

    const newAllowance = {
      allowanceType: selectedType as AllowanceType,
      amount: parseFloat(amount),
      customAllowanceName: selectedType === AllowanceType.OTHER ? customName : undefined,
      description: description || undefined,
    };

    if (mode === 'create') {
      // In create mode, just update local state
      const updatedAllowances = [...allowances, newAllowance];
      setAllowances(updatedAllowances);
      if (onAllowancesChange) {
        onAllowancesChange(updatedAllowances);
      }
      resetForm();
    } else if (mode === 'edit' && employeeId) {
      // In edit mode, make API call
      try {
        setLoading(true);
        setError('');
        await apiClient.addEmployeeAllowance(employeeId, newAllowance);
        await fetchEmployeeAllowances(); // Refresh list
        resetForm();
      } catch (err: any) {
        console.error('Error adding allowance:', err);
        setError(err.message || 'Failed to add allowance');
      } finally {
        setLoading(false);
      }
    }
  };

  const handleDeleteAllowance = async (allowanceId?: number, index?: number) => {
    if (mode === 'create') {
      // In create mode, remove from local state by index
      const updatedAllowances = allowances.filter((_, i) => i !== index);
      setAllowances(updatedAllowances);
      if (onAllowancesChange) {
        onAllowancesChange(updatedAllowances);
      }
    } else if (mode === 'edit' && allowanceId) {
      // In edit mode, make API call
      try {
        setLoading(true);
        await apiClient.deleteAllowance(allowanceId);
        await fetchEmployeeAllowances(); // Refresh list
      } catch (err: any) {
        console.error('Error deleting allowance:', err);
        setError(err.message || 'Failed to delete allowance');
      } finally {
        setLoading(false);
      }
    }
  };

  const resetForm = () => {
    setSelectedType('');
    setAmount('');
    setCustomName('');
    setDescription('');
  };

  const getTotalAllowances = () => {
    return allowances.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
  };

  const getAllowanceLabel = (allowance: any) => {
    if (allowance.allowanceType === AllowanceType.OTHER && allowance.customAllowanceName) {
      return allowance.customAllowanceName;
    }
    const typeOption = allowanceTypes.find(t => t.value === allowance.allowanceType);
    return typeOption?.label || allowance.allowanceType;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-md font-semibold text-gray-800">💰 Allowances</h4>
        <div className="text-sm text-gray-600">
          Total: <span className="font-bold text-[#9d6a0d]">KES {getTotalAllowances().toLocaleString()}</span>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Add Allowance Form */}
      <div className="bg-gray-50 rounded-lg p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Allowance Type <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
              disabled={loading}
            >
              <option value="">Select allowance type...</option>
              {allowanceTypes.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Amount (KES) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
              disabled={loading}
            />
          </div>
        </div>

        {selectedType === AllowanceType.OTHER && (
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Custom Allowance Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g., Equipment Allowance"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
              disabled={loading}
            />
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Description (Optional)
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Additional notes..."
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
            disabled={loading}
          />
        </div>

        <button
          type="button"
          onClick={handleAddAllowance}
          disabled={loading}
          className="w-full px-4 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-medium rounded-lg hover:from-[#e6b42b] hover:to-[#ffe55c] transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Adding...' : '+ Add Allowance'}
        </button>
      </div>

      {/* Allowances List */}
      {allowances.length > 0 ? (
        <div className="space-y-2">
          <h5 className="text-sm font-medium text-gray-700">Added Allowances:</h5>
          <div className="space-y-2">
            {allowances.map((allowance, index) => (
              <div
                key={allowance.id || index}
                className="flex items-center justify-between bg-white border border-gray-200 rounded-lg px-4 py-3 hover:shadow-sm transition"
              >
                <div className="flex-1">
                  <div className="font-medium text-gray-900">{getAllowanceLabel(allowance)}</div>
                  {allowance.description && (
                    <div className="text-sm text-gray-500 mt-1">{allowance.description}</div>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="font-bold text-gray-900">KES {Number(allowance.amount).toLocaleString()}</div>
                    {mode === 'edit' && allowance.isActive === false && (
                      <div className="text-xs text-red-500">Inactive</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAllowance(allowance.id, index)}
                    disabled={loading}
                    className="text-red-500 hover:text-red-700 transition p-2 hover:bg-red-50 rounded-lg disabled:opacity-50"
                    title="Delete allowance"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="text-center py-8 text-gray-400 text-sm">
          No allowances added yet
        </div>
      )}
    </div>
  );
}
