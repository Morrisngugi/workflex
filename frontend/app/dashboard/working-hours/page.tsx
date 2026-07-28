"use client";

import { useEffect, useState } from "react";
import { apiClient, getImageBaseUrl } from "@/lib/api";

interface DayWorkingHours {
  start: string;
  end: string;
  start2?: string;
  end2?: string;
  enabled: boolean;
}

interface WorkingHours {
  monday?: DayWorkingHours;
  tuesday?: DayWorkingHours;
  wednesday?: DayWorkingHours;
  thursday?: DayWorkingHours;
  friday?: DayWorkingHours;
  saturday?: DayWorkingHours;
  sunday?: DayWorkingHours;
}

interface Company {
  id: number;
  name: string;
  workingHours?: WorkingHours;
}

const daysOfWeek = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const defaultHours: DayWorkingHours = { start: '08:00', end: '17:00', start2: '', end2: '', enabled: true };

export default function WorkingHoursPage() {
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [workingHours, setWorkingHours] = useState<Record<string, DayWorkingHours>>({
    monday: { ...defaultHours },
    tuesday: { ...defaultHours },
    wednesday: { ...defaultHours },
    thursday: { ...defaultHours },
    friday: { ...defaultHours },
    saturday: { start: '09:00', end: '13:00', start2: '', end2: '', enabled: false },
    sunday: { start: '08:00', end: '17:00', start2: '', end2: '', enabled: false },
  });

  useEffect(() => {
    loadCompany();
  }, []);

  const loadCompany = async () => {
    try {
      setLoading(true);
      const userStr = localStorage.getItem("user");
      if (!userStr) return;
      const userData = JSON.parse(userStr);
      let response;
      if (userData.role === 'hr_manager') {
        response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/hr/company`, {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          }
        });
        const data = await response.json();
        // If the response is { company: ... }, use data.company, else use data
        const companyData = data.company || data;
        setCompany(companyData);
        if (companyData.workingHours) {
          const hours: Record<string, DayWorkingHours> = {};
          daysOfWeek.forEach(day => {
            const raw = companyData.workingHours[day] || {};
            hours[day] = {
              start: raw.start || defaultHours.start,
              end: raw.end || defaultHours.end,
              start2: raw.start2 || '',
              end2: raw.end2 || '',
              enabled: raw.enabled ?? !!(raw.start && raw.end),
            };
          });
          setWorkingHours(hours);
        }
      } else {
        response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/admin/companies/${userData.companyId}`, {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          }
        });
        const data = await response.json();
        setCompany(data);
        if (data.workingHours) {
          const hours: Record<string, DayWorkingHours> = {};
          daysOfWeek.forEach(day => {
            hours[day] = data.workingHours[day] || defaultHours;
          });
          setWorkingHours(hours);
        }
      }
    } catch (error) {
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!company) return;
    try {
      setSaving(true);
      const userStr = localStorage.getItem("user");
      if (!userStr) throw new Error("User not found");
      const userData = JSON.parse(userStr);
      let response;
      if (userData.role === 'hr_manager') {
        response = await fetch(`${getImageBaseUrl()}/api/hr/company`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: JSON.stringify({ workingHours })
        });
      } else {
        response = await fetch(`${getImageBaseUrl()}/api/admin/companies/${company.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: JSON.stringify({ workingHours })
        });
      }
      if (!response.ok) {
        throw new Error('Failed to update working hours');
      }
      const updatedCompany = await response.json();
      setCompany(updatedCompany.company || updatedCompany);
      setIsEditMode(false);
      alert("Working hours updated successfully!");
    } catch (error) {
      alert("Failed to update working hours. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const updateDayHours = (day: string, field: keyof DayWorkingHours, value: string | boolean) => {
    setWorkingHours(prev => ({
      ...prev,
      [day]: {
        ...prev[day],
        [field]: value
      }
    }));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#f8f9fa] to-[#e9ecef] flex items-center justify-center">
        <div className="text-lg font-medium text-gray-600">Loading working hours...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f8f9fa] to-[#e9ecef] p-4 md:p-8">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:justify-between md:items-center mb-6 md:mb-8 gap-4 md:gap-0">
          <div>
            <h1 className="text-2xl sm:text-3xl md:text-3xl font-bold text-gray-900 break-words">Working Hours</h1>
            <p className="text-gray-600 mt-1 text-sm md:text-base">Configure standard working hours for each day</p>
          </div>
          <div className="flex gap-2 md:gap-3">
            {isEditMode ? (
              <>
                <button
                  onClick={() => {
                    setIsEditMode(false);
                    loadCompany(); // Reset changes
                  }}
                  className="px-4 md:px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors text-sm md:text-base"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="px-4 md:px-6 py-2 bg-gradient-to-r from-[#f4c430] to-[#e6b42b] text-gray-900 font-semibold rounded-lg hover:shadow-lg transition-all disabled:opacity-50 text-sm md:text-base"
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </>
            ) : (
              <button
                onClick={() => setIsEditMode(true)}
                className="px-4 md:px-6 py-2 bg-gradient-to-r from-[#f4c430] to-[#e6b42b] text-gray-900 font-semibold rounded-lg hover:shadow-lg transition-all text-sm md:text-base"
              >
                ✏️ Edit Hours
              </button>
            )}
          </div>
        </div>

        {/* Working Hours Card */}
        <div className="bg-white rounded-2xl shadow-sm p-4 md:p-6 border border-gray-100">
          <div className="flex flex-col sm:flex-row items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-gradient-to-br from-[#f4c430] to-[#e6b42b] rounded-lg flex items-center justify-center text-2xl">
              🕐
            </div>
            <div className="text-center sm:text-left">
              <h3 className="text-base md:text-lg font-semibold text-gray-900">Standard Working Hours</h3>
              <p className="text-xs md:text-sm text-gray-600">Configure working hours for each day of the week</p>
            </div>
          </div>

          <div className="space-y-4">
            {daysOfWeek.map((day) => {
              const dayHours = workingHours[day];
              return (
                <div key={day} className="border-b border-gray-100 pb-4 last:border-b-0">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-2 gap-2 sm:gap-0">
                    <span className="text-base md:text-lg font-medium text-gray-900 capitalize">{day}</span>
                    {isEditMode ? (
                      <label className="flex items-center gap-2 cursor-pointer">
                        <span className="text-xs md:text-sm text-gray-600">Working Day</span>
                        <input
                          type="checkbox"
                          checked={dayHours.enabled}
                          onChange={(e) => updateDayHours(day, 'enabled', e.target.checked)}
                          className="w-5 h-5 text-[#e6b42b] rounded focus:ring-2 focus:ring-[#e6b42b]"
                        />
                      </label>
                    ) : (
                      <span className={`text-xs md:text-sm font-medium ${dayHours.enabled ? 'text-green-600' : 'text-gray-400'}`}>
                        {dayHours.enabled ? '✓ Working Day' : '✗ Off'}
                      </span>
                    )}
                  </div>
                  
                  {dayHours.enabled && (
                    <div className="ml-2 sm:ml-4 space-y-3">
                      {isEditMode ? (
                        <>
                          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
                            <div className="flex-1">
                              <label className="block text-xs text-gray-600 mb-1">Shift 1 Start</label>
                              <input
                                type="time"
                                value={dayHours.start}
                                onChange={(e) => updateDayHours(day, 'start', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                              />
                            </div>
                            <span className="text-gray-500 pt-2 sm:pt-5">to</span>
                            <div className="flex-1">
                              <label className="block text-xs text-gray-600 mb-1">Shift 1 End</label>
                              <input
                                type="time"
                                value={dayHours.end}
                                onChange={(e) => updateDayHours(day, 'end', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                              />
                            </div>
                          </div>
                          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
                            <div className="flex-1">
                              <label className="block text-xs text-gray-600 mb-1">Shift 2 Start</label>
                              <input
                                type="time"
                                value={dayHours.start2 || ''}
                                onChange={(e) => updateDayHours(day, 'start2', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                              />
                            </div>
                            <span className="text-gray-500 pt-2 sm:pt-5">to</span>
                            <div className="flex-1">
                              <label className="block text-xs text-gray-600 mb-1">Shift 2 End</label>
                              <input
                                type="time"
                                value={dayHours.end2 || ''}
                                onChange={(e) => updateDayHours(day, 'end2', e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#e6b42b] focus:border-transparent"
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="text-gray-700 text-xs md:text-base">
                          <div>{dayHours.start} - {dayHours.end}</div>
                          {dayHours.start2 && dayHours.end2 && (
                            <div className="text-gray-600">Shift 2: {dayHours.start2} - {dayHours.end2}</div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
