'use client';

import { useState, useEffect } from 'react';
import { apiClient } from '@/lib/api';

interface SalaryCalculatorProps {
  employeeId?: number; // Optional for create mode, required for edit
  allowances: Array<{ allowanceType: string; amount: number }>;
  onSalaryCalculated?: (result: {
    basicSalary: number;
    grossSalary: number;
    netSalary: number;
    salaryType: 'BASIC' | 'GROSS' | 'NET';
  }) => void;
  mode: 'create' | 'edit';
  currentBasicSalary?: number;
  currentGrossSalary?: number;
  currentNetSalary?: number;
}

export default function SalaryCalculator({ 
  employeeId, 
  allowances, 
  onSalaryCalculated, 
  mode,
  currentBasicSalary,
  currentGrossSalary,
  currentNetSalary 
}: SalaryCalculatorProps) {
  const [inputType, setInputType] = useState<'BASIC' | 'GROSS' | 'NET'>('BASIC');
  const [salaryInput, setSalaryInput] = useState('');
  const [calculating, setCalculating] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');

  const totalAllowances = allowances.reduce((sum, a) => sum + Number(a.amount), 0);

  const handleCalculate = async () => {
    if (!salaryInput) {
      setError('Please enter a salary amount');
      return;
    }

    // Always use API for accurate calculations with real Kenyan PAYE rules
    // Even in create mode, we can call the API with employeeId = 0
    try {
      setCalculating(true);
      setError('');
      
      const response = await apiClient.calculateSalary(employeeId || 0, {
        inputAmount: parseFloat(salaryInput),
        inputType,
        allowances: allowances.length > 0 ? allowances : undefined,
      });

      setResult(response);
      
      if (onSalaryCalculated) {
        onSalaryCalculated({
          basicSalary: response.basicSalary,
          grossSalary: response.grossSalary,
          netSalary: response.netSalary,
          salaryType: response.inputType
        });
      }
    } catch (err: any) {
      console.error('Error calculating salary:', err);
      setError(err.message || 'Failed to calculate salary');
    } finally {
      setCalculating(false);
    }
  };

  // Labels for each input type
  const getInputLabel = () => {
    switch (inputType) {
      case 'BASIC':
        return 'Basic Salary Amount (before allowances)';
      case 'GROSS':
        return 'Gross Salary Amount (basic + allowances)';
      case 'NET':
        return 'Net Salary Amount (take home)';
    }
  };

  return (
    <div className="space-y-4">
      <div className="border-t pt-4">
        <h4 className="text-md font-semibold text-gray-800 mb-4">💵 Salary Calculation</h4>
        
        {/* Display current salary values in edit mode */}
        {mode === 'edit' && (currentBasicSalary || currentGrossSalary || currentNetSalary) && (
          <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 rounded-lg p-4 mb-4">
            <h5 className="font-bold text-blue-900 flex items-center gap-2 mb-3">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Current Salary Information
            </h5>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {currentBasicSalary !== undefined && (
                <div className="bg-white rounded-lg px-3 py-2 border border-blue-200">
                  <div className="text-xs text-gray-600 mb-1">Basic Salary</div>
                  <div className="font-bold text-gray-900">KES {currentBasicSalary.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                </div>
              )}
              
              {currentGrossSalary !== undefined && (
                <div className="bg-white rounded-lg px-3 py-2 border border-blue-200">
                  <div className="text-xs text-gray-600 mb-1">Gross Salary</div>
                  <div className="font-bold text-[#9d6a0d]">KES {currentGrossSalary.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                </div>
              )}
              
              {currentNetSalary !== undefined && (
                <div className="bg-white rounded-lg px-3 py-2 border border-blue-200">
                  <div className="text-xs text-gray-600 mb-1">Net Salary</div>
                  <div className="font-bold text-green-700">KES {currentNetSalary.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                </div>
              )}
            </div>
            
            <div className="mt-3 text-xs text-blue-800 italic">
              ℹ️ Use the calculator below to update the salary
            </div>
          </div>
        )}
        
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm mb-4">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {/* Salary Type Selection - Dropdown */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              I am entering: <span className="text-red-500">*</span>
            </label>
            <select
              value={inputType}
              onChange={(e) => setInputType(e.target.value as 'BASIC' | 'GROSS' | 'NET')}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
            >
              <option value="BASIC">Basic Salary (Amount before adding allowances)</option>
              <option value="GROSS">Gross Salary (Basic + Allowances, before deductions)</option>
              <option value="NET">Net Salary (Take-home amount after all deductions)</option>
            </select>
          </div>

          {/* Salary Input */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {getInputLabel()} (KES) <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                value={salaryInput}
                onChange={(e) => setSalaryInput(e.target.value)}
                placeholder="Enter amount..."
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent text-gray-900"
                disabled={calculating}
              />
              <button
                type="button"
                onClick={handleCalculate}
                disabled={calculating || !salaryInput}
                className="px-6 py-2 bg-gradient-to-r from-[#9d6a0d] to-[#e6b42b] text-white font-medium rounded-lg hover:from-[#e6b42b] hover:to-[#ffe55c] transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {calculating ? 'Calculating...' : 'Calculate'}
              </button>
            </div>
          </div>

          {totalAllowances > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3">
              <div className="text-sm text-blue-800">
                <strong>Total Allowances:</strong> KES {totalAllowances.toLocaleString()}
              </div>
            </div>
          )}

          {/* Results */}
          {result && (
            <div className="bg-gradient-to-br from-green-50 to-emerald-50 border border-green-200 rounded-lg p-4 space-y-3">
              <h5 className="font-bold text-green-900 flex items-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Calculation Results
              </h5>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-white rounded-lg px-3 py-2 border border-green-200">
                  <div className="text-xs text-gray-600 mb-1">Basic Salary</div>
                  <div className="font-bold text-gray-900">KES {result.basicSalary.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                </div>
                
                <div className="bg-white rounded-lg px-3 py-2 border border-green-200">
                  <div className="text-xs text-gray-600 mb-1">Gross Salary</div>
                  <div className="font-bold text-[#9d6a0d]">KES {result.grossSalary.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                </div>
                
                <div className="bg-white rounded-lg px-3 py-2 border border-green-200">
                  <div className="text-xs text-gray-600 mb-1">Net Salary</div>
                  <div className="font-bold text-green-700">KES {result.netSalary.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                </div>
              </div>

              {result.totalDeductions !== undefined && (
                <div className="bg-white rounded-lg px-3 py-2 border border-green-200">
                  <div className="text-xs text-gray-600 mb-1">Total Deductions</div>
                  <div className="font-bold text-red-600">KES {result.totalDeductions.toLocaleString(undefined, { maximumFractionDigits: 2 })}</div>
                  
                  {/* Breakdown of deductions */}
                  {result.deductionBreakdown && result.deductionBreakdown.length > 0 && (
                    <div className="mt-2 text-xs space-y-1">
                      {result.deductionBreakdown.map((deduction: any, index: number) => (
                        <div key={index} className="flex justify-between text-gray-600">
                          <span>{deduction.name}:</span>
                          <span className="font-medium">KES {deduction.employeeDeduction.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {result.message && (
                <div className="text-xs text-green-800 italic">
                  ℹ️ {result.message}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
